// 4T-002348 (Epic 3E-000184): Die Kaskade des Umbenennens als aufrufbare
// Funktion — Unterseiten und Teile eines geteilten Dokuments ziehen mit, alle
// Ziele werden vor der ersten Bewegung geprüft, danach ziehen Zuordnungs-Zeilen
// und Verweise nach.
//
// **Warum ausgezogen.** Bis hierher stand die Kaskade im Rumpf des Kanals
// `file:rename` (src/main/ipc/rename.js). Der Workflow-Befehl `rename` und
// `move` brauchen dieselben Unterseiten, Teile und Verweise; eine zweite
// Fassung im Workflow-Modul liefe bei der nächsten Änderung auseinander. Der
// Kanal ruft seither diese Funktionen, sein Verhalten ist unverändert.
//
// **Verschieben** ist dieselbe Kaskade mit einem anderen Ziel-Ordner: Ein Paar
// behält seinen Ort relativ zur bewegten Datei, weil die Unterseiten-Suche den
// Ordner der Datei samt zwei Unterordner-Ebenen umfasst.
//
// Eigener Zustand: keiner. Die physische Bewegung je Datei bleibt
// `renameSingleFile` in documents/link-update.js.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
// 4T-001292 (Epic 3E-000224): Die Teile eines geteilten Dokuments ziehen beim
// Umbenennen mit, und ihre Zuordnungs-Zeile wird nachgezogen.
const {
  scanOwnParts,
  teileNachNamen,
  rewritePartBase,
  zuordnungsZeile,
} = require('./document-parts-io');
const { KEIN_UTF8, istBearbeitbar } = require('./text-bytes');
const { teileMitAuslassung } = require('./teil-zugehoerigkeit');
const { baseBasenameOf, isPartBasename, readPartLine } = require('../../shared/document-parts');
const { pathCompareKey } = require('../../shared/platform.js');
// 4T-001789 (Epic 3E-000255): Die Fehlschlag-Kennungen des Mitziehens werden
// durchgereicht statt mit 'partial' ueberschrieben.
const { BEGLEIT_CODES } = require('./companion-files');
const selbstSchreib = require('./self-write');
const { isSamePath } = require('../area/area-path');

// 4T-000947: dieselbe Instanz wie in der Verdrahtung (Modul-Singleton ueber den
// Require-Cache).
const markSelfWriting = selbstSchreib.merke;

// 4T-003141 (Story 4S-001102, AK14): Ein Schritt, der Ziel-Ordner anlegt und
// danach scheitert, entfernt die leer gebliebenen wieder, aber nur die, die er
// selbst angelegt hat. `fs.mkdir` mit `recursive` liefert den ersten neu
// angelegten Pfad oder `undefined`; alle Ordner zwischen ihm und dem
// angefragten sind damit selbst angelegt. Unter Windows trägt der gelieferte
// Pfad den Namensraum-Vorsatz `\\?\` (gemessen mit Node 22.18 am 2026-12-11);
// er wird vor dem Vergleich abgelegt.
function ohneNamensraum(p) {
  if (p.startsWith('\\\\?\\UNC\\')) return `\\\\${p.slice(8)}`;
  if (p.startsWith('\\\\?\\')) return p.slice(4);
  return p;
}

/**
 * Legt einen Ordner samt fehlender Vorfahren an und merkt die neu angelegten.
 *
 * @param {string} abs anzulegender Ordner.
 * @param {string[]} angelegt Liste, an die die neu angelegten Ordner gehen.
 * @returns {Promise<void>}
 */
async function ordnerAnlegenGemerkt(abs, angelegt) {
  const erster = await fs.mkdir(abs, { recursive: true });
  if (typeof erster !== 'string') return;
  const grenze = ohneNamensraum(erster);
  const kette = [];
  let p = path.resolve(abs);
  for (;;) {
    kette.push(p);
    if (isSamePath(p, grenze)) break;
    const oben = path.dirname(p);
    // Grenze nicht gefunden: nichts merken, damit nie ein fremder Ordner geht.
    if (oben === p) return;
    p = oben;
  }
  for (const k of kette) if (!angelegt.some((a) => isSamePath(a, k))) angelegt.push(k);
}

