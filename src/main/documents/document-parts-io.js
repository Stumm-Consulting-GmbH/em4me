// 4T-001290 (Epic 3E-000224): Datei-Ebene des Lese-Wegs geteilter Dokumente.
// Findet die Teile eines Dokuments im Verzeichnis, liest sie und lässt sie
// von src/shared/document-assembly.js zu einem Dokument zusammensetzen; der
// Katalog in der Begleitdatei des ersten Teils dient als Beschleuniger.
//
// Hier liegt ausschließlich der Datei-Zugriff. Die Logik — Ordnen,
// Zusammensetzen, Katalog bauen und prüfen — liegt im geteilten Modul und ist
// dort ohne Dateisystem prüfbar.
//
// Fehler wandern als {ok:false, error} zurück, nie als Ausnahme über die
// Aufruf-Grenze (Entwicklungsrichtlinien, Kapitel 3).
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const {
  ersetzeTeileVerglichen,
  inDerReihe,
  mitErneutemVersuch,
  ersetzeVerglichen,
  mitBegleitdatei,
  schluesselFuer,
} = require('./schreib-reihe');
const { pathCompareKey } = require('../../shared/platform.js');
const {
  orderPartFiles,
  assembleParts,
  buildCatalog,
  catalogAgrees,
  fehlendeLautKatalog,
  partInfoOf,
  getCatalog,
  setCatalog,
} = require('../../shared/document-assembly.js');
// 4T-001291: die Schreib-Reihenfolge liegt im prozessneutralen Kern, weil sie
// eine Regel ist und kein Datei-Zugriff.
const { schreibReihenfolge, planeZerlegung } = require('../../shared/document-split.js');
// 4T-003048: Vorgaben der Teilung je Text, für `planeTeilung`.
const { teilungsOptionen } = require('./teilungs-optionen');
const { normalizeForCompare } = require('./save-guard');
const { istBearbeitbar, keinUtf8Ausgang } = require('./text-bytes');
// 4T-001292: Lesen und Schreiben der Zuordnungs-Zeile für die Umbenennen-Kaskade.
const {
  readPartLine,
  writePartLine,
  isBlankPartBase,
  FIRST_PART_INDEX,
} = require('../../shared/document-parts.js');
const mddStore = require('./mdd-store');
// 4T-002946 (Weg W19): Der Katalog geht über den gemeinsamen Schreiber der Begleitdatei.
const { aendereBegleitdatei } = require('./begleitdatei-schreiber');
// 4T-003216: Suche der Teil-Dateien und die Frage, welche davon zum Dokument
// gehören, liegen in einem eigenen Modul; die Namen bleiben hier ausgeführt.
const {
  MD_EXTENSION_RE,
  scanPartFiles,
  auslassGrund,
  gehoertZumDokument,
  lueckenIn,
  scanOwnParts,
  teileNachNamen,
} = require('./teil-zugehoerigkeit');

// Begleitdatei zum Dokument: gleicher Basisname, Endung .mdd. Gleiche Bildung
// wie mddPathFor in mdd-history.js; bewusst wiederholt statt dort exportiert,
// weil jene Funktion in einer Closure mit eigenen Abhängigkeiten sitzt.
function mddPathFor(mdPath) {
  const parsed = path.parse(mdPath);
  return path.join(parsed.dir, `${parsed.name}.mdd`);
}

// 4T-002811 (Epic 3E-000161): Liegt der Pfad unmittelbar im Ordner `dir`?
// Die Teile eines Dokuments liegen immer im Ordner seiner Kopf-Datei
// (Ablage-Regel der Teilung); ein Pfad anderswohin kann nur aus einer
// präparierten Zuordnungs-Zeile stammen. Verglichen wird über pathCompareKey,
// damit die Schreibung auf Windows und macOS keine Rolle spielt. Verglichen
// werden allein die Pfad-Texte; eine symbolische Verknüpfung im Ordner wird
// nicht aufgelöst (bekannte Grenze der Kanäle, Bedrohungsmodell der Architektur).
function isInFolder(pfad, dir) {
  return pathCompareKey(path.dirname(path.resolve(pfad))) === pathCompareKey(path.resolve(dir));
}

// Ergebnis für ein Dokument, das gar nicht geteilt ist. Der schnelle Weg:
// Ohne Zuordnungs-Zeile wird kein Verzeichnis gelesen und keine Begleitdatei
// angefasst — der Regelfall darf nichts kosten.
function ungeteilt(absolute, content) {
  const basename = path.parse(absolute).name;
  return {
    ok: true,
    geteilt: false,
    path: absolute,
    text: content,
    parts: [{ index: 1, basename }],
    // 4T-001291: dieselben Felder wie im geteilten Fall, damit der Schreib-Weg
    // beide Lagen gleich behandeln kann.
    teile: [{ index: 1, basename, pfad: absolute, content }],
    grenzen: [],
    basisName: basename,
    luecken: [],
    fehlend: [],
    dubletten: [],
    ausgelassen: [],
  };
}

/**
 * Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 122): die
 * Zuordnungs-Zeile, mit der eine Datei als Teil `index` zum Dokument `base`
 * gehört, so geschrieben, wie sie im Dateikopf steht. Der Hinweis beim Öffnen
 * nennt sie, damit der Anwender eine ausgelassene Datei wieder zuordnen kann;
 * gebildet wird sie vom Schreiber der Zeile, damit beide nie auseinanderlaufen.
 */
function zuordnungsZeile(index, base) {
  const geschrieben = writePartLine('', { index, base });
  return geschrieben.ok ? geschrieben.text.split('\n')[1] : '';
}

// Liest den Katalog aus der Begleitdatei des ersten Teils.
// Ein fehlender oder defekter Katalog ist kein Fehler, sondern schlicht kein
// Katalog: Dann entsteht das Dokument allein aus den Dateien.
async function readCatalog(headPath) {
  let raw;
  try {
    raw = await fs.readFile(mddPathFor(headPath), 'utf8');
  } catch {
    return null;
  }
  const parsed = mddStore.parseContainer(raw);
  if (!parsed.ok) return null;
  return getCatalog(parsed.container);
}

