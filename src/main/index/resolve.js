// 4T-000977 (Epic 3E-000196): Ziel-Auflösung des Index, herausgelöst aus
// src/main/backlinks.js. Löst Wiki-Link-Basenames (Namens-, Pfad- und
// Unterseiten-Form) und Aliases gegen den Index auf, prüft Linter-Ziele samt
// Ankern (existingWikiTargets) und sammelt die Backlinks der aktiven Datei
// (backlinksFor als Haupt-API der IPC-Handler).

'use strict';

const path = require('node:path');
const { ankerKandidaten } = require('../../shared/markdown/slug.js');
const subpages = require('../../shared/subpages.js');
const { SUBPAGE_SEP, expandRelativeTarget, isRelativeTarget } = subpages;
// 4T-001749 (Epic 3E-000289): NAMENS_LINK_TYPEN nennt die Treffer-Arten, deren
// Ziel ueber einen NAMEN aufgeloest wird. Der Verweis einer Canvas-Karte gehoert
// dazu; er traegt seinen eigenen Typ, damit die Herkunft bis in die Anzeige
// sichtbar bleibt, und wird im Uebrigen behandelt wie ein Wiki-Ziel.
const {
  MD_EXT_RE,
  NAMENS_LINK_TYPEN,
  normalizeNameKey,
} = require('../../shared/markdown/link-scan.js');
const { indexes, resolveRootInfo } = require('./store.js');
const { ensureIndex } = require('./lifecycle.js');
// 4T-000952 (Epic 3E-000198, Befund E-04): Puffer-Overlay der Rueckverweise.
const { entryWithOverlay, overlaysUnder } = require('./overlay.js');
// 4T-001612 (Epic 3E-000252): die dritte Anker-Herkunft, die Datensatz-Kennung.
// 4T-002333 (Epic 3E-000264, T2): seither über die eine Auflösungs-Ordnung,
// Kennung lang und kurz, danach Anzeige-Form.
const { istTabellenDatei, loeseDatensatzVerweis } = require('./datensatz-verweis-aufloesung.js');
// 4T-001761 (Epic 3E-000253): Der Schalter, mit dem der Datensatz-Bestand ruht.
const { datensatzErfassungAktiv } = require('./index-schalter.js');
// 4T-002896 (Epic 3E-000454): Grenze und Pfad-Vergleich wie bei der
// gemeinsamen Ziel-Suche (ziel-aufloesung.js).
const { containmentWurzel, resolveContainedEmbedPath } = require('../documents/embed-path.js');
// 4T-003244: der Auflösungs-Weg des Klicks, der ein Fehlen bestätigt.
const {
  loeseZielDreistufig,
  mitMarkdownEndung,
  sucheVerweisZiel,
} = require('./ziel-aufloesung.js');
const { isInsideArea } = require('../area/area-path.js');
const { pathCompareKey } = require('../../shared/platform.js');

// 4T-000050: Liefert alle Dateien im Index, die den gegebenen Alias fuehren.
// Case-insensitive Lookup. Leeres Array bei keinem Treffer.
function filesByAlias(entry, alias) {
  if (!alias) return [];
  const set = entry.aliasMap.get(String(alias).trim().toLowerCase());
  if (!set) return [];
  return [...set];
}

// Aufloesung von Wiki-Link-Treffern: zielBasename wird gegen alle Dateien
// im Index gematcht, deren Basename ohne Markdown-Extension passt. Mehrere
// Treffer pro Wiki-Link sind erlaubt (Namens-Konflikt).
// B-04/B-23 (4T-000175): Vergleich case-insensitiv und NFC-normalisiert —
// der Klick-Pfad (NTFS) und die Alias-Map entscheiden bereits so; vorher
// meldete der Linter [[readme]] als broken, obwohl der Klick README.md
// oeffnete.
// B-13 (4T-000175): Pfad-Ziele ([[sub/Datei]]) matchen per Suffix gegen den
// Datei-Pfad, wie es der dokument-relative Klick-Pfad effektiv tut.
// 4T-000336 (Epic 3E-000061): getrennte Treffer-Mengen fuer Namens-, Pfad- und
// Unterseiten-Form. Der Linter nutzt Pfad- und Unterseiten-Menge fuer die
// Mehrdeutigkeits-Meldung; resolveWikiLink kombiniert mit Pfad-Vorrang
// (Epic-Entscheidung: bestehendes B-13-Verhalten bricht nicht).
// 4T-001288: Suffix-Map der Pfad-Form, lazy gebaut und in build.js bei jeder
// Aenderung der Pfad-Menge invalidiert (entry.pathSuffixMap = null).
//
// Hintergrund: Die Pfad-Form lief vorher linear ueber alle Dateien, mit
// normalizeNameKey je Datei UND je Aufruf — unter der Annahme «selten
// genutzt». Der migrierte Obsidian-Bestand des Product Owners bricht sie
// (879 Pfad-Links auf 6483 Dateien): Jede Backlinks-Anfrage loeste rund 5,7
// Millionen Normalisierungen aus und blockierte den UI-Thread des
// Hauptprozesses sekundenlang, samt der OS-Eingabe-Zustellung an alle
// Fenster (Analyse 4T-001287, CPU-Profil).
//
// Die Map traegt je Datei alle ECHTEN Segment-Suffixe ihres normalisierten
// Pfads (mindestens ein fuehrendes Segment bleibt uebrig) — exakt die Menge,
// die das bisherige fileKey.endsWith('/' + wanted) treffen konnte. Der volle
// Pfad ist bewusst NICHT enthalten: Ihn traf das alte Kriterium wegen des
// verlangten fuehrenden '/' ebenfalls nie.
function ensurePathSuffixMap(entry) {
  if (entry.pathSuffixMap) return entry.pathSuffixMap;
  const map = new Map();
  const eintragen = (f, fileKey) => {
    const segmente = fileKey.split('/');
    let suffix = '';
    for (let i = segmente.length - 1; i > 0; i -= 1) {
      suffix = suffix === '' ? segmente[i] : `${segmente[i]}/${suffix}`;
      let set = map.get(suffix);
      if (!set) {
        set = new Set();
        map.set(suffix, set);
      }
      set.add(f);
    }
  };
  for (const f of entry.files.keys()) {
    eintragen(f, normalizeNameKey(f.replace(MD_EXT_RE, '')).replace(/\\/g, '/'));
  }
  // 4T-001494 (Epic 3E-000199): Nicht-Markdown-Dateien in der Pfad-Form, damit
  // auch '![[anlagen/bild.png]]' aus einem anderen Ordner heraus traegt. Zwei
  // Schluessel-Formen wie in der Namens-Zuordnung: mit und ohne Endung.
  if (entry.assetNameMap) {
    const gesehen = new Set();
    for (const set of entry.assetNameMap.values()) {
      for (const f of set) {
        if (gesehen.has(f)) continue;
        gesehen.add(f);
        const roh = normalizeNameKey(f).replace(/\\/g, '/');
        eintragen(f, roh);
        const punkt = roh.lastIndexOf('.');
        const schraeg = roh.lastIndexOf('/');
        if (punkt > schraeg + 1) eintragen(f, roh.slice(0, punkt));
      }
    }
  }
  entry.pathSuffixMap = map;
  return map;
}

