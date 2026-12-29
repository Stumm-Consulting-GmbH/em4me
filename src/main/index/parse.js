// 4T-000977 (Epic 3E-000196): Datei-Parser des Backlinks-Index, herausgelöst aus
// src/main/backlinks.js. Extrahiert aus einer Markdown-Datei die Link-Treffer,
// Aliases, Heading-Slugs, Block-IDs, Tags, Frontmatter-Properties,
// Task-Zeilen und die Datensaetze einer Tabellen-Datei. Alle Funktionen sind zustandsfrei gegenüber dem Index (reine
// Eingabe → Ergebnis); die Eintrags-Pflege übernimmt build.js, die Leser der
// blockData-Sektion der .mdd-Begleitdatei liegen in block-data.js.
//
// 4T-001749 (Epic 3E-000289): Seither trägt der Treffer-Satz eine dritte
// Herkunft, den Verweis einer Canvas-Karte (`linkTyp: 'canvas'`). Die
// Fence-Schleife liest dafür die Info-Zeichenfolge; alles Übrige einer Fence
// bleibt übersprungen. Die Rückgabe-Form ist unverändert — die Treffer gehen in
// `hits` wie jeder andere Verweis.
//
// 4T-002013 (Epic 3E-000332): Die zweite benannte Ausnahme sind die
// Text-Zellen einer Fence `perspective-datatable`. Ihre Verweise und
// Schlagworte werden gelesen wie im Fließtext und gehen als gewöhnliche Treffer
// `wiki`/`md` und als Schlagworte in das Ergebnis.
// 4T-002023 (Epic 3E-000192): Ebenso die erste Angabe `table: [[Datei#^name]]`
// eines Diagramm-Blocks, als Treffer `linkTyp: 'wiki'` wie eine Einbettung.
//
// 4T-002072 (Epic 3E-000192): Die Block-Kennungen (`blockIds`) kommen aus der
// Heimat src/shared/block-anchors.js statt aus einer eigenen Zeilen-Prüfung.
// Damit kennt der Index auch den Namen aus der Kopf-Angabe `table:` einer
// Datentabelle, und Index, Einbettung und Panel sehen dieselben Kennungen.

'use strict';

const path = require('node:path');
const fs = require('node:fs');
// 4T-000050 (Epic 3E-000010): js-yaml fuer Frontmatter-Aliases-Auswertung
// (SAFE-Schema, kein Code-Eval).
const yaml = require('js-yaml');
// W-06 (4T-000310): Heading-Slug aus der gemeinsamen Quelle (Single Source),
// statt einer lokalen Kopie — verhindert Divergenz zwischen Backlinks-/
// Autocomplete-Ankern und dem Render-Pfad.
const { githubLikeSlug } = require('../../shared/markdown/slug.js');
// 4T-000336 (Epic 3E-000061): Unterseiten-Namens-Logik (U+2215-Trennzeichen,
// Slash-Uebersetzung, Expansion relativer Ziele) aus der gemeinsamen Quelle.
const { expandRelativeTarget, isRelativeTarget } = require('../../shared/subpages.js');
// 4T-000344 (Epic 3E-000062): Erkennungs-Bausteine (Link-Regexe, Inline-Code-
// Maskierung, Frontmatter-Grenze, Namens-Normalisierung) aus der gemeinsamen
// Quelle, damit Backlinks-Index und Rewrite-Kern dieselben Stellen als Link
// erkennen (keine duplizierten Patterns).
const {
  MD_EXT_RE,
  createWikiLinkRegex,
  isAreaLinkTarget,
  // 4T-002782 (Epic 3E-000392): Kürzel und Ziel eines Verknüpfungs-Verweises.
  splitAreaLink,
  createMdLinkRegex,
  mdLinkTargetFromMatch,
  maskInlineCode,
  frontmatterBodyStart,
  // 4T-002503 (Epic 3E-000403): die eine Regel fuer Verweise im Kopf-Block,
  // geteilt mit dem Umschreibe-Kern beim Umbenennen.
  kopfVerweisFunde,
  // 4T-001749 (Epic 3E-000289): Die Verweis-Angaben einer Canvas-Karte werden
  // an derselben Stelle erkannt wie Wiki- und Markdown-Links — eine Quelle fuer
  // Index, ausgehende Verweise und Umbenennungs-Nachzug.
  istCanvasFenceInfo,
  scanneKartenVerweise,
  kartenBeschriftung,
  // 4T-002517 (Epic 3E-000402): die Angabe `abfrage=` einer Dashboard-Kachel,
  // dieselbe Regel wie im Umschreibe-Kern und in den ausgehenden Verweisen.
  dashboardVerweisFunde,
} = require('../../shared/markdown/link-scan.js');
// 4T-003236: die abfragbaren Werte des Dateikopfs aus der gemeinsamen Quelle,
// aus der auch der Name einer Karteikarte entsteht (`karteikartenName`).
const { extractProperties } = require('../../shared/markdown/frontmatter-werte.js');
// 4T-001912 (Epic 3E-000360): die Zaun-Regel aus ihrer einen Heimat statt des
// geteilten Ausdrucks `FENCE_RE`, der allein das Zeichen verglich.
const { schliesstZaun, zaunOeffnung } = require('../../shared/markdown/fence-level.js');
// 4T-002023 (Epic 3E-000192): die Angabe `table:` eines Diagramm-Blocks, aus
// derselben Heimat wie im Diagramm-Kern und im Umbenennungs-Nachzug.
const {
  istDiagrammFenceInfo,
  scanneTabellenAngabe,
} = require('../../shared/markdown/perspective-chart-ref.js');
// 4T-000363 (Epic 3E-000067): Block-Anker-Regex aus der gemeinsamen, prozess-
// neutralen Quelle (Single Source). Dieselbe Definition nutzt der Renderer-
// Abgleich des Block-Metadaten-Panels, damit Index (`blockIds`) und Panel
// dieselben Anker als Block-Anker erkennen.
// 4T-002023: dazu die Prüfung der Anker-Kennung für den Namen im Diagramm-Block.
// 4T-002072: statt der Regex die Erfassung selbst, samt Kopf-Namen.
const { extractBlockAnchors, isValidBlockAnchorId } = require('../../shared/block-anchors.js');
// 4T-001529 (Epic 3E-000175): Adress-Schutz der Tag-Erkennung, geteilt mit dem
// Render-Pfad — eine Regel, zwei Aufrufer.
const {
  istInAdresse,
  isValidTag,
  maskiereFuerTagScan,
  TAG_RE,
} = require('../../shared/tag-erkennung.js');
// 4T-001510 (Epic 3E-000250): Der Index merkt sich, DASS eine Datei sich als
// Tabelle oder als Steckbrief der Datenbank erklärt — nie den Inhalt ihrer
// Definition. Begründung und beide Behälter-Schlüssel im Blatt-Modul.
const { datenbankMarken } = require('../../shared/database/behaelter.js');
// 4T-000502 (Epic 3E-000096): Marker-Kern fuer den TASKS-Scope der Abfrage —
// Task-Zeilen werden beim Indexieren als Roh-Zeilen gesammelt und erst im
// Query-Zweig zum Modell geparst (Index bleibt schlank, Re-Parse trivial).
const { parseTaskLine } = require('../../shared/tasks/task-markers.js');
// 4T-000348 (Epic 3E-000062): Hash fuer die Index-Persistenz (Cache-Absicherung
// des Parse-Ergebnisses).
const { hashText } = require('../documents/mdd-store.js');
// 4T-001610 (Epic 3E-000252): Datensaetze einer Tabellen-Datei. Zustandsfrei
// wie alles hier — die Definition eines Folge-Segments kommt als Argument
// herein; wer sie beschafft, steht im Erfassungs-Modul.
const { erfasseDatensaetze } = require('./datensatz-erfassung.js');
// 4T-001761 (Epic 3E-000253): Der Schalter, mit dem der Datensatz-Bestand ruht.
const { datensatzErfassungAktiv } = require('./index-schalter.js');
// 4T-002863 (Epic 3E-000449): Rumpf ohne private Kommentare, Regel eingeschleust.
const { zeilenOhneKommentare } = require('./index-kommentare.js');
// 4T-003267: Sprungziele der Überschriften wie in der Anzeige.
const { ankerAusQuellen } = require('./index-anker.js');
// 4T-003189: Kopf-Datei eines Folgeteils, als Bezug relativer Ziele.
const { bezugsDateiFuer } = require('./part-files.js');
const { PART_FRONTMATTER_KEY, parsePartValue } = require('../../shared/document-parts.js');
const { teilKontextAsync, teilKontextSync } = require('./teil-kommentare.js');
// 4T-002013 (Epic 3E-000332): Lage der Text-Zellen einer Datentabelle, die eine
// Quelle für Index, Umbenennungs-Nachzug, Schlagwort-Umbenennung und die
// ausgehenden Verweise der offenen Datei.
const {
  istDatentabellenFenceInfo,
  neuerZellZustand,
  zellScanZeile,
} = require('../../shared/markdown/perspective-datatable-cells.js');