// Schreibt den Katalog in die Begleitdatei des ersten Teils.
// Ein Fehlschlag bleibt folgenlos für das Öffnen: Der Katalog ist Cache, und
// ein nicht geschriebener Cache kostet beim nächsten Mal einen
// Verzeichnis-Durchlauf, mehr nicht. Deshalb liefert die Funktion nur, ob es
// geklappt hat, und der Aufrufer bricht daran nichts ab.
//
// 4T-002946 (Weg W19): über den gemeinsamen Schreiber der Begleitdatei, im
// Platz der .mdd (bei Markdown-Endung der Platz des Dokuments, den der Kopf
// mit allen Teilen teilt), verglichen und mit erneutem Versuch. Hält der
// Aufrufer ihn schon (Speichern geteilter Dokumente aus einem Workflow oder
// beim Abhaken, `mitBegleitdatei`), schreibt der Katalog darin; sonst nimmt
// der Schreiber den Platz.
async function writeCatalog(headPath, catalog, markSelfWriting) {
  try {
    // Keine oder defekte Begleitdatei: Für einen reinen Cache wird keine
    // angelegt und keine überschrieben. Eine defekte Datei wird im Bestand nie
    // überschrieben (mdd-store.js), und diese Zurückhaltung gilt hier erst recht.
    const ausgang = await aendereBegleitdatei(headPath, {
      anlegen: false,
      markSelfWriting,
      aendere: (container) => {
        setCatalog(container, catalog);
      },
    });
    return ausgang.ok === true;
  } catch (err) {
    console.warn('[teile] Katalog nicht geschrieben:', headPath, err && err.message);
    return false;
  }
}

/**
 * Liest ein möglicherweise geteiltes Dokument vollständig.
 *
 * `absolute` ist der Pfad der geöffneten Datei, `content` ihr bereits
 * gelesener Inhalt (der Aufrufer hat ihn ohnehin schon). Wird ein FOLGETEIL
 * geöffnet, liefert die Funktion das Gesamt-Dokument und als `path` den Pfad
 * der Kopf-Datei: Die Anwendung führt die Teile als ein Dokument, und ein
 * Reiter auf einem Bruchstück wäre das Gegenteil der zugesicherten
 * Unsichtbarkeit.
 *
 * Liefert { ok, geteilt, path, text, parts, luecken, dubletten } oder
 * { ok:false, error }. `luecken` nennt fehlende Positionen; sie werden hier
 * nur gemeldet, das Verhalten bei einem fehlenden Teil entscheidet Paket 4.
 * 4T-003456: `keinUtf8` nennt die Dateien weiterer Teile, deren Bytes sich nicht
 * unverändert zurückschreiben lassen (text-bytes.js); die geöffnete Datei selbst
 * prüft der Aufrufer, der ihre Bytes gelesen hat.
 */
