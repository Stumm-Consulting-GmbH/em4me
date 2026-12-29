// IPC-Kanal-Gruppe Index-Sichten: die Read-only-Views auf den Bereichs-Index
// (Rueckverweise, Tags, Frontmatter-Abfrage, Ereignisse, Graph, Kennzahlen,
// Skript-Daten, Puffer-Overlay), das zeilen- und feldgenaue Rueckschreiben aus
// Abfrage- und Ereignis-Ansicht, die Bereichs-Suche, die Autocomplete- und
// Linter-Quellen. Die Wiki-Einbettungen sind mit 4T-001486 nach
// src/main/ipc/embeds.js gezogen.
//
// Auszug aus main.js, 4T-001000 (Epic 3E-000196). Kanal-Gruppe: backlinks:*,
// wikiLink:*, tags:request, frontmatterQuery:run, task:applyLineEdit, taskQuery:edit,
// events:*, graph:edges, areaStats:collect, areaSearch:*, areaReplace:run,
// tagRename:scan, calendarEpoch:scan, index:overlay,
// perspectiveScript:data, autocomplete:*, linter:resolveWikiTargets.
//
// Eigener Zustand: keiner bis auf die Merkliste der suchenden Fenster
// (4T-003276, areaSearch:run); der Index und der Suchraum gehoeren ihren Modulen
// und kommen als Deps.
'use strict';

const fs = require('node:fs/promises');
const {
  inDerReihe,
  ersetzeVerglichen,
  mitErneutemVersuch,
  mitBegleitdatei,
} = require('../documents/schreib-reihe');
const {
  isExtensionEnabled,
  effectiveDisabledSet,
} = require('../../shared/extensions/extensions-core');
// 4T-002449 (Epic 3E-000378): Schalter-Stand des Funktions-Katalogs.
const { setDisabledFunctionExtensions } = require('../../shared/query/query-functions.js');
// 4T-001761 (Epic 3E-000253): Der Schalter, mit dem der Datensatz-Bestand des
// Index ruht. Er wird von aussen gesetzt, weil das Index-Subsystem den
// Einstellungs-Speicher nicht liest (Begruendung im Kopf des Moduls).
const { setzeDatensatzErfassung } = require('../index/index-schalter.js');
const { setzeKommentarRegel } = require('../index/index-kommentare.js');
const { createTaskStatusTypeResolver } = require('../../shared/markdown/plugins.js');
// 4T-002080 (Epic 3E-000259): die Aufgaben-Umgebung einer Abfrage, geteilt mit
// den Kanaelen von Wertevorrat und Lookup-Feld (src/main/ipc/profiles.js).
const { buildTaskEnv } = require('../index/task-env.js');
// 4T-001978 (Epic 3E-000330): welches Fenster einen Auftrag zum ungespeicherten
// Stand einer Datei bekommt — dieselbe Regel wie bei den Erinnerungen.
const { uebergibAnPufferBesitzer } = require('./puffer-fenster.js');
const { createAreaReplace } = require('../area/area-replace.js');
// Zweitblick zu 3E-000392, Hinweis A1: Schalter der Verweise ohne Ziel.
const { verweisSchalter } = require('../area/area-stats.js');
// 4T-003189 (Epic 3E-000492): Fundstellen geteilter Dokumente, wie der Editor sie zeigt.
const { backlinksJeDokument, mitSprungZielen } = require('../area/teil-herkunft.js');
// 4T-001531 (Epic 3E-000175): Die Fundstellen einer Tag-Umbenennung. Sie
// braucht jede Datei des Bereichs und laeuft deshalb hier, nicht im Renderer.
const { ermittleUmbenennung } = require('../area/tag-rename.js');
// 4T-002003 (Epic 3E-000307): Die Werte, die das Nachtragen einer Epoche
// umdeuten würde — aus demselben Grund im Hauptprozess wie die Tag-Umbenennung.
const { createEpochenSchutzScan } = require('../area/calendar-epoch-scan.js');
const { normalizeProfilesConfig, DEFAULT_ASSIGN_FIELD } = require('../../shared/property-profiles');
const { EVENT_PROFILE_NAME } = require('../../shared/events/events-core.js');
const { writeFrontmatter, extractFrontmatter } = require('../../shared/markdown/frontmatter');
// 4T-001261 (Epic 3E-000272): Der Fremd-Aenderungs-Schutz hat eine Heimat, und
// zwar dieselbe wie der des Speicher-Wegs.
const { istFeldKonflikt } = require('../documents/save-guard.js');
// 4T-002510 (Epic 3E-000402): Prüfung der Filter-Werte am Abfrage-Kanal und die
// Antwort-Form eines abgewiesenen Laufs.
const { pruefeAbfrageParams } = require('./dashboard.js');
const { stateResponse } = require('../index/query-result-set.js');
// 4T-003244: Einbettungen und Markdown-Verweise der Editor-Prüfung.
const { pfadZieleOhneZiel } = require('../index/resolve.js');
// 4T-002813 (Epic 3E-000444): zeilen-genaues Rückschreiben, auch in Teile zerlegter Dokumente.
const { createAufgabenZeileSchreiben, meldungFuer } = require('./aufgaben-zeile-schreiben.js');

// 4T-003244: Obergrenzen der Ziele eines Prüf-Laufs. Sie fangen einen
// fehlgeformten Aufruf ab; was darüber liegt, bleibt ohne Urteil.
const MAX_PFAD_ZIELE = 2000;
const MAX_PFAD = 4096;

// 4T-003244: Die Angabe kommt aus dem Anzeige-Prozess. Weiter reicht allein,
// was nach Art und Länge ein Ziel sein kann.
function gueltigePfadZiele(pfade) {
  if (!Array.isArray(pfade)) return [];
  return pfade
    .slice(0, MAX_PFAD_ZIELE)
    .filter(
      (p) =>
        p &&
        (p.art === 'pfad' || p.art === 'einbettung') &&
        typeof p.ziel === 'string' &&
        p.ziel !== '' &&
        p.ziel.length <= MAX_PFAD,
    )
    .map((p) => ({ ziel: p.ziel, art: p.art }));
}