/**
 * Entfernt von den gemerkten Ordnern die leeren, von innen nach außen; ein
 * Ordner mit Inhalt bleibt stehen (nicht-rekursives `rmdir`).
 *
 * @param {string[]} angelegt aus `ordnerAnlegenGemerkt`.
 * @returns {Promise<void>}
 */
async function leereAngelegteEntfernen(angelegt) {
  // Ein Unter-Ordner ist stets länger als sein Eltern-Ordner.
  const reihe = [...angelegt].sort((a, b) => b.length - a.length);
  for (const dir of reihe) {
    try {
      await fs.rmdir(dir);
    } catch (err) {
      const code = err && err.code;
      if (!['ENOTEMPTY', 'EEXIST', 'EPERM', 'ENOENT'].includes(code)) {
        console.error('[verschieben] Angelegter Ordner nicht entfernt:', dir, err && err.message);
      }
    }
  }
}

/**
 * 4T-003216 (Entscheidung der Steuerung vom 2026-12-16, Option A): Liegt am
 * Ziel eines Paars schon eine Datei, die dem Namen nach ein Folgeteil des
 * einziehenden Dokuments wäre, ohne selbst mit der Kaskade zu kommen? Ein
 * solcher verwaister Teil geriete nach dem Einzug beim Öffnen in das Dokument
 * und würde beim Weiterschreiben überschrieben, auch wenn kein Ziel-Name
 * belegt ist (der Teil schließt hinter den eigenen an).
 *
 * @param {{from: string, to: string}[]} pairs Paare der Kaskade.
 * @param {(p: string) => boolean} isMarkdownPath Markdown-Endungs-Pruefung.
 * @returns {Promise<string|null>} Pfad des ersten solchen Teils oder `null`.
 */
async function verwaisterTeilAmZiel(pairs, isMarkdownPath) {
  // Was die Kaskade selbst bewegt, ist am Ziel nicht fremd: die Plätze, die sie
  // räumt (Umbenennen im selben Ordner), und die, die sie belegt.
  const eigene = new Set();
  for (const pair of pairs) {
    eigene.add(pathCompareKey(path.resolve(pair.from)));
    eigene.add(pathCompareKey(path.resolve(pair.to)));
  }
  for (const pair of pairs) {
    // Ein Folgeteil hat keine eigenen Teile; gefragt wird je Dokument.
    if (isPartBasename(path.parse(pair.to).name)) continue;
    // 4T-003230 (Zweitblick Runde 2): Teile gehören nur zu einem Markdown-Dokument;
    // ein Bild oder eine PDF-Datei mit dem Namen eines geteilten Dokuments zieht
    // neben dessen Teile ein, ohne sie zu berühren, wie in `cascadePairs`.
    if (!isMarkdownPath(pair.to)) continue;
    // Bleibt das Dokument an seinem Platz (nur Groß- und Kleinschreibung auf
    // einem Dateisystem, das sie nicht unterscheidet), lagen die Teile schon
    // vorher daneben; der Weg ändert an ihrer Lage nichts.
    if (pathCompareKey(path.resolve(pair.to)) === pathCompareKey(path.resolve(pair.from))) continue;
    for (const teil of await teileNachNamen(pair.to)) {
      if (!eigene.has(pathCompareKey(path.resolve(teil.pfad)))) return teil.pfad;
    }
  }
  return null;
}

/**
 * Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antworten 122 und
 * 123): Die Dateien, die dem Namen nach Teile eines bewegten Dokuments sind,
 * aber nicht mitziehen, weil sie nach ihrem Dateikopf nicht dazugehören. Die
 * Kaskade ließ sie am alten Ort und meldete Erfolg; dort standen sie als
 * scheinbare Teile ohne Dokument, und der Rückweg war durch sie versperrt
 * (`verwaisterTeilAmZiel`). Das gilt auch neben einem ungeteilten Dokument
 * (`kopfUngeteilt`): Auch dort bliebe die Datei allein zurück.
 *
 * @param {{from: string, to: string}[]} pairs Paare der Kaskade.
 * @param {(p: string) => boolean} isMarkdownPath Markdown-Endungs-Pruefung.
 * @returns {Promise<Array<{pfad: string, index: number, grund: string, zeile: string}>>}
 */