async function readAssembledDocument(absolute, content, opts = {}) {
  const info = partInfoOf(content);
  if (!info) return ungeteilt(absolute, content);
  // 4T-002811 (Epic 3E-000161): Der Grundname ist Dokument-Inhalt und damit
  // fremd kontrollierbar. Bis 1.161.0 wurde aus ihm ungeprüft der Pfad der
  // Kopf-Datei gebildet; eine präparierte Zeile wie «v1|2|../../Privat/Geheim»
  // führte das Öffnen auf eine Datei außerhalb des Bereichs und das Speichern
  // in sie hinein. Taugt er nicht als blanker Datei-Name, ist die Zeile kein
  // gültiger Verweis, und die Datei öffnet als das, was sie ist: ein
  // ungeteiltes Dokument mit einer unverständlichen Zeile im Frontmatter.
  // 4T-002783 hatte dieselbe Lücke unabhängig davon mit einer eigenen,
  // schwächeren Prüfung geschlossen; seit dem Nachzug vom 2026-11-25 gilt
  // allein die gemeinsame Regel, die Meldung im Protokoll bleibt.
  if (!isBlankPartBase(info.base)) {
    console.warn(
      '[teile] Zuordnungs-Zeile mit ungültigem Grundnamen, als ungeteilt gelesen:',
      absolute,
    );
    return ungeteilt(absolute, content);
  }

  const dir = path.dirname(absolute);
  const ext = path.extname(absolute) || '.md';
  const { basenames, dateien } = await scanPartFiles(dir);

  // Die Kopf-Datei bestimmt der Grundname aus der Zuordnungs-Zeile, nicht der
  // Name der geöffneten Datei: Sie kann selbst ein Folgeteil sein.
  const headName = dateien.get(pathCompareKey(info.base));
  // 4T-001292: Zeigt der Grundname ins Leere, die geöffnete Datei trägt aber
  // Position 1, dann IST sie die Kopf-Datei — jemand hat das Dokument außerhalb
  // der Anwendung umbenannt, ohne die Zuordnungs-Zeile nachzuziehen. Ohne
  // diesen Rückfall scheiterte das Öffnen mit einem nackten Dateifehler auf
  // einen Namen, den der Anwender längst geändert hat. Der Grundname aus der
  // Zeile ist ein Hinweis auf den Ort, die Position dagegen eine Tatsache über
  // die Datei selbst; wo beide sich widersprechen, gilt die Position.
  const selbstKopf = !headName && info.index === FIRST_PART_INDEX;
  const eigenerBasename = path.parse(absolute).name;
  const headPath = selbstKopf ? absolute : path.join(dir, headName || `${info.base}${ext}`);
  const headBasename = selbstKopf
    ? eigenerBasename
    : headName
      ? headName.replace(MD_EXTENSION_RE, '')
      : info.base;
  // Zweite Linie hinter der Namens-Prüfung: Die Kopf-Datei liegt im Ordner der
  // geöffneten Datei, sonst ist der Verweis ungültig (4T-002811).
  if (!isInFolder(headPath, dir)) return ungeteilt(absolute, content);

  const nachNamen = orderPartFiles(headBasename, basenames, pathCompareKey);

  const gelesen = [];
  const andereKodierung = new Set();
  for (const part of nachNamen.parts) {
    const datei = dateien.get(pathCompareKey(part.basename));
    const pfad = path.join(dir, datei || `${part.basename}${ext}`);
    // 4T-002811: Auch kein Teil wird außerhalb des Ordners gelesen.
    if (!isInFolder(pfad, dir)) return ungeteilt(absolute, content);
    if (pathCompareKey(pfad) === pathCompareKey(absolute)) {
      // Die bereits gelesene Datei nicht ein zweites Mal von der Platte holen.
      gelesen.push({ index: part.index, basename: part.basename, pfad, content });
      continue;
    }
    try {
      const bytes = await fs.readFile(pfad);
      const raw = bytes.toString('utf8');
      // BOM abschneiden und Zeilenenden auf LF normalisieren, genau wie der
      // Lese-Weg es mit der geöffneten Datei tut (src/main/ipc/files.js).
      // Ohne das mischte ein Teil mit CRLF sich in einen LF-Puffer, und der
      // Geändert-Vergleich schlüge ohne Zutun des Anwenders an.
      gelesen.push({
        index: part.index,
        basename: part.basename,
        pfad,
        content: raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'),
      });
      if (!istBearbeitbar(bytes)) andereKodierung.add(pfad);
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : String(err),
        fehlenderTeil: part.index,
      };
    }
  }

  // 4T-003216 (Entscheidung der Steuerung vom 2026-12-16, Option A): Eine Datei
  // mit dem Namen eines Folgeteils zählt nur zum Dokument, wenn ihre
  // Zuordnungs-Zeile die Position ihres Namens nennt. Fehlt die Zeile oder
  // nennt sie eine andere Position, ist die Datei fremd: Sie geht nicht in den
  // Text ein, steht nicht im Katalog und gilt dem Schreib-Weg nicht als
  // bekannter Teil, er überschreibt und löscht sie also nicht
  // (`fremdeTeilDatei`). Der Grundname der Zeile entscheidet dabei nichts: Ein
  // außerhalb der Anwendung umbenanntes Dokument nennt in allen Zeilen noch
  // den alten Namen und muss vollständig bleiben.
  const inhalte = gelesen.filter((teil) => gehoertZumDokument(teil, headPath));
  // Ist die geöffnete Datei selbst ein solcher fremder Folgeteil, öffnet sie
  // als das, was sie ist, und nicht als ein Dokument, in dem sie nicht vorkommt.
  if (!inhalte.some((teil) => pathCompareKey(teil.pfad) === pathCompareKey(absolute))) {
    return ungeteilt(absolute, content);
  }
  // Nachtrag vom 2026-12-23 (Antwort 122): Was der Lese-Weg auslässt, sagt er
  // auch. Sonst fehlte dem Anwender Text, ohne dass irgendetwas es meldet.
  const ausgelassen = gelesen
    .filter((teil) => !inhalte.includes(teil))
    .map((teil) => ({
      pfad: teil.pfad,
      index: teil.index,
      grund: auslassGrund(teil, headPath),
      zeile: zuordnungsZeile(teil.index, headBasename),
    }));
  const fremdePositionen = new Set(ausgelassen.map((teil) => teil.index));
  const geordnet = {
    parts: inhalte.map((teil) => ({ index: teil.index, basename: teil.basename })),
    luecken: lueckenIn(inhalte),
    dubletten: nachNamen.dubletten,
  };
  const katalog = await readCatalog(headPath);
  const stimmt = catalogAgrees(katalog, headBasename, geordnet.parts, pathCompareKey);
  // 4T-001292 (Option A des Product Owners vom 2026-08-31): Die Lücken aus den
  // Dateinamen und die Vermisstenmeldung des Katalogs zusammengenommen.
  // 4T-003216: Nennt der Katalog eine Position, an der eine fremde Datei liegt,
  // hat ein früherer Lese-Weg sie nach dem Namen aufgenommen; sie wird nicht
  // vermisst.
  const fehlend = [
    ...new Set([
      ...geordnet.luecken,
      ...fehlendeLautKatalog(katalog, geordnet.parts).filter((i) => !fremdePositionen.has(i)),
    ]),
  ].sort((a, b) => a - b);

  // Der Katalog wird nachgezogen, wenn er den Dateien widerspricht — verworfen
  // und neu gebaut, nie repariert. Ein Fehlschlag beim Schreiben bleibt
  // folgenlos, weil er nur den nächsten Verzeichnis-Durchlauf kostet.
  //
  // 4T-001291: `opts.ohneKatalog` unterdrückt das. Der Schreib-Weg liest die
  // Teile, um den Vergleichsstand des Konflikt-Schutzes zu bilden; ein
  // Katalog-Schreiben mitten in dieser Prüfung wäre ein Nebeneffekt an einer
  // Stelle, die nur lesen soll — und er wird ohnehin nach dem Schreiben neu
  // gebaut.
  // 4T-001292: Bei einem vermissten Teil wird der Katalog NICHT nachgezogen. Er
  // ist in diesem Fall der einzige Zeuge dafür, dass es den Teil je gab; ihn
  // hier zu überschreiben hieße, den Verdacht beim Öffnen selbst zu löschen —
  // beim zweiten Öffnen sähe das Dokument wieder vollständig aus. Das ist die
  // eine Ausnahme von «verworfen und neu gebaut», und sie folgt derselben
  // Zurückhaltung wie die Regel, eine defekte Begleitdatei nie zu überschreiben.
  if (!stimmt && !opts.ohneKatalog && fehlend.length === 0) {
    await writeCatalog(headPath, buildCatalog(headBasename, geordnet.parts), opts.markSelfWriting);
  }

  const zusammen = assembleParts(inhalte);
  return {
    ok: true,
    geteilt: true,
    path: headPath,
    text: zusammen.text,
    parts: geordnet.parts,
    // 4T-001291: Die gelesenen Teile mit Pfad und Inhalt, wie der Schreib-Weg sie
    // braucht. Er bekommt damit genau die Menge und Ordnung, die der Lese-Weg
    // sieht; eine zweite Ermittlung wäre die Divergenz, die dieses Epic am
    // teuersten bezahlte.
    teile: inhalte,
    grenzen: zusammen.grenzen,
    basisName: headBasename,
    luecken: geordnet.luecken,
    // 4T-001292: alle vermissten Positionen, aus Dateinamen UND Katalog. Solange
    // sie nicht leer sind, öffnet das Dokument nur lesend und Speichern bleibt
    // gesperrt: Ein Schreiben aus dem unvollständigen Puffer verlöre den
    // fehlenden Teil endgültig — und ein Teil, der nur verspätet eintrifft
    // (Synchronisation), ergäbe hinterher einen Mischtext.
    fehlend,
    dubletten: geordnet.dubletten,
    // Dateien mit dem Namen eines Folgeteils, die nicht im Text stehen. Steht
    // ihre Position auch in `fehlend`, reißt die Datei eine Lücke.
    ausgelassen,
    // Nur Dateien, deren Text im Dokument steht; eine ausgelassene fremde Datei
    // wird nie geschrieben und sperrt nichts.
    keinUtf8: inhalte.filter((teil) => andereKodierung.has(teil.pfad)).map((teil) => teil.pfad),
    katalogGenutzt: stimmt,
  };
}