// B-19 (4T-000181): Einzeldatei-Limit — groessere Dateien werden nicht
// geparst (Index bleibt funktionsfaehig, Datei traegt keine Links bei).
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
// 4T-003584: Kopf einer Datei über dem Limit. Gelesen wird zuerst der kleine
// Ausschnitt, der fast jeden Kopf fasst; ausgewertet wird ein Kopf bis zur
// Obergrenze, darüber zählen nur noch seine Zeilen (`markenAusZeilen`).
const KOPF_AUSSCHNITT_BYTES = 64 * 1024;
const MAX_KOPF_BYTES = 32 * 1024 * 1024;
// Der Abstand lässt Platz für Zählerstand und Paket-Angaben, die die Anwendung nach
// dem Speichern selbst im Kopf fortschreibt.
const MAX_KOPF_BEIM_SCHREIBEN = MAX_KOPF_BYTES - 64 * 1024;
// Zeilenweise gelesen wird höchstens so viel, wie die Anwendung selbst als einen
// Text halten könnte.
const MAX_ZEILEN_SUCHE_BYTES = 512 * 1024 * 1024;
const ZEILEN_BLOCK_BYTES = 4 * 1024 * 1024;
const KOPF_ENDE_ZEILE = /^(?:---|\.\.\.)\s*$/;
const MARKEN_ZEILE = /^[\s{?"']*db-(table|database)["']?\s*:/;
// Die Marken einer Datenbank, die auch eine große Datei trägt.
const DATENBANK_MARKEN = ['table', 'database'];
const SNIPPET_MAX = 120;
// 4T-000344 (Epic 3E-000062): eine Instanz je Modul-Ladung; lastIndex wird pro Zeile
// zurueckgesetzt (unveraendertes Verhalten der frueheren Modul-Konstante).
// MD_EXT_RE und FRONTMATTER_END_LINE kommen jetzt aus der gemeinsamen Quelle.
const WIKI_LINK_RE = createWikiLinkRegex();

// B-10 (4T-000175): Heading-Text vor dem Sluggen um Link-Syntax reduzieren,
// wie es der Renderer ueber den Token-Text effektiv tut: [[Ziel|Label]] ->
// Label, [[Ziel]] -> Ziel, [Text](url) -> Text. Seit 4T-003267 für den Text der
// umgebenden Überschrift einer Aufgabe und als Rückfall der Anker.
function reduceHeadingText(s) {
  return String(s || '')
    .replace(/\[\[([^\]\n|]+)\|([^\]\n]+)\]\]/g, '$2')
    .replace(/\[\[([^\]\n]+)\]\]/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
}

// 4T-000054: ATX-Heading-Erkennung (1-6 Hashes plus mind. ein Leerzeichen).
// Optionaler Trailing-Hash (`# Heading #`) wird abgeschnitten.
// 4T-002347 (Epic 3E-000184): aus der gemeinsamen Abschnitts-Heimat; der
// Export unten bleibt für bestehende Verbraucher.
const { HEADING_RE } = require('../../shared/markdown/heading-sections.js');

// 4T-003267: Zeile mit einer Verweis-Definition `[name]: ziel`; der Zerleger
// braucht sie für eine Überschrift mit `[Text][name]` (index-anker.js).
const VERWEIS_DEFINITION_RE = /^ {0,3}\[[^\]]+\]:\s/;

// 4T-001530 (Epic 3E-000175): TAG_RE, isValidTag und die Zeilen-Maskierung
// liegen seit diesem Vorgang in src/shared/tag-erkennung.js — dieselbe Quelle,
// aus der auch der Fundstellen-Ermittler der Tag-Umbenennung liest. Beide
// Namen werden unten unveraendert weiter exportiert, damit kein Aufrufer sich
// aendert.