function resolveWikiLinkDetailed(entry, zielBasename) {
  const wanted = normalizeNameKey(String(zielBasename).replace(MD_EXT_RE, '')).replace(/\\/g, '/');
  if (!wanted.includes('/')) {
    // B-15 (4T-000181): O(1) ueber die inverse Namens-Map statt linear ueber
    // alle Dateien (vorher O(Hits x Dateien) in collectBacklinksFor).
    // Deckt auch bereits expandierte Unterseiten-Namen in U+2215-Form ab.
    const set = entry.nameMap.get(wanted);
    if (set && set.size > 0) {
      return { nameMatches: [...set], pathMatches: [], subpageMatches: [] };
    }
    // 4T-001494 (Epic 3E-000199): erst danach die Nicht-Markdown-Dateien.
    // Die Reihenfolge ist entschieden und nicht zufaellig: Die Markdown-Sicht
    // ist die aeltere Zusicherung, und '[[bild]]' neben einer 'bild.md' meint
    // weiterhin das Dokument. Der Schluessel wird hier zusaetzlich in der
    // Roh-Form gesucht, weil 'wanted' oben die Markdown-Endung abgeschnitten
    // hat — eine Datei 'notiz.md.bak' bliebe sonst unauffindbar.
    const roh = normalizeNameKey(String(zielBasename)).replace(/\\/g, '/');
    const assets = entry.assetNameMap
      ? entry.assetNameMap.get(wanted) || entry.assetNameMap.get(roh)
      : null;
    return { nameMatches: assets ? [...assets] : [], pathMatches: [], subpageMatches: [] };
  }
  // Pfad-Form (B-13): seit 4T-001288 O(1) ueber die Suffix-Map (siehe oben);
  // Verhalten identisch zum frueheren endsWith('/' + wanted)-Scan.
  const pset = ensurePathSuffixMap(entry).get(wanted);
  const pathMatches = pset ? [...pset] : [];
  // Unterseiten-Form: Slash-Schreibweise -> U+2215 im Basename.
  const subSet = entry.nameMap.get(wanted.replace(/\//g, SUBPAGE_SEP));
  return { nameMatches: [], pathMatches, subpageMatches: subSet ? [...subSet] : [] };
}

function resolveWikiLink(entry, zielBasename) {
  const d = resolveWikiLinkDetailed(entry, zielBasename);
  if (d.nameMatches.length > 0) return d.nameMatches;
  return d.pathMatches.length > 0 ? d.pathMatches : d.subpageMatches;
}

// 4T-002935 (Epic 3E-000454): Die eine Kandidaten-Regel eines geschriebenen
// Namens im Index, für jeden Weg, der ein Ziel über den Index sucht: die
// Prüfung der Ziele (urteileWikiZiele), das Verweis-Netz (link-graph.js) und
// die Namens-Suche der Einbettung und des Öffnens (zielImIndex). Bis dahin
// kannten die Prüfung und das Netz den Zweitnamen, die Einbettung nicht, und
// die Einbettung nahm bei doppeltem Namen still den ersten Treffer.
//
// Reihenfolge wie bisher: Name, dann Pfad-Form, dann Unterseiten-Form, und erst
// ohne jeden Datei-Treffer der Zweitname (`viaAlias` nennt ihn dann).
// `konflikt` ist die Vereinigung von Pfad- und Unterseiten-Treffern, wenn
// beide Formen auf Dateien zeigen (4T-000336); die Prüfung meldet den Fall als
// mehrdeutig, und die Suche zum Öffnen legt beide zur Auswahl vor.
function zielKandidaten(entry, lookupName) {
  const d = resolveWikiLinkDetailed(entry, lookupName);
  const konflikt =
    d.pathMatches.length > 0 && d.subpageMatches.length > 0
      ? [...new Set([...d.pathMatches, ...d.subpageMatches])]
      : null;
  let kandidaten =
    d.nameMatches.length > 0
      ? d.nameMatches
      : d.pathMatches.length > 0
        ? d.pathMatches
        : d.subpageMatches;
  let viaAlias = null;
  if (kandidaten.length === 0) {
    kandidaten = filesByAlias(entry, lookupName);
    if (kandidaten.length > 0) viaAlias = lookupName;
  }
  return { kandidaten, konflikt, viaAlias };
}

// Liefert alle Treffer in der Wurzel, deren Ziel die aktive Datei ist.
// 4T-000050: Aliases-aware. Ein Wiki-Link [[MV]] aus quelle.md gilt als
// Backlink auf die aktive Datei, wenn entweder
//   (a) die aktive Datei den Basename 'MV' hat, oder
//   (b) die aktive Datei einen Alias 'MV' im Frontmatter fuehrt.
// Im Treffer wird viaAlias='MV' gesetzt, wenn (b) zutrifft; sonst null.
//
// 4T-000952 (Epic 3E-000198, Befund E-04): `sicht` traegt die Puffer-Overlays
// und liefert die LINKS und die Zweitnamen der aktiven Datei — beides steht im
// Datei-Text und aendert sich beim Tippen. Die Ziel-AUFLOESUNG laeuft weiter
// ueber `entry`, aus demselben Grund wie in buildLinkGraph: Sie beantwortet
// «welche Datei gibt es unter diesem Namen», daran aendert ein ungespeicherter
// Puffer nichts, und ihre Suffix-Map ist ein Cache am Eintrag, den eine
// kurzlebige Sicht bei jedem Aufruf neu aufbauen wuerde (4T-001288).
function collectBacklinksFor(activeFile, entry, sicht = entry) {
  const activeAbs = path.resolve(activeFile);
  // 4T-000050: Aliases der aktiven Datei (case-insensitive Vergleich gegen
  // Wiki-Link-Basenames der Quelldateien).
  const activeAliases = sicht.aliasesPerFile.get(activeAbs) || [];
  const activeAliasesLower = new Set(activeAliases.map((a) => normalizeNameKey(a.trim())));
  const activeBasenameLower = normalizeNameKey(path.basename(activeAbs).replace(MD_EXT_RE, ''));
  const groups = new Map(); // quelldatei -> Array<{zeile, anker, snippet, linkTyp, viaAlias}>
  for (const [src, hits] of sicht.files) {
    if (src === activeAbs) continue; // Eigen-Referenz ueberspringen
    for (const h of hits) {
      let isMatch = false;
      let viaAlias = null;
      // 4T-001749 (Epic 3E-000289): Der Verweis einer Canvas-Karte laeuft durch
      // denselben Zweig wie ein Wiki-Link — er nennt sein Ziel mit demselben
      // Namen und soll dieselbe Datei treffen. Sein eigener Typ reist bis ins
      // Panel mit, das die Herkunft «auf einer Flaeche» ausweist.
      if (NAMENS_LINK_TYPEN.has(h.linkTyp)) {
        // Direkter Datei-Treffer (Basename-Match).
        const candidates = resolveWikiLink(entry, h.zielBasename);
        if (candidates.includes(activeAbs)) {
          isMatch = true;
        } else {
          // 4T-000050: Alias-Match? Nur greifen, wenn kein direkter
          // Datei-Treffer existiert (sonst wuerde ein Wiki-Link auf eine
          // echte Datei zusaetzlich als Alias-Backlink auftauchen). Wenn
          // candidates.length === 0 und der Basename ein Alias der aktiven
          // Datei ist, gilt der Link.
          if (candidates.length === 0) {
            const targetLower = normalizeNameKey(String(h.zielBasename || '').trim());
            if (targetLower && targetLower === activeBasenameLower) {
              // Sollte nicht passieren, weil resolveWikiLink den Basename
              // matchen wuerde — Defensiv-Fallback.
              isMatch = true;
            } else if (targetLower && activeAliasesLower.has(targetLower)) {
              isMatch = true;
              viaAlias = h.zielBasename;
            }
          }
        }
      } else if (h.linkTyp === 'md') {
        // Markdown-Link kann ohne .md-Endung gesetzt sein? Unser Regex faengt
        // nur .md-aehnliche Endungen, also direkter Vergleich:
        if (h.zielAbsolut === activeAbs) isMatch = true;
      }
      if (!isMatch) continue;
      if (!groups.has(src)) groups.set(src, []);
      groups.get(src).push({
        zeile: h.zeile,
        anker: h.anker,
        snippet: h.snippet,
        linkTyp: h.linkTyp,
        viaAlias,
      });
    }
  }
  // In Group-Listen nach Zeile sortieren, Groups nach Pfad.
  const result = [];
  for (const [quelldatei, hits] of groups) {
    hits.sort((a, b) => a.zeile - b.zeile);
    result.push({ quelldatei, hits });
  }
  result.sort((a, b) => a.quelldatei.localeCompare(b.quelldatei));
  return result;
}

// Haupt-API fuer den IPC-Handler in main.js. Bestimmt die Wurzel zur
// aktiven Datei, sorgt fuer den Index, liefert das Status-Payload zurueck.
// B-01 (4T-000175): ownerKey identifiziert den anfragenden Kontext
// ('<webContentsId>:<paneIdx>'); Mehrfach-Requests desselben Owners
// erhoehen die Referenz nicht.
function backlinksFor(filePath, ownerKey, areaRoot) {
  if (!filePath) {
    return { status: 'unavailable' };
  }
  const { root, isArea } = resolveRootInfo(filePath, areaRoot);
  if (!root) return { status: 'unavailable' };
  const entry = ensureIndex(root, ownerKey, isArea);
  if (entry.status === 'oversized') {
    return {
      status: 'oversized',
      meta: { wurzel: root, fileCount: entry.fileCount, byteSize: entry.byteSize },
    };
  }
  if (entry.status === 'indexing') {
    return { status: 'indexing', meta: { wurzel: root } };
  }
  // B-21 (4T-000187): Watcher-Fehler-Status an das Panel melden.
  if (entry.status === 'error') {
    return { status: 'error', meta: { wurzel: root } };
  }
  // 4T-000952 (Epic 3E-000198, Befund E-04): Puffer-Overlay freigeschaltet. Ein
  // Verweis, der in einem anderen offenen Dokument gerade entsteht, erscheint
  // damit hier; ein dort geloeschter verschwindet.
  const results = collectBacklinksFor(
    filePath,
    entry,
    entryWithOverlay(entry, overlaysUnder(root)),
  );
  return {
    status: 'ready',
    // B-22 (4T-000187): skippedDirs fuer den Panel-Hinweis.
    meta: { wurzel: root, fileCount: entry.fileCount, skippedDirs: entry.skippedDirs || 0 },
    results,
  };
}

// B-17 (4T-000183): fileBelongsToRoot entfernt — exportiert, aber ohne
// Aufrufer, und die Semantik (reiner Prefix-Match) entsprach nicht dem
// Owner-basierten Root-Modell seit 4T-000175/4T-000181.

// 4T-000020: Lookup fuer den Markdown-Linter. Liefert fuer eine Liste von
// Wiki-Link-Basenames das Set derjenigen, deren Ziel im Suchraum der aktiven
// Datei existiert. Aufrufer (Renderer-Linter) entscheidet anhand des Status,
// ob er die broken-wiki-link-Regel anwenden darf:
// - 'ready': Index ist verfuegbar, 'existing' ist verbindlich.
// - 'indexing': Index wird gerade aufgebaut, Regel temporaer unterdruecken.
// - 'unavailable': kein Suchraum (z.B. unbenannte Datei) oder Index
//   oversized, Regel ebenfalls unterdruecken.
// B-18 (4T-000187): Der Index-AUFBAU wird nicht mehr hier, sondern im IPC-
// Handler ueber ensureIndexForDemand angestossen (Owner-Modell macht das
// seit 4T-000175 leak-frei); diese Funktion bleibt ein reiner Read-Pfad.
// 4T-002333 (Epic 3E-000264, T2): Die Antwort trägt eine vierte Liste,
// `ambiguousRecord`, mit den Zielen, deren Anker die Anzeige-Form MEHRERER
// Datensätze ist. Ein solches Ziel steht zugleich in `existing`, weil ein
// mehrdeutiger Name als bestehend gilt (S7); die eigene Liste trägt allein den
// Hinweis. Eine fünfte Liste, `shadowedRecord`, nennt die Ziele, deren Anker
// ein Block-Anker trägt und zugleich einen Datensatz eindeutig träfe: Der
// Block-Anker gewinnt, der Datensatz ist verdeckt (E5.2), und auch dieses Ziel
// steht in `existing`. Die leere Antwort als Funktion, damit jede Rückgabe
// frische Listen hat.
//
// 4T-002896 (Epic 3E-000454, Fehler 3 der Abnahme vom 2026-11-28): Eine sechste
// Liste, `duplicateName`, nennt je Ziel `{ target, candidates }`, wenn der Name
// innerhalb der Grenze mehrere Dateien trifft und der Ordner des Dokuments
// keine davon festlegt. Das Öffnen fragt in diesem Fall nach der Datei; auch
// dieses Ziel steht in `existing`.
function ohneZiele(status) {
  return {
    status,
    existing: [],
    brokenAnchor: [],
    ambiguous: [],
    ambiguousRecord: [],
    shadowedRecord: [],
    duplicateName: [],
  };
}

function existingWikiTargets(filePath, targets, areaRoot) {
  if (!filePath || !Array.isArray(targets)) return ohneZiele('unavailable');
  const { root, isArea } = resolveRootInfo(filePath, areaRoot);
  if (!root) return ohneZiele('unavailable');
  const entry = indexes.get(root);
  if (!entry) return ohneZiele('unavailable');
  if (entry.status === 'oversized') return ohneZiele('unavailable');
  if (entry.status === 'indexing') return ohneZiele('indexing');
  // W-07 (4T-000309): Fehler-Status wie unavailable — sonst markiert der Linter
  // gegen den Stale-Index neue Dateien faelschlich als broken.
  if (entry.status === 'error') return ohneZiele('unavailable');
  // 4T-002896: die Grenze der gemeinsamen Ziel-Suche, Bereichs-Wurzel oder
  // ersatzweise der Ordner des Dokuments.
  const grenze = containmentWurzel(path.dirname(path.resolve(filePath)), isArea ? root : null);
  return { status: 'ready', ...urteileWikiZiele(entry, filePath, targets, grenze) };
}

// 4T-002782 (Epic 3E-000392, V1): Das Urteil über die Ziele eines Dokuments
// gegen einen gegebenen Index-Eintrag, herausgezogen aus existingWikiTargets.
// Die Liste der Verweise ohne Ziel (verweise-ohne-ziel.js) urteilt damit über
// denselben Kern wie die Editor-Prüfung und nicht über einen zweiten
// Auflösungs-Weg; sie hat den Eintrag schon in der Hand und braucht die
// Wurzel-Bestimmung nicht. Der Rumpf ist unverändert.
//
// 4T-002896: `grenze` begrenzt die Kandidaten eines doppelten Namens wie die
// gemeinsame Ziel-Suche; ohne Angabe zählen alle Kandidaten des Index.
function urteileWikiZiele(entry, filePath, targets, grenze = null) {
  const existing = [];
  const brokenAnchor = [];
  // 4T-000336 (Epic 3E-000061): Ziele, bei denen Ordner-Pfad-Form und
  // Unterseiten-Form auf verschiedene Dateien zeigen (Linter-Hinweis).
  const ambiguous = [];
  const ambiguousRecord = [];
  const shadowedRecord = [];
  const duplicateName = [];
  // 4T-002333: Die beiden Hinweis-Listen nach dem Urteil der Anker-Prüfung.
  const vermerke = (target, urteil) => {
    if (urteil === MEHRDEUTIG) ambiguousRecord.push(target);
    if (urteil === VERDECKT) shadowedRecord.push(target);
  };
  const activeFileAbs = path.resolve(filePath);

  for (const target of targets) {
    if (typeof target !== 'string' || !target) continue;
    // 4T-000054: Anker-Trennung. '#' beendet den Pfad-Teil. Reiner Anker
    // ('#Heading' oder '#^id') zaehlt gegen die aktive Datei selbst.
    let basename = target;
    let anchor = null;
    const hashIdx = target.indexOf('#');
    if (hashIdx >= 0) {
      basename = target.slice(0, hashIdx);
      anchor = target.slice(hashIdx + 1).trim() || null;
    }

    // Reiner Anker: prueft gegen die aktive Datei.
    if (!basename) {
      const urteil = anchor ? anchorExistsInFile(entry, activeFileAbs, anchor) : false;
      if (urteil) existing.push(target);
      else if (anchor) brokenAnchor.push(target);
      vermerke(target, urteil);
      // Falls weder basename noch anchor: stiller Skip.
      continue;
    }

    // 4T-000336: relative Unterseiten-Formen gegen die aktive Datei
    // expandieren; '..' auf Top-Level bleibt unaufloesbar (broken).
    let lookupName = basename;
    if (isRelativeTarget(basename)) {
      const ownBase = path.basename(activeFileAbs).replace(MD_EXT_RE, '');
      const expanded = expandRelativeTarget(ownBase, basename);
      if (!expanded) continue;
      lookupName = expanded;
    }

    // 4T-000050: Datei direkt oder ueber Alias auflösen.
    // 4T-000336: getrennte Treffer-Mengen fuer die Mehrdeutigkeits-Meldung.
    // 4T-002935: über die eine Kandidaten-Regel, mit unverändertem Ergebnis.
    const { kandidaten: candidates, konflikt } = zielKandidaten(entry, lookupName);
    if (konflikt) {
      ambiguous.push(target);
      continue;
    }
    if (candidates.length === 0) {
      // Datei existiert nicht — kein 'existing'-Eintrag, kein
      // 'brokenAnchor'-Eintrag. Renderer markiert spaeter als broken-link.
      continue;
    }

    // 4T-002896: Der Hinweis auf den doppelten Namen kommt zum Urteil hinzu;
    // ob das Ziel und sein Anker bestehen, bleibt davon unberührt.
    const doppelt = doppelteKandidaten(candidates, activeFileAbs, lookupName, grenze);
    if (doppelt) duplicateName.push({ target, candidates: doppelt });

    if (!anchor) {
      existing.push(target);
      continue;
    }

    // 4T-000054: Anker pruefen. Es reicht, wenn EIN Kandidat den Anker fuehrt.
    // 4T-002333: Ein Treffer ohne Hinweis bei irgendeinem Kandidaten geht einem
    // mehrdeutigen oder verdeckten vor; erst wenn keiner ohne Hinweis besteht,
    // trägt der Hinweis.
    let urteil = false;
    for (const candPath of candidates) {
      const einzel = anchorExistsInFile(entry, candPath, anchor);
      if (einzel === true) {
        urteil = true;
        break;
      }
      if (einzel) urteil = einzel;
    }
    if (urteil) existing.push(target);
    else brokenAnchor.push(target);
    vermerke(target, urteil);
  }
  return { existing, brokenAnchor, ambiguous, ambiguousRecord, shadowedRecord, duplicateName };
}

// 4T-002896 (Epic 3E-000454, Fehler 3 der Abnahme vom 2026-11-28): Trifft ein
// geschriebener Name mehrere Dateien, ohne dass eine davon feststeht? Die Regel
// ist die der gemeinsamen Ziel-Suche beim Öffnen (`sucheVerweisZiel` in
// ziel-aufloesung.js): Liegt die Datei im Ordner des Dokuments, als Name oder
// in Unterseiten-Schreibweise, ist das Ziel eindeutig (Stufen 1 und 2). Erst
// sonst zählen die Treffer des Index innerhalb der Grenze (Stufe 3), und ab
// zwei fragt das Öffnen nach der Datei. Bis dahin urteilte die Editor-Prüfung
// still über den ersten Treffer, während Klick, Panel und Einbettung den
// doppelten Namen meldeten.
//
// Liefert die Kandidaten innerhalb der Grenze oder null.
function doppelteKandidaten(kandidaten, quelleAbs, name, grenze) {
  if (kandidaten.length < 2) return null;
  const innen = grenze ? kandidaten.filter((k) => isInsideArea(grenze, k)) : kandidaten;
  if (innen.length < 2) return null;
  const ordner = path.dirname(quelleAbs);
  const roh = String(name).replace(/\\/g, '/');
  const mitEndung = /\.[a-z0-9]{1,8}$/i.test(roh) ? roh : `${roh}.md`;
  const feste = new Set([
    pathCompareKey(path.resolve(ordner, mitEndung)),
    pathCompareKey(path.resolve(ordner, mitEndung.replace(/\//g, SUBPAGE_SEP))),
  ]);
  if (innen.some((k) => feste.has(pathCompareKey(path.resolve(k))))) return null;
  return innen;
}

// 4T-003244: Führt der Index die Datei unter diesem Pfad? Nachgeschlagen wird
// über den Namen, damit ein Prüf-Lauf nicht alle Pfade vergleicht. Liefert den
// Pfad in der Schreibung des Index oder null.
function pfadImIndex(entry, abs) {
  const name = path.basename(abs);
  const gesucht = pathCompareKey(abs);
  const mengen = [
    entry.nameMap.get(normalizeNameKey(name.replace(MD_EXT_RE, ''))),
    entry.assetNameMap && entry.assetNameMap.get(normalizeNameKey(name)),
  ];
  for (const menge of mengen) {
    for (const f of menge || []) if (pathCompareKey(f) === gesucht) return f;
  }
  return null;
}

// Anker eines Markdown-Verweises, dekodiert wie beim Klick.
function dekodierterAnker(anker) {
  try {
    return decodeURIComponent(anker).trim();
  } catch {
    return anker;
  }
}

/**
 * 4T-003244 (Epic 3E-000499): Urteil der Editor-Prüfung über Einbettungen und
 * Markdown-Verweise, auch auf Bilder und Anhänge. Zuerst spricht der Index,
 * ohne Zugriff auf die Platte. Was er nicht kennt, gilt erst als fehlend, wenn
 * der Auflösungs-Weg des Klicks es ebenfalls nicht findet, denn der Index
 * lässt Ordner aus, deren Dateien sich öffnen lassen.
 *
 * Ein Ziel außerhalb der Grenze bekommt kein Urteil und keinen Zugriff; die
 * Grenzprüfung steht in beiden Wegen vor dem Nachsehen. Auch ein Pfad, dessen
 * Kodierung sich nicht lesen lässt, bleibt ohne Urteil. Ein Anker zählt nur an
 * einer Datei, deren Anker der Index führt (`datei.pdf#page=2` ist keiner).
 *
 * Die Liste der Verweise ohne Ziel in der Bereichs-Statistik geht diesen Weg
 * bewusst nicht: Ziele auf Anlagen beurteilt sie nicht.
 *
 * @param {string} filePath Dokument, in dem die Ziele stehen.
 * @param {{ziel: string, art: 'einbettung'|'pfad'}[]} pfade Geschriebene Ziele samt Anker.
 * @param {string|null} areaRoot Bereichs-Wurzel des Fensters.
 * @returns {Promise<{missingPath: object[], brokenPathAnchor: object[]}>} Einträge
 *   aus `pfade`; beide Listen leer, solange der Index nicht bereit ist.
 */
async function pfadZieleOhneZiel(filePath, pfade, areaRoot) {
  const missingPath = [];
  const brokenPathAnchor = [];
  const einbettungen = pfade.filter((p) => p.art === 'einbettung').map((p) => p.ziel);
  const urteil = existingWikiTargets(filePath, einbettungen, areaRoot);
  if (urteil.status !== 'ready') return { missingPath, brokenPathAnchor };
  const entry = indexes.get(resolveRootInfo(filePath, areaRoot).root);
  const gefunden = new Set([...urteil.existing, ...urteil.ambiguous]);
  const ankerFehlt = new Set(urteil.brokenAnchor);

  for (const p of pfade) {
    const raute = p.ziel.indexOf('#');
    const datei = (raute >= 0 ? p.ziel.slice(0, raute) : p.ziel).trim();
    const anker = raute >= 0 ? p.ziel.slice(raute + 1).trim() : '';
    if (!datei) continue;
    if (p.art === 'einbettung') {
      if (gefunden.has(p.ziel)) continue;
      if (ankerFehlt.has(p.ziel)) {
        const { kandidaten } = zielKandidaten(entry, datei);
        const ohneAnker =
          kandidaten.length > 0 && !kandidaten.some((k) => entry.anchorsPerFile.has(k));
        if (!ohneAnker) brokenPathAnchor.push(p);
        continue;
      }
      const ziel = await loeseZielDreistufig({
        basePath: filePath,
        ziel: mitMarkdownEndung(datei),
        areaRoot,
        kind: 'other',
        subpages,
        resolveWikiTargetInIndex: zielImIndex,
        mehrdeutigMelden: true,
      });
      if (!ziel.ok && ziel.error === 'not found') missingPath.push(p);
      continue;
    }
    const ort = resolveContainedEmbedPath(filePath, datei, areaRoot, 'other');
    if (!ort.ok) continue;
    const imIndex = pfadImIndex(entry, ort.abs);
    if (!imIndex) {
      const ziel = await sucheVerweisZiel({
        basePath: filePath,
        ziel: datei,
        areaRoot,
        art: 'pfad',
      });
      if (!ziel.ok && ziel.error === 'not found') missingPath.push(p);
    } else if (anker && entry.anchorsPerFile.has(imIndex)) {
      if (!anchorExistsInFile(entry, imIndex, dekodierterAnker(anker))) brokenPathAnchor.push(p);
    }
  }
  return { missingPath, brokenPathAnchor };
}

// 4T-000054: Prueft, ob die Datei einen Heading-Slug oder eine Block-ID
// fuehrt, die dem Anker entspricht. Anker mit '^'-Prefix sind Block-IDs;
// alle anderen werden gegen die Sprungziele der Ueberschriften geprueft, erst
// woertlich und dann als Slug (4T-003267, `ankerKandidaten`).
//
// 4T-001612 (Epic 3E-000252): Dazu kommt eine DRITTE Herkunft. Der
// Funktions-Katalog sagt dem Anwender die Schreibweise `[[Tabelle#^r-00042]]`
// zu; sie lief bis dahin als gebrochener Verweis, weil die Erfassung der
// Block-Anker Fence-Inhalt ausdruecklich ueberspringt und die Datensatz-Kennung
// genau dort steht.
//
// **Die Reihenfolge ist nicht beliebig:** Der Block-Anker wird zuerst geprueft,
// die Datensatz-Kennung danach. Eine Datei, die beides traegt, behaelt damit ihr
// bisheriges Verhalten, und der neue Fall greift nur dort, wo heute ein
// gebrochener Verweis stuende — die Aenderung kann keinen bestehenden Verweis
// entwerten.
//
// **Die Anker-Erfassung selbst bleibt unberuehrt.** Naheliegend waere, die
// Kennungen einfach in die Block-Anker aufzunehmen; das ist verworfen, weil die
// Block-Anker die Zusicherung tragen, dass Anker in Code-Beispielen nicht
// zaehlen. Sie fuer einen Sonderfall aufzuweichen aenderte das Verhalten jedes
// Dokuments mit einem Code-Beispiel.
//
// 4T-002333 (Epic 3E-000264, T2): Die dritte Herkunft fragt seither die eine
// Auflösungs-Ordnung (`datensatz-verweis-aufloesung.js`): Kennung lang und
// kurz, danach Anzeige-Form. Das Urteil ist dreiwertig, damit die Ziel-Prüfung
// den mehrdeutigen Namen melden kann: `true` (Anker besteht), MEHRDEUTIG (Name
// mehrerer Datensätze, gilt als bestehend, S7) oder `false`. Der Block-Anker
// geht weiterhin vor (E5.2). Ein Folge-Segment gilt über seine Kopf-Datei als
// Tabellen-Datei.
//
// Ein vierter Wert, VERDECKT, steht für den Fall aus E5.2, dass ein Block-Anker
// gewinnt, obwohl derselbe Anker auch einen Datensatz eindeutig träfe (Kennung
// oder Anzeige-Form): Der Verweis besteht, der Datensatz ist verdeckt, und der
// Fall erscheint als Hinweis. Auch VERDECKT ist wahrheitswertig.
const MEHRDEUTIG = 'mehrdeutig';
const VERDECKT = 'verdeckt';

// 4T-002333: Träfe der Anker eines Block-Ankers zugleich einen Datensatz?
// Im Aus-Zustand liefert die Auflösung `keiner`, und es gibt keinen Hinweis.
function datensatzVerdeckt(entry, filePath, id) {
  if (!istTabellenDatei(entry, filePath)) return false;
  const { status } = loeseDatensatzVerweis(entry, filePath, id);
  return status === 'kennung' || status === 'anzeige';
}

function anchorExistsInFile(entry, filePath, anchor) {
  if (!entry || !entry.anchorsPerFile) return false;
  if (typeof anchor !== 'string' || !anchor) return false;
  const meta = entry.anchorsPerFile.get(filePath);
  if (anchor.startsWith('^')) {
    const id = anchor.slice(1);
    if (meta && meta.blockIds.has(id)) {
      return datensatzVerdeckt(entry, filePath, id) ? VERDECKT : true;
    }
    // Eine Tabellen-Datei traegt ihre Kennungen im Datensatz-Block. Die Marke
    // entscheidet, nicht der Aufrufer, und die Frage geht ueber die TABELLE:
    // Ein Datensatz in einem Folge-Segment ist damit ohne eigene Regel erfasst.
    if (istTabellenDatei(entry, filePath)) {
      // 4T-001761 (Epic 3E-000253, Entscheidung E-B): Im Aus-Zustand der
      // Erweiterung «Datenbank» ruht der Datensatz-Bestand — und damit ist die
      // Datensatz-Kennung keine geprüfte Anker-Herkunft mehr. Der Verweis gilt
      // dann als **nicht prüfbar und damit als bestehend**, so wie der Bestand
      // seit jeher jedes unprüfbare Ziel unmarkiert lässt (Status `indexing`
      // und `unavailable`).
      //
      // **Warum nicht als gebrochen.** Ohne Bestand fände die Prüfung KEINE
      // Kennung, und jeder Datensatz-Verweis des Bereichs trüge auf einen
      // Schlag die Fehler-Kennzeichnung. Der Anwender läse einen Datenverlust,
      // den allein ein Anzeige-Schalter ausgelöst hat. Das Wiedereinschalten
      // baut den Bestand neu auf und stellt die genaue Prüfung her.
      if (!datensatzErfassungAktiv()) return true;
      const { status } = loeseDatensatzVerweis(entry, filePath, id);
      if (status === MEHRDEUTIG) return MEHRDEUTIG;
      return status !== 'keiner';
    }
    return false;
  }
  if (!meta) return false;
  // 4T-003267: erst die Kennung wörtlich, dann ihre Slug-Form.
  return ankerKandidaten(anchor).some((k) => meta.headings.has(k));
}

// 4T-000050: Aufloesung eines Wiki-Link-Basenames ueber den Alias-Index.
// Wird vom Renderer aufgerufen, wenn die direkte Datei (basename.md
// relativ zum aktiven Dokument) nicht existiert. Liefert alle Dateien,
// die den gegebenen Basename als Alias fuehren.
//
// Rueckgabe:
//   { status: 'ready'|'indexing'|'unavailable', candidates: string[], viaAlias: string|null }
//
// candidates ist:
//   []         : kein Alias-Treffer (Linter markiert spaeter als broken)
//   [pfad]     : eindeutiger Alias-Treffer (Renderer oeffnet direkt)
//   [p1, p2..] : mehrdeutiger Alias-Treffer (Renderer zeigt Auswahl-Dialog)
//
// viaAlias enthaelt den eingegebenen Alias-Text (zur Anzeige im Dialog).
function resolveWikiTargetByAlias(activeFile, basename, areaRoot) {
  // 4T-001514 (Epic 3E-000174): wie beim Namens-Weg oben — ohne diese Lockerung
  // liesse sich ein Treffer, der ueber seinen Zweitnamen gefunden wurde, ohne
  // offene Datei nicht oeffnen.
  if ((!activeFile && !areaRoot) || typeof basename !== 'string' || !basename) {
    return { status: 'unavailable', candidates: [], viaAlias: null };
  }
  const { root } = resolveRootInfo(activeFile, areaRoot);
  if (!root) return { status: 'unavailable', candidates: [], viaAlias: null };
  const entry = indexes.get(root);
  if (!entry) return { status: 'unavailable', candidates: [], viaAlias: null };
  if (entry.status === 'oversized')
    return { status: 'unavailable', candidates: [], viaAlias: null };
  if (entry.status === 'indexing') return { status: 'indexing', candidates: [], viaAlias: null };
  // W-07 (4T-000309): Fehler-Status wie unavailable behandeln.
  if (entry.status === 'error') return { status: 'unavailable', candidates: [], viaAlias: null };
  const candidates = filesByAlias(entry, basename);
  return {
    status: 'ready',
    candidates,
    viaAlias: candidates.length > 0 ? basename : null,
  };
}

// B-13 (4T-000175): Suchraum-Fallback fuer den Klick-Pfad. Loest einen
// Wiki-Link-Basename (auch Pfad-Form) gegen den VORHANDENEN Index auf —
// kein ensureIndex, gleicher Grundsatz wie existingWikiTargets. Damit ist
// jeder Treffer, den das Backlinks-Panel meldet, auch klickbar.
function resolveWikiTargetInIndex(activeFile, basename, areaRoot) {
  // 4T-001514 (Epic 3E-000174): Der Bereich genuegt als Bezug, wenn keine Datei
  // offen ist — sonst faende das schnelle Datei-Oeffnen zwar Namen, koennte
  // aber keinen davon zu einem Pfad aufloesen.
  if ((!activeFile && !areaRoot) || typeof basename !== 'string' || !basename) {
    return { status: 'unavailable', candidates: [] };
  }
  const { root } = resolveRootInfo(activeFile, areaRoot);
  if (!root) return { status: 'unavailable', candidates: [] };
  const entry = indexes.get(root);
  if (!entry) return { status: 'unavailable', candidates: [] };
  if (entry.status === 'oversized') return { status: 'unavailable', candidates: [] };
  if (entry.status === 'indexing') return { status: 'indexing', candidates: [] };
  // W-07 (4T-000309): Fehler-Status wie unavailable behandeln.
  if (entry.status === 'error') return { status: 'unavailable', candidates: [] };
  return { status: 'ready', candidates: resolveWikiLink(entry, basename) };
}

// 4T-002935 (Epic 3E-000454): Namens-Suche der gemeinsamen Ziel-Suche
// (src/main/index/ziel-aufloesung.js, Stufe 3) über die eine Kandidaten-Regel,
// also mit Zweitname und mit dem Konflikt der Pfad- und Unterseiten-Form.
// Bezug und Zustände wie resolveWikiTargetInIndex, das für das schnelle
// Öffnen von Dateien, die Brotkrumen der Unterseiten und die Kachel mit
// Abfrage-Datei unverändert bleibt.
//
// Rückgabe: { status, candidates, konflikt, viaAlias }.
function zielImIndex(activeFile, basename, areaRoot) {
  const leer = (status) => ({ status, candidates: [], konflikt: null, viaAlias: null });
  if ((!activeFile && !areaRoot) || typeof basename !== 'string' || !basename) {
    return leer('unavailable');
  }
  const { root } = resolveRootInfo(activeFile, areaRoot);
  if (!root) return leer('unavailable');
  const entry = indexes.get(root);
  if (!entry) return leer('unavailable');
  if (entry.status === 'oversized') return leer('unavailable');
  if (entry.status === 'indexing') return leer('indexing');
  if (entry.status === 'error') return leer('unavailable');
  const { kandidaten, konflikt, viaAlias } = zielKandidaten(entry, basename);
  return { status: 'ready', candidates: kandidaten, konflikt, viaAlias };
}

module.exports = {
  filesByAlias,
  resolveWikiLink,
  // 4T-001288: fuer den Kosten-Waechter-Test exportiert (Suffix-Map-Semantik
  // und Aufruf-Schranke werden am entry-Objekt direkt geprueft).
  resolveWikiLinkDetailed,
  backlinksFor,
  existingWikiTargets,
  // 4T-003244: Einbettungen und Markdown-Verweise der Editor-Prüfung.
  pfadZieleOhneZiel,
  // 4T-002782 (Epic 3E-000392): Kern des Urteils und Anker-Prüfung für die
  // Liste der Verweise ohne Ziel.
  urteileWikiZiele,
  anchorExistsInFile,
  resolveWikiTargetByAlias,
  resolveWikiTargetInIndex,
  // 4T-002935 (Epic 3E-000454): die eine Kandidaten-Regel und ihre Namens-Suche.
  zielKandidaten,
  zielImIndex,
};