/**
 * Registriert die Kanaele der Index-Sichten, der Bereichs-Suche und der Embeds.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {(event: object) => object|null} deps.senderWindow Fenster des Absenders.
 * @param {(win: object) => object|null} deps.areaOfWindow Bereichs-Bindung eines Fensters.
 * @param {(event: object) => string|null} deps.areaRootForEvent Bereichs-Wurzel der Anfrage.
 * @param {() => object|null} deps.getStore Einstellungs-Speicher (steht bei der Registrierung fest).
 * @param {object} deps.backlinks Bereichs-Index samt seiner Sichten.
 * @param {Map} deps.windows Fenster-Register (Ziel einer Übergabe an das Fenster des ungespeicherten Stands).
 * @param {Function} deps.collectAreaStats Kennzahlen-Erhebung des Bereichs.
 * @param {Function} deps.sucheImBereich Volltext-Suche ueber den Bereich.
 * @param {Function} deps.gibBereichsVorratFrei Speicher-Vorrat der Suche freigeben.
 * @param {Function} deps.readAreaProfilesConfig Profil-Sektion der Bereichsdatei lesen.
 * @param {Function} deps.resolveAreaStartPage Start-Seite des Bereichs als absoluter Pfad.
 * @param {Function} deps.resolveHistoryFor Aufloesung der Historisierungs-Schaltung.
 * @param {Function} deps.readPreviousTextFor Datei-Stand vor dem Ueberschreiben.
 * @param {Function} deps.recordMddOnSave Historien-Paket beim Speichern schreiben.
 * @param {Function} deps.resolveQueryTemplatesFolder Vorlagen-Ordner, den eine Abfrage ausschließt.
 * @param {(p: string) => string} deps.mddPathFor Pfad der Begleitdatei.
 * @param {Function} [deps.definitionsRueckfrage] Rückfrage bei geänderter Definition (4T-002539).
 * @param {Function} [deps.definitionsBeleg] Beleg einer geänderten Definition (4T-002400).
 */