/**
 * Liest den Platten-Stand eines Dokuments für den Schreib-Weg (4T-001291).
 *
 * Bei einem geteilten Dokument ist das der ZUSAMMENGESETZTE Stand aller Teile,
 * nicht der Inhalt der Kopf-Datei. Das ist die Voraussetzung des
 * Konflikt-Schutzes: Der Reiter hält seit dem Lese-Weg aus 4T-001290 den
 * Gesamt-Text, und ein Vergleich gegen die Kopf-Datei allein meldete bei jedem
 * geteilten Dokument einen Konflikt, den es nicht gibt.
 *
 * Liefert { ok:true, geteilt, text, teile, grenzen, basisName, headPath } oder
 * { ok:false, code, error }. Eine fehlende Datei kommt mit code 'ENOENT'
 * zurück; sie ist eine Neuanlage und kein Fehler, das entscheidet der Aufrufer.
 *
 * 4T-003456 (Story 4S-001314): Lässt sich die Datei oder einer ihrer Teile nicht
 * unverändert zurückschreiben, kommt { ok:false, code:'keinUtf8', pfad } mit der
 * betroffenen Datei. Der Text dürfte weder geschrieben noch in ein anderes
 * Dokument übernommen werden, denn er trägt Ersatzzeichen.
 */
async function readStateForSave(absolute) {
  let bytes;
  try {
    bytes = await fs.readFile(absolute);
  } catch (err) {
    return {
      ok: false,
      code: err && err.code,
      error: err && err.message ? err.message : String(err),
    };
  }
  if (!istBearbeitbar(bytes)) return keinUtf8Ausgang(absolute);
  const content = normalizeForCompare(bytes.toString('utf8'));
  const doc = await readAssembledDocument(absolute, content, { ohneKatalog: true });
  if (!doc.ok) return { ok: false, code: 'part-missing', error: doc.error, ...doc };
  if (doc.keinUtf8 && doc.keinUtf8.length > 0) return keinUtf8Ausgang(doc.keinUtf8[0]);
  return {
    ok: true,
    geteilt: doc.geteilt,
    text: doc.text,
    teile: doc.teile,
    // 4T-002813: die Teil-Grenzen des Lese-Wegs, für die Umrechnung einer Zeile
    // eines Folgeteils in die Zeile des zusammengesetzten Stands.
    grenzen: doc.grenzen || [],
    basisName: doc.basisName || path.parse(absolute).name,
    headPath: doc.path,
    fehlend: doc.fehlend || [],
    ausgelassen: doc.ausgelassen || [],
  };
}

/**
 * Schreibt die geplanten Teile eines Dokuments.
 *
 * Geschrieben wird nur, was sich geändert hat: Im Regelfall ist das genau eine
 * Datei, weil die Zerlegung die bestehenden Grenzen erhält. Die Reihenfolge
 * kommt aus schreibReihenfolge (siehe dort, AK6).
 *
 * Liefert { ok:true, geschrieben } oder { ok:false, error, geschrieben } mit
 * den Pfaden, die bis zum Fehler geschrieben wurden.
 *
 * 4T-002811 (Epic 3E-000161): Jeder Teil liegt im Ordner der Kopf-Datei. Liegt
 * auch nur einer anderswo, wird gar nichts geschrieben und
 * { ok:false, error:'outside-folder', geschrieben:[] } geliefert; geprüft wird
 * vor dem ersten Schreiben, damit kein halbes Dokument entsteht.
 *
 * 4T-002873 (Epic 3E-000451): Mit `opts.vergleich`, den gelesenen Teilen des
 * Bestands (`teile` aus `readStateForSave`), schreibt die Funktion über den
 * Baustein `ersetzeTeileVerglichen` (`schreib-reihe.js`): Jeder geänderte Teil
 * wird vorher mit seinem gelesenen Inhalt verglichen, ein neuer Teil mit dem
 * leeren Stand, und weicht einer ab, wird keiner geschrieben. Der Aufruf muss
 * dann im Platz des Dokuments laufen. Ein Ausgang des Bausteins kommt als
 * { ok:false, reason, pfad, urteil?, geschrieben:[] } zurück. Der Katalog bleibt
 * ohne Vergleich, er ist nur Beschleuniger.
 */
