// 4T-000344 (Epic 3E-000062): Rewrite-Kern fuer Umbenennungen. Schreibt eingehende
// Links auf den neuen Ziel-Namen um: Wiki-Links (inkl. Embeds, Anker, Pipe-
// Label, Slash-Unterseiten) und relative Markdown-Links.
//
// 4T-000847 (Epic 3E-000147): Ein Rename-Paar darf zugleich das Verzeichnis
// wechseln (physisches Verschieben einer Kapitel-Datei). Wiki-Links lösen über
// den Namen auf und bleiben davon unberührt; ein relatives Markdown-Ziel wird
// dann als GANZER Pfad neu geschrieben, weil sein Verzeichnis-Anteil sonst ins
// Leere zeigte. Bleibt das Verzeichnis gleich (reines Umbenennen), entscheidet
// unverändert der bisherige Weg über den Basename.
//
// Rein string-basiert und Electron-frei;
// die einzigen Abhaengigkeiten sind src/shared/subpages.js
// (Namens-Logik) und die gemeinsame Erkennungs-Quelle link-scan.js, seit
// 4T-002023 dazu das Blatt perspective-chart-ref.js (Angabe `table:`). Die Pfad-
// Aufloesung relativer Markdown-Ziele ist als reine '/'-String-Operation
// gekapselt (kein node:path), damit der Kern in Main und Renderer gleichermassen
// laeuft; der Aufrufer uebergibt absolute Pfade vorab '/'-normalisiert.
//
// Grundsatz (Epic-Architekturentscheidung): Der Index liefert nur Kandidaten-
// Dateien, der eigentliche Edit wird hier pro Datei frisch geparst. Ein
// veralteter Index ist damit schlimmstenfalls eine uebersehene Datei, nie ein
// korrumpierter Edit. Erkennungs-Regeln (Regexe, Inline-Code-Maskierung,
// Frontmatter-Ausschluss, Fence-Tracking, NFC-/Case-Normalisierung) sind
// deckungsgleich mit dem Backlinks-Index, weil beide aus link-scan.js lesen,
// das Fence-Tracking seit 4T-001912 aus fence-level.js.
//
// 4T-002503 (Epic 3E-000403): Der Frontmatter-Ausschluss hat seither eine
// benannte Ausnahme, deckungsgleich mit dem Index (4T-002502): Wiki-Verweise in
// Zeichenketten-Werten der obersten Ebene und in Zeichenketten-Eintraegen von
// Listen der obersten Ebene ziehen nach. Welche Stellen das sind, sagt
// `kopfVerweisFunde` aus link-scan.js; den Kopf-Block-Anteil (YAML lesen,
// Scan-Zeilen, Maskierung und Einfassen des neuen Namens) traegt das Modul
// link-rewrite-kopf.js.
'use strict';

const {
  toFileBasename,
  toLogicalName,
  isRelativeTarget,
  expandRelativeTarget,
} = require('./subpages.js');
// 4T-001912 (Epic 3E-000360): die Zaun-Regel aus ihrer einen Heimat statt des
// geteilten Ausdrucks `FENCE_RE`, der allein das Zeichen verglich.
const { schliesstZaun, zaunOeffnung } = require('./markdown/fence-level.js');
const {
  MD_EXT_RE,
  createWikiLinkRegex,
  isAreaLinkTarget,
  createMdLinkRegex,
  mdLinkTargetFromMatch,
  normalizeNameKey,
  maskInlineCode,
  frontmatterBodyStart,
  // 4T-001749 (Epic 3E-000289): die geteilte Erkennung der Verweis-Angaben
  // einer Canvas-Karte — dieselbe Quelle, aus der auch der Bereichs-Index und
  // die ausgehenden Verweise lesen.
  istCanvasFenceInfo,
  scanneKartenVerweise,
  packeKartenVerweisWert,
  // 4T-002517 (Epic 3E-000402): die Angabe `abfrage=` einer Dashboard-Kachel —
  // dieselbe Erkennung wie im Bereichs-Index und in den ausgehenden Verweisen.
  dashboardVerweisFunde,
} = require('./markdown/link-scan.js');
// 4T-002503 (Epic 3E-000403): der Kopf-Block-Anteil, aus Budget-Gruenden nach
// Fachlichkeit in ein eigenes Modul geschnitten.
const { kopfNachzug } = require('./link-rewrite-kopf.js');
// 4T-002013 (Epic 3E-000332): Lage der Text-Zellen einer Datentabelle, dieselbe
// Quelle, aus der auch der Bereichs-Index liest.
const {
  istDatentabellenFenceInfo,
  neuerZellZustand,
  zellScanZeile,
} = require('./markdown/perspective-datatable-cells.js');
// 4T-002023 (Epic 3E-000192): die Angabe `table:` eines Diagramm-Blocks — dieselbe
// Erkennung, aus der der Diagramm-Kern, der Bereichs-Index und die ausgehenden
// Verweise lesen.
const {
  istDiagrammFenceInfo,
  scanneTabellenAngabe,
} = require('./markdown/perspective-chart-ref.js');

// --- Pfad-Helfer (reine '/'-String-Operationen, kein node:path) -------------

// 4T-003143 (Epic 3E-000488): Auflösung eines geschriebenen Ziels zu einem Ort,
// Beginn des Dateinamens im Ziel und die Regel der Bild-Angaben stehen seither
// in link-rewrite-pfad.js, aus Budget-Gründen nach Fachlichkeit geschnitten.
// 4T-003208 (Epic 3E-000494): dazu der relative Pfad und die Erkennung des
// Ordnerwechsels (4T-000847), weil auch der Weg der Bild-Angaben sie braucht.
const {
  toPosix,
  posixBasename,
  posixDirname,
  loeseRelativ,
  posixRelative,
  movedToOtherDir,
  dateinamenStart,
  neuerNameMitEndung,
  oeffnetFuer,
  istDokument,
  nachNamenGemeint,
  mehrfachAus,
} = require('./link-rewrite-pfad.js');