// 4T-000344 (Epic 3E-000062): MD_LINK_RE (relative Markdown-Links) aus der
// gemeinsamen Quelle; eine Instanz je Modul-Ladung, lastIndex-Reset pro Zeile.
const MD_LINK_RE = createMdLinkRegex();
// 4T-002782 (Epic 3E-000392): Markdown-Verweis auf einen Anker im selben
// Dokument, `[Text](#abschnitt)` oder `[Text](<#Abschnitt Zwei>)`, die Form in
// spitzen Klammern auch mit Leerzeichen (Gruppe 1), die Form ohne sie bis zum
// ersten Leerraum (Gruppe 2); ein Titel in Anführungszeichen dahinter ist
// erlaubt. MD_LINK_RE fängt ihn nicht, weil er nur Ziele mit Markdown-Endung
// kennt; Bilder bleiben draußen wie in der Editor-Prüfung.
const MD_EIGEN_ANKER_RE =
  /(?<!!)\[[^\]\n]*\]\(\s*(?:<#([^<>\n]+)>|#([^)\s<>]+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g;

// 4T-003189: Der Name, gegen den ein relatives Unterseiten-Ziel aufgelöst wird.
// Ein Folgeteil eines geteilten Dokuments nennt dafür die Kopf-Datei, unter
// deren Pfad der Editor das Dokument zusammengesetzt führt; mit dem Namen der
// Teil-Datei zeigte `[[/Name]]` auf eine Unterseite, die es nie gibt.
// 4T-003273: Ob die Datei ein Folgeteil ist, entscheidet ihre Zuordnungs-Zeile
// (`kopfDaten` ist das gelesene Frontmatter-Objekt oder null), nicht ihr Name.
function dokumentBasename(filePath, kopfDaten) {
  const zeile = parsePartValue(kopfDaten ? kopfDaten[PART_FRONTMATTER_KEY] : null);
  return path.basename(bezugsDateiFuer(filePath, zeile)).replace(MD_EXT_RE, '');
}

// 4T-001749 (Epic 3E-000289): Ziel und Anker einer Verweis-Karte, nach
// **denselben Regeln wie der Wiki-Link-Scan** weiter unten. Die Gleichheit ist
// kein Zufall, sondern die Zusage: Ein Karten-Verweis soll dasselbe Ziel
// treffen wie derselbe Text in einem Wiki-Link oder einer Einbettung.
//
//   - Der Anker wird am ersten '#' abgetrennt; ein fuehrendes '^' bleibt im
//     Anker-String stehen (Block-Anker).
//   - Ein reiner Anker ohne Ziel ist kein Verweis auf eine andere Datei.
//   - Relative Unterseiten-Ziele ('/Name', '..') werden gegen den eigenen
//     Basename expandiert, damit der Index die aufgeloeste U+2215-Form traegt.
//   - Ein Verknuepfungs-Ziel ('@kuerzel:Ziel') zeigt aus dem Bereich hinaus und
//     bleibt wie dort ausdruecklich draussen.
//
// Ein Ziel mit '/'-Pfad wird **nicht** gesondert behandelt, sondern wie im
// Wiki-Scan unveraendert als `zielBasename` gefuehrt: Die Aufloesung in
// resolve.js kennt Namens-, Pfad- und Unterseiten-Form und entscheidet dort mit
// derselben Regel fuer beide Herkuenfte. Eine Markdown-Endung am Ziel stoert
// dabei nicht, weil die Aufloesung sie abschneidet.
function kartenZiel(eigenerName, wert) {
  const target = String(wert || '').trim();
  if (!target) return null;
  if (isAreaLinkTarget(target)) return null;
  let anker = null;
  let ziel = target;
  const hashIdx = target.indexOf('#');
  if (hashIdx >= 0) {
    anker = target.slice(hashIdx + 1).trim() || null;
    ziel = target.slice(0, hashIdx).trim();
  }
  if (!ziel) return null;
  if (isRelativeTarget(ziel)) {
    const expanded = expandRelativeTarget(eigenerName, ziel);
    if (!expanded) return null;
    ziel = expanded;
  }
  return { ziel, anker };
}

// 4T-003584: Die Datenbank-Marken aus den Zeilen eines Kopfs, der länger ist als die
// Obergrenze. Gelesen wird in Blöcken bis zum Ende des Kopfs, der Speicherbedarf
// bleibt damit gleich groß. Gesucht wird nur ASCII am Zeilen-Anfang; der Schnitt
// eines Blocks in einem Zeichen ist deshalb ohne Wirkung. Ein Text ohne Kopf-Ende
// hat keinen Kopf; endet die Suche vor dem Ende der Datei, gilt das Gefundene.
// `lies(puffer, ab, pos)` füllt den Puffer ab `ab` und liefert die Zahl der Bytes.
function markenAusZeilen(lies, size) {
  const gefunden = new Set();
  const puffer = Buffer.alloc(ZEILEN_BLOCK_BYTES);
  const bis = Math.min(size, MAX_ZEILEN_SUCHE_BYTES);
  let rest = '';
  let ersteZeile = true;
  for (let pos = 0; pos < bis;) {
    const n = lies(puffer, 0, pos);
    if (n === 0) throw new Error('Datei beim Lesen gekürzt');
    pos += n;
    const zeilen = (rest + puffer.toString('latin1', 0, n)).split('\n');
    // Von einer angeschnittenen Zeile zählt allein ihr Anfang.
    rest = pos < size ? zeilen.pop().slice(0, 4096) : '';
    for (const zeile of zeilen) {
      if (!ersteZeile && KOPF_ENDE_ZEILE.test(zeile)) return [...gefunden];
      ersteZeile = false;
      const treffer = MARKEN_ZEILE.exec(zeile);
      if (treffer) gefunden.add(treffer[1]);
    }
  }
  return bis < size ? [...gefunden] : [];
}

// 4T-003584: Die Datenbank-Marken einer Datei über dem Einzeldatei-Limit. Gelesen
// wird der Kopf-Block bis zu seinem Ende; die Marken selbst liest `parseContent`,
// damit für große und kleine Dateien dieselbe Regel gilt. Ein Kopf ohne Ende ist
// wie bei einer kleinen Datei keiner. Über der Obergrenze entscheiden die Zeilen;
// ein gewöhnliches Dokument, das mit einer Trennlinie beginnt, bleibt eines.
// Lese-Fehler gehen an den Aufrufer. Liefert die Marken als `ganz` oder als `zeilen`,
// je nachdem, ob der Kopf ganz ausgewertet ist.
function markenDesKopfs(lies, size, obergrenze) {
  const grenze = Math.min(size, obergrenze);
  for (let laenge = KOPF_AUSSCHNITT_BYTES; ; laenge *= 8) {
    const puffer = Buffer.alloc(Math.min(laenge, grenze));
    for (let ab = 0, n; ab < puffer.length; ab += n) {
      n = lies(puffer, ab, ab);
      // Während des Lesens gekürzt: ein Lese-Fehler, keine Datei ohne Marke.
      if (n === 0) throw new Error('Datei beim Lesen gekürzt');
    }
    let text = puffer.toString('utf8').replace(/^\uFEFF/, '');
    if (!text.startsWith('---')) return { ganz: [] };
    // Der Schnitt kann in einer Zeile oder einem Zeichen liegen: Nur ganze
    // Zeilen zählen, außer am Ende der Datei.
    if (puffer.length < size) text = text.slice(0, text.lastIndexOf('\n') + 1);
    const zeilen = text.split(/\r?\n/);
    if (zeilen.length > 1 && zeilen[0].trimEnd() !== '---') return { ganz: [] };
    const ende = frontmatterBodyStart(zeilen);
    if (ende > 0) {
      const { dbKinds } = parseContent('', zeilen.slice(0, ende).join('\n'));
      return { ganz: dbKinds.filter((marke) => DATENBANK_MARKEN.includes(marke)) };
    }
    if (puffer.length >= size) return { ganz: [] };
    if (puffer.length >= grenze) return { zeilen: markenAusZeilen(lies, size) };
  }
}

// Synchron auch im Einlesen: Fast immer genügt ein Ausschnitt.
function markenGrosserDatei(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const lies = (puffer, ab, pos) => fs.readSync(fd, puffer, ab, puffer.length - ab, pos);
    const kopf = markenDesKopfs(lies, fs.fstatSync(fd).size, MAX_KOPF_BYTES);
    return kopf.ganz || kopf.zeilen;
  } finally {
    fs.closeSync(fd);
  }
}

// 4T-003584: Die Marken, die der Index aus den Zeilen eines langen Kopfs liest, für
// einen Text, der geschrieben werden soll; null, wenn er den Kopf ganz auswertet.
// Gefragt vom Schutz der Definition, mit derselben Suche und derselben Byte-Sicht.
function zeilenMarken(text) {
  // Ein Zeichen belegt in UTF-8 höchstens drei Bytes je Code-Einheit.
  if (typeof text !== 'string' || text.length * 3 <= MAX_KOPF_BEIM_SCHREIBEN) return null;
  const bytes = Buffer.from(text, 'utf8');
  const lies = bytes.copy.bind(bytes);
  return markenDesKopfs(lies, bytes.length, MAX_KOPF_BEIM_SCHREIBEN).zeilen || null;
}

// Das Ergebnis einer Datei über dem Limit: leer bis auf die Datenbank-Marken.
function parseGrosseDatei(filePath) {
  return { ...parseContent(filePath, ''), hash: '', dbKinds: markenGrosserDatei(filePath) };
}

// Parst eine Datei und extrahiert alle Link-Treffer. Zielpfad wird beim
// Markdown-Link gegen das Datei-Verzeichnis aufgeloest und absolut gemacht.
// Wiki-Links speichern den Basename als ziel-Erwartung (ohne .md), Aufloesung
// passiert spaeter beim Lookup ueber die files-Map.
// 4T-000050: Liefert zusaetzlich die Aliases aus dem YAML-Frontmatter (Feld
// `aliases:`, Liste oder einzelner String). Wiki-Link- und Markdown-Link-
// Scan ueberspringt Frontmatter-Zeilen, damit YAML-Inhalte nicht als
// ausgehende Links indexiert werden.
// 4T-002502 (Epic 3E-000403): Ausnahme sind Wiki-Verweise als Werte der
// obersten Ebene und in Listen darunter; sie liest parseContent aus dem
// gelesenen YAML (kopfVerweisFunde aus link-scan.js, seit 4T-002503 dieselbe
// Regel wie im Umschreibe-Kern), nicht aus dem Zeilen-Scan.
function parseFile(filePath, segmentDefinition) {
  let content;
  try {
    // B-19 (4T-000181): Einzeldatei-Limit vor dem Lesen — uebergrosse
    // Dateien werden nicht geparst (leeres Ergebnis statt Speicherlast, seit
    // 4T-003584 bis auf die Marken der Datenbank).
    // 4T-001610: Die Leer-Form kommt aus dem Parser selbst statt aus einem
    // Literal. Zuvor stand sie hier und in der Async-Variante woertlich und
    // nannte weder `dbKinds` noch `tasks`; jeder neue Bestand haette dieselbe
    // Luecke ein drittes Mal aufgerissen.
    if (fs.statSync(filePath).size > MAX_FILE_BYTES) {
      return parseGrosseDatei(filePath);
    }
    content = fs.readFileSync(filePath, 'utf8');
  } catch {
    // B-11 (4T-000175): null = Lesefehler (Aufrufer behaelt bestehende
    // Index-Daten); eine leere Datei liefert dagegen ein leeres Ergebnis.
    return null;
  }
  // 4T-000348 (Epic 3E-000062): SHA-256 des Roh-Inhalts als Cache-Absicherung
  // mitfuehren (die Abgleich-Entscheidung bleibt mtime+size).
  const parsed = parseContent(
    filePath,
    content,
    segmentDefinition,
    teilKontextSync(filePath, content),
  );
  parsed.hash = hashText(content);
  return parsed;
}

// B-14 (4T-000181): Async-Variante fuer den Initial-Aufbau (kein Sync-IO im
// Main-Loop); der Parser-Kern ist mit dem Watcher-Pfad geteilt.
async function parseFileAsync(filePath, segmentDefinition) {
  let content;
  try {
    if ((await fs.promises.stat(filePath)).size > MAX_FILE_BYTES) {
      return parseGrosseDatei(filePath);
    }
    content = await fs.promises.readFile(filePath, 'utf8');
  } catch {
    return null;
  }
  const teilKontext = await teilKontextAsync(filePath, content);
  const parsed = parseContent(filePath, content, segmentDefinition, teilKontext);
  parsed.hash = hashText(content);
  return parsed;
}

// 4T-002863 (Epic 3E-000449): `teilKontext` trägt bei einem Teil eines
// geteilten Dokuments die Bereinigung, die am zusammengesetzten Dokument
// entstanden ist (teil-kommentare.js); `zeilen` null heißt dort «unverändert».
// Ohne ihn bereinigt der Parser den Rumpf der Datei selbst.
function parseContent(filePath, content, segmentDefinition, teilKontext) {
  // M-04 (4T-000173): UTF-8-BOM entfernen — gleicher Fix wie in file:read
  // (main.js). Ohne Strip schluege die Frontmatter-Erkennung in Zeile 1
  // fehl und Aliases/Tags der Datei fehlten im Index. \uFEFF explizit
  // statt literalem BOM-Zeichen im Regex (unsichtbar, Lint-Befund).
  content = content.replace(/^\uFEFF/, '');
  const dir = path.dirname(filePath);
  const rohZeilen = content.split(/\r?\n/);

  // 4T-000050: Frontmatter erkennen. Heuristik wie in src/shared/markdown/frontmatter.js:
  // Zeile 1 muss genau '---' sein, Schluss-Zeile '---' oder '...' an
  // exaktem Zeilenanfang. fmBodyStartLine ist die 0-basierte Index der
  // ersten Markdown-Zeile nach dem Frontmatter (oder 0, wenn kein
  // Frontmatter erkannt).
  // 4T-000344 (Epic 3E-000062): Frontmatter-Grenze aus der gemeinsamen Quelle, damit
  // Backlinks-Parser und Rewrite-Kern dieselbe Body-Grenze sehen. Der YAML-Parse
  // (Aliases/Tags) bleibt Backlinks-spezifisch.
  const fmBodyStartLine = frontmatterBodyStart(rohZeilen);
  // 4T-002863 (Epic 3E-000449): Ab hier liest der Index den Rumpf ohne private
  // Kommentare (index-kommentare.js), zeilentreu, der Kopf-Block bleibt roh.
  // `rohZeilen` bleibt für den Text einer Aufgabe, weil jeder Schreibweg ihn
  // als erwartete Zeile und als Grundlage der neuen Zeile nutzt; ein Kommentar
  // bleibt so beim Abhaken byte-genau stehen. Die Datensätze lesen weiter den
  // Rohtext: Deren Zellen mit Kommentar führt die Datentabelle selbst (4T-002797).
  const lines =
    teilKontext && !teilKontext.zeilen
      ? rohZeilen
      : zeilenOhneKommentare(rohZeilen, fmBodyStartLine, teilKontext && teilKontext.zeilen);
  const sichtbarerText = lines === rohZeilen ? content : lines.join('\n');
  let aliases = [];
  let properties = {};
  let dbKinds = [];
  // 4T-002502 (Epic 3E-000403): das gelesene Frontmatter-Objekt, fuer die
  // Verweis-Erfassung im Kopf-Block weiter unten (null ohne gueltigen Block).
  let kopfDaten = null;
  const tagsSet = new Set(); // Sammelt Inline- und Frontmatter-Tags (case-preserving)
  if (fmBodyStartLine > 0) {
    // YAML-Block ist lines[1 .. fmBodyStartLine-2] (Schluss-Zeile ausgeschlossen).
    const yamlText = lines.slice(1, fmBodyStartLine - 1).join('\n');
    try {
      const parsed = yaml.load(yamlText, { schema: yaml.JSON_SCHEMA });
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        kopfDaten = parsed;
        aliases = normalizeAliases(parsed.aliases);
        // 4T-000354 (Epic 3E-000065): abfragbare Frontmatter-Properties mitnehmen.
        properties = extractProperties(parsed);
        // 4T-001510 (Epic 3E-000250): Marken der Datenbank-Behälter mitnehmen.
        dbKinds = datenbankMarken(parsed);
        // 4T-000056: Frontmatter-Tags akzeptieren YAML-Liste, einzelnen String
        // oder mehrzeilige Liste. Normalisierungs-Funktion wird mit Aliases
        // geteilt.
        const fmTags = normalizeAliases(parsed.tags);
        for (const t of fmTags) {
          // Inline-Tags duerfen kein '/' am Anfang/Ende haben; gleicher Filter
          // fuer Frontmatter-Tags zur Konsistenz.
          if (t && !t.startsWith('/') && !t.endsWith('/')) {
            tagsSet.add(t);
          }
        }
      }
    } catch {
      // Parse-Fehler: keine Aliases/Tags, Body trotzdem ab Schluss-Zeile.
      aliases = [];
    }
  }
  // Einmal je Datei: der Name, gegen den ihre relativen Ziele gelten.
  const eigenerName = dokumentBasename(filePath, kopfDaten);

  const out = [];
  // 4T-002782 (Epic 3E-000392, V4): Zwei Arten von Verweisen, die nicht unter
  // den Treffern stehen, weil sie keine Datei dieses Bereichs nennen: Verweise
  // auf einen Anker im selben Dokument und Verweise in einen verknüpften
  // Bereich. Eigene Felder statt Treffer, damit Rückverweise, Verweis-Netz,
  // Verweis-Zahlen und das Nachziehen beim Umbenennen unverändert bleiben; sie
  // braucht allein die Liste der Verweise ohne Ziel (verweise-ohne-ziel.js).
  // Je Eintrag Zeile und Wortlaut, weil die Liste beides zeigt.
  const eigenAnkerVerweise = [];
  const verknuepfungsVerweise = [];
  // Dazu die Herkunft der Verweise aus einem schaltbaren Block, der in den
  // Treffern nicht von Fließtext zu unterscheiden ist: Dashboard-Kachel,
  // Diagramm-Angabe `table:` und Text-Zellen einer Datentabelle, je
  // `{ zeile, art: 'kachel' | 'diagramm' | 'datentabelle' }`. Die Liste lässt
  // sie aus, wenn ihre Erweiterung ausgeschaltet ist (dann ist der Block
  // gewöhnlicher Code). Eine Block-Zeile trägt nur Verweise dieses Blocks,
  // weil Fließtext und Block sich keine Zeile teilen; die Zeile bestimmt die
  // Herkunft also eindeutig.
  const blockVerweise = [];
  // 4T-000054: Pro Datei zusaetzlich Heading-Slugs und Block-IDs sammeln,
  // damit existingWikiTargets Anker-Prueferungen machen kann. Fenced-
  // Code-Bloecke werden uebersprungen, damit Markdown-Beispiele im Code
  // nicht als echte Headings/Block-IDs zaehlen.
  // 4T-003267: Gesammelt werden die Quellzeilen der Überschriften; die Anker
  // bildet nach der Schleife der Zerleger der Anzeige (index-anker.js).
  const ueberschriftenQuellen = [];
  const verweisDefinitionen = [];
  const rueckfallAnker = [];
  const blockIds = [];
  // 4T-000502 (Epic 3E-000096): Task-Zeilen fuer den TASKS-Scope der Abfrage —
  // Roh-Zeile plus Zeilennummer plus Text der umgebenden Ueberschrift
  // (heading-Feld des Evaluators). Modell-Parsing erst im Query-Zweig.
  const tasks = [];
  let currentHeading = null;
  // 4T-001912 (Epic 3E-000360): die Öffnung des offenen Code-Blocks (Zeichen und
  // Länge, aus fence-level.js), sonst null.
  let offen = null;
  // 4T-001749 (Epic 3E-000289): Steht die offene Fence unter der Canvas-Marke?
  // Der Uebersprung bleibt, aber die Verweis-Angaben ihrer Karten werden
  // gelesen — siehe die Begruendung an der Schleife.
  let inCanvasFence = false;
  // 4T-002013 (Epic 3E-000332): Zeilen-Zustand der offenen Datentabelle, sonst
  // null. Er kennt die Spalten-Typen, um die Text-Zellen jeder Datenzeile zu
  // finden.
  let zellZustand = null;
  // 4T-002023 (Epic 3E-000192): Steht die offene Fence unter der Diagramm-Marke,
  // und ist ihre wirksame Angabe `table:` schon vorbei?
  let inChartFence = false;
  let tabelleGesehen = false;

  // B-10 (4T-000175): Slug-Deduplizierung mit angehängter Nummer (x, x-1,
  // x-2 …). Seit 4T-003267 nur noch der Rückfall für den Fall, dass der Zerleger
  // keine passende Antwort gibt.
  const slugCounts = new Map();
  const pushHeadingSlug = (rawText, quelle) => {
    // 4T-000502: laufender Ueberschrifts-Text fuer die Task-Zeilen-Zuordnung.
    currentHeading = reduceHeadingText(rawText).trim() || null;
    ueberschriftenQuellen.push(quelle);
    const slug = githubLikeSlug(reduceHeadingText(rawText));
    const n = slugCounts.get(slug) || 0;
    slugCounts.set(slug, n + 1);
    rueckfallAnker.push(n === 0 ? slug : `${slug}-${n}`);
  };

  // 4T-002502 (Epic 3E-000403): Aufnahme eines Wiki-Link-Treffers
  // (WIKI_LINK_RE-Match), geteilt zwischen dem Zeilen-Scan des Koerpers und
  // den Verweisen im Kopf-Block — eine Regel fuer Anzeige-Text, Anker und
  // Ziel-Normalisierung, zwei Aufrufer. Die Regeln selbst sind unveraendert aus
  // dem Zeilen-Scan herausgezogen.
  const nimmWikiTreffer = (m, lineNum, snippetZeile) => {
    // B-09 (4T-000175): escapte Pipe in Tabellen-Zellen ([[Ziel\|Label]])
    // laesst das Capture mit '\' enden — abschneiden wie im preload.
    const target = m[1].trim().replace(/\\$/, '');
    if (!target) return;
    // 4T-002782: Wortlaut samt Ausrufezeichen einer Einbettung.
    const wortlaut =
      (typeof m.input === 'string' && m.input[m.index - 1] === '!' ? '!' : '') + m[0];
    // 4T-001451 (Epic 3E-000190): Ein Verknuepfungs-Link [[@kuerzel:Ziel]]
    // zeigt in einen anderen Bereich. Der Index kennt genau eine Wurzel je
    // Eintrag (resolveRootInfo), und die eingehende Richtung bleibt in Stufe 1
    // ausdruecklich draussen (E3) — als lokales Ziel gedeutet entstuende hier
    // ein Verweis auf eine Datei namens @kuerzel:Ziel, die es nie gibt.
    // 4T-002782: Er wird stattdessen im eigenen Feld geführt, mit dem Ziel
    // samt Anker, wie die Editor-Prüfung ihn zur Beurteilung schickt.
    if (isAreaLinkTarget(target)) {
      const { prefix, target: ziel } = splitAreaLink(target);
      verknuepfungsVerweise.push({ zeile: lineNum, wortlaut, prefix, ziel });
      return;
    }
    // Anker im Wiki-Link: [[Foo#anker]] -> ziel=Foo, anker=anker.
    // Auch [[#Anker]] (reiner Anker im selben Doc) wird erkannt, aber
    // als ausgehender Backlink uebersprungen — ein interner Anker ist
    // kein Verweis auf eine andere Datei.
    let anker = null;
    let ziel = target;
    const hashIdx = target.indexOf('#');
    if (hashIdx >= 0) {
      anker = target.slice(hashIdx + 1).trim() || null;
      ziel = target.slice(0, hashIdx).trim();
    }
    if (!ziel) {
      // 4T-000054: reiner Anker — kein externer Backlink. 4T-002782: aber ein
      // Verweis auf einen Anker im selben Dokument, im eigenen Feld.
      if (anker) eigenAnkerVerweise.push({ zeile: lineNum, wortlaut, anker, art: 'wiki' });
      return;
    }
    // 4T-000336 (Epic 3E-000061): relative Unterseiten-Ziele ('/Name', '..')
    // gegen den eigenen Basename expandieren — der Index traegt dann die
    // aufgeloeste U+2215-Form, damit Backlinks auf Unterseiten entstehen.
    if (isRelativeTarget(ziel)) {
      const expanded = expandRelativeTarget(eigenerName, ziel);
      if (!expanded) return; // '..' auf Top-Level — kein aufloesbares Ziel
      ziel = expanded;
    }
    out.push({
      zeile: lineNum,
      linkTyp: 'wiki',
      zielBasename: ziel,
      zielAbsolut: null,
      anker,
      snippet: shortSnippet(snippetZeile),
    });
  };

  // 4T-002013 (Epic 3E-000332): Der Scan-Rumpf für Verweise und Schlagworte
  // einer Zeile, geteilt zwischen Fließtext und Text-Zellen der Datentabelle
  // statt kopiert. `line` ist die zu durchsuchende Zeile (im Fließtext die
  // Zeile selbst, in der Datentabelle die auf ihre Text-Zellen maskierte
  // Zeile), `snippetZeile` die Roh-Zeile für den Ausschnitt eines Treffers.
  // Offsets der Maskierungen bleiben längengleich; gelesen wird hier nur die
  // Zeilennummer.
  const scanneVerweiseUndSchlagworte = (line, lineNum, snippetZeile) => {
    // 4T-000060 / B-07 (4T-000175): Link- und Tag-Scans laufen auf der inline-code-
    // maskierten Zeile (Offsets bleiben erhalten), damit `[[Beispiel]]` in
    // Inline-Code keinen Backlink erzeugt. Maskierungs-Logik liegt seit 4T-000344
    // in der gemeinsamen Quelle (link-scan.js).
    const lineForLinks = maskInlineCode(line);
    // B-08 (4T-000175): Wiki-Link-Spannen vor dem Tag-Scan maskieren, damit
    // [[#Heading]] bzw. [[Ziel#Anker]] nicht als Tag indexiert wird.
    // 4T-000202: ebenso {...}-Attribut-Bloecke (markdown-it-attrs) — '#id'
    // darin ist eine ID-Angabe, kein Tag (Konsistenz zum
    // insideAttrBlock-Guard im tagsPlugin).
    // 4T-001530: Die Maskierung liegt in der geteilten Quelle; sie schliesst
    // die Inline-Code-Maskierung mit ein, die `lineForLinks` fuer den
    // Link-Scan bereits vorgenommen hat (idempotent).
    const lineForTags = maskiereFuerTagScan(line);
    TAG_RE.lastIndex = 0;
    let tagMatch;
    while ((tagMatch = TAG_RE.exec(lineForTags)) !== null) {
      const tag = tagMatch[1];
      // 4T-001529 (Epic 3E-000175): Fragment-Bezeichner einer Web-Adresse sind
      // kein Tag. Die Pruefung steht hier und nicht im Regex, weil sie das
      // ganze Wort vor der Raute liest — ein Lookbehind fester Laenge sieht
      // genau so weit zurueck, wie er geschrieben ist, und die Adresse ist
      // beliebig lang. Genau daran ist der bisherige Schutz `(?<!\]\()`
      // gescheitert.
      if (istInAdresse(lineForTags, tagMatch.index)) continue;
      // 4T-000060: Hex-Codes, reine Zahlen und Slash-Randlagen filtern.
      if (isValidTag(tag)) {
        tagsSet.add(tag);
      }
    }

    // Wiki-Links
    WIKI_LINK_RE.lastIndex = 0;
    let m;
    while ((m = WIKI_LINK_RE.exec(lineForLinks)) !== null) {
      nimmWikiTreffer(m, lineNum, snippetZeile);
    }
    // Markdown-Links
    MD_LINK_RE.lastIndex = 0;
    while ((m = MD_LINK_RE.exec(lineForLinks)) !== null) {
      // 4T-000476 (Epic 3E-000088): Ziel/Anker über den Form-Helfer lesen — die
      // Regex erfasst seit 4T-000476 auch die <…>-Form mit Leerzeichen im Ziel.
      const { target: linkTarget, anchor: anker } = mdLinkTargetFromMatch(m);
      // Externe Links rausfiltern, falls Regex doch mal greift.
      if (/^[a-z]+:\/\//i.test(linkTarget) || linkTarget.startsWith('//')) continue;
      // B-05 (4T-000175): %-kodierte Ziele ([Text](Mein%20Ziel.md)) wie der
      // Klick-Pfad dekodieren, sonst entstehen fuer sie nie Backlinks.
      // Bei ungueltiger Kodierung unkodiert weiterverarbeiten.
      let decodedTarget = linkTarget;
      try {
        decodedTarget = decodeURI(linkTarget);
      } catch {
        /* unkodiert */
      }
      let absolute;
      try {
        absolute = path.resolve(dir, decodedTarget);
      } catch {
        continue;
      }
      out.push({
        zeile: lineNum,
        linkTyp: 'md',
        zielBasename: null,
        zielAbsolut: absolute,
        anker,
        snippet: shortSnippet(snippetZeile),
      });
    }
    // 4T-002782 (Epic 3E-000392): Markdown-Verweise auf einen Anker im selben
    // Dokument, auf derselben maskierten Zeile wie die Treffer oben.
    MD_EIGEN_ANKER_RE.lastIndex = 0;
    while ((m = MD_EIGEN_ANKER_RE.exec(lineForLinks)) !== null) {
      const anker = (m[1] !== undefined ? m[1] : m[2]).trim();
      if (anker) eigenAnkerVerweise.push({ zeile: lineNum, wortlaut: m[0], anker, art: 'md' });
    }
  };

  // 4T-002502 (Epic 3E-000403): Wiki-Verweise im Kopf-Block zaehlen wie
  // Verweise im Koerper (Rueckverweise, Graph, Verweis-Index, Verweis-Felder
  // der Abfrage). Gelesen werden Zeichenketten-Werte der obersten Ebene und
  // Zeichenketten-Eintraege von Listen der obersten Ebene — derselbe Schnitt
  // wie bei den abfragbaren Properties; verschachtelte Objekte bleiben draussen.
  // Ein nackter Wert `[[Ziel]]` ist in YAML eine verschachtelte Liste und
  // traegt deshalb, wie yaml.load ihn liefert, keinen Verweis bei.
  // Fundstelle ist die Roh-Zeile des Kopf-Blocks, in der der Verweis steht.
  if (kopfDaten) {
    for (const fund of kopfVerweisFunde(kopfDaten, lines, fmBodyStartLine)) {
      nimmWikiTreffer(fund.match, fund.zeilenIndex + 1, lines[fund.zeilenIndex]);
    }
  }

  // 4T-002517 (Epic 3E-000402): Die Angabe `abfrage=` einer Dashboard-Kachel
  // nennt eine Abfrage-Datei und zaehlt als Verweis dorthin, mit der Marker-Zeile
  // der Kachel als Fundstelle. Erkannt ueber den Format-Kern (link-scan-dashboard.js);
  // die Ziel-Formen sind die von `doc=` einer Canvas-Karte (kartenZiel), der Typ
  // ist 'wiki' wie bei der Angabe `table:` eines Diagramm-Blocks. Ein Ziel, das
  // sich nicht aufloesen laesst, bleibt ein offener Verweis wie im Koerper. Wie bei
  // der Canvas ohne Kopplung an den Schalter der Erweiterung.
  const dashboardFunde = new Map(
    dashboardVerweisFunde(lines, fmBodyStartLine).map((f) => [f.zeilenIndex, f]),
  );

  for (let i = fmBodyStartLine; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    // Fenced-Code-Tracking. 4T-001912 (Epic 3E-000360): nach der Zaun-Regel aus
    // fence-level.js — ein Block endet allein an einer Zeile desselben Zeichens,
    // mindestens so lang wie die öffnende, ohne Sprach-Angabe. Bis dahin endete
    // er an jeder Zaun-Zeile desselben Zeichens, und der Rest eines äußeren
    // Blocks mit längerem Zaun kam als gewöhnlicher Text in den Index. Eine
    // Zaun-Zeile im Block, die ihn nicht schließt, bleibt wie bisher
    // übersprungen.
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
      // 4T-001749 (Epic 3E-000289): Die Info-Zeichenfolge wurde hier bisher
      // nirgends gelesen. Sie ist die einzige Stelle, an der eine Fence sagt,
      // was sie ist — und damit die Voraussetzung dafuer, die Canvas-Fence
      // von jeder anderen zu unterscheiden. Vorbild: src/shared/mindmap-core.js
      // und src/shared/document-split.js lesen sie fuer dieselbe Fence. Seit
      // 4T-001912 kommt sie als Sprache aus der Öffnung.
      inCanvasFence = istCanvasFenceInfo(zaun.sprache);
      zellZustand = istDatentabellenFenceInfo(zaun.sprache) ? neuerZellZustand() : null;
      inChartFence = istDiagrammFenceInfo(zaun.sprache);
      tabelleGesehen = false;
      continue;
    }
    if (offen) {
      const kachel = dashboardFunde.get(i);
      if (kachel) {
        const ziel = kartenZiel(eigenerName, kachel.wert);
        if (ziel) {
          out.push({
            zeile: lineNum,
            linkTyp: 'wiki',
            zielBasename: ziel.ziel,
            zielAbsolut: null,
            anker: ziel.anker,
            snippet: shortSnippet(line),
          });
          blockVerweise.push({ zeile: lineNum, art: 'kachel' }); // 4T-002782
        }
        continue;
      }
      // 4T-001749 (Epic 3E-000289): Innerhalb einer Fence `perspective-canvas`
      // traegt die Marker-Zeile einer Karte mit `doc="…"` einen Verweis auf ein
      // Dokument. Er wird gelesen wie ein Wiki-Link und geht als gewoehnlicher
      // Treffer nach `hits`; Kanten-Bau, Rueckverweise und Graph tragen ihn
      // damit ohne Aenderung an ihrer Form.
      //
      // **Alles Uebrige der Fence bleibt uebersprungen. Das ist eine benannte
      // Grenze:** Ein Wiki-Link im eigenen Text einer Karte erzeugt weiterhin
      // keine Kante — wie bisher und wie in jeder anderen Fence.
      //
      // **`bild=` erzeugt keinen Treffer** (Entscheidung F4 des Product Owners
      // vom 2026-09-12): Bilder haben im Verweis-Graph keinen Knoten, und
      // `![](…)` im Fliesstext hat ebenfalls keine Kante.
      //
      // **Keine Kopplung an den Schalter der Erweiterung.** Der Index ist
      // zustandsfrei und gilt fuer alle Fenster einer Wurzel; was in der Datei
      // steht, steht darin, unabhaengig davon, ob eine Sitzung die Canvas
      // gerade anzeigt. Der Schalter regelt die Anzeige, nicht den Inhalt.
      // Die eine benannte Ausnahme ist die Erweiterung «Kommentare» (4T-002863,
      // Epic 3E-000449): Ein privater Kommentar ist kein Inhalt, den die Anzeige
      // nur anders darstellt, sondern Text, der nach außen nicht erscheinen
      // soll. Dort folgt der Index dem Schalter (index-kommentare.js).
      // Die zweite sind die Sprungziele der Überschriften (4T-003267): Sie
      // müssen die sein, die die Anzeige beim Stand ihrer Erweiterungen setzt.
      if (inCanvasFence) {
        // Wirksam ist das LETZTE Vorkommen je Name — so entscheidet der
        // Canvas-Kern, dessen `attrs` beim zweiten Vorkommen ueberschreibt.
        const angabe = scanneKartenVerweise(line)
          .filter((a) => a.name === 'doc')
          .pop();
        const ziel = angabe ? kartenZiel(eigenerName, angabe.wert) : null;
        if (ziel) {
          out.push({
            zeile: lineNum,
            linkTyp: 'canvas',
            zielBasename: ziel.ziel,
            zielAbsolut: null,
            anker: ziel.anker,
            snippet: shortSnippet(kartenBeschriftung(lines, i) || line),
          });
        }
      } else if (inChartFence && !tabelleGesehen) {
        // 4T-002023 (Epic 3E-000192): Die erste Angabe `table:` eines
        // Diagramm-Blocks nennt mit `[[Datei#^name]]` eine Tabelle in einem
        // anderen Dokument und zaehlt als Verweis dorthin wie eine Einbettung —
        // derselbe Typ, dieselben Ziel-Regeln wie der Karten-Verweis oben. Nur
        // die erste Angabe, weil allein sie im Diagramm wirkt; `^name` im
        // selben Dokument und ein Ziel `@kuerzel:` erzeugen keinen Treffer.
        const angabe = scanneTabellenAngabe(line);
        if (angabe) {
          tabelleGesehen = true;
          const ziel =
            angabe.form === 'other' && isValidBlockAnchorId(angabe.name)
              ? kartenZiel(eigenerName, `${angabe.datei}#^${angabe.name}`)
              : null;
          if (ziel) {
            out.push({
              zeile: lineNum,
              linkTyp: 'wiki',
              zielBasename: ziel.ziel,
              zielAbsolut: null,
              anker: ziel.anker,
              snippet: shortSnippet(line),
            });
            blockVerweise.push({ zeile: lineNum, art: 'diagramm' }); // 4T-002782
          }
        }
      }
      // 4T-002013 (Epic 3E-000332): In einer Datentabelle zählen Verweise und
      // Schlagworte der Text-Zellen wie im Fließtext (Weg B, Entscheidung F1 b
      // des Product Owners vom 2026-09-28: Wiki-Verweise, Markdown-Links und
      // Schlagworte). Die Scan-Zeile trägt nur die Text-Zellen; Kopfzeilen,
      // Zahl-, Datum-, Uhrzeit-, Wahrheitswert- und berechnete Spalten fallen
      // heraus, und kein Treffer überspannt eine Zellgrenze. Aus Zellen
      // entstehen bewusst keine Überschriften, Block-Anker und Aufgaben-Zeilen.
      //
      // **Keine Kopplung an den Schalter der Erweiterung**, aus demselben Grund
      // wie bei der Canvas oben: Der Nachzug beim Umbenennen darf nicht davon
      // abhängen, ob die Anzeige gerade an ist, sonst bräche der Verweis beim
      // Wiedereinschalten. Die Ausnahme «Kommentare» oben gilt auch hier.
      if (zellZustand) {
        const scanZeile = zellScanZeile(zellZustand, line);
        if (scanZeile !== null) {
          // 4T-002782: Herkunft «Datentabelle» für jede Zeile, aus deren
          // Text-Zellen ein Verweis hervorgeht (Treffer oder eigenes Feld).
          const vorher = out.length + eigenAnkerVerweise.length + verknuepfungsVerweise.length;
          scanneVerweiseUndSchlagworte(scanZeile, lineNum, line);
          const nachher = out.length + eigenAnkerVerweise.length + verknuepfungsVerweise.length;
          if (nachher > vorher) blockVerweise.push({ zeile: lineNum, art: 'datentabelle' });
        }
      }
      continue;
    }

    // 4T-000054: Heading-Erkennung (ATX).
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      pushHeadingSlug(headingMatch[1], line);
    } else if (line.trim() !== '' && i + 1 < lines.length) {
      // B-10 (4T-000175): Setext-Headings (Text-Zeile mit ===- bzw. ----
      // Unterstreichung). Heuristik: '-'-Marker nur, wenn die Text-Zeile
      // nicht selbst Listen-/Quote-/Tabellen-Syntax ist (sonst waere es
      // ein Thematic Break bzw. eine Tabellen-Trennzeile).
      const next = lines[i + 1];
      const isEq = /^\s{0,3}=+\s*$/.test(next);
      const isDash = /^\s{0,3}-+\s*$/.test(next) && !/^\s*([-*+]\s|\d+[.)]\s|>|\||#)/.test(line);
      if (isEq || isDash) pushHeadingSlug(line, `${line}\n${next}`);
    }
    if (VERWEIS_DEFINITION_RE.test(line)) verweisDefinitionen.push(line);

    // 4T-000502 (Epic 3E-000096): Task-Zeilen sammeln (Checkbox-Zeilen laut
    // Marker-Kern; der Global Filter wird bewusst erst im Query-Zweig
    // angewandt, damit eine Filter-Aenderung keinen Index-Neuaufbau braucht).
    // Schnelle Kandidaten-Vorpruefung vor dem vollen Zeilen-Parse.
    if (TASK_CANDIDATE_RE.test(line) && parseTaskLine(line) !== null) {
      // 4T-002863: `text` ist die rohe Zeile (Schreibwege), `sichtbar` die
      // Zeile ohne Kommentar für Anzeige, Abfrage und Erinnerung, nur wenn
      // sie sich unterscheidet.
      const roh = rohZeilen[i];
      tasks.push(
        roh === line
          ? { zeile: lineNum, text: line, heading: currentHeading }
          : { zeile: lineNum, text: roh, sichtbar: line, heading: currentHeading },
      );
    }

    scanneVerweiseUndSchlagworte(line, lineNum, line);
  }
  const headings = ankerAusQuellen(ueberschriftenQuellen, verweisDefinitionen) ?? rueckfallAnker;
  // 4T-002072 (Epic 3E-000192): Block-Kennungen aus der Heimat, über den
  // BOM-bereinigten Text — Anker am Zeilenende samt dem Namen aus der
  // Kopf-Angabe `table:` einer Datentabelle, ohne Frontmatter und Code-Blöcke,
  // jede Kennung einmal. Wie die übrigen Kennungen schalter-unabhängig.
  blockIds.push(...extractBlockAnchors(sichtbarerText).order);
  // 4T-001610: `recordDefSig` steht nur bei einem Folge-Segment und nennt die
  // Definition, gegen die zugeordnet wurde; der Zwischenspeicher vergleicht sie.
  //
  // 4T-001761 (Epic 3E-000253, Entscheidung E-B): Im Aus-Zustand der
  // Erweiterung «Datenbank» ruht der Datensatz-Bestand — der Index führt dann
  // keine Kennungen, keine Schlüssel und keine Anzeige-Formen mehr, und der
  // Speicher dafür bleibt frei. Die **Marken** der Tabellen-Datei (`dbKinds`
  // oben) werden weiter erfasst: Sie kosten je Datei einen Blick ins
  // Frontmatter und tragen den Suchraum-Schnitt sowie die Verweis-Regel, die
  // beide im Aus-Zustand bestehen bleiben (Entscheidung E-C).
  const erfasst = datensatzErfassungAktiv() ? erfasseDatensaetze(content, segmentDefinition) : null;
  return {
    hits: out,
    aliases,
    headings,
    blockIds,
    tags: [...tagsSet],
    properties,
    dbKinds,
    tasks,
    records: erfasst ? erfasst.records : [],
    recordDefSig: erfasst ? erfasst.defSignatur : null,
    eigenAnkerVerweise,
    verknuepfungsVerweise,
    blockVerweise,
    // Stand der Teile und die Geschwister, die neu einzulesen sind (build.js).
    ...(teilKontext
      ? { teilStand: teilKontext.stand, kommentarGeschwister: teilKontext.geschwister }
      : {}),
  };
}