async function writeDocumentParts(headPath, teile, opts = {}) {
  const dir = path.dirname(headPath);
  const ext = path.extname(headPath) || '.md';
  const geschrieben = [];
  const pfadVon = (teil) => teil.pfad || path.join(dir, `${teil.basename}${ext}`);
  for (const teil of teile) {
    if (teil.geaendert && !isInFolder(pfadVon(teil), dir)) {
      return { ok: false, error: 'outside-folder', geschrieben };
    }
  }
  // 4T-003048 (Epic 3E-000463, AK5): letzte Linie. Ein Teil ersetzt nie eine
  // Datei, die weder die Kopf-Datei noch ein bekannter Teil des Dokuments ist.
  // Der Vergleich vor dem Schreiben fängt eine solche Datei nur, wenn sie
  // Inhalt hat; eine leere gälte als der erwartete leere Stand eines neuen
  // Teils. Die Aufrufer prüfen das erste Teilen vorher (`fremdeTeilDatei`);
  // fehlt dort ein Fall, scheitert das Schreiben hier, statt zu überschreiben.
  const fremd = await fremdeTeilDatei(headPath, teile, opts.vergleich);
  if (fremd)
    return { ok: false, error: 'fremde-datei', code: 'fremde-datei', pfad: fremd, geschrieben };
  if (Array.isArray(opts.vergleich)) {
    const ergebnis = await schreibeTeileVerglichen(teile, pfadVon, opts);
    if (!ergebnis.ok) return ergebnis;
    geschrieben.push(...ergebnis.geschrieben);
  } else {
    // 4T-002876 (Weg W3): Ohne gelesenen Bestand schreibt der Baustein ohne
    // Vergleich, aber in der Reihe des Dokuments und mit dessen Sperre. Im
    // Produkt bringen beide Aufrufer `vergleich` mit (`file:save`,
    // `workflow-platten-schreibweg.js`); diesen Zweig nutzen Prüfungen.
    const plaetze = mitBegleitdatei(headPath).concat(teile.filter((t) => t.geaendert).map(pfadVon));
    let ergebnis;
    try {
      ergebnis = await inDerReihe(plaetze, () => schreibeTeileVerglichen(teile, pfadVon, opts));
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err), geschrieben };
    }
    if (!ergebnis.ok) return ergebnis;
    geschrieben.push(...ergebnis.geschrieben);
  }
  // Der Katalog kommt zuletzt und nur als Beschleuniger: Ein Fehlschlag bleibt
  // folgenlos, weil er nur den nächsten Verzeichnis-Durchlauf kostet.
  const basisName = path.parse(headPath).name;
  await writeCatalog(
    headPath,
    buildCatalog(
      basisName,
      teile.map((t) => ({ index: t.index, basename: t.basename })),
    ),
    opts.markSelfWriting,
  );
  return { ok: true, geschrieben };
}

/**
 * 4T-003048 (Epic 3E-000463): Findet unter den zu schreibenden Teilen eines
 * Dokuments den ersten, dessen Datei schon besteht, ohne zum Dokument zu
 * gehören. Zum Dokument gehören die Kopf-Datei und die bekannten Teile: mit
 * `bekannte` (die gelesenen Teile des Bestands, `teile` aus `readStateForSave`)
 * genau deren Pfade, ohne sie jeder Teil, den die Zerlegung als vorhanden
 * plant, außer dem ersten, wenn er nicht die Kopf-Datei ist.
 *
 * Anlass: Eine Datei, deren Name schon die Form eines Folgeteils hat, oder ein
 * Ordner, in dem eine fremde Datei wie ein Folgeteil heißt, ließ die erste
 * Teilung diese Datei überschreiben (Messung vom 2026-12-04 in der Aufgabe).
 *
 * Eine Datei, deren Bestehen sich nicht prüfen lässt, zählt als bestehend:
 * Dann wird nicht geteilt, statt blind zu schreiben.
 *
 * @param {string} headPath Pfad der Kopf-Datei, in die gespeichert wird.
 * @param {Array<{index: number, basename: string, pfad?: string, neu?: boolean, geaendert?: boolean}>} teile
 * @param {Array<{pfad: string}>} [bekannte]
 * @returns {Promise<string|null>} Pfad der fremden Datei oder `null`.
 */
async function fremdeTeilDatei(headPath, teile, bekannte) {
  const dir = path.dirname(headPath);
  const ext = path.extname(headPath) || '.md';
  const kopf = pathCompareKey(path.resolve(headPath));
  const bestand = Array.isArray(bekannte)
    ? new Set(
        bekannte
          .filter((t) => t && typeof t.pfad === 'string')
          .map((t) => pathCompareKey(path.resolve(t.pfad))),
      )
    : null;
  for (const teil of Array.isArray(teile) ? teile : []) {
    if (!teil || teil.geaendert === false) continue;
    const pfad = path.resolve(teil.pfad || path.join(dir, `${teil.basename}${ext}`));
    const schluessel = pathCompareKey(pfad);
    if (schluessel === kopf) continue;
    const bekannt = bestand
      ? bestand.has(schluessel)
      : !teil.neu && teil.index !== FIRST_PART_INDEX;
    if (bekannt) continue;
    try {
      await fs.lstat(pfad);
      return pfad;
    } catch (err) {
      if (!err || err.code !== 'ENOENT') return pfad;
    }
  }
  return null;
}

/**
 * 4T-003048 (Epic 3E-000463, Story 4S-000846, AK11): Die Planung der Teilung
 * eines Gesamt-Stands, wie Speichern von Hand (`file:save`) und der
 * Platten-Weg der Workflows sie fahren: Vorgaben aus dem Text
 * (`teilungsOptionen`), Zerlegung gegen den Bestand (`planeZerlegung`) und
 * bei einer ersten Teilung die Prüfung, ob ein Teil eine vorhandene Datei
 * träfe, die nicht zum Dokument gehört (`fremdeTeilDatei`). Trifft er eine,
 * unterbleibt die Teilung: Das Ergebnis ist `{ ok: true, geteilt: false,
 * grund: 'fremde-datei', fremdeDatei }`, und der Aufrufer speichert ungeteilt;
 * `fremdeDatei` ist ihr Pfad für den Hinweis (Nachtrag vom 2026-12-23). Bei einer
 * ersten Teilung gibt es keine bekannten Teile außer der Kopf-Datei; der
 * Bestand ist dann leer, und jede vorhandene Datei unter einem Teil-Namen ist
 * fremd.
 *
 * @param {string} headPath Pfad der Kopf-Datei, in die gespeichert wird.
 * @param {string} text neuer Gesamt-Stand.
 * @param {{base: string, bestand: Array<object>}} angaben Grundname und
 *   gelesene Teile eines bereits geteilten Dokuments (sonst leer).
 * @returns {Promise<object>} Plan von `planeZerlegung` samt `teilung` (die
 *   Vorgaben aus `teilungsOptionen`).
 */