function registerIndexViewsIpc(handle, deps) {
  const {
    senderWindow,
    areaOfWindow,
    areaRootForEvent,
    getStore,
    backlinks,
    windows,
    collectAreaStats,
    sucheImBereich,
    gibBereichsVorratFrei,
    readAreaProfilesConfig,
    resolveAreaStartPage,
    // 4T-002782 (Epic 3E-000392): Verknüpfungen des Bereichs für die Verweise
    // ohne Ziel.
    readAreaLinks,
    resolveHistoryFor,
    readPreviousTextFor,
    recordMddOnSave,
    resolveQueryTemplatesFolder,
    mddPathFor,
    meldeDateiAenderung,
    tForWindow,
  } = deps;
  // 4T-002813: der Rumpf von task:applyLineEdit, gewöhnliche wie geteilte Dokumente.
  // 4T-002877: mit der Übersetzung für die Sätze der Schreib-Reihe.
  const aufgabenZeile = createAufgabenZeileSchreiben({
    resolveHistoryFor,
    readPreviousTextFor,
    recordMddOnSave,
    meldeDateiAenderung,
    tForWindow,
  });
  // 4T-000999: registerIpc laeuft nach loadStore, der Speicher steht also fest.
  // Der Bezeichner bleibt `store`, damit die Handler-Rumpfe unveraendert sind.
  const store = getStore();

  // 4T-001761 (Epic 3E-000253): Der Start-Stand des Datensatz-Bestands. Die
  // Registrierung der IPC-Kanaele laeuft im Rumpf von `app.whenReady`
  // unmittelbar nach dem Laden des Speichers und VOR dem ersten Fenster; kein
  // Index kann zu diesem Zeitpunkt aufgebaut sein, weil jeder Aufbau entweder
  // ueber einen dieser Kanaele oder ueber das Oeffnen eines Bereichs kommt.
  // Damit ist dies die frueheste Stelle, an der Speicher-Stand und Index-
  // Subsystem zusammentreffen. Jedes spaetere Umlegen faehrt ueber die
  // Verteilung der Einstellungs-Aenderung (settings-verteilung.js).
  setzeDatensatzErfassung(
    isExtensionEnabled('database', store ? store.get('extensions.disabled') : []),
  );
  // 4T-002863 (Epic 3E-000449): Start-Stand der Kommentar-Regel des Index an
  // derselben frühesten Stelle, nach dem wirksamen Stand der Erweiterungen.
  setzeKommentarRegel(effectiveDisabledSet(store ? store.get('extensions.disabled') : []));
  // 4T-002449 (Epic 3E-000378): Start-Stand des Funktions-Katalogs im
  // Haupt-Prozess an derselben frühesten Stelle; das Umschalten fährt über die
  // Verteilung der Einstellungs-Änderung.
  setDisabledFunctionExtensions(
    effectiveDisabledSet(store ? store.get('extensions.disabled') : []),
  );

  // 4T-001524 (Epic 3E-000169): Die Ersetzen-Strecke braucht die Historie und
  // steht deshalb hier statt als freie Funktion. Gebaut wird sie einmal bei der
  // Registrierung, weil ihre Abhaengigkeiten dann bereits feststehen.
  // 4T-002878: Der Schutz der Definition (4T-002310) läuft seither über die
  // Einhänge-Stelle des Schreib-Bausteins und nicht mehr über diese Strecke.
  const { ersetzeImBereich } = createAreaReplace({
    resolveHistoryFor,
    recordMddOnSave,
    // 4T-002539: die Rückfrage, hier ohne Frage für eine verschiebende Änderung.
    definitionsRueckfrage: deps.definitionsRueckfrage,
    definitionsBeleg: deps.definitionsBeleg,
  });
  // 4T-002003: Der Ermittler liest die Notizen über dieselbe Pfad-Bildung wie
  // `note:read` und steht deshalb ebenfalls hier. Gebaut wird er beim ersten
  // Aufruf, nicht bei der Registrierung: Sein Wächter auf `mddPathFor` soll
  // dort greifen, wo der Scan läuft, und nicht jede Prüfdatei zwingen, eine
  // Abhängigkeit zu stellen, deren Kanal sie gar nicht ruft (seit dem Rebase
  // auf 1.146.0, dessen Prüfdatei der Index-Rundrufe die Kanäle mit einem
  // Mindest-Satz an Abhängigkeiten registriert).
  let epochenSchutzScan = null;
  const ermittleEpochenSchutz = (...args) => {
    if (!epochenSchutzScan) epochenSchutzScan = createEpochenSchutzScan({ mddPathFor });
    return epochenSchutzScan.ermittleEpochenSchutz(...args);
  };

  // 4T-000015: Backlinks-Anfrage einer Pane. Registriert den Owner
  // (webContents + Pane) auf der Wurzel der angefragten Datei und liefert
  // das aktuelle Status-Payload. Der Renderer macht beim Tab-Wechsel
  // passend zu einem 'request' immer auch ein 'release' fuer die vorher
  // angefragte Datei.
  // B-01 (4T-000175): Owner-Key statt blindem Refcount — Mehrfach-Requests
  // desselben Owners (Editor-Sync, Invalidate-Refresh) leaken nicht mehr.
  // 4T-003189: Der Owner wird vor dem ersten await registriert; gewartet wird
  // allein auf das Lesen geteilter Dokumente.
  handle('backlinks:request', async (event, params) => {
    const filePath = params && params.filePath;
    const paneIdx = params && Number.isInteger(params.paneIdx) ? params.paneIdx : 0;
    const antwort = backlinks.backlinksFor(
      filePath,
      `${event.sender.id}:${paneIdx}`,
      areaRootForEvent(event),
    );
    return backlinksJeDokument(antwort, filePath);
  });
  handle('backlinks:release', (event, params) => {
    const filePath = params && params.filePath;
    const paneIdx = params && Number.isInteger(params.paneIdx) ? params.paneIdx : 0;
    // 4T-000347 (Epic 3E-000062): dieselbe bereichsbewusste Wurzel wie beim Request,
    // sonst gibt release in Bereichs-Apps den falschen Owner frei (Leak).
    const root = backlinks.rootForActiveFile(filePath, areaRootForEvent(event));
    if (root) backlinks.releaseRoot(root, `${event.sender.id}:${paneIdx}`);
    return { ok: true };
  });

  // B-13 (4T-000175): Klick-Fallback ueber den Index, wenn das dokument-
  // relative Ziel nicht existiert (analog zum Alias-Fallback).
  handle('wikiLink:resolveInIndex', (event, params) => {
    const filePath = params && params.filePath;
    const basename = params && params.basename;
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    return backlinks.resolveWikiTargetInIndex(filePath, basename, areaRoot);
  });

  // 4T-000056 (Epic 3E-000011): Tag-System. Liefert die Tag-Liste der Wurzel
  // (mit Counts) und optional die Datei-Liste fuer einen Filter-Tag.
  // Aehnlich backlinks:request, aber ohne Refcount/Soft-Timer-Mechanik:
  // Tags sind ein Read-only-View und triggern keinen Index-Aufbau.
  handle('tags:request', (event, params) => {
    const filePath = params && params.filePath;
    const filterTag = params && params.filterTag;
    // B-18 (4T-000187): Tag-Sidebar stoesst den Index-Aufbau selbst an —
    // vorher entstand der Index nur ueber das Backlinks-Panel, ohne das
    // die Tag-Sektion dauerhaft 'unavailable' meldete.
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    return backlinks.tagsFor(filePath, filterTag, areaRoot);
  });

  // 4T-000354 (Epic 3E-000065): Frontmatter-Abfrage (perspective-query). Read-only-
  // View wie tags:request: stoesst den Index bei Bedarf an, wertet die Query im
  // Main gegen die Properties-Maps aus und liefert die Datei-Liste plus Status.
  handle('frontmatterQuery:run', async (event, params) => {
    const filePath = params && params.filePath;
    const query = params && typeof params.query === 'string' ? params.query : '';
    // 4T-002510 (Epic 3E-000402): die Werte der Filter eines Dashboards. Der
    // Hauptprozess prüft sie selbst (dashboard.js) und reicht gültige unverändert
    // weiter; ungültige weist er ohne Lauf ab. Die Bindung ist Sache von query.js.
    const werte = params ? params.params : undefined;
    if (!pruefeAbfrageParams(werte)) return stateResponse('error');
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    // 4T-000502 (Epic 3E-000096): Task-Umgebung fuer den TASKS-Scope aus dem
    // Store — Erweiterungs-Gate, Global Filter, globale Abfrage und
    // Status-Typ-Aufloesung (pro Lauf frisch gelesen; Settings-Aenderungen
    // wirken damit sofort). 4T-002080 (Epic 3E-000259): gebaut an einer
    // Stelle fuer alle Abfrage-Kanaele, auch Wertevorrat und Lookup-Feld.
    const taskEnv = buildTaskEnv({
      disabledExtensions: store ? store.get('extensions.disabled') : [],
      tasksConfig: store ? store.get('tasksConfig') : null,
      taskStates: store ? store.get('taskStates') : null,
    });
    // 4T-002082 (Epic 3E-000259): der Vorlagen-Ordner des Fensters, je Lauf frisch
    // aufgelöst wie taskEnv; was darin liegt, ist kein Treffer.
    const templatesFolder = await resolveQueryTemplatesFolder(senderWindow(event));
    const antwort = backlinks.frontmatterQueryFor(
      filePath,
      query,
      areaRoot,
      taskEnv,
      params && params.lang,
      templatesFolder,
      werte,
    );
    // 4T-003189: das Sprung-Ziel der Aufgaben aus Folgeteilen geteilter Dokumente.
    return mitSprungZielen(antwort, backlinks.rootForActiveFile(filePath, areaRoot));
  });

  // 4T-000504 (Epic 3E-000096): Rueckschreiben aus der Abfrage-Ansicht in NICHT
  // im aufrufenden Fenster geoeffnete Quelldateien (offene Tabs aktualisiert
  // der Renderer ueber den Editor-Zustand, nicht ueber die Platte). Muster
  // des Link-Updates (3E-000062): Roh-Stand lesen (EOL/BOM bleiben erhalten),
  // zeilen-genau ersetzen, Historie wie beim regulaeren Speichern. BEWUSST
  // ohne markSelfWriting: in anderen Fenstern offene Tabs sollen den
  // definierten file:changed-Weg gehen (nicht-dirty -> stiller Reload,
  // dirty -> Konflikt-Dialog). Konflikt auf Zeilen-Ebene (Zeile veraendert
  // oder verschwunden) meldet { ok:false, reason } statt blind zu schreiben.
  //
  // 4T-001504 (Epic 3E-000296): Der Vermerk oben ist fuer den Fall «anderes
  // Fenster» geschrieben. Am 2026-09-08 sind alle drei Konstellationen
  // geprueft worden, und er traegt in jeder:
  //   - Zieldokument in KEINEM Fenster geoeffnet: entsteht gar nicht, weil
  //     die Beobachtung ausschliesslich ueber den Lese-Kanal file:read
  //     angelegt wird und mit ihrem letzten Besitzer endet.
  //   - Im AUFRUFENDEN Fenster: erreichbar nur als inaktiver, sauberer Reiter
  //     — stiller Reload, kein Konflikt-Dialog, weil der Dialog an tab.dirty
  //     haengt und ein dirty Reiter den Schreibweg nach der Weg-Regel der
  //     Aufrufer gar nicht erreicht.
  //   - In einem ANDEREN Fenster: stiller Reload, wenn der Reiter sauber ist,
  //     Konflikt-Dialog, wenn er geändert ist. Seit 4T-001978 (Epic
  //     3E-000330) erreicht die Aufgaben-Abfrage diesen Fall nur noch als
  //     Rückfall: Hält ein anderes Fenster den ungespeicherten Stand, geht
  //     ihr Handgriff vorher über taskQuery:edit dorthin.
  // Ein fall-abhaengiges markSelfWriting gibt es hier nicht: Die
  // Unterdrueckung sitzt pro DATEIPFAD und nicht pro Fenster
  // (documents/self-write.js gegen documents/file-watching.js); ein Eintrag
  // an dieser Stelle naehme die Meldung ALLEN Besitzern weg, auch den anderen
  // Fenstern. Bewacht von RB-01 und RB-02 in
  // test/e2e/funktionen/rueckschreib-beobachtung.spec.js (RB-03 sichert seit
  // 4T-001978 die Übergabe statt des Dialogs) und von
  // test/unit/beobachtungs-anlage.test.js (Anlage-Stelle samt Negativ-Probe).
  //
  // 4T-002813 (Epic 3E-000444): Ein Dokument aus Teilen schreibt der Kanal als
  // Ganzes (src/main/ipc/aufgaben-zeile-schreiben.js): Der Pfad eines
  // Folgeteils wird auf die Kopf-Datei aufgelöst, die Zeile in den
  // zusammengesetzten Stand umgerechnet, geschrieben wird wie beim Speichern
  // (nur geänderte Teile, Historie unter dem Pfad der Kopf-Datei), und Kopf
  // und Teile müssen innerhalb der Wurzel liegen. Eine gewöhnliche Datei geht
  // den Weg oben unverändert. Auch dort gibt es keine Schreib-Marke, aus dem
  // Grund oben. Ändert sich nur ein Folgeteil, meldet die Beobachtung der
  // Kopf-Datei nichts; der Kanal meldet die Änderung dann selbst unter dem
  // Pfad der Kopf-Datei, damit ein dort sauber geöffnetes Dokument neu lädt.
  handle('task:applyLineEdit', async (event, params) => {
    const filePath = params && typeof params.filePath === 'string' ? params.filePath : '';
    // 4T-002813: Grenze eines geteilten Dokuments ist die Wurzel, die auch der
    // Index der Abfrage nimmt: der Bereich, wenn die Datei darin liegt, sonst
    // ihr Ordner.
    const bereich = areaRootForEvent(event);
    const root = filePath ? backlinks.rootForActiveFile(filePath, bereich) : null;
    return aufgabenZeile.schreibeAufgabenZeile(senderWindow(event), root, params, bereich);
  });

  // 4T-001978 (Epic 3E-000330): Handgriff an einem Treffer der Aufgaben-Abfrage
  // (Abhaken, Verschieben, Übernahme aus dem Bearbeitungs-Dialog), dessen Datei
  // ungespeichert im Editor eines ANDEREN Fensters liegt. Dieses Fenster bekommt
  // den Auftrag und führt ihn über seine eigene Schreib-Kette aus, als Änderung
  // im Editor; auf die Platte wird nicht geschrieben, und der Konflikt-Dialog
  // entsteht damit nicht. Eigener Kanal gleicher Bauart wie reminders:edit,
  // dieselbe Besitzer-Regel (src/main/ipc/puffer-fenster.js). Antwort
  // { delegiert: true }, wenn der Auftrag an ein anderes Fenster ging; sonst
  // schreibt das anfragende Fenster wie bisher selbst. Die Felder werden einzeln
  // entnommen, weil der Auftrag aus dem Anzeige-Prozess stammt; wer den Vertrag
  // erweitert, zieht ihn hier und in task-query-actions.js nach.
  handle('taskQuery:edit', (event, auftrag) => {
    const hit = auftrag && auftrag.hit;
    const bearbeitung = auftrag && auftrag.bearbeitung;
    if (!hit || typeof hit.path !== 'string' || !hit.path) return { delegiert: false };
    if (typeof hit.taskText !== 'string') return { delegiert: false };
    const art = bearbeitung ? bearbeitung.art : null;
    const zeile = art === 'zeile' && typeof bearbeitung.newText === 'string';
    if (art !== 'toggle' && !zeile) return { delegiert: false };
    const nutzlast = {
      hit: {
        path: hit.path,
        line: Number.isInteger(hit.line) ? hit.line : 1,
        taskText: hit.taskText,
      },
      bearbeitung: zeile ? { art, newText: bearbeitung.newText } : { art },
    };
    const quellen = { windows, backlinks };
    return {
      delegiert: uebergibAnPufferBesitzer(quellen, event, hit.path, 'taskQuery:edit', nutzlast),
    };
  });

  // 4T-000515 (Epic 3E-000092): Ereignis-Aggregation — Treffer-Dateien mit
  // event-*-Feldern aus dem Bereichs-Index (Grundmenge = Zuordnungs-Feld
  // nennt das interne Ereignis-Profil; optionale FROM/WHERE-Verfeinerung).
  // Gate auf die Erweiterung "events" (transitiv ueber property-profiles).
  handle('events:query', async (event, query) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { status: 'unavailable' };
    if (!isExtensionEnabled('events', store ? store.get('extensions.disabled') : [])) {
      return { status: 'disabled' };
    }
    const config = normalizeProfilesConfig(await readAreaProfilesConfig(area.rootPath));
    const assignField = (config && config.assignField) || DEFAULT_ASSIGN_FIELD;
    // 4T-002126 (Epic 3E-000345): der Vorlagen-Ordner des Fensters, je Lauf
    // frisch aufgelöst wie im Abfrage-Kanal; was darin liegt, wird nicht
    // eingesammelt, außer FROM nennt ihn ausdrücklich.
    const templatesFolder = await resolveQueryTemplatesFolder(senderWindow(event));
    return backlinks.eventsForQuery(area.rootPath, query, area.rootPath, {
      assignField,
      profileName: EVENT_PROFILE_NAME,
      templatesFolder,
    });
  });

  // 4T-000515 (Epic 3E-000092): Inline-Rueckschreiben der Aggregation in NICHT
  // im aufrufenden Fenster geoeffnete Quell-Dateien (offene Tabs schreibt
  // der Renderer ueber den Editor-Zustand). Muster task:applyLineEdit:
  // Roh-Stand lesen (EOL/BOM bleiben erhalten), Mehrfeld-Update ueber
  // writeFrontmatter, Historie wie beim regulaeren Speichern, BEWUSST ohne
  // markSelfWriting (offene Tabs anderer Fenster gehen den file:changed-
  // Weg).
  //
  // 4T-001504 (Epic 3E-000296): Die drei am 2026-09-08 geprueften
  // Konstellationen und der Grund, warum die Unterdrueckung nicht
  // fall-abhaengig zu setzen waere, stehen vollstaendig bei
  // task:applyLineEdit — der Weg dieser Stelle ist derselbe, und eine zweite
  // Fassung derselben Begruendung waere der Doppel-Mechanismus, den der
  // Vermerk zu 4T-001261 unten schon einmal benennt. Bewacht von denselben
  // Faellen: RB-01 bis RB-03 in
  // test/e2e/funktionen/rueckschreib-beobachtung.spec.js und
  // test/unit/beobachtungs-anlage.test.js.
  //
  // 4T-001261 (Epic 3E-000272): Die Konflikt-Erkennung vergleicht den INHALT
  // statt des Zeitstempels — die gelesenen Frontmatter-Werte, nicht die ganze
  // Datei. Begruendung und Vergleichsform wohnen bei der Pruefung selbst
  // (documents/save-guard.js), damit beide Schreibwege EINEN Ort haben; eine
  // zweite Begruendung hier waere der Doppel-Mechanismus, den dieser Vorgang
  // gerade behebt. `expectedFields` bleibt optional.
  //
  // 4T-002877 (Epic 3E-000451): Der ganze Ablauf läuft im Platz der Datei
  // (`inDerReihe`) und schreibt verglichen mit dem roh gelesenen Stand
  // (`ersetzeVerglichen`). Weicht der Stand ab, liest der Kanal neu, prüft die
  // Felder am frischen Stand und versucht es erneut (`mitErneutemVersuch`).
  // Passen die Felder dann nicht mehr, bleibt es beim `conflict` wie bisher;
  // ein dritter Zusammenstoß endet ebenso als `conflict`, denn der Satz
  // `events.agg.conflict` («Quell-Datei wurde zwischenzeitlich geändert,
  // nichts geschrieben») trifft auch ihn. «Belegt» und die Abweisung des
  // Definitions-Schutzes tragen ihren Satz im Feld `message` (`meldungFuer`).
  handle('events:applyFrontmatterEdit', async (event, params) => {
    const filePath = params && typeof params.filePath === 'string' ? params.filePath : '';
    if (!filePath) return { ok: false, error: 'no path' };
    const owner = senderWindow(event);
    const bereich = areaRootForEvent(event);
    // Mit dem Platz der Begleitdatei, in die die Historie schreibt (`mitBegleitdatei`).
    const ergebnis = await inDerReihe(mitBegleitdatei(filePath), () =>
      mitErneutemVersuch({
        lesen: () => liesEreignisDatei(filePath),
        planen: (gelesen) => planeEreignis(gelesen, params),
        schreiben: (plan, gelesen) => schreibeEreignis(owner, filePath, plan, gelesen.raw, bereich),
      }),
    );
    if (ergebnis.ok !== false) return ergebnis;
    if (ergebnis.reason === 'collision') return { ok: false, reason: 'conflict' };
    const t = (k) => (typeof tForWindow === 'function' ? tForWindow(owner, k) : k);
    const message = meldungFuer(ergebnis, t);
    if (message !== null) return { ok: false, reason: ergebnis.reason, message };
    if (ergebnis.reason) return { ok: false, reason: ergebnis.reason };
    return { ok: false, error: ergebnis.error };
  });

  // 4T-002877: Lesen, Planen und Schreiben des Ereignis-Kanals, je Versuch.
  async function liesEreignisDatei(filePath) {
    try {
      await fs.stat(filePath);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
    try {
      return { raw: await fs.readFile(filePath, 'utf8') };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  function planeEreignis(gelesen, params) {
    if (gelesen.ok === false) return gelesen;
    const BOM_RE = new RegExp('^\\uFEFF');
    const raw = gelesen.raw;
    const hadBom = BOM_RE.test(raw);
    const text = hadBom ? raw.replace(BOM_RE, '') : raw;
    const fm = extractFrontmatter(text);
    if (fm.parseError) return { ok: false, reason: 'yaml' };
    // 4T-001261: Der Vergleich sitzt HIER und nicht vor dem Lesen, weil er den
    // geparsten Stand braucht. Geprueft wird je Feld, das der Schnappschuss
    // gelesen hat; ein Feld, das seither hinzugekommen ist, ist kein Konflikt,
    // weil die Operation es nicht anfasst.
    const erwarteteFelder =
      params && params.expectedFields && typeof params.expectedFields === 'object'
        ? params.expectedFields
        : null;
    if (istFeldKonflikt(fm.data, erwarteteFelder)) return { ok: false, reason: 'conflict' };
    const newData = { ...(fm.data || {}) };
    const updates =
      params && params.updates && typeof params.updates === 'object' ? params.updates : {};
    for (const [key, value] of Object.entries(updates)) {
      if (typeof key !== 'string' || key === '') continue;
      // Leere Werte raeumen den Schluessel (sauberes Frontmatter statt
      // leerer Reste); alles andere wird typgerecht gesetzt.
      if (value === null || value === undefined || value === '') delete newData[key];
      else newData[key] = value;
    }
    const written = writeFrontmatter(text, newData);
    if (!written.ok) return { ok: false, error: written.error };
    return { newContent: (hadBom ? '\uFEFF' : '') + written.text };
  }

  async function schreibeEreignis(owner, filePath, plan, raw, bereichsWurzel) {
    const BOM_RE = new RegExp('^\\uFEFF');
    const newContent = plan.newContent;
    try {
      const recordHistory = (await resolveHistoryFor(owner, filePath, newContent)).effective;
      const previousText = recordHistory ? await readPreviousTextFor(filePath) : null;
      const ausgang = await ersetzeVerglichen(filePath, newContent, {
        erwartet: raw,
        bereichsWurzel,
      });
      if (!ausgang.ok) return ausgang;
      if (recordHistory) {
        const newTextNorm = newContent.replace(BOM_RE, '').replace(/\r\n/g, '\n');
        await recordMddOnSave(owner, filePath, previousText, newTextNorm);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  // 4T-000453 (Epic 3E-000084): Graph-Daten fuer Bereichs-Graph-Tab und Datei-
  // Graph-Panel (Knoten plus gerichtete Link-Kanten des Suchraums). Read-only-
  // View wie tags:request; der Bereichs-Fall kommt ohne aktive Datei aus (den
  // Bereichs-Index haelt der area:<appId>-Owner seit dem Bereichs-Oeffnen).
  handle('graph:edges', (event, params) => {
    const filePath = params && typeof params.filePath === 'string' ? params.filePath : null;
    const areaRoot = areaRootForEvent(event);
    if (filePath) {
      backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    }
    return backlinks.graphFor(filePath, areaRoot);
  });

  // 4T-000619 (Epic 3E-000117): Kennzahlen des geoeffneten Bereichs fuer die
  // Statistik-Seite. Read-only-View wie graph:edges, aber mit ergaenzendem
  // Ordner-Scan; ohne Bereich gibt es keinen abgegrenzten Datei-Raum und
  // damit den Status 'unavailable'. Der Status-Typ-Aufloeser wird pro Lauf
  // frisch gebaut (Muster frontmatterQuery:run), damit geaenderte
  // Aufgaben-Zustaende sofort wirken.
  // 4T-001516 (Epic 3E-000172): Die Start-Seite loest DIESER Handler auf und
  // reicht sie als Option weiter; die Erhebung selbst liest die Bereichsdatei
  // nicht. Eine Festlegung, die ins Leere zeigt, kommt gar nicht erst an —
  // sie steht ohnehin in keinem Index.
  handle('areaStats:collect', async (event) => {
    const areaRoot = areaRootForEvent(event);
    let startPage = null;
    if (areaRoot && typeof resolveAreaStartPage === 'function') {
      const treffer = await resolveAreaStartPage(areaRoot);
      if (treffer && !treffer.missing) startPage = treffer.path;
    }
    // 4T-002782 (Epic 3E-000392): Die Schalter der Wiki-Verweise, der
    // Bereichs-Verknüpfungen, der Canvas, des Dashboards, der Diagramme und der
    // Datentabelle entscheiden, welche Verweise ohne Ziel beurteilt werden; die
    // Verknüpfungen liest die Erhebung über den Leser der Bereichsdatei, den
    // auch der Kanal der Editor-Prüfung nutzt.
    const disabled = store ? store.get('extensions.disabled') : null;
    return collectAreaStats(
      areaRoot,
      {
        statusTypeOf: createTaskStatusTypeResolver(store ? store.get('taskStates') : null),
        startPage,
        ...verweisSchalter(disabled),
      },
      { readAreaLinks },
    );
  });

  // 4T-000615 (Epic 3E-000116): Bereichs-Suchlauf. Der Renderer schickt den
  // fertigen Regex-Quelltext samt Flags (eine Auslegung von Gross-/
  // Kleinschreibung und Regex-Modus, nicht zwei) und den wurzel-relativen
  // Pfad der aktiven Datei, deren Treffer er selbst aus dem Editor-Stand
  // beisteuert. Ohne geoeffneten Bereich liefert der Kanal ein leeres
  // Ergebnis, statt auf einen Ordner-Scan auszuweichen.
  //
  // 4T-003276: Das suchende Fenster kommt hier hinzu und nie aus `params`, damit
  // ein Lauf nur Läufe desselben Fensters überholt. Schließt das Fenster, ohne
  // die Suchleiste zu schließen, gibt `destroyed` seinen Anteil am Vorrat frei.
  const suchendeFenster = new WeakSet();
  handle('areaSearch:run', async (event, params) => {
    const areaRoot = areaRootForEvent(event);
    if (!areaRoot) {
      return {
        treffer: [],
        gruppen: [],
        abgeschnitten: false,
        generation: (params && params.generation) || 0,
        vorratModus: 'leer',
      };
    }
    const absender = event.sender.id;
    if (!suchendeFenster.has(event.sender)) {
      suchendeFenster.add(event.sender);
      event.sender.once('destroyed', () => gibBereichsVorratFrei(null, absender));
    }
    return sucheImBereich(areaRoot, {
      absender,
      muster: params && params.muster,
      flags: params && params.flags,
      aktiv: params && params.aktiv,
      anker: params && params.anker,
      generation: params && params.generation,
    });
  });

  // Gibt den Speicher-Vorrat frei (Suchleiste geschlossen, Bereich
  // gewechselt). Der Cache bleibt bestehen; er ist der Zweck des naechsten
  // Starts. 4T-003276: Frei wird nur der Anteil dieses Fensters; ein anderes, das
  // im selben Bereich sucht, behält Vorrat und laufenden Suchlauf.
  handle('areaSearch:release', (event) => {
    gibBereichsVorratFrei(areaRootForEvent(event), event.sender.id);
    return true;
  });

  // 4T-001524 (Epic 3E-000169): Bereichsweites Ersetzen. Der Renderer schickt
  // dasselbe Muster wie beim Suchlauf, den Ersetzungs-Text und die Offsets der
  // AUSGEWAEHLTEN Fundstellen; Lesen, Sichern und Schreiben liegen hier.
  //
  // Ohne geoeffneten Bereich gibt es keine Grenze, an der sich ein Ziel pruefen
  // liesse. Der Kanal liefert dann kein leeres Ergebnis wie der Suchlauf,
  // sondern jede angefragte Datei mit ihrem Grund: Eine stille Null waere von
  // «nichts zu tun» nicht zu unterscheiden, und der Anwender haette gerade
  // hunderte Ersetzungen ausgeloest.
  handle('areaReplace:run', async (event, params) => {
    const dateien = params && Array.isArray(params.dateien) ? params.dateien : [];
    const areaRoot = areaRootForEvent(event);
    if (!areaRoot) {
      return {
        geaendert: [],
        veraendert: [],
        fehlgeschlagen: dateien
          .filter((d) => d && typeof d.pfad === 'string' && d.pfad)
          .map((d) => ({ pfad: d.pfad, grund: 'keinBereich' })),
      };
    }
    return ersetzeImBereich(areaRoot, {
      muster: params && params.muster,
      flags: params && params.flags,
      ersetzung: params && params.ersetzung,
      regexModus: params && params.regexModus,
      // 4T-001531 (Epic 3E-000175): Bei einer Tag-Umbenennung reisen die beiden
      // Namen mit; ohne sie bleibt der Frontmatter-Anteil jedes Ziels leer und
      // der Kanal verhaelt sich Zeichen fuer Zeichen wie zuvor.
      tag: params && params.tag,
      dateien,
      owner: senderWindow(event),
    });
  });

  // 4T-001531 (Epic 3E-000175): Die Fundstellen einer Tag-Umbenennung ueber den
  // Bereich. Anders als der Suchlauf bekommt dieser Kanal kein Muster, sondern
  // die beiden Namen: Was ein Tag ist, entscheidet die gemeinsame Erkennung
  // (`shared/tag-erkennung.js`) und nicht ein Ausdruck, den der Renderer baut.
  // Ohne geoeffneten Bereich gibt es nichts zu durchsuchen.
  handle('tagRename:scan', async (event, params) => {
    const leer = { treffer: [], gruppen: [], abgeschnitten: false, vorratModus: 'leer', kinder: 0 };
    const areaRoot = areaRootForEvent(event);
    if (!areaRoot) return leer;
    return ermittleUmbenennung(areaRoot, {
      alt: params && params.alt,
      neu: params && params.neu,
      aktiv: params && params.aktiv,
    });
  });

  // 4T-002003 (Epic 3E-000307): Die gespeicherten Werte einer Zeitrechnung, die
  // das Nachtragen einer Epoche umdeuten würde, gezählt über den Bereich samt
  // Notizen. Eingabe sind die gespeicherte und die anzuwendende Sektion
  // calendarSystems; was ein Nachtrag ist, entscheidet der geteilte Kern
  // (`shared/calendar/calendar-epoch-guard.js`). Ohne geöffneten Bereich gibt es
  // nichts zu zählen.
  handle('calendarEpoch:scan', async (event, params) => {
    const areaRoot = areaRootForEvent(event);
    if (!areaRoot) return { vorratModus: 'leer', nachtraege: [], dateien: [], notizen: [] };
    return ermittleEpochenSchutz(areaRoot, {
      alt: params && params.alt,
      neu: params && params.neu,
      aktiv: params && params.aktiv,
    });
  });

  // 4T-000935 (Befund B-08): Puffer-Overlay des Index — ein Kanal fuer Setzen
  // und Zuruecknehmen (content === null loescht). Begruendung der Schicht am
  // Overlay in backlinks.js.
  handle('index:overlay', (event, params) => {
    const filePath = params && params.filePath;
    const content = params && params.content;
    let ergebnis;
    // 4T-001727 (Epic 3E-000305): Der Melder reist mit; eine aus diesem Stand
    // faellige Erinnerung wird in seinem Fenster bearbeitet (reminders:edit).
    // 4T-002740 (Epic 3E-000396): Auch die Rücknahme nennt ihn, damit in der
    // Ablage je Fenster nur der Stand dieses Fensters fällt.
    const besitzer = event && event.sender ? event.sender.id : null;
    if (content === null) {
      ergebnis = backlinks.clearBufferOverlay(filePath, besitzer);
    } else {
      // 4T-002812 (Epic 3E-000444): Nur ein ausdrückliches false gilt als
      // unverändert; fehlt die Angabe, bleibt es beim bisherigen Verhalten
      // (Schreibziel ist der Melder). Wirkung an bufferOwnerFor (overlay.js).
      const ungespeichert = !(params && params.ungespeichert === false);
      ergebnis = backlinks.setBufferOverlay(filePath, content, besitzer, ungespeichert);
    }
    // 4T-002023 (Epic 3E-000192): Meldung an alle Fenster, auch nach einer
    // Ruecknahme ohne Eintrag (Begruendung an meldeOverlayAenderung). Sie geht
    // ab, bevor die Antwort an den Melder zurueckkommt, und der neue Stand
    // liegt da bereits in der Schicht.
    backlinks.meldeOverlayAenderung(filePath);
    return ergebnis;
  });

  // 4T-000413 (Epic 3E-000078): Daten-Snapshot fuer Skript-Bloecke
  // (perspective-script). Read-only-View wie frontmatterQuery:run; die
  // Auswertung uebernimmt das Skript in der Renderer-Sandbox, der Main
  // liefert nur den Suchraum (pages/blocks) als Snapshot.
  // 4T-002126 (Epic 3E-000345): asynchron, weil der Vorlagen-Ordner je Lauf
  // frisch aufgelöst wird; der Abzug trägt ihn mit, und die Ausführungs-
  // Umgebung wendet den Ausschluss an (die Quelle des Skripts kennt nur sie).
  handle('perspectiveScript:data', async (event, params) => {
    const filePath = params && params.filePath;
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    const templatesFolder = await resolveQueryTemplatesFolder(senderWindow(event));
    return backlinks.scriptDataFor(filePath, areaRoot, templatesFolder);
  });

  // 4T-000057 (Epic 3E-000011): Autocomplete-Suggestions fuer drei Quellen:
  // Wiki-Link-Ziele ([[), Heading-/Block-Anker ([[Datei#, [[Datei#^),
  // Tags (#). Pro Trigger ein IPC, weil die Quellen unterschiedliche
  // Eingabe-Parameter brauchen.
  handle('autocomplete:wikiTargets', (event, params) => {
    const filePath = params && params.filePath;
    // B-18 (4T-000187): Autocomplete-Bedarf baut den Index bei Bedarf auf.
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    return backlinks.wikiLinkAutocompleteSuggestions(filePath, areaRoot);
  });
  // 4T-001748 (Epic 3E-000289): Bild-Ziele fuer das Bild-Feld der Canvas-Karte.
  // Eigener Kanal neben dem Wiki-Kanal, weil er eine andere Quelle liest
  // (assetNameMap statt files/aliasMap) und eine andere Frage beantwortet;
  // Aufbau-bei-Bedarf, Bereichs-Grenze und Antwort-Form sind die des Nachbarn.
  handle('autocomplete:imageTargets', (event, params) => {
    const filePath = params && params.filePath;
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    return backlinks.bildAutocompleteSuggestions(filePath, areaRoot);
  });
  handle('autocomplete:anchors', (event, params) => {
    const filePath = params && params.filePath;
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    const basename = params && params.basename;
    const anchorType = params && params.anchorType;
    return backlinks.anchorAutocompleteSuggestions(filePath, basename, anchorType, areaRoot);
  });
  handle('autocomplete:tags', (event, params) => {
    const filePath = params && params.filePath;
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    return backlinks.tagAutocompleteSuggestions(filePath, areaRoot);
  });
  // 4T-000020: Linter-Lookup fuer broken-wiki-link. Batch-Endpunkt: pro Lint-
  // Lauf ein Roundtrip mit allen Basenames des Dokuments. Antwort siehe
  // existingWikiTargets in backlinks.js (status + Liste der gefundenen).
  // Liegt kein Index vor, stößt der Aufruf seinen Aufbau an; bis er bereit ist,
  // unterdrückt der Linter die Regel.
  // 4T-003244: `pfade` nennt Einbettungen und Markdown-Verweise als
  // { ziel, art: 'einbettung' | 'pfad' }; die Antwort führt dazu `missingPath`
  // und `brokenPathAnchor` mit denselben Einträgen.
  handle('linter:resolveWikiTargets', async (event, params) => {
    const filePath = params && params.filePath;
    const basenames = params && Array.isArray(params.basenames) ? params.basenames : [];
    // B-18 (4T-000187): Linter-Bedarf baut den Index bei Bedarf auf; bis er
    // ready ist, unterdrueckt der 'indexing'-Status die Regel wie bisher.
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    const antwort = backlinks.existingWikiTargets(filePath, basenames, areaRoot);
    const pfade = gueltigePfadZiele(params && params.pfade);
    return { ...antwort, ...(await pfadZieleOhneZiel(filePath, pfade, areaRoot)) };
  });

  // 4T-000050 (Epic 3E-000010): Wiki-Link-Klick mit Alias-Fallback. Wird vom
  // Renderer aufgerufen, wenn die direkte Datei (Basename.md relativ zum
  // aktiven Dokument) nicht existiert. Liefert die Liste der Dateien, die
  // den Basename als Alias im Frontmatter fuehren. Bei eindeutigem Treffer
  // oeffnet der Renderer direkt, bei mehrdeutigem zeigt er einen Auswahl-
  // Dialog.
  handle('wikiLink:resolveByAlias', (event, params) => {
    const filePath = params && params.filePath;
    const basename = params && params.basename;
    const areaRoot = areaRootForEvent(event);
    backlinks.ensureIndexForDemand(filePath, `${event.sender.id}:demand`, areaRoot);
    return backlinks.resolveWikiTargetByAlias(filePath, basename, areaRoot);
  });
}

module.exports = { registerIndexViewsIpc };
