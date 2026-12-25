// 4T-000015: Backlinks-Indexierung pro Wurzel.
// Eine Wurzel ist der Ordner einer aktiven Datei. Suchraum = Wurzel + 2
// zusaetzliche Unterordner-Ebenen (Tiefe 2). Pro Wurzel haelt
// dieses Subsystem einen Index aller Markdown-Dateien mit allen darin
// gefundenen Wiki-Links und relativen Markdown-Links plus eine Anmeldung an
// der gemeinsamen Beobachtung der Wurzel (src/main/area/bereichs-beobachtung.js,
// seit 4T-002830 statt chokidar) fuer inkrementelle Updates. Reference-Counting plus 60-s-Soft-Timer
// steuert, wann der Watcher abgebaut wird (letzter Tab in der Wurzel ist zu).
//
// 4T-000977 (Epic 3E-000196): Fassade der Index-API (bewusste Subsystem-API,
// Entscheidung E3 der Bestandsaufnahme). Die Implementierung liegt in den
// Untermodulen unter src/main/index/; diese Datei hält die Export-Fläche
// für main.js, area-stats.js, area-search.js und die Unit-Tests stabil.
// Modul-Schnitt: store (Zustand, Wurzel-Bestimmung), scan (Verzeichnis-Scan),
// parse (Datei-Parser), block-data (Block-Daten der .mdd), build (Aufbau,
// Map-Pflege, Watcher), lifecycle (Bedarf, Referenzen, Abbau), cache
// (Area_Cache-Persistenz), overlay (Puffer-Overlay-Schicht), resolve
// (Ziel-Auflösung, Linter-Ziele, Backlinks), link-graph (Graph und
// Abfrage-Kontext), query (Perspective-Abfrage), query-data (Ereignisse,
// Skript-Snapshot), embed (Anker-Snippet-Extraktion), views (Autocomplete,
// Tags, Graph, Statistik, Roh-Task-Zeilen).

'use strict';

const store = require('./index/store.js');
const scan = require('./index/scan.js');
const blockData = require('./index/block-data.js');
const lifecycle = require('./index/lifecycle.js');
// 4T-002545: das Nachtragen eigener Schreibvorgänge.
const build = require('./index/build.js');
const overlay = require('./index/overlay.js');
const resolve = require('./index/resolve.js');
const query = require('./index/query.js');
const queryData = require('./index/query-data.js');
const embed = require('./index/embed.js');
const views = require('./index/views.js');
// 4T-001156 (Epic 3E-000219): Ziel-Sicht der Verweis-Felder, neben den Views.
const verweisZiele = require('./index/profil-verweis-ziele.js');
// 4T-001158 (Epic 3E-000219): Wertevorrat aus einer Abfrage.
const wertevorrat = require('./index/profil-wertevorrat.js');
// 4T-001340 (Epic 3E-000238): die im Bereich vergebenen Werte einer Eigenschaft.
const eigenschaftsWerte = require('./index/eigenschafts-werte.js');
// 4T-001184 (Epic 3E-000221): Treffer eines Lookup-Feldes.
const lookup = require('./index/profil-lookup.js');
// 4T-001510 (Epic 3E-000250): Index-Sicht des Datenbank-Bestands fuer den Katalog.
const datenbank = require('./index/datenbank-bestand.js');
const datensatzZugriff = require('./index/datensatz-zugriff.js');
// 4T-002347 (Epic 3E-000184): die Workflow-Dateien eines Bereichs.
const workflowDateien = require('./index/workflow-files.js');