async function zurueckbleibendeTeile(pairs, isMarkdownPath) {
  const bewegte = new Set(pairs.map((pair) => pathCompareKey(path.resolve(pair.from))));
  const zurueck = [];
  for (const pair of pairs) {
    if (!isMarkdownPath(pair.from)) continue;
    // Nur Groß- und Kleinschreibung: Das Dokument bleibt an seinem Platz.
    if (pathCompareKey(path.resolve(pair.to)) === pathCompareKey(path.resolve(pair.from))) continue;
    const { ausgelassen } = await teileMitAuslassung(pair.from);
    const base = path.basename(pair.from, path.extname(pair.from));
    for (const teil of ausgelassen) {
      if (bewegte.has(pathCompareKey(path.resolve(teil.pfad)))) continue;
      zurueck.push({ ...teil, zeile: zuordnungsZeile(teil.index, base) });
    }
  }
  return zurueck;
}

/**
 * Baut die Kaskade des Umbenennens.
 *
 * @param {object} deps Abhaengigkeiten aus main.js (dieselben Namen wie in rename.js).
 * @param {object} deps.subpages Namens-Logik der Unterseiten.
 * @param {(p: string) => boolean} deps.isMarkdownPath Markdown-Endungs-Pruefung.
 * @param {Function} deps.renameSingleFile Physische Umbenennung samt Nachzug.
 * @param {Function} deps.sendBookStateForDirs Zustands-Meldung betroffener Buecher.
 * @param {Function} deps.renamesFromPairs Rename-Paare in die Form des Rewrite-Kerns.
 * @param {Function} deps.applyLinkUpdatesForRename Eingehende Links anpassen.
 * @param {Function} [deps.oeffnenAuskunft] Auskunft des Öffnens vor der Bewegung (4T-003231).
 * @param {(channel: string, ...args: any[]) => void} deps.broadcast Meldung an alle Fenster.
 * @returns {object} `scanSubpageDescendants`, `cascadePairs`, `runCascade`.
 */