// 4T-000502 (Epic 3E-000096): schnelle Kandidaten-Vorpruefung fuer Task-Zeilen
// (Aufzaehlungszeichen plus '['), bevor der volle Marker-Kern-Parse laeuft.
const TASK_CANDIDATE_RE = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[/;

// 4T-000050: Normalisiert das aliases-Feld eines Frontmatter-Objekts zu einer
// Array<string>-Liste. Akzeptierte YAML-Formen:
//   aliases: MV                    -> ['MV']
//   aliases: [MV, Viewer]          -> ['MV', 'Viewer']
//   aliases:
//     - MV
//     - Viewer                     -> ['MV', 'Viewer']
// Einzelne Werte werden getrimmt; leere Strings, null/undefined und Nicht-
// Strings ausgefiltert.
function normalizeAliases(raw) {
  if (raw === null || raw === undefined) return [];
  if (typeof raw === 'string') {
    const v = raw.trim();
    return v ? [v] : [];
  }
  if (Array.isArray(raw)) {
    const out = [];
    for (const item of raw) {
      if (typeof item === 'string') {
        const v = item.trim();
        if (v) out.push(v);
      }
    }
    return out;
  }
  return [];
}

function shortSnippet(line) {
  const trimmed = line.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= SNIPPET_MAX) return trimmed;
  return trimmed.slice(0, SNIPPET_MAX - 1) + '…';
}

module.exports = {
  HEADING_RE,
  TAG_RE,
  isValidTag,
  parseFile,
  parseFileAsync,
  parseContent,
  zeilenMarken,
};