// URI-Dekodierung mit Fallback (wie der Klick-/Index-Pfad): ungueltige Kodierung
// wird unveraendert weitergereicht.
function safeDecode(s) {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
}

// --- Zeilen-Split mit Offsets -----------------------------------------------

// Zerlegt Text in Zeilen und behaelt pro Zeile den absoluten Start-Offset im
// Text. Die Zeilenenden (LF/CRLF) bleiben im Original erhalten, weil nur Spans
// innerhalb einer Zeile ersetzt werden — das Bewahren der EOL-Konvention
// verhindert, dass eine Datei nach dem Rewrite als komplett veraendert gilt.
function splitLinesWithOffsets(text) {
  const result = [];
  const re = /\r?\n/g;
  let start = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    result.push({ text: text.slice(start, m.index), start });
    start = m.index + m[0].length;
  }
  result.push({ text: text.slice(start), start });
  return result;
}

// --- Wiki-Link-Rewrite ------------------------------------------------------

// Bestimmt den neuen Wiki-Ziel-Namen (Slash-Schreibweise) fuer einen Ziel-Core
// oder null, wenn nichts umzuschreiben ist.
//
// 4T-003231: `frage` ist der geschriebene Name samt Endung, mit dem das Tor
// `nachNamenGemeint` entscheidet, ob eine Datei, die kein Dokument ist, gemeint
// ist; `nurDokument` lässt über den Namen nur Dokumente zu (4T-003568: bis
// dahin `frage === null`; seither fragt auch eine solche Stelle, wenn mehrere
// Dokumente den Namen tragen).
function resolveWikiNewName(core, ctx, frage, nurDokument) {
  if (isRelativeTarget(core)) {
    return resolveRelativeWikiNewName(core, ctx, frage, nurDokument);
  }
  // Direkter Name oder Slash-Unterseiten-Form: Slash -> U+2215 (Datei-Basename-
  // Form), Vergleich gegen die alten Basenames der Umbenennungen.
  const asFileBase = toFileBasename(core);
  const umbenannt = ctx.renameByOldBase.get(normalizeNameKey(asFileBase));
  const r = nachNamenGemeint(umbenannt, frage, ctx, nurDokument);
  if (!r) return null;
  // Wiki-Links schreiben '/', nicht das U+2215-Trennzeichen.
  return toLogicalName(r.newBase);
}

// Relative Unterseiten-Formen ('/Name', '..') konservativ behandeln
// (Architektur-Entscheidung): nur umschreiben, wenn ihre Aufloesung durch die
// Umbenennung bricht. Bleibt die Form gueltig (Kontext und Ziel wurden gemeinsam
// umbenannt), bleibt sie unveraendert, weil die relative Form semantisch
// gewollt ist (Vorlagen-Faehigkeit aus 3E-000061).
function resolveRelativeWikiNewName(core, ctx, frage, nurDokument) {
  // Worauf zeigte der relative Link VOR der Umbenennung (gegen den alten
  // Kontext-Basename)?
  const oldTarget = expandRelativeTarget(ctx.oldContextBase, core);
  if (!oldTarget) return null; // nicht aufloesbar ('..' auf Top-Level)
  const umbenannt = ctx.renameByOldBase.get(normalizeNameKey(oldTarget));
  const r = nachNamenGemeint(umbenannt, frage, ctx, nurDokument);
  if (!r) return null; // Ziel nicht umbenannt -> relative Form bleibt gueltig
  // Zeigt die relative Form gegen den NEUEN Kontext-Basename weiterhin aufs
  // neue Ziel? Dann bleibt sie gueltig und unveraendert.
  const newTarget = expandRelativeTarget(ctx.newContextBase, core);
  if (newTarget && normalizeNameKey(newTarget) === normalizeNameKey(r.newBase)) {
    return null;
  }
  // Bruch: auf die absolute Slash-Form des neuen Ziels umschreiben.
  return toLogicalName(r.newBase);
}

// Neuer Name eines Wiki-Ziels, das eine Markdown-Endung tragen darf, oder null.
// Die Umbenennungen fuehren ihre Basenames ohne Endung; eine Endung wird fuer
// die Suche abgeschnitten und an den neuen Namen in der Schreibweise des
// Verweises wieder angehaengt — wie die Namens-Aufloesung der Anwendung, die
// sie vor der Suche ebenfalls abschneidet (src/main/index/resolve.js). Gilt fuer
// direkte Namen, Unterseiten- und relative Unterseiten-Formen gleichermassen.
// 4T-002036 (Epic 3E-000360): bis dahin allein im Weg der Karten-Angabe `doc=`
// (neuerDocWert); im Fliesstext blieb `[[A.md]]` beim Umbenennen stehen.
//
// 4T-003231: `nurDokument` gilt für die Angaben `doc=`, `table:` und
// `abfrage=`: Ihre Auflösung nimmt über den Namen allein Dokumente
// (src/main/ipc/embeds.js, src/main/index/dashboard-quellen.js).
function neuerWikiName(core, ctx, nurDokument = false) {
  const endung = (core.match(MD_EXT_RE) || [''])[0];
  const ohneEndung = endung ? core.slice(0, core.length - endung.length) : core;
  if (!ohneEndung) return null;
  const neu = resolveWikiNewName(ohneEndung, ctx, core, nurDokument);
  if (neu !== null) return neu + endung;
  // 4T-003049 (Epic 3E-000463): Ein Ziel mit anderer Endung, etwa
  // `![[bild.png]]` oder `cover: "[[bild.png]]"`, sucht die Anwendung über den
  // vollen Dateinamen samt Endung; der Nachzug folgt derselben Regel.
  return endung ? null : neuerNameMitEndung(core, ctx);
}