function createRenameCascade(deps) {
  const {
    subpages,
    isMarkdownPath,
    renameSingleFile,
    sendBookStateForDirs,
    renamesFromPairs,
    applyLinkUpdatesForRename,
    oeffnenAuskunft,
    broadcast,
  } = deps;

  // 4T-000340: Nachfahren einer Seite im Suchraum finden — alle Markdown-
  // Dateien, deren Basename mit '<Name>∕' beginnt. Suchraum und Ignore-
  // Regeln wie der Backlinks-Index (Ordner der Datei plus zwei Unterordner-
  // Ebenen; node_modules und Punkt-Ordner bleiben draussen); Vergleich
  // NFC-normalisiert und case-insensitiv wie die Wiki-Aufloesung.
  async function scanSubpageDescendants(absolute) {
    const rootDir = path.dirname(absolute);
    const prefixKey = subpages
      .childPrefix(path.parse(absolute).name)
      .normalize('NFC')
      .toLowerCase();
    const out = [];
    const queue = [{ dir: rootDir, depth: 0 }];
    while (queue.length > 0) {
      const { dir, depth } = queue.shift();
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
          if (depth < 2) queue.push({ dir: full, depth: depth + 1 });
        } else if (entry.isFile() && isMarkdownPath(entry.name)) {
          const nameKey = path.parse(entry.name).name.normalize('NFC').toLowerCase();
          if (nameKey.startsWith(prefixKey)) out.push(full);
        }
      }
    }
    return out;
  }

  /**
   * Die Paare einer Kaskade: die Datei selbst, ihre Unterseiten (4T-000340:
   * Praefix-Ersetzung des geaenderten Namens-Anteils) und ihre eigenen Teile.
   *
   * @param {string} absolute bisheriger Pfad der Datei.
   * @param {string} newPath neuer Pfad der Datei.
   * @param {{subpages?: boolean}} [opts] `subpages: false` laesst die Unterseiten aus.
   * @returns {Promise<{from: string, to: string}[]>}
   */
  async function cascadePairs(absolute, newPath, opts = {}) {
    const oldBase = path.parse(absolute).name;
    const newBase = path.parse(newPath).name;
    const vonOrdner = path.dirname(absolute);
    const nachOrdner = path.dirname(newPath);
    // Ein Mitzieher behaelt seinen Ort relativ zur Datei; beim Umbenennen ist
    // das sein eigener Ordner, wie bisher.
    const ziel = (datei, rest) => {
      const p = path.parse(datei);
      return path.join(nachOrdner, path.relative(vonOrdner, p.dir), newBase + rest + p.ext);
    };
    const pairs = [{ from: absolute, to: newPath }];
    // 4T-003230: Unterseiten und Folgeteile gehören zu einem Dokument. Sie
    // werden über den Namen ohne Endung gefunden; ein Bild `plan.png` neben
    // `plan.md` zog deshalb die Unterseiten und Teile des Dokuments mit. Was
    // kein Dokument ist, bildet eine Kaskade aus sich allein. Die Bedingung
    // steht hier, weil Umbenennen, Verschieben und die Rechte-Prüfung der
    // Workflows ihre Paare alle von dieser Stelle holen.
    if (!isMarkdownPath(absolute)) return pairs;
    if (opts.subpages !== false) {
      for (const d of await scanSubpageDescendants(absolute)) {
        pairs.push({ from: d, to: ziel(d, path.parse(d).name.slice(oldBase.length)) });
      }
    }
    // 4T-001292 (Epic 3E-000224): Die eigenen Teile eines geteilten Dokuments
    // ziehen mit. Sie tragen ein anderes Trennzeichen als die Unterseiten und
    // fallen deshalb NICHT in die Nachkommen-Suche oben — ohne diesen Zusatz
    // bliebe 'Notizen•part-00002.md' liegen, waehrend seine Kopf-Datei
    // 'Merkzettel.md' hiesse, und beide fänden nie wieder zueinander.
    for (const teil of await scanOwnParts(absolute)) {
      pairs.push({ from: teil, to: ziel(teil, path.parse(teil).name.slice(oldBase.length)) });
    }
    return pairs;
  }

  // 4T-003456: Die Dateien eines geteilten Dokuments, deren Zuordnungs-Zeile
  // einen neuen Namen brauchte, die aber nicht in UTF-8 vorliegen. Trägt die
  // Zeile den neuen Namen schon, gibt es nichts zu schreiben.
  async function teileOhneUtf8(pairs) {
    const out = [];
    for (const { from, to } of pairs) {
      const grundname = (p) => baseBasenameOf(path.parse(p).name);
      if (!isMarkdownPath(from) || grundname(from) === grundname(to)) continue;
      const bytes = await fs.readFile(from).catch(() => null);
      if (!bytes || istBearbeitbar(bytes)) continue;
      const zeile = readPartLine(bytes.toString('utf8'));
      if (!zeile || zeile.base === grundname(to)) continue;
      out.push({ pfad: from, grund: KEIN_UTF8 });
    }
    return out;
  }

  /**
   * Fuehrt eine Kaskade aus: Kollisions-Pruefung ueber ALLE Ziele vor der
   * ersten Umbenennung (reine Case-Aenderung auf NTFS bleibt erlaubt), dann je
   * Paar `renameSingleFile`; ein Teilfehler stoppt die Kaskade.
   *
   * @param {object|null} owner Fenster, dessen Bereich den Suchraum der Verweise bestimmt.
   * @param {{from: string, to: string}[]} pairs aus `cascadePairs`.
   * @param {{updateLinks?: boolean, anchorNew?: string, ensureDirs?: boolean}} [opts]
   *   `ensureDirs` legt fehlende Ziel-Ordner vor der Bewegung an (Verschieben)
   *   und entfernt nach einem Fehlschlag die davon leer gebliebenen (4T-003141).
   * @returns {Promise<object>} wie `file:rename` ohne `path`.
   */
  async function runCascade(owner, pairs, opts = {}) {
    for (const pair of pairs) {
      if (pair.to.toLowerCase() === pair.from.toLowerCase()) continue;
      try {
        await fs.access(pair.to);
        return { ok: false, error: 'exists', code: 'exists', conflictPath: pair.to };
      } catch {
        /* Ziel frei */
      }
    }
    // 4T-003216: Ein Einzug neben verwaiste Teile gleichen Namens wird
    // abgewiesen wie ein belegter Name, bevor sich etwas bewegt. Nachtrag vom
    // 2026-12-23: `orphanPart` kennzeichnet den Fall, damit die Meldung die
    // störende Datei nennt; im Fenster sieht der Name sonst frei aus.
    const verwaist = await verwaisterTeilAmZiel(pairs, isMarkdownPath);
    if (verwaist) {
      return {
        ok: false,
        error: 'exists',
        code: 'exists',
        conflictPath: verwaist,
        orphanPart: true,
      };
    }
    // Nachtrag vom 2026-12-23: Bliebe eine Datei mit dem Namen eines Teils
    // zurück, hält der Weg hier an, bevor sich etwas bewegt, und nennt sie.
    const ausgelassen = await zurueckbleibendeTeile(pairs, isMarkdownPath);
    if (ausgelassen.length > 0) {
      return { ok: false, error: 'partForeign', code: 'partForeign', ausgelassen };
    }
    // 4T-003456: Eine Kopf-Datei oder ein Teil ohne UTF-8 behielte die alte
    // Zuordnungs-Zeile, und das Dokument fände nicht mehr zusammen. Der Weg hält
    // deshalb ebenso an, bevor sich etwas bewegt.
    const fremd = await teileOhneUtf8(pairs);
    if (fremd.length > 0) {
      return { ok: false, error: 'partNotUtf8', code: 'partNotUtf8', ausgelassen: fremd };
    }
    // 4T-003231: Welche Datei ein Wiki-Name ohne Endung öffnet, lässt sich nur
    // vor der Bewegung erfragen; der Nachzug unten bekommt die Antwort mit.
    // Ein Fehler hier lässt die Bewegung nicht scheitern, die betroffenen
    // Verweise bleiben dann stehen.
    let oeffnet = null;
    if (opts.updateLinks !== false && oeffnenAuskunft && pairs[0]) {
      try {
        oeffnet = await oeffnenAuskunft(owner, pairs, pairs[0].from);
      } catch (err) {
        console.error('[link-update] Auskunft des Öffnens fehlgeschlagen:', err && err.message);
      }
    }
    let renamedCount = 0;
    // 4T-000847: Buch-Ordner, deren Begleitdatei mitgezogen wurde; ihr
    // Zustands-Broadcast läuft einmal am Ende statt je Datei der Kaskade.
    const bookDirs = [];
    // 4T-003141: die mit `ensureDirs` selbst angelegten Ziel-Ordner.
    const angelegt = [];
    for (const pair of pairs) {
      if (opts.ensureDirs) await ordnerAnlegenGemerkt(path.dirname(pair.to), angelegt);
      const res = await renameSingleFile(pair.from, pair.to);
      if (!res.ok) {
        // 4T-003141: Leer gebliebene, selbst angelegte Ziel-Ordner gehen wieder;
        // die Meldung bleibt dieselbe.
        await leereAngelegteEntfernen(angelegt);
        // 4T-003024: Ist das Ziel des ersten Paars erst nach der Prüfung oben
        // entstanden, hat sich nichts bewegt; die Antwort ist dieselbe.
        if (res.code === 'exists' && renamedCount === 0) {
          return { ok: false, error: 'exists', code: 'exists', conflictPath: res.conflictPath };
        }
        // Teilfehler: Kaskade stoppt; bereits umbenannte Dateien sind per
        // Broadcast konsistent nachgezogen, der Renderer meldet den Stand.
        await sendBookStateForDirs(bookDirs);
        // 4T-001789 (Epic 3E-000255): Scheitert das Mitziehen einer
        // Begleit-Datei, traegt der Fehlschlag seinen eigenen Grund.
        const begleit = BEGLEIT_CODES.includes(res.code);
        return {
          ok: false,
          error: res.error,
          code: begleit ? res.code : 'partial',
          renamedCount,
          totalCount: pairs.length,
          failedPath: pair.from,
          ...(res.companionPath ? { companionPath: res.companionPath } : {}),
          ...(res.from ? { from: res.from, to: res.to } : {}),
        };
      }
      if (res.bookDir) bookDirs.push(res.bookDir);
      renamedCount++;
    }
    await sendBookStateForDirs(bookDirs);
    // 4T-001292 (Epic 3E-000224): Die Zuordnungs-Zeile traegt den Grundnamen und
    // wird jetzt nachgezogen — in der Kopf-Datei wie in jedem Teil. Wer keine
    // Zuordnungs-Zeile traegt, wird uebergangen; baseBasenameOf liefert bei
    // einem Teil den Namen seiner Kopf-Datei und sonst den Namen selbst.
    const teilFehler = [];
    for (const pair of pairs) {
      const neuerBase = baseBasenameOf(path.parse(pair.to).name);
      const res = await rewritePartBase([pair.to], neuerBase, { markSelfWriting });
      if (!res.ok) {
        console.error('[teile] Zuordnungs-Zeile nicht nachgezogen:', res.pfad, res.error);
        // 4T-003456: Hat sich die Datei seit der Prüfung oben geändert, nennt sie
        // der Bericht wie eine Datei mit Verweisen (unten).
        teilFehler.push({ path: res.pfad, error: res.error, code: res.code });
      }
    }
    // 4T-000345 (Epic 3E-000062): eingehende Links auf die umbenannten Dateien
    // anpassen. Best-Effort nach vollzogener Umbenennung: ein Fehler hier
    // laesst das Ergebnis nicht scheitern.
    let linkUpdate = null;
    if (opts.updateLinks !== false) {
      try {
        // 4T-003143 (Epic 3E-000488): Beim Umbenennen einer Datei ohne
        // Markdown-Endung liefert der Nachzug eine Auskunft (Bereichs-Wurzel
        // und gleichnamige Dateien). Sie geht in der Rundmeldung an die
        // Fenster, damit ungespeicherte Dokumente nach derselben Regel
        // nachziehen wie die Dateien auf der Platte, und gehört nicht in die
        // Antwort an den Aufrufer.
        const { auskunft, ...ergebnis } = await applyLinkUpdatesForRename(
          owner,
          pairs,
          opts.anchorNew || (pairs[0] && pairs[0].to),
          oeffnet,
        );
        linkUpdate = ergebnis;
        broadcast('linkUpdate:applied', {
          renames: renamesFromPairs(pairs),
          updated: linkUpdate.updated,
          failed: linkUpdate.failed,
          ...auskunft,
        });
      } catch (err) {
        console.error('[link-update] fehlgeschlagen:', err && err.message ? err.message : err);
      }
    }
    if (teilFehler.length > 0) {
      linkUpdate = linkUpdate || { updated: [], failed: [] };
      const genannt = new Set(linkUpdate.failed.map((f) => f.path));
      linkUpdate.failed.push(...teilFehler.filter((f) => !genannt.has(f.path)));
    }
    return { ok: true, renamedCount, renamed: pairs.map((p) => p.to), linkUpdate };
  }

  return { scanSubpageDescendants, cascadePairs, runCascade };
}

module.exports = { createRenameCascade, ordnerAnlegenGemerkt, leereAngelegteEntfernen };
