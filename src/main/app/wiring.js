// Verdrahtung der Logik- und Fenster-Module des Main-Prozesses.
//
// Die Logik-Cluster und die Fenster-Verwaltung liegen seit 4T-000998 in eigenen
// Modulen; hier entstehen sie und werden untereinander verbunden. Die Namen der
// Destrukturierung sind bewusst die bisherigen, damit die Handler-Rumpfe in den
// ipc-Modulen und im Lifecycle unveraendert bleiben.
//
// Wechselseitige Bezuege (Fenster <-> Bereiche <-> Buecher/Regale <-> Menue)
// loesen Wrapper-Pfeilfunktionen und Getter im Deps-Objekt auf; gegenseitige
// Requires gibt es nicht. Ein Zustands-Behaelter kommt als Wert, wo sein
// Eigentuemer-Modul frueher konstruiert wird, sonst als Getter.
//
// Auszug aus main.js, 4T-001000 (Epic 3E-000196). Rolle: Aufbau-Funktion ohne
// Lade-Zeit-Seiteneffekte; alles entsteht erst beim Aufruf.
'use strict';

const { app, dialog, shell } = require('electron');
const backlinks = require('../backlinks');
const mddStore = require('../documents/mdd-store');
const attachmentPath = require('../documents/attachment-path');
const selbstSchreib = require('../documents/self-write');
const { resolveTemplatesConfig, normalizeTemplatesConfig } = require('../documents/templates');
const books = require('../books/books');
const { createRecentLists } = require('../recent-lists');
const { createCheckers } = require('../checks/checkers');

// 4T-000998 (Epic 3E-000196): die dreizehn Auszuege aus main.js — Logik-Cluster
// hinter den Handlern und die Fenster-Verwaltung. Sie tragen keine Lade-Zeit-
// Seiteneffekte; verdrahtet werden sie unten in createMainWiring.
const { erstelleSchliessRueckfall, erstelleErzwungenenSchluss } = require('./schliess-rueckfall');
const { erstelleAnzeigeAusfall } = require('./anzeige-ausfall');
const { createWindowManager } = require('../window-manager');
const { createWindowPersistence } = require('../window-persistence');
const { createAreaApps } = require('../area/area-apps');
const { createAreaConfig } = require('../area/area-config');
// 4T-001795 (Epic 3E-000255, E9): Sperr-Verwaltung der Datensatz-Sperren.
const { erzeugeSperrVerwaltung } = require('../database/lock-lifecycle');
// 4T-001821 (Epic 3E-000254, E12.6, E15.2): Schreib-Schnittstelle der Datenbank.
const { erzeugeSchreibSchnittstelle } = require('../database/record-auftrag');
// 4T-002389 (Epic 3E-000265): derselbe Weg in den Papierkorb wie im Bereichs-Panel.
const { verschiebeInPapierkorb } = require('../documents/papierkorb');
// 4T-001823 (Epic 3E-000254, E11.3): die Klammer des Absichts-Protokolls.
const { erzeugeAbsichtsProtokoll } = require('../database/intent-log');
// 4T-001824 (Epic 3E-000254, E11.3): der Wiederanlauf liegengebliebener Aufträge.
const { erzeugeWiederanlauf } = require('../database/intent-recovery');
// 4T-001926 (Epic 3E-000256, E12.6): die Prüf-Naht des Regel-Werks.
const { erzeugePruefNaht } = require('../database/record-regeln');
// 4T-001928 (Epic 3E-000256, E5.4): die Verweis-Regel, erstes Modul des Regel-Werks.
const { verweisRegel } = require('../database/record-regel-verweis');
const { schluesselRegel } = require('../database/record-regel-schluessel');
const { loeschschutzRegel } = require('../database/record-regel-loeschschutz');
const { pruefregelnRegel } = require('../database/record-regel-pruefregeln');
const { bearbeitbarRegel } = require('../database/record-regel-bearbeitbar');
// 4T-002309 (Epic 3E-000263): die Berechtigung als erste Regel und die
// Erlaubnis-Menge aus derselben Auflösung wie Übersicht und Lese-Kanäle.
const { berechtigungRegel, erzeugeRechteFuer } = require('../database/record-regel-berechtigung');
// 4T-002310 (Epic 3E-000263): der Schutz der Definition für Speichern und Ersetzen.
const { erzeugeDefinitionsSchutz, mitBereichsWurzel } = require('../database/definitions-schutz');
// 4T-002889: Schutz der Definition beim Entfernen, Verschieben und Umbenennen.
const { erzeugeEingriffsSchutz, eingriffMitWurzel } = require('../database/eingriffs-schutz');
// 4T-002404 (Epic 3E-000266): die Prüfung einer Karteikarte beim Speichern.
const { erzeugeSpeicherPruefung } = require('../database/speicher-pruefung');
// Epic 3E-000267: Schema-Auftrag, Definitions-Beleg und Rückfrage (eigener Auszug);
// dort auch die Paket-Dienste aus `wiring-paket.js` (4T-002771, 4T-002775).
const { erstelleSchemaVerdrahtung } = require('./wiring-schema');
// 4T-002405 (Epic 3E-000266): Löschen und Kopieren einer Karteikarte im Bereichs-Panel.
const { erzeugeKarteiWeichen } = require('../database/kartei-weichen');
const { frischerDateizugriff } = require('../documents/frisch-lesen');
const { isExtensionEnabled } = require('../../shared/extensions/extensions-core');
const { createBookApps } = require('../books/book-apps');
const { createShelfApps } = require('../books/shelf-apps');
const { createMenuApply } = require('../menu/menu-apply');
const { createMddHistory } = require('../documents/mdd-history');
const { createDraftCache } = require('../documents/draft-cache');
const { createFileWatching } = require('../documents/file-watching');
const { createLinkUpdate } = require('../documents/link-update');
const { setzeDefinitionsPruefung } = require('../documents/schreib-reihe');
const { createBlockData } = require('../documents/block-data');
const { buildTaskEnv } = require('../index/task-env');
const { attachAufgabenUmgebung } = require('../index/aufgaben-erledigt');