module.exports = {
  attachBroadcast: store.attachBroadcast,
  // 4T-000348 (Epic 3E-000062): markSelfWriting-Injection fuer das Cache-Schreiben.
  attachSelfWriter: store.attachSelfWriter,
  backlinksFor: resolve.backlinksFor,
  releaseRoot: lifecycle.releaseRoot,
  // B-02 (4T-000175): Fenster-Schliessen gibt alle Roots des webContents frei.
  releaseAllForOwner: lifecycle.releaseAllForOwner,
  // B-13 (4T-000175): Index-Fallback fuer den Klick-Pfad.
  resolveWikiTargetInIndex: resolve.resolveWikiTargetInIndex,
  // 4T-002935 (Epic 3E-000454): Namens-Suche der gemeinsamen Ziel-Suche.
  zielImIndex: resolve.zielImIndex,
  rootForActiveFile: store.rootForActiveFile,
  // 4T-002545 (Epic 3E-000368): Dateien, die dieser Prozess selbst geschrieben
  // hat, sofort in den Index nachtragen (index/build.js).
  trageDateienNach: build.trageDateienNach,
  // B-18 (4T-000187): Bedarfs-Aufbau fuer Tag-Sidebar/Autocomplete/Linter.
  ensureIndexForDemand: lifecycle.ensureIndexForDemand,
  // 4T-000348 (Epic 3E-000062): proaktiver Bereichs-Index beim Bereichs-Oeffnen.
  ensureAreaIndex: lifecycle.ensureAreaIndex,
  // 4T-001761 (Epic 3E-000253): Neuaufbau aller offenen Indizes, wenn der
  // Schalter der Erweiterung «Datenbank» den Umfang des Bestands aendert.
  alleIndizesNeuAufbauen: lifecycle.alleIndizesNeuAufbauen,
  // 4T-000020: Linter-Lookup fuer broken-wiki-link.
  existingWikiTargets: resolve.existingWikiTargets,
  // 4T-000050: Aliases-Aufloesung fuer Wiki-Link-Klick.
  resolveWikiTargetByAlias: resolve.resolveWikiTargetByAlias,
  // 4T-000055: Anker-Snippet-Extraktion fuer Wiki-Embeds.
  extractEmbedSnippet: embed.extractEmbedSnippet,
  // 4T-000056: Tag-System.
  tagsFor: views.tagsFor,
  // 4T-000354 (Epic 3E-000065): Frontmatter-Abfrage.
  frontmatterQueryFor: query.frontmatterQueryFor,
  // 4T-000935 (Befund B-08): Puffer-Overlay der gerenderten Ansicht.
  setBufferOverlay: overlay.setBufferOverlay,
  clearBufferOverlay: overlay.clearBufferOverlay,
  clearAllBufferOverlays: overlay.clearAllBufferOverlays,
  // 4T-002023 (Epic 3E-000192): Meldung einer Änderung der Schicht an alle Fenster.
  meldeOverlayAenderung: overlay.meldeOverlayAenderung,
  // 4T-000948 (Befund E-01): Roh-Text der Schicht fuer die Wiki-Einbettung.
  bufferTextFor: overlay.bufferTextFor,
  // 4T-003185 (Epic 3E-000492): Nur der ungespeicherte Stand; für die Schritte
  // eines Workflows, die sonst die Platte lesen.
  ungespeicherterTextFor: overlay.ungespeicherterTextFor,
  // 4T-001727 (Epic 3E-000305): Fenster, dessen ungespeicherter Stand gilt.
  bufferOwnerFor: overlay.bufferOwnerFor,
  // 4T-003066 (Epic 3E-000269): Ob eine Datei ungespeicherte Änderungen trägt
  // und welche unter einer Wurzel; bufferTextFor liefert auch unveränderte Stände.
  hatUngespeichertenStand: overlay.hatUngespeichertenStand,
  ungespeichertePfadeUnter: overlay.ungespeichertePfadeUnter,
  // 4T-000953 (Epic 3E-000198): Overlays einer Wurzel, die offenen Dokumente mit
  // gemeldetem Stand, geändert oder nicht (seit 4T-002812); für «ungespeichert»
  // gilt ungespeichertePfadeUnter.
  overlaysUnder: overlay.overlaysUnder,
  // 4T-001510 (Epic 3E-000250): Sicht auf den Datenbank-Bestand einer Wurzel.
  datenbankSicht: datenbank.datenbankSicht,
  // 4T-001611 (Epic 3E-000252): Zugriff auf einen einzelnen Datensatz ueber
  // seine interne Kennung oder seinen fachlichen Schluessel.
  datensatzNachKennung: datensatzZugriff.datensatzNachKennung,
  datensatzNachSchluessel: datensatzZugriff.datensatzNachSchluessel,
  // 4T-000515 (Epic 3E-000092): Ereignis-Aggregation ueber das Frontmatter.
  eventsForQuery: queryData.eventsForQuery,
  // 4T-000525 (Epic 3E-000095): Roh-Task-Zeilen fuer den Erinnerungs-Pruefer.
  areaTaskLines: views.areaTaskLines,
  // 4T-000413 (Epic 3E-000078): Daten-Snapshot der Skript-Bloecke.
  scriptDataFor: queryData.scriptDataFor,
  // 4T-000453 (Epic 3E-000084): Graph-Daten der Graphenansicht.
  graphFor: views.graphFor,
  // 4T-000619 (Epic 3E-000117): Index-Anteil der Bereichs-Statistik; die
  // Ignorier-Regel teilt sich der ergaenzende Scan in area-stats.js mit
  // Initial-Scan und Watcher (eine Regel, keine Kopie).
  statsFor: views.statsFor,
  isIgnoredDirName: scan.isIgnoredDirName,
  // 4T-000408 (Epic 3E-000077): Invalidierung der Block-Ebene nach blockData-
  // Mutationen (blockData:changed-Datenpfad in main.js); extractBlockEntries
  // (rein, raw -> Eintraege) zusaetzlich fuer den Unit-Test des Lese-Pfads.
  updateBlockDataForFile: lifecycle.updateBlockDataForFile,
  extractBlockEntries: blockData.extractBlockEntries,
  // 4T-000057: Autocomplete-Suggestions.
  wikiLinkAutocompleteSuggestions: views.wikiLinkAutocompleteSuggestions,
  // 4T-001748 (Epic 3E-000289): Bild-Namen des Suchraums fuer das Bild-Feld der
  // Canvas-Karte.
  bildAutocompleteSuggestions: views.bildAutocompleteSuggestions,
  anchorAutocompleteSuggestions: views.anchorAutocompleteSuggestions,
  tagAutocompleteSuggestions: views.tagAutocompleteSuggestions,
  // 4T-001156 (Epic 3E-000219): Ziel-Liste eines Verweis-Feldes der
  // Eigenschafts-Profile (eigene Sicht, siehe profil-verweis-ziele.js).
  verweisZiele: verweisZiele.verweisZiele,
  // 4T-001158 (Epic 3E-000219): Wertevorrat aus einer Abfrage, auf Verlangen
  // ausgewertet und gegen den Index-Stand zwischengespeichert.
  werteAusAbfrage: wertevorrat.werteAusAbfrage,
  // 4T-001340 (Epic 3E-000238): Werte-Vorschlaege aus dem vorhandenen Bestand.
  eigenschaftsWerteFuerFeld: eigenschaftsWerte.eigenschaftsWerteFuerFeld,
  // 4T-002347 (Epic 3E-000184): gekennzeichnete Workflow-Dateien aus dem Index.
  workflowFilesFor: workflowDateien.workflowFilesFor,
  auswertungsZaehler: wertevorrat.auswertungsZaehler,
  zwischenspeicherLeeren: wertevorrat.zwischenspeicherLeeren,
  // 4T-001184 (Epic 3E-000221): Treffer eines Lookup-Feldes, auf Verlangen
  // ausgewertet und gegen den Index-Stand zwischengespeichert. Eigene Zaehler
  // und eigener Zwischenspeicher, weil die Begrenzung je Sicht nachgewiesen
  // wird und ein gemeinsamer Zaehler beide Nachweise verwaschen wuerde.
  lookupTreffer: lookup.lookupTreffer,
  lookupAuswertungsZaehler: lookup.auswertungsZaehler,
  lookupZwischenspeicherLeeren: lookup.zwischenspeicherLeeren,
  // 4T-001158: Änderungs-Stand einer Wurzel — die Bezugsgröße, gegen die
  // Zwischenspeicher gültig bleiben. Hier durchgereicht, damit Verbraucher
  // und Prüfungen dieselbe Modul-Instanz sehen wie die Sichten selbst.
  indexStand: store.indexStand,
};
