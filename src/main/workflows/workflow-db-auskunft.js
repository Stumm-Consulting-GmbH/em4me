// 4T-002544 (Epic 3E-000368): Die Auskunft über den Datenbank-Bestand eines
// Bereichs für die Prüfung der Workflow-Zeilen (Ausführungs-Entscheidung 4 der
// Konzept-Runde 4T-002543: Der Prüfer fragt nach den Tabellen und ihren
// Feldern, wie bei den Namen von Workflows und Makros).
//
// **Ein Kanal, eine Antwort.** Der Prüfer im Fenster ist synchron; er bekommt
// den Bestand einmal je Stand über `workflow:dbCatalog` und fragt danach ohne
// Kanal (`src/shared/workflows/workflow-db-lookup.js`). Die Auskunft trägt je
// Tabelle Name, Pfad, Feld-Namen und seit 4T-002692 die Ablage-Form
// (`storage`) samt den Karteikarten (`cards`), je Abfrage-Datei, ob sie auswertbar ist,
// ob sie Datensätze als Tabelle liefert, ob sie gruppiert und welche eine
// Tabelle sie nennt. Die beiden Kanäle der Datenbank (`database:overview` und
// `database:table`) hätten dafür einen Aufruf je Tabelle verlangt und die
// Abfrage-Dateien nicht ausgelegt; dieser Kanal liest denselben Katalog
// (`table-catalog.js`) und dieselbe Auslegung der Abfrage-Datei wie die
// Listen-Auskunft (`listen-auskunft.js`), damit es keine zweite Antwort gibt.
//
// Pfade sind relativ zur Bereichs-Wurzel mit `/`, damit das Fenster sie mit
// der Angabe einer Befehls-Zeile vergleichen kann.
//
// **Die Karteikarten einer Kartei-Tabelle** (4T-002692, Nacharbeit): Eine
// Tabelle mit `storage: 'cards'` trägt `cards`, die Datei-Namen ihrer
// Karteikarten, wie sie der Index führt (`recordsPerFile`, Einträge mit
// `kartei` aus `karteikarten-erfassung.js`). Damit erkennt der Prüfer eine
// Karteikarte am Bestand und nicht am Ordner: Masken-, Abfrage- und
// Steckbrief-Dateien und Dokumente ohne Kennung im Ordner der Tabelle stehen
// nicht darin. Nur der Name und nicht der Pfad, weil eine Karteikarte immer im
// Ordner ihrer Tabelle liegt; das hält die Liste bei 1000 Karten um 20 KB.
//
// Electron-frei; Dateizugriff und Sicht kommen herein.
'use strict';

const path = require('node:path');
const {
  abfrageDateien,
  markierteDateien,
  tabellenDefinition,
} = require('../database/table-catalog.js');
const { abfrageDesTextes, tabelleDerAbfrage } = require('../database/listen-auskunft.js');
const { liesAbfrageText } = require('../database/abfrage-text.js');
const { checkRecordsQuery } = require('../index/query-records.js');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { parseQuery } = require('../../shared/query/perspective-query.js');
const { isGroupedTable } = require('../../shared/query/query-functions.js');
const { pathCompareKey } = require('../../shared/platform.js');

function relativ(wurzel, absPfad) {
  return path.relative(wurzel, absPfad).split(path.sep).join('/');
}

// Die Auslegung einer Abfrage-Datei mit genau einem Block.
function auslegung(text) {
  const abfrage = abfrageDesTextes(extractFrontmatter(text).body);
  const geparst = abfrage === null ? null : parseQuery(abfrage);
  if (!geparst || !geparst.ok) return { state: 'invalid' };
  const { ast } = geparst;
  if (ast.scope === 'records' && checkRecordsQuery(ast).error) return { state: 'invalid' };
  return {
    state: 'ok',
    records: ast.scope === 'records' && ast.type === 'table',
    grouped: isGroupedTable(ast),
    table: tabelleDerAbfrage(abfrage),
  };
}

/**
 * Die Auskunft über Tabellen und Abfrage-Dateien eines Bereichs.
 *
 * @param {object} p Parameter.
 * @param {string} p.wurzel Bereichs-Wurzel.
 * @param {object} p.sicht Index-Sicht der Wurzel (`datenbankSicht`).
 * @param {object} p.fsp Dateizugriff (`stat`, `readFile`).
 * @param {Map} p.cache Zwischenspeicher des Katalogs.
 * @param {Function} [p.bufferTextFor] ungespeicherter Stand vor der Platte.
 * @returns {Promise<{tables: object[], queries: object[]}>}
 */
// 4T-002692: je Kartei-Tabelle (Vergleichs-Schlüssel ihres Pfads) die
// Datei-Namen ihrer Karteikarten aus dem Index, sortiert.
function karteikartenDerSicht(sicht) {
  const karten = new Map();
  for (const [absPfad, records] of (sicht && sicht.recordsPerFile) || []) {
    const kartei = Array.isArray(records) && records[0] ? records[0].kartei : null;
    if (typeof kartei !== 'string' || kartei === '') continue;
    const schluessel = pathCompareKey(kartei);
    if (!karten.has(schluessel)) karten.set(schluessel, []);
    karten.get(schluessel).push(path.basename(absPfad));
  }
  for (const namen of karten.values()) namen.sort();
  return karten;
}

async function workflowDbAuskunft({ wurzel, sicht, fsp, cache, bufferTextFor = null }) {
  const tables = [];
  const karten = karteikartenDerSicht(sicht);
  for (const absPfad of markierteDateien(sicht).tabellen) {
    const definition = await tabellenDefinition({
      sicht,
      status: 'ready',
      tabelle: absPfad,
      fsp,
      cache,
      bufferTextFor,
    });
    if (!definition.gefunden) continue;
    // 4T-002692: die Ablage-Form aus der Definition (`parseTableDefinition`
    // setzt sie immer, `'table'` oder `'cards'`) und bei der Kartei-Form die
    // Namen der Karteikarten, damit der Prüfer eine Karteikarte als festes Ziel
    // eines Text-Befehls erkennt.
    const kartei = definition.storage === 'cards';
    tables.push({
      name: definition.name,
      path: relativ(wurzel, absPfad),
      fields: (definition.fields || []).map((feld) => feld.name),
      storage: kartei ? 'cards' : 'table',
      ...(kartei ? { cards: karten.get(pathCompareKey(absPfad)) || [] } : {}),
    });
  }
  const queries = [];
  for (const abfrage of await abfrageDateien({ sicht, fsp, cache, bufferTextFor })) {
    const pfad = relativ(wurzel, abfrage.path);
    // 4T-003189: Fehlt ein Teil, hält der Befehl deswegen an und nicht wegen
    // einer fehlerhaften Abfrage; die Prüfung sagt dasselbe.
    if (abfrage.fehlendeTeile) {
      queries.push({ path: pfad, state: 'partsMissing', parts: abfrage.fehlendeTeile });
      continue;
    }
    const dokument =
      abfrage.bloecke === 1
        ? await liesAbfrageText({ fsp, pfad: abfrage.path, bufferTextFor })
        : null;
    queries.push({
      path: pfad,
      ...(dokument === null ? { state: 'invalid' } : auslegung(dokument.text)),
    });
  }
  return { tables, queries };
}

module.exports = { workflowDbAuskunft };