/**
 * Baut die Logik- und Fenster-Module des Main-Prozesses auf und verbindet sie.
 *
 * @param {object} deps Bezuege aus main.js.
 * @param {object} deps.appRegistry Registry der logischen Applikationen.
 * @param {() => object|null} deps.getStore Einstellungs-Speicher (entsteht erst beim Start).
 * @param {boolean} deps.imTestlauf Kennung des E2E-Laufs (Fenster ohne Fokus).
 * @param {(p: string) => boolean} deps.isMarkdownPath Markdown-Erkennung am Pfad.
 * @param {(event: object) => object|null} deps.senderWindow Fenster des Absenders.
 * @param {() => string[]} deps.pendingSecondInstanceFiles Warteschlange der Zweitstart-Dateien.
 * @param {object} deps.bindingGrants Bindungen als Freigabe im Buch der Freigaben
 *   (4T-002647); eine Instanz je Prozess, angelegt in main.js.
 * @param {object} deps.senderCheck Absender-Prüfung der Anmelde-Stelle
 *   (4T-002648, ipc/channel-sender.js); das Hauptfenster trägt sich dort ein.
 * @returns {object} API-Buendel aller verdrahteten Module unter den bisherigen Namen.
 */
function createMainWiring(deps) {
  const {
    appRegistry,
    getStore,
    imTestlauf,
    isMarkdownPath,
    senderWindow,
    pendingSecondInstanceFiles,
    bindingGrants,
    senderCheck,
    checkTarget,
  } = deps;
  // Pfade, die wir gerade selbst schreiben (Save bzw. Auto-Save). Der Watcher
  // soll nach dem Eigen-Schreiben keinen Change-Event an den Renderer melden,
  // damit kein selbst ausgeloester Reload-Loop entsteht.
  // M-15 (4T-000173): Statt einer pauschalen Zeitsperre wird der geschriebene
  // Inhalt als Hash gemerkt. Der Watcher unterdrueckt nur Events, deren
  // Datei-Stand dem Eigen-Schreiben entspricht; eine echte externe Aenderung
  // im Zeitfenster (z.B. direkt nach Blur-Auto-Save) laeuft durch und erreicht
  // den Konflikt-Dialog-Pfad.
  //
  // 4T-000947: Die Mechanik liegt in src/main/documents/self-write.js, weil sie ohne
  // Electron pruefbar sein muss. Dort ist auch der Rest der Zeitsperre gefallen:
  // Ein Eintrag verfaellt nicht mehr nach 1500 ms, sondern erst mit dem naechsten
  // eigenen Schreibvorgang oder dem Ende der Beobachtung.
  const markSelfWriting = selbstSchreib.merke;

  const areaConfig = createAreaConfig({
    getStore,
    areaOfWindow: (win) => areaOfWindow(win),
    markSelfWriting,
    mddStore,
    attachmentPath,
    resolveTemplatesConfig,
    // 4T-001456 (Epic 3E-000190): Normalisierung der Vorlagen-Sektion eines
    // verknuepften Bereichs beim Bauen der Quellen-Kette.
    normalizeTemplatesConfig,
  });
  const { readAreaHistoryDefault } = areaConfig;

  // 4T-001795 (Epic 3E-000255, Bauplan N1): **Eine** Sperr-Verwaltung je
  // Prozess. Ihr Eigen-Register — welche Sperren DIESER Prozess haelt — traegt
  // die drei Zusagen des Lebenszyklus nur, solange es genau eines gibt: Eine
  // zweite Instanz hielte ein eigenes, leeres Register und beurteilte damit die
  // eigenen Sperren der ersten als fremde. Deshalb entsteht sie hier, an der
  // Verdrahtungs-Stelle, und nicht dort, wo sie gebraucht wird; die
  // Schreib-Schnittstelle bekommt spaeter dieselbe Instanz.
  //
  // Der Leser der Bereichs-Konfiguration ist ihre Pflicht-Naht: Aus ihm loest
  // der Sperr-Speicher bei JEDEM Zugriff den wirksamen Ordnernamen frisch auf,
  // ohne Zwischenspeicher.
  const sperrVerwaltung = erzeugeSperrVerwaltung({
    leseKonfig: (rootPath) => areaConfig.readAreaDatabaseConfig(rootPath),
  });

  // 4T-001821 (Epic 3E-000254): Die Schreib-Schnittstelle der Datenbank entsteht
  // genau EINMAL und bekommt DIESELBE Sperr-Verwaltung; das ist die Zusage aus
  // dem Kommentar darueber, hier eingeloest. Sie ist der erste produktive
  // Aufrufer von Sperre, Aenderungsbeleg, Verdichtung und Vorgangs-Zaehler und
  // traegt deshalb deren Tor (E15.2).
  //
  // Das Tor wird als FUNKTION gereicht und nicht als Wert: Der Anwender darf die
  // Erweiterung im laufenden Programm ausschalten, und ein beim Start
  // eingefrorener Zustand schriebe danach weiter.
  //
  // In diesem Vorgang ruft sie niemand; Kanal und Bruecke entstehen in einem
  // eigenen Vorgang.
  //
  // 4T-001823 (Epic 3E-000254): Die Klammer des Absichts-Protokolls entsteht
  // ebenfalls genau einmal, mit DERSELBEN Sperr-Verwaltung und demselben Leser
  // der Bereichs-Konfiguration; durch sie schreibt die Schnittstelle jeden
  // Auftrag. Ein zweiter Sperr-Speicher entsteht damit nicht.
  // 4T-002389 (Epic 3E-000265, Schritt 4): Das Löschen einer Karteikarte gibt
  // sie samt Beleg-Datei in den Papierkorb, über den Weg des Bereichs-Panels.
  const papierkorb = (pfad) =>
    verschiebeInPapierkorb(pfad, { trashItem: (ziel) => shell.trashItem(ziel) });
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({
    sperrVerwaltung,
    leseKonfig: (rootPath) => areaConfig.readAreaDatabaseConfig(rootPath),
    papierkorb,
  });
  // 4T-001824 (Epic 3E-000254): Das Tor der Erweiterung als EINE Funktion, weil
  // es zwei Verbraucher hat: die Schnittstelle und den Wiederanlauf, der beim
  // Öffnen eines Bereichs ohne Schnittstelle davor gerufen wird.
  const datenbankAktiv = () => {
    const store = getStore();
    return isExtensionEnabled('database', store ? store.get('extensions.disabled') : []);
  };
  // 4T-001824 (Epic 3E-000254): Der Wiederanlauf entsteht genau einmal, mit
  // DERSELBEN Sperr-Verwaltung und demselben Leser der Bereichs-Konfiguration wie
  // die Klammer. Er hat zwei Aufrufer und keinen dritten: die Schnittstelle vor
  // jedem Auftrag und das Öffnen eines Bereichs (`areaApps` weiter unten).
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung,
    leseKonfig: (rootPath) => areaConfig.readAreaDatabaseConfig(rootPath),
    erweiterungAktiv: datenbankAktiv,
    // 4T-001824 (Nachschärfung, Befund 2): Welche Vorgänge die Klammer dieses
    // Prozesses gerade fährt; die Sperren eines anderen eigenen Protokolls sind
    // die Hinterlassenschaft eines gescheiterten Laufs.
    laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
    papierkorb,
  });
  // 4T-001926 (Epic 3E-000256, E12.6): Die Prüf-Naht des Regel-Werks entsteht
  // genau EINMAL und wird der Schnittstelle hereingereicht; durch sie läuft
  // jeder Auftrag nach Typ- und Pflicht-Prüfung. Die Tabellen-Sicht ist
  // dieselbe, aus der der Datenbank-Kanal den Katalog bildet (die Index-Sicht
  // nach Bereichs-Wurzel), damit Regeln und Katalog dieselben Tabellen sehen.
  // Die Regel-Module laufen in der Reihenfolge der Liste; ein Modul sieht die
  // Ersetzungen der vor ihm laufenden.
  //
  // 4T-002309 (Epic 3E-000263): Geltende Rolle und Erlaubnis-Menge je Tabelle,
  // einmal je Auftrag und je Neuanlage gefragt, aus derselben Auflösung wie die
  // Lese-Kanäle; gelesen wird der gespeicherte Steckbrief, der Anmeldename kommt
  // aus der Herkunft des Prozesses. Ohne bereite Sicht oder ohne lesbaren
  // Steckbrief ist sie nicht bestimmbar, und es wird abgewiesen (E12.6).
  //
  // 4T-002310 (Entscheidung der Sitzung vom 2026-10-18): Die Sicht ist die des
  // gespeicherten Stands, ohne die Puffer offener Reiter. Ein ungespeichert
  // unlesbarer Steckbrief verlöre im Puffer seine Marke, und die Datenbank
  // erschiene dann ohne Rollen; das wäre ein Weg an der Prüfung vorbei. Dieselbe
  // Rechte-Funktion fragt der Schutz der Definition weiter unten.
  const gespeicherteSicht = (pfad, bereichsWurzel) =>
    backlinks.datenbankSicht(pfad, bereichsWurzel, { ohnePuffer: true });
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: (bereichsWurzel) => gespeicherteSicht(null, bereichsWurzel),
    fsp: frischerDateizugriff,
  });
  const pruefNaht = erzeugePruefNaht({
    // 4T-002309 (S12): Die Berechtigung läuft als Erste, weil eine verbotene
    // Operation keine weitere Prüfung braucht; sie liest allein Tabelle und
    // Operation und braucht keine Ersetzung. 4T-001928: Die Verweis-Regel ist
    // die erste, die Ersetzungen liefert (Schlüssel-Werte durch Kennungen), und
    // die folgenden Regeln (Schlüssel, Lösch-Schutz) arbeiten auf dem ersetzten Wert.
    regeln: [
      berechtigungRegel,
      verweisRegel,
      schluesselRegel,
      loeschschutzRegel,
      pruefregelnRegel,
      bearbeitbarRegel,
    ],
    tabellenSicht: (bereichsWurzel) => backlinks.datenbankSicht(null, bereichsWurzel),
    rechteFuer,
  });
  const schreibSchnittstelle = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: datenbankAktiv,
    rechteFuer,
    pruefNaht,
  });
  // 4T-002310 (Epic 3E-000263, F3 A): Der Schutz der Definition für die
  // Schreibwege, die eine ganze Datei als Text neu schreiben (`file:save`,
  // `file:saveAs`, `areaReplace:run`), mit derselben Rechte-Funktion wie die
  // Schnittstelle; die Wurzel bestimmt die Datei, auch außerhalb eines
  // gebundenen Bereichs. 4T-002875: Seither erreicht er alle drei Wege allein
  // über die Einhänge-Stelle des Bausteins darunter.
  const definitionsSchutz = erzeugeDefinitionsSchutz({
    tabellenSicht: gespeicherteSicht,
    rechteFuer,
    erweiterungAktiv: datenbankAktiv,
  });
  // 4T-002906 (Epic 3E-000451): Derselbe Schutz im zentralen Schreib-Baustein,
  // damit jeder dort angeschlossene Weg die Definition prüft; kein zweites
  // Schutz-Objekt. 4T-002878 (Befund des Zweitblicks): Der Baustein kennt kein
  // Fenster; die Bereichs-Wurzel ist die des innersten offenen Bereichs, der die
  // Datei enthält. Ohne sie nähme die Sicht den Ordner der Datei, fände dort
  // keinen Index und wiese jede Tabelle in einem Unterordner ab.
  setzeDefinitionsPruefung(mitBereichsWurzel(definitionsSchutz, () => appRegistry.areaRoots()));
  // 4T-002889 (Story 4S-001263): Der Schutz der Definition beim Entfernen,
  // Verschieben und Umbenennen einer Tabellen-Datei oder eines Steckbriefs, für
  // alle Wege im Programm. Dieselbe Sicht des gespeicherten Stands wie der
  // Schutz oben; die Auflösung je Steckbrief ist die der Schnittstelle
  // (Vorgabe des Moduls).
  const eingriffsSchutz = erzeugeEingriffsSchutz({
    tabellenSicht: gespeicherteSicht,
    erweiterungAktiv: datenbankAktiv,
    fsp: frischerDateizugriff,
  });
  // 4T-002404 (Epic 3E-000266, S3): Die Prüfung einer Karteikarte für
  // `file:save` und `file:saveAs`, an derselben Sicht des gespeicherten Stands;
  // sie meldet Befunde und weist nie ab.
  const speicherPruefung = erzeugeSpeicherPruefung({
    tabellenSicht: gespeicherteSicht,
    erweiterungAktiv: datenbankAktiv,
    vorlagenOrdner: (fenster) => areaConfig.resolveQueryTemplatesFolder(fenster),
    fsp: frischerDateizugriff,
  });
  // Epic 3E-000267 (4T-002534, 4T-002400, 4T-002539): Schema-Auftrag, Beleg einer
  // geänderten Definition und Rückfrage beim Speichern entstehen in
  // `wiring-schema.js`, an DERSELBEN Verwaltung, Klammer, Rechte-Funktion und
  // Sicht wie die Schnittstelle; ausgezogen beim Nachzug auf 1.159.0.
  // 4T-002775 (E2): Schnittstelle und Bereichs-Konfiguration für die Paket-Dienste,
  // die auf DEMSELBEN Schema-Auftrag aufbauen.
  const schemaVerdrahtung = erstelleSchemaVerdrahtung({
    sperrVerwaltung,
    absichtsProtokoll,
    schreibSchnittstelle,
    areaConfig,
    wiederanlauf,
    datenbankAktiv,
    rechteFuer,
    gespeicherteSicht,
    t: (fenster, key) => tForWindow(fenster, key),
  });
  // 4T-002405 (Epic 3E-000266, F4 A, F5 A): Löschen und Kopieren einer
  // Karteikarte im Bereichs-Panel als Auftrag an DIESELBE Schnittstelle.
  const karteiWeichen = erzeugeKarteiWeichen({
    schreibSchnittstelle,
    erweiterungAktiv: datenbankAktiv,
    fsp: frischerDateizugriff,
  });

  const mddHistory = createMddHistory({
    getStore,
    areaOfWindow: (win) => areaOfWindow(win),
    readAreaHistoryDefault: (rootPath) => readAreaHistoryDefault(rootPath),
  });
  const {
    mddOpenPackets,
    mddSuspendedPaths,
    isMddPath,
    mddPathFor,
    mddKeyOf,
    resolveHistoryFor,
    readPreviousTextFor,
    recordMddOnSave,
    notifyMddDefect,
  } = mddHistory;

  const blockData = createBlockData({
    senderWindow: (event) => senderWindow(event),
    mddSuspendedPaths,
    mddPathFor,
    mddKeyOf,
    notifyMddDefect,
    broadcast: (channel, ...args) => broadcast(channel, ...args),
  });

  // 4T-002364 (Epic 3E-000184): Der Nachzug der Belegungen eines Workflows
  // entsteht mit den Kanälen des Workflow-Ordners (ipc/workflows.js), also nach
  // dieser Fabrik; er kommt über den Setzer unten herein (Muster
  // setWorkflowMenuLists in menu-apply.js). Bis dahin entfällt er.
  let folgeBelegungen = null;
  const linkUpdate = createLinkUpdate({
    areaOfWindow: (win) => areaOfWindow(win),
    isMarkdownPath: (p) => isMarkdownPath(p),
    resolveHistoryFor,
    readPreviousTextFor,
    recordMddOnSave,
    // 4T-000999: Bezuege von renameSingleFile. Die spaeter erzeugten Module
    // kommen als Wrapper, weil diese Fabrik frueher laeuft als sie.
    moveWatchEntry: (oldPath, newPath, performMove) =>
      moveWatchEntry(oldPath, newPath, performMove),
    // 4T-001789 (Epic 3E-000255): mddPathFor faellt hier weg. Die Pfade der
    // Begleit-Dateien bildet seither companion-files.js aus der Liste der
    // Begleit-Datei-Arten; ein Bezug allein auf die .mdd passte nicht mehr.
    mddKeyOf,
    mddOpenPackets,
    mddSuspendedPaths,
    getStore,
    applyMenuToAllWindows: () => applyMenuToAllWindows(),
    broadcast: (channel, ...args) => broadcast(channel, ...args),
    books,
    // 4T-001364 (Epic 3E-000171): Ist die bewegte Datei die Start-Seite eines
    // Bereichs, faehrt die Festlegung mit. Der Bereich wird ueber die laufenden
    // Bereichs-Apps bestimmt statt durch Hochlaufen des Verzeichnisbaums: Eine
    // Umbenennung geschieht immer in einer laufenden Anwendung, und ein
    // stat-Lauf je Ebene bei jeder Umbenennung waere teuer fuer einen Fall,
    // der selten eintritt.
    followAreaStartPage: async (oldPath, newPath) => {
      const wurzeln = new Set();
      for (const appId of appRegistry.appIds()) {
        const area = appRegistry.getArea(appId);
        if (area && area.rootPath) wurzeln.add(area.rootPath);
      }
      for (const rootPath of wurzeln) {
        const relativeAlt = areaConfig.startPageRelative(rootPath, oldPath);
        if (relativeAlt === null) continue;
        const gesetzt = await areaConfig.readAreaStartPage(rootPath);
        if (gesetzt !== relativeAlt) continue;
        // Wandert die Datei aus dem Bereich hinaus, wird die Festlegung
        // entfernt statt auf einen unerreichbaren Pfad zu zeigen.
        const relativeNeu = areaConfig.startPageRelative(rootPath, newPath);
        await areaConfig.writeAreaStartPage(rootPath, relativeNeu);
      }
    },
    followWorkflowBindings: (oldPath, newPath) =>
      folgeBelegungen ? folgeBelegungen(oldPath, newPath) : undefined,
  });

  const fileWatching = createFileWatching({
    windows: () => windows,
  });
  const { unwatchAllForOwner, moveWatchEntry } = fileWatching;

  const draftCache = createDraftCache({
    getUserDataDir: () => app.getPath('userData'),
  });
  const { readAllDrafts, removeDraftsByIds, draftsToPayload, awaitDraftWrites } = draftCache;

  const windowPersistence = createWindowPersistence({
    appRegistry,
    getStore,
    windows: () => windows,
    activeBooks: () => activeBooks,
    activeShelves: () => activeShelves,
    workspacesState: () => workspacesState,
  });
  const {
    lastReportedPanes,
    isBoundsVisibleOnAnyDisplay,
    scheduleSaveBoundsAndPersist,
    clearSaveBoundsTimer,
    setzeBeendenSperre,
    sichereUndSperreBeimBeenden,
    persistAllWindows,
  } = windowPersistence;

  // 4T-001213 (Epic 3E-000225): Rueckfall im Schliess-Weg. Die Wache entsteht VOR
  // der Fenster-Verwaltung, weil diese sie im close-Handler startet; ihre
  // Handlung nach Ablauf greift umgekehrt auf die Fenster-Verwaltung zu und
  // ist deshalb spaet gebunden (Muster activeShelves weiter unten).
  const schliessRueckfall = erstelleSchliessRueckfall({
    beiAblauf: (fensterId, befund) => erzwungenerSchluss(fensterId, befund),
  });
  const erzwungenerSchluss = erstelleErzwungenenSchluss({
    wache: schliessRueckfall,
    fensterVon: (fensterId) => windowManager.windows.get(fensterId) || null,
    quittiere: (win) => windowManager.confirmedClosings.add(win),
    // Der Hinweis kommt aus dem Haupt-Prozess: Der Anzeige-Prozess ist genau
    // der, der nicht mehr antwortet, also kann die Meldung nicht aus ihm
    // kommen. Vorbelegt ist das Schliessen, weil der Anwender es angefordert
    // hat; die Abbruch-Taste faellt auf Weiterwarten zurueck.
    frage: async (win, sekunden) => {
      const t = (k) => tForWindow(win, k);
      const ergebnis = await dialog.showMessageBox(win, {
        type: 'warning',
        title: t('window.unresponsiveTitle'),
        message: t('window.unresponsiveMessage').replace('{n}', String(sekunden)),
        detail: t('window.unresponsiveDetail'),
        buttons: [t('window.unresponsiveClose'), t('window.unresponsiveWait')],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      return ergebnis.response === 0;
    },
  });

  const windowManager = createWindowManager({
    appRegistry,
    schliessRueckfall,
    bindingGrants,
    senderCheck,
    imTestlauf,
    getStore,
    isBoundsVisibleOnAnyDisplay,
    scheduleSaveBoundsAndPersist,
    persistAllWindows,
    clearSaveBoundsTimer,
    setzeBeendenSperre,
    sichereUndSperreBeimBeenden,
    lastReportedPanes,
    menuStates: () => menuStates,
    activeBooks: () => activeBooks,
    // 4T-001031: Der closed-Pfad loest auch die Regal-Bindung; wie activeBooks
    // als Getter, weil das Regal-Modul erst weiter unten entsteht.
    activeShelves: () => activeShelves,
    workspacesState: () => workspacesState,
    areaOfWindow: (win) => areaOfWindow(win),
    updateCaptionColor: (win) => updateCaptionColor(win),
    workspacesChanged: () => workspacesChanged(),
    stopAreaWatcher: (appId) => stopAreaWatcher(appId),
    applyMenuToWindow: (win) => applyMenuToWindow(win),
    broadcastDisplayInfo: () => broadcastDisplayInfo(),
    unwatchAllForOwner,
    pendingSecondInstanceFiles,
    // 4T-000525 (Epic 3E-000095): Der Erinnerungs-Pruefer entsteht erst weiter
    // unten; spaet gebunden, weil die TDZ des const sonst zuschluege.
    // 4T-002421 (Epic 3E-000366): Derselbe Anstoss prüft beim Zeitplan-Prüfer
    // jeden Bereich, der noch nie geprüft wurde — das Öffnen eines Bereichs mit
    // fertigem Index ist dort die Sofort-Prüfung samt Nachholen (2c).
    // 4T-002460 (Epic 3E-000367): Ebenso prüft der Ereignis-Prüfer jeden neu
    // geöffneten Bereich mit fertigem Index (Ereignis `area-opened`).
    onBacklinksInvalidated: () => {
      reminderChecker.tick();
      void workflowScheduleChecker.checkNewAreas();
      void workflowEventChecker.checkNewAreas();
    },
  });
  const {
    windows,
    appLastFocused,
    inDenVordergrund,
    getActiveWindow,
    broadcast,
    createWindow,
    closeAppWindows,
  } = windowManager;

  // 4T-001214 (Epic 3E-000225): Ausfall-Erkennung des Anzeige-Prozesses. Weg N2
  // (Entscheidung des Product Owners vom 2026-08-26): melden und den Anwender
  // waehlen lassen, Neuladen als Vorgabe. Beim zweiten Ausfall desselben
  // Fensters entfaellt das Neuladen — sonst baut ein Dokument, das die Anzeige
  // zuverlaessig umbringt, eine Endlosschleife.
  const anzeigeAusfall = erstelleAnzeigeAusfall({
    schliessenLaeuft: (fensterId) => schliessRueckfall.istAktiv(fensterId),
    ladeNeu: (win) => win.webContents.reload(),
    schliesse: (win) => {
      // Ueber den regulaeren Quittungs-Weg: Der Anzeige-Prozess kann die
      // Schliess-Quittung nicht mehr erteilen, und der close-Handler schreibt
      // im quittierten Zweig den Sitzungs-Stand (Muster aus 4T-001213).
      windowManager.confirmedClosings.add(win);
      win.close();
    },
    frage: async (win, lage) => {
      const t = (k) => tForWindow(win, k);
      const knoepfe = lage.wiederholung
        ? [t('window.crashClose')]
        : [t('window.crashReload'), t('window.crashClose')];
      const ergebnis = await dialog.showMessageBox(win, {
        type: 'error',
        title: t('window.crashTitle'),
        message: t('window.crashMessage'),
        detail: lage.wiederholung ? t('window.crashRepeatDetail') : t('window.crashDetail'),
        buttons: knoepfe,
        defaultId: 0,
        cancelId: knoepfe.length - 1,
        noLink: true,
      });
      return !lage.wiederholung && ergebnis.response === 0 ? 'neuLaden' : 'schliessen';
    },
  });

  // 4T-000888 (Epic 3E-000168): Die Recent-Listen bekommen ihren Zustand injiziert
  // (Muster createAlarmChecker). Der Store kommt als Getter, weil er erst mit
  // loadStore entsteht; die Oeffnungs-Pfade sind Modul-Funktionen und stehen
  // zur Aufruf-Zeit bereit.
  const recentLists = createRecentLists({
    getStore,
    applyMenuToAllWindows: () => applyMenuToAllWindows(),
    tForWindow: (win, key) => tForWindow(win, key),
    getActiveWindow: () => getActiveWindow(),
    focusWindow: (win) => inDenVordergrund(win),
    openAreaPath: (rootPath, win) => openAreaPath(rootPath, win),
    openBookApp: (dir, win) => openBookApp(dir, win),
    reportNotABook: (win, dir, error) => reportNotABook(win, dir, error),
    openShelfApp: (dir, win) => openShelfApp(dir, win),
    reportNotAShelf: (win, dir, error) => reportNotAShelf(win, dir, error),
  });

  const areaApps = createAreaApps({
    appRegistry,
    getStore,
    windows,
    lastReportedPanes,
    appLastFocused,
    inDenVordergrund,
    createWindow,
    broadcast,
    persistAllWindows,
    applyMenuToAllWindows: () => applyMenuToAllWindows(),
    broadcastDisplayInfo: () => broadcastDisplayInfo(),
    tForWindow: (win, key) => tForWindow(win, key),
    isMddPath,
    awaitDraftWrites,
    readAllDrafts,
    draftsToPayload,
    removeDraftsByIds,
    restoreBookForApp: (appId, dir) => restoreBookForApp(appId, dir),
    restoreShelfForApp: (appId, dir) => restoreShelfForApp(appId, dir),
    // 4T-001364 (Epic 3E-000171): Start-Seite des Bereichs; areaConfig entsteht
    // weiter oben und ist hier bereits gebunden.
    resolveAreaStartPage: (rootPath) => areaConfig.resolveAreaStartPage(rootPath),
    // 4T-001453 (Epic 3E-000190): Verknuepfungen des Bereichs fuer die Pruefung
    // beim Oeffnen.
    readAreaLinks: (rootPath) => areaConfig.readAreaLinks(rootPath),
    // 4T-001787 (Epic 3E-000255, E9): Bereichs-Konfiguration der Datenbank; aus
    // ihr bezieht der Bereichs-Watcher den wirksamen Namen des Sperr-Ordners.
    readAreaDatabaseConfig: (rootPath) => areaConfig.readAreaDatabaseConfig(rootPath),
    normalisiereDatenbankKonfig: (roh) => areaConfig.normalisiereDatenbankKonfig(roh),
    bindingGrants,
    // 4T-001824 (Epic 3E-000254): der zweite Auslöser des Wiederanlaufs.
    wiederanlauf,
  });
  const {
    workspacesState,
    areaOfWindow,
    focusFirstAppWindow,
    workspacesChanged,
    updateCaptionColor,
    openWorkspaceById,
    openAreaPath,
    startAreaWatcher,
    stopAreaWatcher,
  } = areaApps;

  const bookApps = createBookApps({
    appRegistry,
    getStore,
    windows,
    lastReportedPanes,
    activeShelves: () => activeShelves,
    areaOfWindow,
    startAreaWatcher,
    focusFirstAppWindow,
    broadcastDisplayInfo: () => broadcastDisplayInfo(),
    applyMenuToAllWindows: () => applyMenuToAllWindows(),
    tForWindow: (win, key) => tForWindow(win, key),
    persistAllWindows,
    createWindow,
    closeAppWindows,
    recentLists,
    bindingGrants,
    checkTarget,
  });
  const {
    activeBooks,
    appIdOfWindow,
    appHasOpenFilesOutside,
    sendWhenLoaded,
    openBookApp,
    closeActiveBook,
    reportNotABook,
    restoreBookForApp,
    openBookDialog,
    createBookDialog,
  } = bookApps;

  const shelfApps = createShelfApps({
    appRegistry,
    getStore,
    windows,
    activeBooks,
    appIdOfWindow,
    sendWhenLoaded,
    appHasOpenFilesOutside,
    openBookApp,
    areaOfWindow,
    startAreaWatcher,
    focusFirstAppWindow,
    broadcastDisplayInfo: () => broadcastDisplayInfo(),
    applyMenuToAllWindows: () => applyMenuToAllWindows(),
    tForWindow: (win, key) => tForWindow(win, key),
    persistAllWindows,
    createWindow,
    closeAppWindows,
    recentLists,
    bindingGrants,
    checkTarget,
  });
  const {
    activeShelves,
    openShelfApp,
    closeActiveShelf,
    reportNotAShelf,
    restoreShelfForApp,
    openShelfDialog,
    createShelfDialog,
  } = shelfApps;

  const menuApply = createMenuApply({
    appRegistry,
    getStore,
    windows,
    activeBooks,
    activeShelves,
    workspacesState,
    recentLists,
    openWorkspaceById,
    openBookDialog,
    createBookDialog,
    closeActiveBook,
    openShelfDialog,
    createShelfDialog,
    closeActiveShelf,
  });
  const { menuStates, broadcastDisplayInfo, applyMenuToWindow, applyMenuToAllWindows, tForWindow } =
    menuApply;

  // 4T-000015: Backlinks-Modul mit dem Broadcast verdrahten, damit watcher-
  // getriebene Aenderungen alle Fenster erreichen.
  backlinks.attachBroadcast(broadcast);
  // 4T-000348 (Epic 3E-000062): markSelfWriting an den Bereichs-Index-Cache reichen,
  // damit das Schreiben von Area_Cache.mdda nicht als Fremd-Aenderung zaehlt.
  backlinks.attachSelfWriter(markSelfWriting);
  // 4T-002462 (Epic 3E-000367): Die Erkennung «Aufgabe erledigt» liest die
  // Aufgaben-Umgebung (Status-Typen, Global Filter) je Meldung frisch, dieselbe
  // wie der Befehl `complete-task`.
  attachAufgabenUmgebung(() => {
    const store = getStore();
    if (!store) return buildTaskEnv({});
    return buildTaskEnv({
      disabledExtensions: store.get('extensions.disabled'),
      tasksConfig: store.get('tasksConfig'),
      taskStates: store.get('taskStates'),
    });
  });

  // 4T-001000 (Epic 3E-000196): die drei Pruefer liegen in checks/checkers.js;
  // ihre Umgebung kommt von hier. Der Aufbau steht an derselben Stelle des
  // Ablaufs wie zuvor, weil die Fenster-Verwaltung den Erinnerungs-Pruefer
  // spaet gebunden anspricht (onBacklinksInvalidated).
  const {
    reminderChecker,
    alarmChecker,
    timerChecker,
    reminderDelivery,
    alarmDelivery,
    timerDelivery,
    workflowScheduleChecker,
    workflowScheduleDelivery,
    workflowEventChecker,
    workflowEventDelivery,
  } = createCheckers({
    appRegistry,
    getStore,
    backlinks,
    broadcast,
    // 4T-002421: Zeitplan-Prüfer der Workflows — Fenster-Register für den
    // Anspruch und der Schreibweg der Begleitdateien für den Lauf-Stand.
    windows,
    mddWege: { mddSuspendedPaths, mddKeyOf, notifyMddDefect },
    // 4T-002460: der wirksame Name des Sperr-Ordners für den Ereignis-Prüfer,
    // aus derselben Normalisierung wie beim Bereichs-Watcher.
    sperrOrdnerName: async (rootPath) =>
      areaConfig.normalisiereDatenbankKonfig(await areaConfig.readAreaDatabaseConfig(rootPath))
        .lockFolderName,
  });

  return {
    sperrVerwaltung,
    schreibSchnittstelle,
    // 4T-001938 (Epic 3E-000257): Das Tor als dritter Verbraucher für den
    // lesenden Datensatz-Kanal; EINE Funktion, damit kein Kanal es nachbaut.
    datenbankAktiv,
    // 4T-002949 (Story 4S-001088): Beide Schutz-Bausteine gehen umschlossen
    // hinaus; bei ineinander liegenden Bereichen urteilt der innerste offene.
    eingriffsSchutz: eingriffMitWurzel(eingriffsSchutz, () => appRegistry.areaRoots()),
    // 4T-003054 (Epic 3E-000463): Die Workflow-Schritte `create` und `copy`
    // prüfen eine neue Definition mit diesem Schutz; sie bekommen ihn über
    // die Abhängigkeiten der Workflow-Kanäle (`...wiring` in main.js). Die
    // Bereichs-Wurzel geben die Schritte selbst mit.
    definitionsSchutz: mitBereichsWurzel(definitionsSchutz, () => appRegistry.areaRoots()),
    speicherPruefung,
    // Epic 3E-000267: schemaAuftrag, definitionsBeleg und definitionsRueckfrage;
    // dazu (4T-002771, 4T-002775) paketEinlesen, paketAktualisierung und paketDaten
    // an DERSELBEN Verwaltung, Klammer, Schnittstelle und demselben Schema-Auftrag,
    // gebaut in `wiring-schema.js` über `wiring-paket.js`.
    ...schemaVerdrahtung,
    karteiWeichen,
    ...areaConfig,
    ...mddHistory,
    ...blockData,
    ...linkUpdate,
    setFollowWorkflowBindings: (fn) => {
      folgeBelegungen = typeof fn === 'function' ? fn : null;
    },
    ...fileWatching,
    ...draftCache,
    ...windowPersistence,
    ...windowManager,
    recentLists,
    ...areaApps,
    ...bookApps,
    ...shelfApps,
    ...menuApply,
    reminderChecker,
    alarmChecker,
    timerChecker,
    reminderDelivery,
    alarmDelivery,
    timerDelivery,
    workflowScheduleChecker,
    workflowScheduleDelivery,
    workflowEventChecker,
    workflowEventDelivery,
    schliessRueckfall,
    anzeigeAusfall,
  };
}

module.exports = { createMainWiring };