// 4T-003049 (Epic 3E-000463): Bild-Einbettung `![…](ziel.endung)` mit
// beliebiger Endung, Gruppen wie bei `createMdLinkRegex` (1 und 2 in der
// Klammer-Form, 3 und 4 sonst). Der Ausdruck der Links trifft nur
// Markdown-Endungen; ohne diesen zog `![](bild.png)` nirgends nach.
function createBildLinkRegex() {
  return /!\[[^\]\n]*\]\((?:<([^<>\n]+?\.[a-z0-9]+)(?:#([^<>\n]*))?>|([^)\s#?]+\.[a-z0-9]+)(?:#([^)\s]+))?)\)/gi;
}

// Markdown-Links und Bild-Einbettungen einer Zeile.
function collectAlleMdRewrites(line, masked, ctx) {
  return collectMdRewrites(line, masked, ctx).concat(collectMdRewrites(line, masked, ctx, true));
}

// Sammelt die Wiki-Link-Ersetzungen einer Zeile. `masked` ist die inline-code-
// maskierte Zeile (laengengleich zu `line`), auf der gematcht wird; ersetzt wird
// an denselben Offsets im Original `line`.
function collectWikiRewrites(line, masked, ctx) {
  const out = [];
  const re = createWikiLinkRegex();
  let m;
  while ((m = re.exec(masked)) !== null) {
    const rawTarget = m[1];
    // 4T-001451 (Epic 3E-000190): Ein Verknuepfungs-Link zeigt in einen anderen
    // Bereich; die Nachfuehrung traegt dorthin nachweislich nicht (Erhebung 4
    // der Konzept-Stufe, Suchraum in link-update.js). Ihn hier anzufassen hiesse,
    // einen fremden Bereich blind umzuschreiben — die Nachfuehrung ueber Grenzen
    // ist mit E5 ausdruecklich nicht im Umfang, das Netz bleibt der Linter.
    if (isAreaLinkTarget(rawTarget)) continue;
    // Anker abtrennen (erstes '#' im Ziel-Teil).
    const anchorIdx = rawTarget.indexOf('#');
    const namePortion = anchorIdx >= 0 ? rawTarget.slice(0, anchorIdx) : rawTarget;
    // namePortion in fuehrenden Whitespace / Kern / (Tabellen-Backslash + Ws)
    // zerlegen. Der Backlinks-Parser bereinigt den Namen ebenso (trim +
    // trailing '\'); die Zerlegung haelt zusaetzlich die Offsets fest.
    const nm = namePortion.match(/^(\s*)([\s\S]*?)(\\?)(\s*)$/);
    const leadWs = nm[1];
    const core = nm[2];
    if (!core) continue; // reiner Anker [[#x]] oder leer
    const newName = neuerWikiName(core, ctx);
    if (newName === null) continue;
    const isEmbed = m.index > 0 && line.charAt(m.index - 1) === '!';
    const spanStart = m.index + 2 + leadWs.length; // nach '[[' plus fuehrender Ws
    const fullStart = isEmbed ? m.index - 1 : m.index;
    const fullEnd = m.index + m[0].length;
    out.push({
      spanStart,
      spanLen: core.length,
      replacement: newName,
      typ: isEmbed ? 'wiki-embed' : 'wiki',
      fullText: line.slice(fullStart, fullEnd),
      fullStart,
    });
  }
  return out;
}

// --- Markdown-Link-Rewrite --------------------------------------------------

// Sammelt die relativen Markdown-Link-Ersetzungen einer Zeile. Ersetzt nur den
// Dateinamen (letztes Pfad-Segment); Verzeichnis-Praefix, Endung, Anker und
// Kodierungsform bleiben, weil eine Umbenennung nur den Basename aendert.
function collectMdRewrites(line, masked, ctx, bilder = false) {
  const out = [];
  const re = bilder ? createBildLinkRegex() : createMdLinkRegex();
  let m;
  while ((m = re.exec(masked)) !== null) {
    const { target: linkTarget, anchor, angle } = mdLinkTargetFromMatch(m);
    if (/^[a-z]+:\/\//i.test(linkTarget) || linkTarget.startsWith('//')) continue;
    // Markdown-Ziele einer Bild-Einbettung trifft schon der Ausdruck der Links.
    if (bilder && MD_EXT_RE.test(linkTarget)) continue;
    // 4T-003143: Ein Ziel, das über die Wurzel steigt, hat keinen Ort.
    const resolvedAbs = loeseRelativ(ctx.contextDir, safeDecode(linkTarget));
    const r = resolvedAbs === null ? null : ctx.renameByOldAbs.get(normalizeNameKey(resolvedAbs));
    if (!r) continue;
    // Start des Ziel-Pfades im Match: nach dem Text-Ende '](' bzw. '](<'.
    const targetPos = m.index + m[0].indexOf('](') + 2 + (angle ? 1 : 0);
    // 4T-003143: Der Dateiname beginnt auch hinter einem Rückstrich, roh oder
    // kodiert; bis dahin ersetzte ein Ziel `sub\Alt.md` sich ganz.
    const baseOffsetInTarget = dateinamenStart(linkTarget);
    const encodedOldBasename = linkTarget.slice(baseOffsetInTarget);
    const newBasenameRaw = posixBasename(r.newAbs);
    const fullText = line.slice(m.index, m.index + m[0].length);
    // 4T-000847 (Epic 3E-000147): Wechselt die Ziel-Datei das Verzeichnis (das
    // physische Verschieben einer Kapitel-Datei), genügt das Ersetzen des
    // Basenames nicht: der Verzeichnis-Anteil des relativen Ziels zeigte
    // danach ins Leere. Dann wird das GANZE Ziel durch den neuen relativen
    // Pfad von der verweisenden Datei zur neuen Lage ersetzt — die
    // verweisende Datei ist `contextPath` in ihrer NEUEN Lage, sodass eine
    // gemeinsame Bewegung beider Seiten richtig herauskommt.
    //
    // Ausgenommen bleiben wurzel-verankerte Ziele ('/…'): sie sind keine
    // relative Angabe, und aus einer absoluten Form eine relative zu machen
    // wäre eine Umdeutung statt einer Nachführung.
    const moved =
      !linkTarget.startsWith('/') && movedToOtherDir(r)
        ? posixRelative(ctx.contextDir, r.newAbs)
        : null;
    if (moved !== null) {
      // Kodierungs- und Klammer-Form des Originals beibehalten, dieselben
      // Regeln wie unten — nur über das ganze Ziel statt über den Basename.
      const wasEncodedTarget = linkTarget !== safeDecode(linkTarget);
      if (angle) {
        // <…>-Form: Leerzeichen sind nativ erlaubt, Klammern und Anker
        // bleiben stehen.
        out.push({
          spanStart: targetPos,
          spanLen: linkTarget.length,
          replacement: moved,
          typ: 'md',
          fullText,
          fullStart: m.index,
        });
      } else if (!wasEncodedTarget && /\s/.test(moved)) {
        // Bringt die neue Lage ein Leerzeichen in ein bisher klammerloses,
        // unkodiertes Ziel (Ordnername mit Leerzeichen), wandert die ganze
        // Destination in spitze Klammern und der Anker mit (Regel 4T-000476).
        out.push({
          spanStart: targetPos,
          spanLen: linkTarget.length + (anchor ? anchor.length + 1 : 0),
          replacement: `<${moved}${anchor ? '#' + anchor : ''}>`,
          typ: 'md',
          fullText,
          fullStart: m.index,
        });
      } else {
        out.push({
          spanStart: targetPos,
          spanLen: linkTarget.length,
          replacement: wasEncodedTarget ? encodeURI(moved) : moved,
          typ: 'md',
          fullText,
          fullStart: m.index,
        });
      }
      continue;
    }
    // 4T-000476 (Epic 3E-000088): <…>-Form — Leerzeichen sind nativ erlaubt,
    // Basename roh ersetzen, Klammern und Anker bleiben stehen.
    if (angle) {
      out.push({
        spanStart: targetPos + baseOffsetInTarget,
        spanLen: encodedOldBasename.length,
        replacement: newBasenameRaw,
        typ: 'md',
        fullText,
        fullStart: m.index,
      });
      continue;
    }
    const wasEncoded = encodedOldBasename !== safeDecode(encodedOldBasename);
    // 4T-000476 (PO-Entscheidung): führt die Umbenennung Leerzeichen in ein
    // bisher klammerloses, unkodiertes Ziel ein, wird die gesamte Destination
    // auf die <…>-Form umgestellt (ein unkodiertes Leerzeichen wäre kein
    // gültiges CommonMark-Ziel); ein Anker wandert mit in die Klammern.
    // Bereits %-kodierte Ziele behalten ihre Kodierungsform (Zweig unten).
    if (!wasEncoded && /\s/.test(newBasenameRaw)) {
      const prefix = linkTarget.slice(0, baseOffsetInTarget);
      out.push({
        spanStart: targetPos,
        spanLen: linkTarget.length + (anchor ? anchor.length + 1 : 0),
        replacement: `<${prefix}${newBasenameRaw}${anchor ? '#' + anchor : ''}>`,
        typ: 'md',
        fullText,
        fullStart: m.index,
      });
      continue;
    }
    // Kodierungsform des Originals beibehalten: %-kodierte Ziele werden auch
    // bei neuen Leerzeichen weiter kodiert geschrieben. Umlaute u. ä. bleiben
    // bei unkodierten Zielen unkodiert.
    const newBasename = wasEncoded ? encodeURI(newBasenameRaw) : newBasenameRaw;
    out.push({
      spanStart: targetPos + baseOffsetInTarget,
      spanLen: encodedOldBasename.length,
      replacement: newBasename,
      typ: 'md',
      fullText,
      fullStart: m.index,
    });
  }
  return out;
}

// --- Verweis-Karten der Canvas (4T-001749, Epic 3E-000289) ------------------
//
// **Warum der Nachzug bis in die Fence reicht.** Das Modul ueberspringt Fences
// ausdruecklich, und dabei bleibt es — mit genau einer Ausnahme: Die Angaben
// `doc=` und `bild=` einer Karte in einer Fence `perspective-canvas` sind
// Verweise wie jeder andere. Ohne diesen Teil braeche jede Verweis-Karte beim
// Umbenennen still, waehrend jeder Wiki-Link im Fliesstext nachzieht — eine
// Ungleichbehandlung, die kein Anwender versteht (Entscheidung F5 des Product
// Owners vom 2026-09-12).
//
// **Angefasst wird genau die eine Angabe.** Ersetzt wird die Spanne des Wertes,
// nicht die Zeile und erst recht nicht die Flaeche; die uebrige Fence bleibt
// Byte fuer Byte stehen. Und die Schreibform bleibt erhalten: Ein Wert in
// Anfuehrungszeichen wird wieder in Anfuehrungszeichen geschrieben, ein
// unquotierter bleibt unquotiert, solange er das darf. Der Nachzug ist eine
// Berichtigung und kein Umbau — die kanonische Form gehoert dem Canvas-Kern,
// der sie beim Schreiben geaenderter Elemente setzt (G2).
//
// **Beide Angaben ziehen nach, unabhaengig davon, welche gewinnt.** Stehen
// `doc=` und `bild=` an derselben Karte, ist das im Kern ein Befund und `doc=`
// gewinnt; fuer den Nachzug spielt das keine Rolle: Er richtet Pfade, er
// entscheidet keine Bedeutung, und ein stehengelassener falscher Pfad waere
// genau das Problem, das er beseitigen soll.

// Neuer Wert eines Ziels, das als PFAD dasteht: dokument-relativ aufgeloest und
// gegen die absoluten Pfade der Umbenennungen gehalten — dieselbe Regel, nach
// der ein relativer Markdown-Link nachzieht. Der Pfad-Weg setzt eine Endung
// voraus; ohne sie ist der Wert ein Name und gehoert in den Namens-Weg.
function neuerPfadWert(kern, ctx) {
  if (!/\.[A-Za-z0-9]{1,8}$/.test(kern)) return null;
  const abs = loeseRelativ(ctx.contextDir, safeDecode(kern));
  const r = abs === null ? null : ctx.renameByOldAbs.get(normalizeNameKey(abs));
  if (!r) return null;
  // Wechselt die Ziel-Datei das Verzeichnis, genuegt das Ersetzen des
  // Basenames nicht — der Verzeichnis-Anteil zeigte danach ins Leere (dieselbe
  // Ueberlegung wie bei den Markdown-Links, 4T-000847). Ein wurzel-verankertes
  // Ziel bleibt ausgenommen: aus einer absoluten Form eine relative zu machen
  // waere eine Umdeutung statt einer Nachfuehrung.
  if (!kern.startsWith('/') && movedToOtherDir(r)) {
    const bewegt = posixRelative(ctx.contextDir, r.newAbs);
    if (bewegt !== null) return bewegt;
  }
  return kern.slice(0, dateinamenStart(kern)) + posixBasename(r.newAbs);
}

// Neuer Wert der Angabe `doc=`. Zuerst der Pfad-Weg (ein Wert mit Endung, der
// dokument-relativ auf eine umbenannte Datei zeigt), danach der Namens-Weg wie
// bei einem Wiki-Ziel — Name, Unterseiten-Schreibweise und relative
// Unterseiten-Form eingeschlossen. Eine Markdown-Endung wird fuer die Suche
// abgeschnitten und danach wieder angehaengt, weil die Umbenennungen ihre
// Basenames ohne Endung fuehren.
function neuerDocWert(wert, ctx) {
  const roh = String(wert);
  const hash = roh.indexOf('#');
  const kern = hash >= 0 ? roh.slice(0, hash) : roh;
  const anker = hash >= 0 ? roh.slice(hash) : '';
  if (!kern || isAreaLinkTarget(kern)) return null;
  const ueberPfad = neuerPfadWert(kern, ctx);
  if (ueberPfad !== null) return ueberPfad + anker;
  // Namens-Weg mit der Endungs-Regel des Fliesstexts (neuerWikiName).
  const neu = neuerWikiName(kern, ctx, true);
  if (neu === null) return null;
  return neu + anker;
}

// Neuer Wert der Angabe `bild=`. Zuerst derselbe Pfad-Weg; danach der
// Namens-Weg ueber den vollen Dateinamen MIT Endung, weil eine Bild-Angabe auch
// als blosser Name aus dem Bereich stehen darf (Namens-Suche wie bei
// `![[bild.png]]`).
//
// **Stand des Bestands, nachgesehen am 2026-09-12:** Fuer Bilder gibt es heute
// ueberhaupt keinen Nachzug-Weg — die Ziel-Regex der Markdown-Links trifft nur
// Markdown-Endungen, ein `![](bild.png)` zieht also nirgends nach, und der
// Umbenennen-Dialog arbeitet auf Markdown-Dokumenten. Die Regel hier haengt
// deshalb nicht an einem bestehenden Weg, sondern am Rename-Kern selbst: Sie
// greift in dem Augenblick, in dem er ein Bild als Ziel bekommt.
function neuerBildWert(wert, ctx) {
  const kern = String(wert);
  if (!kern) return null;
  const ueberPfad = neuerPfadWert(kern, ctx);
  if (ueberPfad !== null) return ueberPfad;
  return neuerNameMitEndung(kern, ctx);
}

// Sammelt die Ersetzungen einer Karten-Marker-Zeile. Anders als bei Wiki- und
// Markdown-Links wird hier NICHT auf der maskierten Zeile gearbeitet: Der
// Inhalt einer Fence ist woertlich, ein Backtick darin ist kein Inline-Code.
function collectKartenRewrites(line, ctx) {
  const out = [];
  for (const angabe of scanneKartenVerweise(line)) {
    const neu =
      angabe.name === 'doc' ? neuerDocWert(angabe.wert, ctx) : neuerBildWert(angabe.wert, ctx);
    if (neu === null || neu === angabe.wert) continue;
    out.push({
      spanStart: angabe.rohStart,
      spanLen: angabe.rohLen,
      replacement: packeKartenVerweisWert(neu, { quotiert: angabe.quotiert }),
      typ: angabe.name === 'doc' ? 'canvas-doc' : 'canvas-bild',
      fullText: line.slice(angabe.nameStart, angabe.rohStart + angabe.rohLen),
      fullStart: angabe.nameStart,
    });
  }
  return out;
}

// --- Angabe `table:` des Diagramm-Blocks (4T-002023, Epic 3E-000192) --------
//
// **Die zweite Ausnahme, aus demselben Grund wie die erste.** Die Angabe
// `table: [[Datei#^name]]` eines Diagramm-Blocks nennt eine Tabelle in einem
// anderen Dokument und verhaelt sich nach der Festlegung zum Bezug in jeder
// Hinsicht wie eine Einbettung desselben Ziels; die Einbettung im Fliesstext
// zieht beim Umbenennen nach, also zieht die Angabe ebenso nach.
//
// **Angefasst wird genau die Datei-Spanne**, und nur in der wirksamen, der
// ersten Angabe der Fence (die Aufrufer-Schleife haelt das fest). Schluessel,
// Leerraum, `#^name]]` und die uebrige Fence bleiben Byte fuer Byte. Welcher
// Wert nachzieht, entscheidet dieselbe Regel wie bei `doc=` einer Karte
// (`neuerDocWert`): Pfad-Weg, Namens-Weg samt Unterseiten, Endung
// zurueckgebaut, und ein Ziel `@kuerzel:` bleibt stehen.
function collectTabellenRewrites(line, angabe, ctx) {
  if (!angabe || angabe.form !== 'other') return [];
  const neu = neuerDocWert(angabe.datei, ctx);
  if (neu === null || neu === angabe.datei) return [];
  const fullStart = line.length - line.trimStart().length;
  return [
    {
      spanStart: angabe.dateiStart,
      spanLen: angabe.dateiLen,
      replacement: neu,
      typ: 'chart-table',
      fullText: line.trim(),
      fullStart,
    },
  ];
}

// --- Angabe `abfrage=` einer Dashboard-Kachel (4T-002517, Epic 3E-000402) ---
//
// **Die vierte Stelle in einer Fence, aus demselben Grund wie die erste:** Die
// Angabe nennt eine Abfrage-Datei mit denselben Formen wie `doc=` einer
// Canvas-Karte (Dokumentname oder Pfad relativ zum eigenen Dokument) und zieht
// deshalb ueber denselben Weg `neuerDocWert` nach. Ersetzt wird genau die
// Spanne des Werts, in der Schreibform des Bestands; der uebrige Block bleibt
// Byte fuer Byte. Die Vorschau nennt die ganze Kachel-Zeile, damit die Kachel an
// ihrem Titel erkennbar ist (Entscheidung der Sitzung vom 2026-11-03).
function collectDashboardRewrites(line, fund, ctx) {
  if (!fund || fund.rohStart < 0) return [];
  const neu = neuerDocWert(fund.wert, ctx);
  if (neu === null || neu === fund.wert) return [];
  return [
    {
      spanStart: fund.rohStart,
      spanLen: fund.rohLen,
      replacement: packeKartenVerweisWert(neu, { quotiert: fund.quotiert }),
      typ: 'dashboard-abfrage',
      fullText: line,
      fullStart: 0,
    },
  ];
}

// --- Oeffentliche API -------------------------------------------------------

// computeLinkRewrites(content, { renames, contextPath })
//   renames:     Array<{ oldBase, newBase, oldAbs, newAbs }> — logische
//                U+2215-Basenames (ohne Endung) plus absolute Pfade; bei einer
//                Kaskade alle Rename-Paare des Baums.
//   contextPath: absoluter Pfad der bearbeiteten Datei (nach der Umbenennung,
//                falls sie selbst Teil der Kaskade war); '/'-normalisiert.
//   kopfPfad (4T-003272, wahlfrei): Pfad der Kopf-Datei, wenn die bearbeitete
//                Datei ein hinterer Teil eines geteilten Dokuments ist, auf
//                demselben Stand wie contextPath. Relative Unterseiten-Formen
//                beziehen sich dann auf das Dokument. Ob die Datei wirklich
//                dazugehört, weiß nur der Hauptprozess; der Kern schließt es
//                nicht aus dem Namen.
//   bereichsWurzel, gleichnamige (4T-003143, beide wahlfrei): Wurzel des
//                Bereichs und die absoluten Pfade der Dateien, die außer den
//                umbenannten deren alten Dateinamen tragen. Der Weg der
//                Bild-Angaben liest sie (link-rewrite-pfad.js); ohne sie ist
//                die Grenze der Ordner des Dokuments und die Menge leer.
//                4T-003568: Die Dokumente darunter sagen dem Namens-Weg, dass
//                ein umbenanntes Dokument seinen alten Namen mit einem anderen
//                teilt; dann zieht ein Verweis über den Namen nur mit der
//                Auskunft `oeffnet` nach.
//   oeffnet, fragen (4T-003231, beide wahlfrei): `oeffnet` ist die Auskunft
//                des Hauptprozesses, welche Datei ein Wiki-Name ohne Endung
//                vor der Bewegung öffnete, je Eintrag `[Dokument,
//                geschriebener Name, geöffnete Datei]`; ohne sie zieht ein
//                solcher Name nur für Dokumente nach, deren Name im Suchraum
//                einmal vorkommt. In die Liste `fragen`
//                legt der Kern die Namen, die eine Auskunft brauchen
//                (`nachNamenGemeint` in link-rewrite-pfad.js).
// Rueckgabe: { changed, newContent, hits: [{ zeile, alt, neu, typ }],
// ausgelassen: [{ zeile, verweis, grund }] }. `ausgelassen` nennt die gemeinten
// Verweise im Kopf-Block, die stehen blieben (4T-003243, Gruende in
// link-rewrite-kopf.js).
function computeLinkRewrites(content, options) {
  const opts = options || {};
  const renames = Array.isArray(opts.renames) ? opts.renames : [];
  const contextPath = opts.contextPath || '';
  if (typeof content !== 'string' || !content || renames.length === 0) {
    return { changed: false, newContent: content, hits: [], ausgelassen: [] };
  }

  // BOM abtrennen und am Ende wieder voranstellen: haelt die Offsets stabil und
  // laesst die Byte-Order-Mark unberuehrt (der Backlinks-Parser strippt sie
  // ebenfalls vor der Verarbeitung).
  // BOM (falls vorhanden) unveraendert uebernehmen, ohne ein unsichtbares
  // BOM-Literal in den Quelltext zu setzen (Lint-Befund M-04): charAt(0) liefert
  // das BOM selbst, wenn charCodeAt es als 0xFEFF erkennt.
  const hasBom = content.charCodeAt(0) === 0xfeff;
  const bom = hasBom ? content.charAt(0) : '';
  const body = hasBom ? content.slice(1) : content;

  // Alter Kontext-Basename: die Kontext-Datei kann selbst Teil der Kaskade
  // gewesen sein (dann ihr oldBase), sonst unveraendert.
  const ctxRename = renames.find(
    (r) => normalizeNameKey(toPosix(r.newAbs)) === normalizeNameKey(toPosix(contextPath)),
  );
  // 4T-003272: Bezug der relativen Unterseiten-Formen ist das Dokument, bei
  // einem hinteren Teil also die Kopf-Datei. In der Vorschau liegt sie noch
  // unter ihrem alten Pfad; ihr neuer Name steht dann in der Umbenennung, sonst
  // zählte die Vorschau einen Verweis, den das Umbenennen stehen lässt.
  const bezugsPfad = opts.kopfPfad || contextPath;
  const bezugUnter = (feld) =>
    renames.find(
      (r) => normalizeNameKey(toPosix(r[feld])) === normalizeNameKey(toPosix(bezugsPfad)),
    );
  const bezugRename = (opts.kopfPfad ? bezugUnter('newAbs') : ctxRename) || bezugUnter('oldAbs');
  const bezugsName = posixBasename(bezugsPfad).replace(MD_EXT_RE, '');
  const ctx = {
    renameByOldBase: new Map(),
    renameByOldAbs: new Map(),
    oldContextBase: bezugRename ? bezugRename.oldBase : bezugsName,
    newContextBase: bezugRename ? bezugRename.newBase : bezugsName,
    contextDir: posixDirname(contextPath),
    // 4T-001749 (Epic 3E-000289): Der Namens-Weg der Bild-Angabe vergleicht
    // ueber den vollen Dateinamen MIT Endung; dafuer braucht er die
    // Umbenennungen selbst und nicht nur die beiden Abbildungen darueber.
    renamesAlle: renames,
    // 4T-003143: Auskunft des Hauptprozesses für den Weg der Bild-Angaben.
    bereichsWurzel: typeof opts.bereichsWurzel === 'string' ? opts.bereichsWurzel : '',
    gleichnamige: new Set(
      (Array.isArray(opts.gleichnamige) ? opts.gleichnamige : []).map((g) =>
        normalizeNameKey(toPosix(g)),
      ),
    ),
    // 4T-003568: die Dokument-Namen darunter. Trägt ein umbenanntes Dokument
    // einen davon, entscheidet die Auskunft des Öffnens statt des Namens.
    mehrfach: mehrfachAus(opts.gleichnamige),
    // 4T-003231: Auskunft des Öffnens für dieses Dokument, unter seinem Pfad
    // vor der Bewegung, und der Sammler der offenen Fragen.
    oeffnet: oeffnetFuer(opts.oeffnet, ctxRename ? ctxRename.oldAbs : contextPath),
    fragen: Array.isArray(opts.fragen) ? opts.fragen : null,
  };
  for (const r of renames) {
    // 4T-003231: Heißen ein Dokument und eine andere Datei gleich, gehört der
    // Name dem Dokument, in welcher Reihenfolge die Paare auch kommen.
    const da = ctx.renameByOldBase.get(normalizeNameKey(r.oldBase));
    if (!(da && istDokument(da) && !istDokument(r))) {
      ctx.renameByOldBase.set(normalizeNameKey(r.oldBase), r);
    }
    ctx.renameByOldAbs.set(normalizeNameKey(toPosix(r.oldAbs)), r);
  }

  const lines = splitLinesWithOffsets(body);
  const zeilenTexte = lines.map((l) => l.text);
  const fmStart = frontmatterBodyStart(zeilenTexte);
  // 4T-002503 (Epic 3E-000403): die Ersetzungen im Kopf-Block je Zeile, seit
  // 4T-003243 samt den Verweisen, die dort stehen bleiben.
  const kopf = kopfNachzug(zeilenTexte, fmStart, (zeile, maskiert) =>
    collectWikiRewrites(zeile, maskiert, ctx),
  );
  // 4T-002517 (Epic 3E-000402): die Kacheln mit Abfrage-Datei, je Marker-Zeile.
  const dashboardFunde = new Map(
    dashboardVerweisFunde(zeilenTexte, fmStart).map((f) => [f.zeilenIndex, f]),
  );
  const reps = [];
  const hits = [];
  // Uebernimmt die Ersetzungen einer Zeile in `reps` und `hits` — geteilt
  // zwischen Kopf-Block und Koerper (4T-002503), die Form ist unveraendert.
  const uebernimm = (found, lineStart, lineNum) => {
    for (const f of found) {
      reps.push({
        start: lineStart + f.spanStart,
        end: lineStart + f.spanStart + f.spanLen,
        replacement: f.replacement,
      });
      const coreInFull = f.spanStart - f.fullStart;
      const neu =
        f.fullText.slice(0, coreInFull) + f.replacement + f.fullText.slice(coreInFull + f.spanLen);
      hits.push({ zeile: lineNum, alt: f.fullText, neu, typ: f.typ });
    }
  };

  // 4T-001912 (Epic 3E-000360): die Öffnung des offenen Code-Blocks (Zeichen und
  // Länge, aus fence-level.js), sonst null.
  let offen = null;
  // 4T-001749 (Epic 3E-000289): Steht die offene Fence unter der Canvas-Marke?
  let inCanvasFence = false;
  // 4T-002013 (Epic 3E-000332): Zeilen-Zustand der offenen Datentabelle, sonst
  // null.
  let zellZustand = null;
  // 4T-002023 (Epic 3E-000192): Steht die offene Fence unter der Diagramm-Marke,
  // und ist ihre wirksame Angabe `table:` schon vorbei?
  let inChartFence = false;
  let tabelleGesehen = false;
  for (let i = 0; i < lines.length; i++) {
    const { text: line, start: lineStart } = lines[i];
    const lineNum = i + 1;
    if (i < fmStart) {
      // Frontmatter ausklammern — 4T-002503 (Epic 3E-000403): ausser den
      // Wiki-Verweisen in Werten der obersten Ebene (kopfNachzug). Bis dahin
      // stand hier ein bedingungsloses `continue`.
      uebernimm(kopf.jeZeile.get(i) || [], lineStart, lineNum);
      continue;
    }

    // Fenced-Code-Tracking (gleiche Maschine wie der Backlinks-Parser).
    // 4T-001912 (Epic 3E-000360): nach der Zaun-Regel aus fence-level.js — ein
    // Block endet allein an einer Zeile desselben Zeichens, mindestens so lang
    // wie die öffnende, ohne Sprach-Angabe. Bis dahin endete er an jeder
    // Zaun-Zeile desselben Zeichens, und Verweise im Rest eines äußeren Blocks
    // mit längerem Zaun wurden umgeschrieben. Eine Zaun-Zeile im Block, die ihn
    // nicht schließt, bleibt wie bisher übersprungen.
    const zaun = zaunOeffnung(line);
    if (offen && zaun) {
      if (schliesstZaun(line, offen)) {
        offen = null;
        inCanvasFence = false;
        zellZustand = null;
        inChartFence = false;
      }
      continue;
    }
    if (!offen && zaun) {
      offen = zaun;
      // 4T-001749: Die Info-Zeichenfolge entscheidet, ob die Fence eine
      // Flaeche ist; gelesen wird sie mit derselben Regel wie im Index, seit
      // 4T-001912 als Sprache aus der Öffnung.
      inCanvasFence = istCanvasFenceInfo(zaun.sprache);
      zellZustand = istDatentabellenFenceInfo(zaun.sprache) ? neuerZellZustand() : null;
      inChartFence = istDiagrammFenceInfo(zaun.sprache);
      tabelleGesehen = false;
      continue;
    }

    let found;
    if (offen) {
      // 4T-001749: Die Nachführung greift in eine Fence nur an drei benannten
      // Stellen hinein. Die erste sind die Verweis-Angaben einer
      // Karten-Marker-Zeile; alles Übrige einer Canvas-Fence bleibt unberührt.
      //
      // 4T-002023 (Epic 3E-000192): Die zweite ist die erste Angabe `table:`
      // eines Diagramm-Blocks (Begründung an collectTabellenRewrites).
      //
      // 4T-002013 (Epic 3E-000332): Die dritte sind die Text-Zellen einer
      // Datentabelle. Dort ziehen Wiki-Verweise und Markdown-Links nach wie im
      // Fließtext (Entscheidung F1 b des Product Owners vom 2026-09-28);
      // Alias und das Tabellen-Escape `\|` bleiben dabei stehen, weil nur der
      // Namens-Kern ersetzt wird. Gematcht wird auf der Zeile, die außerhalb
      // der Text-Zellen maskiert ist und danach wie im Fließtext ihren
      // Inline-Code verliert; ersetzt wird im Original an denselben Offsets.
      // Die übrige Zeile, Kopfzeilen und Zellen anderer Typen bleiben Byte für
      // Byte stehen.
      if (inCanvasFence) {
        found = collectKartenRewrites(line, ctx);
      } else if (inChartFence && !tabelleGesehen) {
        const angabe = scanneTabellenAngabe(line);
        if (!angabe) continue;
        tabelleGesehen = true;
        found = collectTabellenRewrites(line, angabe, ctx);
      } else if (zellZustand) {
        const zellZeile = zellScanZeile(zellZustand, line);
        if (zellZeile === null) continue;
        const masked = maskInlineCode(zellZeile);
        found = collectWikiRewrites(line, masked, ctx).concat(
          collectAlleMdRewrites(line, masked, ctx),
        );
      } else if (dashboardFunde.has(i)) {
        // 4T-002517: die Angabe `abfrage=` einer Dashboard-Kachel.
        found = collectDashboardRewrites(line, dashboardFunde.get(i), ctx);
      } else {
        continue;
      }
    } else {
      const masked = maskInlineCode(line);
      found = collectWikiRewrites(line, masked, ctx).concat(
        collectAlleMdRewrites(line, masked, ctx),
      );
    }
    uebernimm(found, lineStart, lineNum);
  }

  if (reps.length === 0) {
    return { changed: false, newContent: content, hits: [], ausgelassen: kopf.ausgelassen };
  }
  reps.sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  for (const rep of reps) {
    out += body.slice(pos, rep.start) + rep.replacement;
    pos = rep.end;
  }
  out += body.slice(pos);
  return { changed: true, newContent: bom + out, hits, ausgelassen: kopf.ausgelassen };
}

module.exports = { computeLinkRewrites };