async function planeTeilung(headPath, text, { base, bestand }) {
  const teilung = teilungsOptionen(text);
  const plan = planeZerlegung({
    text,
    base,
    schwelle: teilung.schwelle,
    bestand,
    segmentFelder: teilung.segmentFelder,
  });
  const ersteTeilung = plan.geteilt && plan.neuGeteilt;
  const belegt = ersteTeilung ? await fremdeTeilDatei(headPath, plan.teile, bestand) : null;
  if (belegt) {
    return { ok: true, geteilt: false, grund: 'fremde-datei', fremdeDatei: belegt, teilung };
  }
  // 4T-003216 (Option A): Die erste Teilung unterbleibt auch, wenn im Ordner
  // irgendeine Datei mit dem Namen eines Folgeteils dieses Dokuments liegt,
  // nicht nur an den Plätzen, die sie beschriebe. Ein ungeteiltes Dokument hat
  // keine Teile; was dort so heißt, ist fremd und käme nach der Teilung beim
  // nächsten Öffnen als Fortsetzung in den Text.
  const [fremd] = ersteTeilung ? await teileNachNamen(headPath) : [];
  if (fremd) {
    return { ok: true, geteilt: false, grund: 'fremde-datei', fremdeDatei: fremd.pfad, teilung };
  }
  return { ...plan, teilung };
}

// 4T-002873: die geänderten Teile in der Reihenfolge von `schreibReihenfolge`,
// je mit dem gelesenen Inhalt des Bestands-Teils unter demselben Pfad als
// erwartetem Stand. Ein Teil ohne Bestand ist neu; erwartet ist dort der leere
// Stand, damit eine inzwischen angelegte Datei mit Inhalt als Zusammenstoß gilt.
async function schreibeTeileVerglichen(teile, pfadVon, opts) {
  const vergleich = Array.isArray(opts.vergleich) ? opts.vergleich : null;
  const bestand = new Map(
    (vergleich || [])
      .filter((t) => t && typeof t.pfad === 'string')
      .map((t) => [pathCompareKey(path.resolve(t.pfad)), t.content]),
  );
  // 4T-002876: Ohne `vergleich` geht kein erwarteter Stand mit.
  const auftrag = schreibReihenfolge(teile)
    .filter((t) => t.geaendert)
    .map((t) => {
      const pfad = pfadVon(t);
      if (!vergleich) return { pfad, inhalt: t.text };
      const erwartet = bestand.get(pathCompareKey(path.resolve(pfad)));
      return { pfad, inhalt: t.text, erwartet: typeof erwartet === 'string' ? erwartet : '' };
    });
  if (auftrag.length === 0) return { ok: true, geschrieben: [] };
  const ergebnis = await ersetzeTeileVerglichen(auftrag, {
    markSelfWriting: opts.markSelfWriting,
    bereichsWurzel: opts.bereichsWurzel,
  });
  if (ergebnis.ok) return { ok: true, geschrieben: auftrag.map((a) => a.pfad) };
  // Scheitert erst das Schreiben eines Teils, stehen die Teile davor schon da;
  // ein Zusammenstoß oder eine Abweisung davor hat nichts geschrieben. Woran es
  // scheiterte, sagt `stufe`, nicht der Fehler-Code, den nicht jeder Fehler
  // trägt (Zweitblick zum Epic 3E-000451, Hinweis 5).
  const stelle =
    ergebnis.stufe === 'schreiben' ? auftrag.findIndex((a) => a.pfad === ergebnis.pfad) : 0;
  return {
    ...ergebnis,
    error: ergebnis.error || ergebnis.reason,
    geschrieben: auftrag.slice(0, Math.max(stelle, 0)).map((a) => a.pfad),
  };
}

/**
 * Zieht die Zuordnungs-Zeile einer Datei auf einen neuen Grundnamen nach
 * (4T-001292, AK3).
 *
 * Nötig, weil die Zeile den Grundnamen trägt: Nach einem Umbenennen zeigten
 * die Teile sonst auf ein Dokument, das es nicht mehr gibt — und die Datei ist
 * die Wahrheit, nicht der Name. Die POSITION bleibt unangetastet und wird aus
 * der bestehenden Zeile übernommen, nicht aus dem Dateinamen abgeleitet.
 *
 * Eine Datei ohne lesbare Zuordnungs-Zeile wird übergangen, nicht repariert:
 * Sie ist entweder kein Teil oder ein Fremd-Eingriff, und beides ist hier nicht
 * zu heilen. Liefert { ok, geaendert } bzw. { ok:false, error, pfad }.
 *
 * 4T-002879 (Weg W9): Lesen, Umstellen und Schreiben je Datei laufen im Platz
 * der Datei über `mitErneutemVersuch`; weicht der Stand vor dem Schreiben ab,
 * stellt der Weg am frisch gelesenen Stand erneut um, höchstens dreimal. Ein
 * Ausgang des Bausteins (`collision`, `busy`) kommt als `error` mit `code`
 * zurück. Die Zeile trägt nur Grundname und Position, nie die Definition einer
 * Datenbank (`writePartLine` in `src/shared/document-parts.js`).
 */
async function rewritePartBase(pfade, neuerBase, opts = {}) {
  let geaendert = 0;
  for (const pfad of pfade || []) {
    let ausgang;
    try {
      ausgang = await inDerReihe(pfad, () =>
        mitErneutemVersuch({
          lesen: () => fs.readFile(pfad, 'utf8'),
          planen: (roh) => planeTeilZeile(roh, neuerBase),
          schreiben: (plan) =>
            ersetzeVerglichen(pfad, plan.text, {
              erwartet: plan.roh,
              markSelfWriting: opts.markSelfWriting,
            }),
        }),
      );
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err), pfad };
    }
    if (ausgang.uebergangen) continue;
    if (ausgang.ok === false) {
      const grund = ausgang.error || ausgang.reason || 'write-failed';
      return { ok: false, error: grund, code: ausgang.reason || null, pfad };
    }
    geaendert++;
  }
  return { ok: true, geaendert };
}

