// 4T-000977 (Epic 3E-000196): Index-Aufbau und -Pflege, herausgelöst aus
// src/main/backlinks.js. Dieses Modul schreibt die Index-Maps eines Eintrags:
// asynchroner Initial-Aufbau samt Beobachtung der Wurzel (buildIndexAsync), das
// Ein- und Austragen einzelner Dateien (applyParsedFile, removeFileFromIndex)
// mit der Pflege der inversen Namens-, Alias- und Tag-Maps sowie der
// Watcher-Pfad (onWatcherChange, markOversized). Mutierende Funktionen auf
// Entry-Objekten bleiben hier bei ihren Schreibern; Lese-Sichten liegen in
// resolve.js, views.js und den Query-Modulen.

'use strict';

const path = require('node:path');
const fs = require('node:fs');
// 4T-002830 (Epic 3E-000446): gemeinsame Beobachtung je Wurzel statt chokidar.
const { beobachteWurzel, istAusgeschlossen } = require('../area/bereichs-beobachtung.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { MD_EXT_RE, normalizeNameKey } = require('../../shared/markdown/link-scan.js');
const { MDDA_CACHE_FILENAME } = require('../documents/mdd-store.js');
const {
  indexes,
  broadcast,
  scheduleInvalidate,
  merkeGeaenderteDatei,
  invalidiereSofort,
  resolveRootInfo,
} = require('./store.js');
const {
  SCAN_DEPTH,
  MAX_FILES,
  MAX_BYTES,
  BUILD_BATCH_SIZE,
  collectMarkdownFiles,
} = require('./scan.js');
const { parseFile, parseFileAsync } = require('./parse.js');
const { readBlockDataAsync, readBlockDataSync } = require('./block-data.js');
const { cacheRelPath, loadAreaCache, scheduleCacheWrite } = require('./cache.js');
// 4T-001610 (Epic 3E-000252): Erfassung der Datensaetze. Der Vorlauf holt die
// Definitionen der geteilten Tabellen, bevor die Haupt-Schleife laeuft; ohne
// ihn koennte ein Folge-Segment, das vor seiner Kopf-Datei an die Reihe kommt,
// seine Zellen nicht zuordnen (Begruendung im Erfassungs-Modul).
const {
  vergissDefinition,
  definitionFuerSegment,
  holeDefinitionenVorab,
  erfasseAusDatei,
  gemerkteSignatur,
  merkeDefinitionAusDatei,
} = require('./datensatz-erfassung.js');
// 4T-002047: Zuordnung eines Folgeteils zu seiner Kopf-Datei, für jedes geteilte Dokument.
const { kopfDateiFuer } = require('./part-files.js');
const { isPartBasename } = require('../../shared/document-parts.js');
const { kommentareAusblenden } = require('./index-kommentare.js');
const { geschwisterNachLoeschung, teilStandPasst } = require('./teil-kommentare.js');
// 4T-002460 (Epic 3E-000367): Sammelstelle des Ereignis-Prüfers der Workflows.
const { meldeWorkflowEreignis } = require('../checks/workflow-event-check.js');
// 4T-002462 (Epic 3E-000367): Erkennung des Ereignisses «Aufgabe erledigt».
const { meldePlatte, vergissAufgaben } = require('./aufgaben-erledigt.js');
// 4T-002387 (Epic 3E-000265, Schritt 2): Erfassung der Karteikarten. Sie
// laeuft als Nachlauf, weil eine Karteikarte ihre Tabelle nicht nennt
// (Begruendung im Erfassungs-Modul), und im Beobachter-Pfad je Datei.
const {
  istKarteikartenBestand,
  mitKarteikarte,
  erfasseKarteikartenNachAufbau,
  karteiNachAenderung,
  karteiNachLoeschung,
} = require('./karteikarten-erfassung.js');

// B-21 (4T-000187): Wartezeit nach einem Watcher-Fehler, bevor ein neuer
// Bedarf den Index wieder aufbauen darf.
const WATCHER_ERROR_BACKOFF_MS = 30 * 1000;

// 4T-001610 (Epic 3E-000252): Passt der zwischengespeicherte Datensatz-Stand
// einer Datei noch zur heutigen Definition?
//
// Fuer alles ausser einem Folge-Segment ist die Antwort immer ja: Eine
// Kopf-Datei traegt ihre Definition selbst, und wer sie aendert, aendert die
// Datei — das faengt schon der Abgleich ueber mtime und Groesse. Nur das
// Folge-Segment erbt seine Zuordnung von einer anderen Datei, und nur dort
// braucht es den Vergleich.
function segmentStandPasst(parsed, filePath) {
  const kopfPfad = kopfDateiFuer(filePath);
  if (!kopfPfad) return true;
  const heute = definitionFuerSegment(filePath);
  return String((parsed && parsed.recordDefSig) || '') === String((heute && heute.signatur) || '');
}

// 4T-001610 (Epic 3E-000252): Ordnet die Folge-Segmente einer Tabelle neu zu,
// deren Definition sich geaendert hat.
//
// Gelaufen wird ueber `recordsPerFile` und nicht ueber alle Dateien: Dort
// stehen allein die Dateien mit Datensaetzen, und das sind wenige. Nur die
// Datensatz-Ebene wird neu gesetzt; Links, Anker und Tags eines Segments
// haengen nicht an der Definition, und ein vollstaendiger Neu-Eintrag
// zerschnitte ohne Not die Groessen- und Zeit-Buchfuehrung der Datei.
function ordneSegmenteNeuZu(entry, kopfPfad) {
  for (const pfad of [...entry.recordsPerFile.keys()]) {
    if (kopfDateiFuer(pfad) !== kopfPfad) continue;
    const erfasst = erfasseAusDatei(pfad);
    if (!erfasst) {
      entry.recordsPerFile.delete(pfad);
      entry.recordDefSigPerFile.delete(pfad);
      continue;
    }
    entry.recordsPerFile.set(pfad, erfasst.records);
    entry.recordDefSigPerFile.set(pfad, erfasst.defSignatur);
  }
}

// B-14 (4T-000181): asynchroner Initial-Aufbau mit Batch-Yielding. Bricht
// still ab, wenn der Eintrag zwischenzeitlich abgebaut wurde (Teardown
// waehrend des Aufbaus).
async function buildIndexAsync(rootPath, entry) {
  const stillCurrent = () => indexes.get(rootPath) === entry;

  const scan = await collectMarkdownFiles(rootPath, entry.isArea);
  if (!stillCurrent()) return;
  entry.fileCount = scan.fileCount;
  entry.byteSize = scan.byteSize;
  // B-22 (4T-000187): Anzahl unlesbarer Ordner fuer den Panel-Hinweis.
  entry.skippedDirs = scan.skippedDirs || 0;
  if (scan.oversized) {
    entry.status = 'oversized';
    broadcast('backlinks:invalidated', { wurzel: rootPath });
    return;
  }

  // 4T-000348 (Epic 3E-000062): Warmstart-Abgleich fuer Bereichs-Wurzeln. Die
  // Cache-Datei liefert das Parse-Ergebnis unveraenderter Dateien (mtime+size
  // stimmen ueberein); nur geaenderte oder neue Dateien werden gelesen/geparst.
  let cache = null;
  if (entry.isArea) {
    entry.cachePath = path.join(rootPath, MDDA_CACHE_FILENAME);
    cache = await loadAreaCache(entry.cachePath, rootPath, entry.ohneKommentare, entry.ankerRegel);
    if (!stillCurrent()) return;
  }

  // 4T-001610 (Epic 3E-000252): Vorlauf der Datensatz-Erfassung. Er liest je
  // GETEILTER Tabelle einmal den Kopf ihrer ersten Datei, damit ein
  // Folge-Segment seine Zellen auch dann zuordnen kann, wenn es vor seiner
  // Kopf-Datei an die Reihe kommt. Erkannt werden die Segmente am Dateinamen,
  // ohne jeden Datei-Zugriff; in einem Bereich ohne geteilte Tabelle — dem
  // Regelfall — laeuft er ueber die Namensliste und liest nichts.
  await holeDefinitionenVorab(scan.files);
  if (!stillCurrent()) return;

  // Initial-Parse aller Dateien (Batch-Yield alle BUILD_BATCH_SIZE).
  let sinceYield = 0;
  for (const f of scan.files) {
    const size = scan.sizes.get(f) || 0;
    const mtimeMs = scan.mtimes.get(f) || 0;
    let parsed = null;
    let hash = '';
    let teilStand;
    if (cache) {
      const cached = cache.get(cacheRelPath(f, rootPath));
      if (
        cached &&
        cached.mtimeMs === mtimeMs &&
        cached.size === size &&
        teilBestandPasst(cached, f, scan)
      ) {
        // 4T-001610 (Epic 3E-000252): Ein Folge-Segment traegt seinen bereits
        // ZUGEORDNETEN Bestand im Zwischenspeicher. Aendert der Anwender die
        // Schluessel-Spalte, aendert sich die Segment-Datei nicht, und mtime
        // und Groesse allein liessen den veralteten Stand stehen. Deshalb
        // zaehlt hier zusaetzlich die Signatur der Definition.
        if (segmentStandPasst(cached.parsed, f)) {
          parsed = cached.parsed;
          hash = cached.hash;
          teilStand = cached.teilStand;
        }
      }
    }
    if (!parsed) {
      const res = await parseFileAsync(f, definitionFuerSegment(f));
      if (!stillCurrent()) return;
      if (res) {
        parsed = res;
        hash = res.hash || '';
        teilStand = res.teilStand;
      }
    }
    entry.fileSizes.set(f, size);
    // 4T-000402 (Epic 3E-000076): Datei-Zeiten fuer file.ctime/file.mtime.
    entry.fileStats.set(f, { ctimeMs: scan.ctimes.get(f) || 0, mtimeMs });
    if (parsed) applyParsedFile(entry, f, parsed);
    if (entry.isArea) entry.cacheFiles.set(f, cacheMeta(mtimeMs, size, hash, teilStand));
    // 4T-000408 (Epic 3E-000077): Block-Daten der .mdd mitlesen — auch bei Cache-
    // Treffern, denn die blockData-Sektion ist bewusst nicht Teil des Caches
    // (Begruendung am Block-Daten-Abschnitt in parse.js).
    const blocks = await readBlockDataAsync(f);
    if (!stillCurrent()) return;
    if (blocks) entry.blockDataPerFile.set(f, blocks);
    if (++sinceYield >= BUILD_BATCH_SIZE) {
      sinceYield = 0;
      await new Promise((resolve) => setImmediate(resolve));
      if (!stillCurrent()) return;
    }
  }
  // 4T-002387 (Epic 3E-000265): Nachlauf der Karteikarten. Erst jetzt sind
  // die Tabellen-Dateien jedes Ordners bekannt.
  if (!(await erfasseKarteikartenNachAufbau(entry, stillCurrent))) return;
  if (!stillCurrent()) return;
  // 4T-001494 (Epic 3E-000199): Namens-Zuordnung der Nicht-Markdown-Dateien
  // aufbauen. Kein Parsen, kein Lesen — nur Name auf Pfad, mit Yielding wie
  // die Markdown-Schleife darueber.
  if (Array.isArray(scan.assets)) {
    let assetsSinceYield = 0;
    for (const a of scan.assets) {
      addToAssetNameMap(entry, a);
      if (++assetsSinceYield >= BUILD_BATCH_SIZE) {
        assetsSinceYield = 0;
        await new Promise((resolve) => setImmediate(resolve));
        if (!stillCurrent()) return;
      }
    }
  }

  entry.status = 'ready';

  // Beobachtung starten. Was vor ihr geschah, hat der Aufbau eben selbst
  // gelesen; gemeldet wird erst, was danach geschieht.
  //
  // 4T-002830 (Epic 3E-000446): An die Stelle von chokidar tritt die
  // gemeinsame Beobachtung je Wurzel (src/main/area/bereichs-beobachtung.js):
  // eine Überwachung des Betriebssystems je Wurzel statt einer je Datei und
  // Ordner, geteilt mit der Datei-Liste des Bereichs, Schreib-Ende 200 ms wie
  // bisher, auf Netz-Freigaben dazu der Abgleich im Takt. Die Ignorier-Regel
  // urteilt allein am Pfad; der frühere `fs.statSync` je Pfad entfällt, der
  // über ein Netzlaufwerk je Pfad den Haupt-Prozess blockierte.
  entry.watcher = beobachteWurzel(rootPath, {
    // 4T-000347 (Epic 3E-000062): Bereichs-Wurzeln ohne Tiefen-Grenze.
    tiefe: entry.isArea ? undefined : SCAN_DEPTH,
    // B-03 (4T-000175): gleiche Ignore-Regel wie der Initial-Scan
    // (node_modules und alle Punkt-Ordner). 4T-001494 (Epic 3E-000199):
    // Nicht-Markdown-Dateien werden mit beobachtet, damit ihre
    // Namens-Zuordnung nachzieht; geparst und gelesen werden sie nicht.
    ignoriert: (p) => istAusgeschlossen(rootPath, p),
    melde: (art, p) => {
      if (art === 'add' || art === 'change' || art === 'unlink')
        beobachtet(rootPath, entry, p, art);
    },
    fehler: (err) => {
      // B-21 (4T-000187): Fehler-Status mit Backoff statt Force-Teardown mit
      // Sofort-Rebuild — ein dauerhaft kaputter Watcher (z.B. geloeschtes
      // Netzlaufwerk) loeste sonst eine Scan-Schleife aus. Die Panels
      // zeigen den 'error'-Status; nach Ablauf des Backoffs baut der
      // naechste Bedarf neu auf (ensureIndex).
      console.warn('Backlinks-Watcher-Fehler:', rootPath, err && err.message);
      try {
        if (entry.watcher) entry.watcher.close();
      } catch {
        /* ignore */
      }
      entry.watcher = null;
      entry.status = 'error';
      entry.errorUntil = Date.now() + WATCHER_ERROR_BACKOFF_MS;
      broadcast('backlinks:invalidated', { wurzel: rootPath });
    },
  });

  // 4T-000348 (Epic 3E-000062): den nach dem Warmstart aktualisierten Stand (neue,
  // geaenderte oder entfernte Dateien) persistieren. Debounced, damit schnelle
  // Re-Opens nicht mehrfach schreiben.
  if (entry.isArea) scheduleCacheWrite(entry);

  // Fertig-Meldung: Konsumenten (Panel, Tags, Autocomplete, Linter) fragen
  // daraufhin neu an und sehen den 'ready'-Stand.
  broadcast('backlinks:invalidated', { wurzel: rootPath });
}

// Gemeinsames Eintragen eines Parse-Ergebnisses in alle Index-Maps
// (Initial-Aufbau und Watcher-Add/-Change nutzen denselben Pfad).
function applyParsedFile(entry, filePath, parsed) {
  entry.files.set(filePath, parsed.hits);
  addToNameMap(entry, filePath);
  if (parsed.aliases.length > 0) {
    entry.aliasesPerFile.set(filePath, parsed.aliases);
    addToAliasMap(entry, filePath, parsed.aliases);
  }
  // 4T-000054: Headings und Block-IDs pro Datei speichern.
  if (parsed.headings.length > 0 || parsed.blockIds.length > 0) {
    entry.anchorsPerFile.set(filePath, {
      headings: new Set(parsed.headings),
      blockIds: new Set(parsed.blockIds),
    });
  }
  // 4T-000056: Tags pro Datei speichern und in die inverse Map eintragen.
  if (parsed.tags && parsed.tags.length > 0) {
    entry.tagsPerFile.set(filePath, parsed.tags);
    addToTagMap(entry, filePath, parsed.tags);
  }
  // 4T-000354 (Epic 3E-000065): abfragbare Frontmatter-Properties pro Datei ablegen.
  if (parsed.properties && Object.keys(parsed.properties).length > 0) {
    entry.propertiesPerFile.set(filePath, parsed.properties);
  }
  // 4T-000502 (Epic 3E-000096): Task-Zeilen pro Datei ablegen.
  if (Array.isArray(parsed.tasks) && parsed.tasks.length > 0) {
    entry.tasksPerFile.set(filePath, parsed.tasks);
  }
  // 4T-002782 (Epic 3E-000392): Verweise auf eigene Anker und in verknüpfte
  // Bereiche, dazu die Herkunft der Block-Treffer (Kachel, Diagramm,
  // Text-Zelle einer Datentabelle).
  const eigenAnker = parsed.eigenAnkerVerweise || [];
  const verknuepft = parsed.verknuepfungsVerweise || [];
  const block = parsed.blockVerweise || [];
  if (eigenAnker.length > 0 || verknuepft.length > 0 || block.length > 0) {
    entry.pruefVerweisePerFile.set(filePath, { eigenAnker, verknuepft, block });
  }
  // 4T-001510 (Epic 3E-000250): Marken der Datenbank-Behaelter pro Datei ablegen.
  if (Array.isArray(parsed.dbKinds) && parsed.dbKinds.length > 0) {
    entry.dbKindsPerFile.set(filePath, parsed.dbKinds);
  }
  // 4T-001610 (Epic 3E-000252): Datensaetze der Datei ablegen, dazu bei einem
  // Folge-Segment die Signatur der Definition, gegen die zugeordnet wurde.
  if (Array.isArray(parsed.records) && parsed.records.length > 0) {
    entry.recordsPerFile.set(filePath, parsed.records);
    if (parsed.recordDefSig != null) entry.recordDefSigPerFile.set(filePath, parsed.recordDefSig);
  }
  // 4T-000402 (Epic 3E-000076): geaenderte Links machen den Link-Graphen ungueltig.
  entry.linkGraph = null;
  // 4T-000952 (Epic 3E-000198): und mit ihm den ueberlagerten der Graphenansicht.
  entry.linkGraphUeberlagert = null;
}

// B-15 (4T-000181): Pflege der inversen Namens-Map.
function nameKeyForFile(filePath) {
  return normalizeNameKey(path.basename(filePath).replace(MD_EXT_RE, ''));
}

// 4T-001494 (Epic 3E-000199): Schluessel einer Nicht-Markdown-Datei. Zwei
// Formen, weil beide vorkommen: '![[bild.png]]' nennt die Endung, '![[bild]]'
// meint dieselbe Datei ohne sie. Eine Datei ohne Endung liefert nur einen
// Schluessel (beide Formen fielen zusammen).
function assetNameKeysForFile(filePath) {
  const base = path.basename(filePath);
  const mitEndung = normalizeNameKey(base);
  const ext = path.extname(base);
  const ohneEndung = ext ? normalizeNameKey(base.slice(0, -ext.length)) : '';
  const keys = [mitEndung];
  if (ohneEndung && ohneEndung !== mitEndung) keys.push(ohneEndung);
  return keys.filter(Boolean);
}

function addToAssetNameMap(entry, filePath) {
  // Die Suffix-Map der Pfad-Form haengt an der Gesamt-Menge und wird
  // invalidiert wie bei den Markdown-Dateien.
  entry.pathSuffixMap = null;
  for (const key of assetNameKeysForFile(filePath)) {
    let set = entry.assetNameMap.get(key);
    if (!set) {
      set = new Set();
      entry.assetNameMap.set(key, set);
    }
    set.add(filePath);
  }
}

function removeFromAssetNameMap(entry, filePath) {
  entry.pathSuffixMap = null;
  for (const key of assetNameKeysForFile(filePath)) {
    const set = entry.assetNameMap.get(key);
    if (!set) continue;
    set.delete(filePath);
    if (set.size === 0) entry.assetNameMap.delete(key);
  }
}

function addToNameMap(entry, filePath) {
  // 4T-001288: Die Pfad-Menge aendert sich — die lazy gebaute Suffix-Map der
  // Pfad-Form (resolve.js) ist damit ungueltig und wird beim naechsten
  // Pfad-Resolve neu gebaut. Invalidieren statt mitpflegen, weil ein
  // Rebuild einmal O(Dateien) kostet und die Aenderungs-Momente (Anlegen,
  // Loeschen, Umbenennen) selten gegen die Resolve-Momente sind.
  entry.pathSuffixMap = null;
  const key = nameKeyForFile(filePath);
  if (!key) return;
  let set = entry.nameMap.get(key);
  if (!set) {
    set = new Set();
    entry.nameMap.set(key, set);
  }
  set.add(filePath);
}

function removeFromNameMap(entry, filePath) {
  // 4T-001288: siehe addToNameMap.
  entry.pathSuffixMap = null;
  const key = nameKeyForFile(filePath);
  const set = entry.nameMap.get(key);
  if (!set) return;
  set.delete(filePath);
  if (set.size === 0) entry.nameMap.delete(key);
}

// Entfernt eine Datei vollstaendig aus allen Index-Maps.
function removeFileFromIndex(entry, filePath) {
  entry.files.delete(filePath);
  removeFromNameMap(entry, filePath);
  const prevAliases = entry.aliasesPerFile.get(filePath);
  if (prevAliases) {
    removeFromAliasMap(entry, filePath, prevAliases);
    entry.aliasesPerFile.delete(filePath);
  }
  entry.anchorsPerFile.delete(filePath);
  const prevTags = entry.tagsPerFile.get(filePath);
  if (prevTags) {
    removeFromTagMap(entry, filePath, prevTags);
    entry.tagsPerFile.delete(filePath);
  }
  // 4T-000354 (Epic 3E-000065): Properties-Eintrag der Datei mit entfernen.
  entry.propertiesPerFile.delete(filePath);
  // 4T-000408 (Epic 3E-000077): Block-Daten der Datei mit entfernen.
  entry.blockDataPerFile.delete(filePath);
  // 4T-000502 (Epic 3E-000096): Task-Zeilen der Datei mit entfernen.
  entry.tasksPerFile.delete(filePath);
  entry.pruefVerweisePerFile.delete(filePath); // 4T-002782
  // 4T-001510 (Epic 3E-000250): Datenbank-Marken der Datei mit entfernen.
  entry.dbKindsPerFile.delete(filePath);
  // 4T-001610 (Epic 3E-000252): Datensaetze der Datei mit entfernen. Eine
  // geloeschte Datei hinterlaesst keinen Eintrag; war sie die Kopf-Datei einer
  // Tabelle, faellt auch ihre Definition aus der Ablage.
  entry.recordsPerFile.delete(filePath);
  entry.recordDefSigPerFile.delete(filePath);
  vergissDefinition(filePath);
  entry.byteSize -= entry.fileSizes.get(filePath) || 0;
  entry.fileSizes.delete(filePath);
  // 4T-000402 (Epic 3E-000076): Datei-Zeiten und Link-Graph mit austragen.
  entry.fileStats.delete(filePath);
  entry.linkGraph = null;
  // 4T-000952 (Epic 3E-000198): und mit ihm den ueberlagerten der Graphenansicht.
  entry.linkGraphUeberlagert = null;
  entry.fileCount = entry.files.size;
}

// 4T-002460 (Epic 3E-000367): Jede Meldung des Beobachters einer
// Bereichs-Wurzel geht zusätzlich an den Ereignis-Prüfer der Workflows, als
// `file-created` (add), `file-changed` (change) oder `unlink`, das ein noch
// entprelltes Ereignis derselben Datei aufhebt. Markdown wie Nicht-Markdown;
// was nie auslösen darf (Begleitdateien, Sperr-Ordner, Punkt-Ordner), siebt
// der Prüfer. Danach die Index-Pflege wie bisher.
const EREIGNIS_ART = Object.freeze({
  add: 'file-created',
  change: 'file-changed',
  unlink: 'unlink',
});

function beobachtet(rootPath, entry, filePath, kind) {
  if (entry.isArea)
    meldeWorkflowEreignis({ type: EREIGNIS_ART[kind], path: filePath, root: rootPath });
  onWatcherChange(entry, filePath, kind);
}

function onWatcherChange(entry, filePath, kind) {
  // 4T-001494 (Epic 3E-000199): Nicht-Markdown fuehrt nur die Namens-
  // Zuordnung nach. 'change' ist dabei bedeutungslos — der NAME aendert sich
  // nicht, und der Inhalt geht den Index nichts an. Ein Umbenennen erreicht
  // uns als unlink plus add.
  if (!MD_EXT_RE.test(filePath)) {
    if (kind === 'add') addToAssetNameMap(entry, filePath);
    else if (kind === 'unlink') removeFromAssetNameMap(entry, filePath);
    return;
  }
  if (kind === 'unlink') {
    vergissAufgaben(filePath);
    if (entry.files.has(filePath)) {
      removeFileFromIndex(entry, filePath);
      // 4T-002387: War sie eine Kartei-Tabelle, verlieren ihre Karteikarten
      // die Zuordnung, oder eine verbliebene Tabelle des Ordners bekommt sie.
      karteiNachLoeschung(entry, filePath);
      // 4T-000348 (Epic 3E-000062): Cache-Eintrag mit entfernen.
      if (entry.isArea) {
        entry.cacheFiles.delete(filePath);
        scheduleCacheWrite(entry);
      }
      // 4T-002023 (Epic 3E-000192): Die Datei reist mit der Meldung, damit
      // Einbettungen und Diagramme dieses Ziels auffrischen (store.js).
      merkeGeaenderteDatei(entry, filePath, kind);
      scheduleInvalidate(entry);
    }
    // 4T-002863: Ein Kommentar aus dem gelöschten Teil reichte womöglich in
    // seine Geschwister hinein.
    geschwisterNachlesen(entry, geschwisterNachLoeschung(filePath));
    return;
  }
  // add oder change
  // B-19 (4T-000181): Caps gelten auch fuer nachtraegliches Wachstum. Bei
  // Ueberschreiten wird die Wurzel oversized (Daten geleert, Watcher zu,
  // Broadcast); nach Teardown ueber das Owner-Modell ist ein frischer
  // Re-Scan moeglich.
  let size = 0;
  let mtimeMs = 0;
  let ctimeMs = 0;
  try {
    const st = fs.statSync(filePath);
    size = st.size;
    mtimeMs = st.mtimeMs;
    // 4T-000402 (Epic 3E-000076): birthtime = Anlage-Zeit, ctime-Fallback.
    ctimeMs = st.birthtimeMs || st.ctimeMs;
  } catch {
    /* unlink folgt */
  }
  const prevSize = entry.fileSizes.get(filePath) || 0;
  const newCount = entry.files.has(filePath) ? entry.fileCount : entry.fileCount + 1;
  const newBytes = entry.byteSize - prevSize + size;
  // 4T-000347 (Epic 3E-000062): nachtraeglicher Cap-Check nur fuer bereichslose
  // Wurzeln; Bereichs-Wurzeln kennen keinen oversized-Status.
  if (!entry.isArea && (newCount > MAX_FILES || newBytes > MAX_BYTES)) {
    markOversized(entry);
    return;
  }
  // 4T-002387: Eine Karteikarte bekommt ihren Datensatz aus dem Dateikopf.
  const parsed = mitKarteikarte(filePath, parseFile(filePath, definitionFuerSegment(filePath)));
  // B-11 (4T-000175): Lesefehler (Datei kurz gesperrt/gerade geloescht)
  // ueberschreibt die bestehenden Index-Daten nicht mit einem Leer-
  // Ergebnis; der naechste Event bzw. unlink raeumt regulaer auf.
  if (!parsed) return;
  // 4T-002462: Die Aufgaben-Zeilen davor, nur hier noch bekannt.
  const aufgabenVorher = entry.tasksPerFile.get(filePath);
  // Alte Eintraege der Datei austragen, dann den neuen Stand eintragen
  // (gemeinsamer applyParsedFile-Pfad mit dem Initial-Aufbau).
  // 4T-002399: Die Signatur vor dem Austragen lesen; danach steht dort schon
  // die neue, und der Vergleich unten schlüge nie an.
  // Eine Kopf-Datei ohne eigenen Datensatz führt sie nur in der Ablage. Eine
  // Karteikarte trägt die Signatur ihrer Tabelle, nie eine eigene.
  const signaturVorher = istKarteikartenBestand(entry.recordsPerFile.get(filePath))
    ? null
    : (entry.recordDefSigPerFile.get(filePath) ?? gemerkteSignatur(filePath) ?? null);
  if (entry.files.has(filePath)) removeFileFromIndex(entry, filePath);
  entry.fileSizes.set(filePath, size);
  // 4T-000402 (Epic 3E-000076): Datei-Zeiten fuer file.ctime/file.mtime nachziehen.
  entry.fileStats.set(filePath, { ctimeMs, mtimeMs });
  entry.byteSize += size;
  applyParsedFile(entry, filePath, parsed);
  // 4T-002462: Wechsel von Aufgaben-Zeilen auf erledigt (nur Bereiche).
  if (entry.isArea) void meldePlatte(entry.wurzel, filePath, aufgabenVorher, parsed.tasks);
  // 4T-001610 (Epic 3E-000252): Hat sich die Definition einer Kopf-Datei
  // geaendert, ist die Zuordnung ihrer Folge-Segmente ueberholt — deren
  // Dateien selbst haben sich nicht bewegt und melden sich nie. Erkannt wird
  // das an der Signatur, die das Parse-Ergebnis mitbringt; nachgezogen wird
  // nur bei tatsaechlicher Aenderung und nur an den Segmenten dieser Tabelle.
  // 4T-002399: Ohne eigenen Datensatz bringt das Parse-Ergebnis keine
  // Signatur mit; ist oder war die Datei eine Tabelle, liest sie der
  // Datei-Kopf nach. Karteikarten und übrige Dokumente enden vor dem Lauf
  // über alle Datensatz-Dateien, sonst wüchse das Anlegen vieler Karteikarten
  // mit dem Quadrat ihrer Zahl.
  const istKarte = istKarteikartenBestand(parsed.records);
  const istTabelle = !istKarte && (parsed.dbKinds || []).includes('table');
  if (!kopfDateiFuer(filePath) && (istTabelle || signaturVorher !== null)) {
    const eigene = istKarte ? null : (parsed.recordDefSig ?? null);
    const nachher = eigene ?? merkeDefinitionAusDatei(filePath);
    if (nachher !== null) entry.recordDefSigPerFile.set(filePath, nachher);
    if (signaturVorher !== nachher) {
      if (eigene !== null) merkeDefinitionAusDatei(filePath);
      ordneSegmenteNeuZu(entry, filePath);
    }
  }
  // 4T-002387 (Epic 3E-000265, Schritt 2): Ist die Datei eine Tabellen-Datei
  // oder war sie eine Kartei-Tabelle, werden bei geaenderter Definition oder
  // Ablage-Art die Karteikarten ihres Ordners neu erfasst.
  karteiNachAenderung(entry, filePath, parsed.dbKinds);
  // 4T-000408 (Epic 3E-000077): Block-Daten der .mdd nachziehen (removeFileFromIndex
  // hat den alten Stand mit ausgetragen); sync wie parseFile in diesem Pfad.
  const blocks = readBlockDataSync(filePath);
  if (blocks) entry.blockDataPerFile.set(filePath, blocks);
  entry.fileCount = entry.files.size;
  // 4T-000348 (Epic 3E-000062): Cache-Metadaten mitpflegen und Schreiben planen.
  if (entry.isArea) {
    entry.cacheFiles.set(filePath, cacheMeta(mtimeMs, size, parsed.hash || '', parsed.teilStand));
    scheduleCacheWrite(entry);
  }
  merkeGeaenderteDatei(entry, filePath, kind);
  scheduleInvalidate(entry);
  // 4T-002863 (Epic 3E-000449): Ein Teil eines geteilten Dokuments wird am
  // zusammengesetzten Dokument bereinigt (teil-kommentare.js). Hat diese
  // Änderung die Bereinigung eines anderen Teils verschoben, etwa weil ein
  // Kommentar jetzt über die Grenze reicht, liest der Index ihn nach; seine
  // Datei selbst hat sich nicht bewegt und meldet sich nie.
  geschwisterNachlesen(entry, parsed.kommentarGeschwister);
}

// 4T-002863: Liest die genannten Geschwister-Teile nach, soweit der Index sie
// führt. Kein Kreislauf: Beim Nachlesen ist das Dokument gemerkt, und ein
// Teil meldet dann keine Geschwister mehr.
function geschwisterNachlesen(entry, geschwister) {
  for (const g of geschwister || []) {
    const schluessel = indexSchluessel(entry, g);
    if (entry.files.has(schluessel)) onWatcherChange(entry, schluessel, 'change');
  }
}

// 4T-002863: Meta-Satz des Speichers; der Stand der Teile nur, wo es ihn gibt.
function cacheMeta(mtimeMs, size, hash, teilStand) {
  return Array.isArray(teilStand) ? { mtimeMs, size, hash, teilStand } : { mtimeMs, size, hash };
}

// 4T-002863: Ein gemerkter Teil eines geteilten Dokuments gilt beim Warmstart
// nur, wenn auch seine Geschwister unverändert sind; ein Kommentar kann aus
// ihnen hineinreichen. Ein Folgeteil ohne gemerkten Stand wird neu gelesen.
function teilBestandPasst(cached, f, scan) {
  if (!kommentareAusblenden()) return true;
  if (!Array.isArray(cached.teilStand)) return !isPartBasename(path.parse(f).name);
  return teilStandPasst(cached.teilStand, f, scan);
}

// 4T-002545 (Epic 3E-000368): Der Schlüssel, unter dem der Index eine Datei
// führt; auf einem Dateisystem ohne Unterscheidung der Schreibung darf der
// Pfad eines Schreibers anders geschrieben sein. Eine neue Datei behält ihren Pfad.
function indexSchluessel(entry, absPfad) {
  if (entry.files.has(absPfad)) return absPfad;
  const gesucht = pathCompareKey(absPfad);
  for (const bekannt of entry.files.keys()) if (pathCompareKey(bekannt) === gesucht) return bekannt;
  return absPfad;
}

/**
 * 4T-002545 (Epic 3E-000368): Trägt Dateien, die dieser Prozess selbst
 * geschrieben hat, sofort in den Index einer Wurzel nach — über denselben Weg
 * wie eine Meldung des Beobachters (`onWatcherChange`) und mit der sofortigen
 * Invalidierungs-Meldung, damit auch die Zwischenspeicher gegen den
 * Änderungs-Stand neu rechnen. Synchron: Bei der Rückkehr ist der Index auf dem
 * Stand der Platte für genau diese Dateien. Die spätere Meldung des
 * Beobachters für dieselbe Datei trägt denselben Stand erneut ein und ändert
 * nichts; Ereignisse der Workflows löst dieser Weg nicht aus, weil er nicht
 * über `beobachtet` läuft.
 *
 * @param {string} rootPath Bereichs-Wurzel.
 * @param {string[]} pfade Absolute Pfade; eine fehlende Datei wird ausgetragen.
 * @returns {boolean} false, wenn der Index der Wurzel nicht bereit ist.
 */
function trageDateienNach(rootPath, pfade) {
  const { root } = resolveRootInfo(null, rootPath);
  const entry = root ? indexes.get(root) : null;
  if (!entry || entry.status !== 'ready') return false;
  for (const roh of pfade) {
    const pfad = indexSchluessel(entry, path.resolve(roh));
    if (fs.existsSync(pfad)) onWatcherChange(entry, pfad, entry.files.has(pfad) ? 'change' : 'add');
    else if (entry.files.has(pfad)) onWatcherChange(entry, pfad, 'unlink');
    if (entry.status !== 'ready') return false;
  }
  invalidiereSofort(entry);
  return true;
}

// B-19 (4T-000181): Wurzel nachtraeglich als oversized markieren.
function markOversized(entry) {
  entry.status = 'oversized';
  entry.files.clear();
  entry.nameMap.clear();
  entry.assetNameMap.clear();
  // 4T-001288: Suffix-Map der Pfad-Form haengt an der (jetzt leeren) Pfad-Menge.
  entry.pathSuffixMap = null;
  entry.aliasesPerFile.clear();
  entry.aliasMap.clear();
  entry.anchorsPerFile.clear();
  entry.tagsPerFile.clear();
  entry.tagMap.clear();
  entry.tagDisplay.clear();
  entry.propertiesPerFile.clear();
  entry.blockDataPerFile.clear();
  entry.tasksPerFile.clear();
  entry.pruefVerweisePerFile.clear(); // 4T-002782
  entry.dbKindsPerFile.clear();
  entry.recordsPerFile.clear();
  entry.recordDefSigPerFile.clear();
  entry.fileSizes.clear();
  // 4T-000402 (Epic 3E-000076): Datei-Zeiten und Link-Graph mit leeren.
  entry.fileStats.clear();
  entry.linkGraph = null;
  // 4T-000952 (Epic 3E-000198): und mit ihm den ueberlagerten der Graphenansicht.
  entry.linkGraphUeberlagert = null;
  if (entry.watcher) {
    try {
      entry.watcher.close();
    } catch {
      /* ignore */
    }
    entry.watcher = null;
  }
  broadcast('backlinks:invalidated', { wurzel: entry.wurzel });
}

// 4T-000050: Helfer fuer die inverse Alias-Map. Schluessel ist Alias-Lowercase
// (case-insensitive Lookup), Werte sind Sets von Datei-Pfaden (mehrere
// Dateien koennen denselben Alias fuehren). Leere Sets werden geloescht,
// damit aliasMap.has() ein verlaesslicher Existenz-Check bleibt.
function addToAliasMap(entry, filePath, aliases) {
  for (const a of aliases) {
    const key = a.trim().toLowerCase();
    if (!key) continue;
    let set = entry.aliasMap.get(key);
    if (!set) {
      set = new Set();
      entry.aliasMap.set(key, set);
    }
    set.add(filePath);
  }
}

function removeFromAliasMap(entry, filePath, aliases) {
  for (const a of aliases) {
    const key = a.trim().toLowerCase();
    if (!key) continue;
    const set = entry.aliasMap.get(key);
    if (!set) continue;
    set.delete(filePath);
    if (set.size === 0) entry.aliasMap.delete(key);
  }
}

// 4T-000056: Helfer fuer die inverse Tag-Map. Schluessel ist Tag-Lowercase
// (case-insensitive Lookup), Werte sind Sets von Datei-Pfaden. Identisches
// Pattern zur Alias-Map.
function addToTagMap(entry, filePath, tags) {
  for (const t of tags) {
    const key = String(t || '')
      .trim()
      .toLowerCase();
    if (!key) continue;
    let set = entry.tagMap.get(key);
    if (!set) {
      set = new Set();
      entry.tagMap.set(key, set);
    }
    set.add(filePath);
    // B-16 (4T-000181): Display-Casing beim ersten Vorkommen merken, statt
    // es spaeter pro Listen-Aufbau linear zu suchen.
    if (!entry.tagDisplay.has(key)) entry.tagDisplay.set(key, String(t).trim());
  }
}

function removeFromTagMap(entry, filePath, tags) {
  for (const t of tags) {
    const key = String(t || '')
      .trim()
      .toLowerCase();
    if (!key) continue;
    const set = entry.tagMap.get(key);
    if (!set) continue;
    set.delete(filePath);
    if (set.size === 0) {
      entry.tagMap.delete(key);
      entry.tagDisplay.delete(key);
    }
  }
}

module.exports = {
  buildIndexAsync,
  // 4T-002023: nur für Prüfungen — die Meldung des Beobachters ohne echten
  // Datei-Beobachter nachstellen (test/unit/index-rundruf.test.js).
  onWatcherChange,
  // 4T-002545: eigene Schreibvorgänge sofort nachtragen.
  trageDateienNach,
};