// Plant die neue Zuordnungs-Zeile am gelesenen Stand. Ohne lesbare Zeile oder
// mit schon passendem Grundnamen wird die Datei übergangen.
function planeTeilZeile(roh, neuerBase) {
  const info = readPartLine(roh);
  if (!info || info.base === neuerBase) return { ok: false, uebergangen: true };
  const geschrieben = writePartLine(roh, { index: info.index, base: neuerBase });
  if (!geschrieben.ok) return { ok: false, error: geschrieben.error };
  return { text: geschrieben.text, roh };
}

/**
 * Vereint die Teile eines Dokuments wieder zu einer Datei (4T-001293, AK3).
 *
 * **Ausschließlich auf ausdrückliche Aktion des Anwenders** (O9). Ein
 * automatisches Zusammenführen ist ausgeschlossen: Es wäre Rebalancing, und die
 * Zahl der Teile soll nie von selbst schrumpfen.
 *
 * Die Reihenfolge ist die sichere: Erst bekommt die Kopf-Datei den vollständigen
 * Text **ohne** Zuordnungs-Zeile, danach werden die Folgeteile gelöscht. Bricht
 * es dazwischen ab, trägt die Kopf-Datei bereits alles und gilt mangels
 * Zuordnungs-Zeile als ungeteilt; die verbliebenen Teil-Dateien sind dann
 * verwaist, aber nichts ist verloren. Umgekehrt wäre der Text weg.
 *
 * 4T-002876 (Epic 3E-000451, Weg W3): Lesen, Vergleichen, Schreiben und Löschen
 * laufen im Platz des Dokuments über den Baustein `ersetzeTeileVerglichen`
 * (`schreib-reihe.js`). Ändert ein anderer Weg einen Teil zwischen Lesen und
 * Schreiben, wird nichts geschrieben und nichts gelöscht, und das Vereinen
 * beginnt am frischen Stand neu. `opts.bereichsWurzel` geht an den
 * Definitions-Schutz des Bausteins.
 *
 * Liefert { ok, path, text, geloescht } oder { ok:false, error, code }; ein
 * Ausgang des Bausteins kommt mit `reason` (`busy`, `collision` auch als
 * `code`, `definitionAbgewiesen` mit `urteil`).
 */
async function rejoinDocument(absolute, opts = {}) {
  const abs = path.resolve(absolute);
  // 4T-002876 (Weg W3, Plan-Punkt 1): Der Platz entsteht aus dem Namen der
  // genannten Datei samt ihrer Begleitdatei, in die der Katalog schreibt.
  // Liegen Dateien des Dokuments in einem weiteren Platz (Zuordnungs-Zeile mit
  // anderem Grundnamen, Kopf-Datei unter anderem Namen), läuft eine zweite
  // Runde mit allen Plätzen; Muster `file:save` in src/main/ipc/files.js.
  const eigene = mitBegleitdatei(abs);
  let ergebnis;
  try {
    ergebnis = await inDerReihe(eigene, () => vereineImPlatz(abs, eigene, opts));
    if (ergebnis.weitere) {
      const alle = [...eigene, ...ergebnis.weitere];
      ergebnis = await inDerReihe(alle, () => vereineImPlatz(abs, alle, opts));
      // Die Datei-Menge hat sich zwischen beiden Runden geändert.
      if (ergebnis.weitere) ergebnis = { ok: false, reason: 'collision' };
    }
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
  if (ergebnis.ok) return ergebnis;
  // Ein Ausgang des Bausteins behält seinen `reason`; `busy` und `collision`
  // kommen zusätzlich als `code` (Plan-Punkt 3). Eine Abweisung des
  // Definitions-Schutzes trägt ihr Urteil, den Satz bildet der Kanal.
  if (ergebnis.reason === 'busy' || ergebnis.reason === 'collision') {
    return { ok: false, reason: ergebnis.reason, code: ergebnis.reason, error: ergebnis.reason };
  }
  return ergebnis;
}

// 4T-002876: Lesen, Planen und Schreiben des Vereinens im gehaltenen Platz.
// Vereint wird der frisch gelesene Stand, nicht der beim Dialog gezeigte: Die
// Entscheidung des Anwenders gilt dem Vereinen, und vereint wird alles, was
// jetzt da ist (Plan-Punkt 1). Weicht ein Teil vor dem Schreiben vom gelesenen
// Stand ab, plant der Weg am frisch gelesenen Stand erneut, höchstens dreimal;
// danach `collision` (Plan-Punkt 3). Liefert `{ weitere }`, wenn Dateien des
// Dokuments außerhalb der gehaltenen Plätze liegen; dann ist nichts geschehen.
async function vereineImPlatz(abs, gehaltenePfade, opts) {
  const ausgang = await mitErneutemVersuch({
    lesen: () => readStateForSave(abs),
    planen: (stand) => planeVereinen(stand, abs, gehaltenePfade),
    schreiben: async (plan) => ({
      ...(await ersetzeTeileVerglichen(plan.auftrag, {
        markSelfWriting: opts.markSelfWriting,
        bereichsWurzel: opts.bereichsWurzel,
      })),
      plan,
    }),
  });
  if (ausgang.weitere) return { weitere: ausgang.weitere };
  const { plan, ...ergebnis } = ausgang;
  if (!plan) return ergebnis;
  if (!ergebnis.ok && !kopfGeschrieben(plan, ergebnis)) return ergebnis;
  if (!ergebnis.ok) {
    // Die Kopf-Datei trägt bereits den vereinten Text, nur ein Teil ließ sich
    // nicht löschen. Wie bisher bleibt er verwaist liegen, die übrigen werden
    // gelöscht; verloren ist nichts, weil die Kopf-Datei alles trägt und keine
    // Zuordnungs-Zeile mehr (Kopf-Kommentar, «sichere Reihenfolge»).
    console.warn('[teile] Teil nicht löschbar:', ergebnis.pfad, ergebnis.error);
    for (const teil of plan.auftrag.filter((a) => a.entfernen === true)) {
      try {
        await fs.rm(teil.pfad, { force: true });
      } catch (err) {
        console.warn('[teile] Teil nicht löschbar:', teil.pfad, err && err.message);
      }
    }
  }
  const geloescht = [];
  for (const teil of plan.auftrag.filter((a) => a.entfernen === true)) {
    if (!(await existiert(teil.pfad))) geloescht.push(teil.pfad);
  }
  // Der Katalog beschreibt eine Teilung, die es nicht mehr gibt. Er schreibt
  // im gehaltenen Platz der Begleitdatei (`writeCatalog`, Plan-Punkt 4).
  await writeCatalog(plan.kopf, null, opts.markSelfWriting);
  return { ok: true, path: plan.kopf, text: plan.text, geloescht };
}

// 4T-002876: der Auftrag an den Baustein am gelesenen Stand. Verglichen werden
// alle Teile vor jedem Schreiben, auch die zu löschenden; geschrieben wird nur
// die Kopf-Datei, danach werden die übrigen Teile gelöscht (Plan-Punkt 2). Den
// Definitions-Schutz fragt der Baustein für die Kopf-Datei mit ihrem
// gelesenen und dem vereinten Text (Plan-Punkt 5); die Definition steht im
// Frontmatter der Kopf-Datei, den das Vereinen bis auf die Zuordnungs-Zeile
// übernimmt (Kapitel «Lösung» in 4T-002906).
async function planeVereinen(stand, abs, gehaltenePfade) {
  if (!stand.ok) return { ok: false, error: stand.error, code: stand.code };
  if (!stand.geteilt) return { ok: false, error: 'nicht geteilt', code: 'not-split' };
  // Ein fehlender Teil verbietet das Vereinen aus demselben Grund wie das
  // Speichern: Der Text wäre unvollständig, und das Löschen der übrigen Teile
  // machte den Verlust endgültig.
  if (Array.isArray(stand.fehlend) && stand.fehlend.length > 0) {
    return { ok: false, error: 'fehlende Teile', code: 'parts-missing', fehlend: stand.fehlend };
  }
  const weitere = await nichtGehalten(stand, gehaltenePfade);
  if (weitere.length > 0) return { ok: false, weitere };
  const vereint = writePartLine(stand.text, null);
  if (!vereint.ok) return { ok: false, error: vereint.error };

  const kopf = stand.headPath;
  // 4T-002811: Zweite Linie hinter dem Lese-Weg. Kopf-Datei und jeder Teil, der
  // gleich gelöscht wird, liegen im Ordner der genannten Datei; sonst wird
  // weder geschrieben noch gelöscht.
  const dir = path.dirname(abs);
  if (!isInFolder(kopf, dir) || stand.teile.some((teil) => !isInFolder(teil.pfad, dir))) {
    return { ok: false, error: 'outside-folder', code: 'outside-folder' };
  }
  const kopfSchluessel = pathCompareKey(path.resolve(kopf));
  const kopfTeil = stand.teile.find((t) => pathCompareKey(path.resolve(t.pfad)) === kopfSchluessel);
  const auftrag = [
    { pfad: kopf, inhalt: vereint.text, erwartet: kopfTeil ? kopfTeil.content : '' },
    ...stand.teile
      .filter((t) => t !== kopfTeil)
      .map((t) => ({ pfad: t.pfad, entfernen: true, erwartet: t.content })),
  ];
  return { auftrag, kopf, text: vereint.text };
}

// Die Dateien des Dokuments, deren Platz die laufende Arbeit nicht hält: die
// Kopf-Datei samt Begleitdatei und jeder Teil.
async function nichtGehalten(stand, gehaltenePfade) {
  const gehalten = new Set(await Promise.all(gehaltenePfade.map((p) => schluesselFuer(p))));
  const kandidaten = [
    ...mitBegleitdatei(stand.headPath),
    ...(stand.teile || []).map((t) => t && t.pfad).filter(Boolean),
  ];
  const fehlend = new Map();
  for (const p of kandidaten) {
    const s = await schluesselFuer(p);
    if (!gehalten.has(s) && !fehlend.has(s)) fehlend.set(s, p);
  }
  return [...fehlend.values()];
}

// Ist der Baustein erst beim Löschen eines Teils gescheitert? Er schreibt alle
// Dateien vor dem ersten Löschen; ein Fehlschlag in der Stufe «entfernen» heißt
// also, dass die Kopf-Datei bereits den vereinten Text trägt. Die Stufe zählt,
// nicht der Fehler-Code: Ein Lesefehler an einem zu löschenden Teil schon beim
// Vergleich trägt ebenfalls Code und Pfad dieses Teils, und dann ist noch
// nichts geschrieben (Zweitblick am Epic 3E-000451, Runde 2, Befund 1).
function kopfGeschrieben(plan, ergebnis) {
  if (ergebnis.stufe !== 'entfernen' || typeof ergebnis.pfad !== 'string') return false;
  const schluessel = pathCompareKey(path.resolve(ergebnis.pfad));
  return plan.auftrag.some(
    (a) => a.entfernen === true && pathCompareKey(path.resolve(a.pfad)) === schluessel,
  );
}

async function existiert(pfad) {
  try {
    await fs.access(pfad);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  MD_EXTENSION_RE,
  mddPathFor,
  isInFolder,
  readAssembledDocument,
  readStateForSave,
  writeDocumentParts,
  fremdeTeilDatei,
  zuordnungsZeile,
  planeTeilung,
  readCatalog,
  writeCatalog,
  scanPartFiles,
  scanOwnParts,
  teileNachNamen,
  rewritePartBase,
  rejoinDocument,
};
