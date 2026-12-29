// Empfangs-Wege der Fenster-, Datei-, Sprach-, Rechtschreib- und
// Erweiterungs-Meldungen des Main-Prozesses, dazu die Kalender-Konfiguration
// des Bereichs.
//
// Auszug aus app-init.js, 4T-001001 (Epic 3E-000196). Alle Registrierungen laufen
// synchron ueber registerAppBroadcasts, das app-init.js auf Modul-Ebene an der
// Stelle des frueheren Blocks aufruft — Electron-IPC puffert nicht, eine erst
// in init() registrierte Meldung ginge verloren.
'use strict';

import { clearLiveBlockRenderCache, liveRebuildEffect } from '../live/live-shared.js';
import { api } from './api.js';
import { dialogDepth, state, tabDisplayName, withDialog } from './app-state.js';
import {
  editorCompartments,
  paneEditors,
  refreshSpellcheckInEditors,
  syncEditorForPane,
  updateWindowTitle,
} from '../editor/editor.js';
import { buildEditorCommandKeymap } from '../editor/editor-keymaps.js';
import { scheduleLint } from '../editor/editor-lint.js';
import { normalizeSpellcheckSetting } from '../../../shared/spellcheck.js';
// 4T-001225 (Epic 3E-000122): eine Pfad-Normierung fuer beide Vergleichs-Seiten.
import { normalizeForCompare } from '../area.js';
import { handleSpellcheckContext } from '../editor/editor-context-menu.js';
import { refreshAreaVariants } from '../sidebar-variants.js';
import { refreshAreaPanels } from '../area-panel.js';
// 4T-001758 (Epic 3E-000253): Die Datenbank-Auskunft des Bereichs ist
// bereichs-gebunden und wird beim Binding-Wechsel verworfen.
import { verwirfDatenbankAuskunft } from '../database/datenbank-bereich.js';
// 4T-001759 (Epic 3E-000253): Beim Binden eines Bereichs wird die Uebersicht
// gezeigt, sofern der Anwender das fuer ihn eingestellt hat.
import { zeigeUebersichtBeimBinden } from '../database/datenbank-uebersicht-seite.js';
import { refreshCalendarPanels } from '../calendar/calendar-panel.js';
import { loadAreaBookmarks } from '../bookmarks/bookmarks.js';
import {
  activatePane,
  activateTab,
  closeTab,
  handleAppendTabFromOtherWindow,
  openInPane,
  reportMenuStateNow,
} from '../tabs/tabs.js';
import { invalidatePaneRenderCache, renderAllPanes } from '../views/pane-render.js';
import { findeReiterOrt, saveTab } from '../views/save-export.js';
import { collectUnsavedDrafts } from '../views/untitled-tabs.js';
import { setAreaCalendarConfig } from '../calendar/calendar-config.js';
import { applyCommandPlacementUi } from '../command-placement.js';
import { aktualisiereStatusleistenHinweise } from '../kommando-hinweis.js';
import { applyFormatToolbarUi, refreshFormatToolbarHints } from '../editor/format-toolbar.js';
import { refreshOpenManualTabs } from '../manual.js';
import { refreshSettingsPageForAreaChange } from '../settings/settings-page.js';
import { syncExternalExtensionsFromBroadcast } from '../extensions/extension-host.js';
import { applyExtensionsState } from '../extensions/extension-lifecycle.js';
import { rebuildHotkeyDispatchMap } from './app-commands.js';
// 4T-001594 (Epic 3E-000129): Bestands-Aenderungen der eingespielten Sprachen
// bauen die Auswahl neu auf und ziehen den Katalog nach.
import { applyLanguageChange, aktualisiereSprachAuswahl } from './app-language.js';
import { FALLBACK_LOCALE } from '../../../shared/locales.js';
import { applyExtensionButtonVisibility, applyPanelButtonOrder } from './app-extension-runtime.js';
// 4T-001712 (Epic 3E-000300): Eine offene Zell-Eingabe zaehlt beim Schliessen
// des Fensters als ungespeicherte Aenderung wie jede andere.
import { uebernimmOffeneZellEingabe } from '../live/live-table-zelle.js';
import { uebernimmOffeneDatentabellenEingabe } from '../query/perspective-datatable-editor.js';
// 4T-002355 (Epic 3E-000184): Der Workflow-Ordner hängt am Bereich des Fensters.
import { refreshWorkflowFolderList } from '../workflows/workflow-folder-list.js';
// 4T-002641 (Epic 3E-000397): Lese-Positionen der aktiven Reiter beim Schließen.
import { merkeAlleSpalten } from '../views/lese-position.js';
// 4T-003458: letzte Eingaben der Seitenleiste vor dem Schließen des Fensters.
import { flushPendingPropertiesSave } from '../properties/properties-save.js';
import { SICHERUNGS_FRIST_MS, sichereLetzteEingaben } from './letzte-eingaben.js';
import { t } from '../../i18n.js';
// 4T-002642 (Epic 3E-000397): Die Rückfrage beim Schließen besucht keinen Ort.
import { ohneVerlauf } from '../views/navigation-verlauf-bedienung.js';

// 4T-001001: Flag und Warteschlangen gehoeren app-init.js; eine Zuweisung an ein
// importiertes Binding waere in ESM ein TypeError, deshalb kommen Lesezugriff
// und Schreibweg als Funktionen bzw. als Behaelter aus den Deps (Muster der
// attach-Helfer im Bestand).
let initDone = () => false;
let pendingExternalFiles = [];
let pendingAppendPayloads = [];
let setPendingLanguageChange = () => {};
let setPendingExtensionsChange = () => {};

// 4T-000871 (Buch = Bereich): Der Main zieht eine soeben in einer fremden
// Applikation geoeffnete Buch-Datei zurueck — der Reiter wandert in die
// Buch-Applikation, die die Datei selbst oeffnet. Synchron registrieren
// (Electron-IPC puffert nicht); vor initDone genuegt das Streichen aus der
// Pending-Liste. Ein bereits bearbeiteter Reiter bleibt zur Sicherheit
// stehen (kein Fern-Schliessen ungespeicherter Aenderungen). Ein zweiter
// Anlauf nach kurzer Frist faengt das Rennen mit einem noch laufenden
// openInPane ab.
// 4T-001225 (Epic 3E-000122, Befund F2): dieselbe Normierung wie die Bereichs-
// Vergleiche — plattformabhängig statt hart Windows-affin. Beide Seiten des
// Vergleichs (Main-Ziele und Tab-Pfade) laufen durch diese eine Funktion.
function normalisierterPfad(p) {
  return normalizeForCompare(String(p || ''));
}
function schliesseZurueckgezogene(ziele) {
  for (let p = 0; p < state.panes.length; p++) {
    const pane = state.panes[p];
    for (let t = pane.tabs.length - 1; t >= 0; t--) {
      const tab = pane.tabs[t];
      if (tab && tab.path && !tab.dirty && ziele.includes(normalisierterPfad(tab.path))) {
        void closeTab(p, t, { skipDirtyCheck: true });
      }
    }
  }
}

// 4T-000546 (Epic 3E-000097): calendarSystems-Konfiguration des Bereichs in
// den Modul-Zustand der Pipeline laden (Wert-Badges, Klick-Pfad,
// Kommando-Verfuegbarkeit) — frisch beim Start, bei Bereichs-Wechsel und
// nach jedem calendar:changed-Broadcast. Danach offene Tabs neu rendern
// (Muster taskStates) und die Live-Widgets rebuilden.
async function refreshCalendarSystems() {
  let config;
  try {
    const res = await api.calendarGetConfig();
    config = res && res.ok ? res.config : null;
  } catch {
    config = null;
  }
  setAreaCalendarConfig(config);
  if (typeof api.calendarConfigureRender === 'function') api.calendarConfigureRender(config);
  if (!initDone()) return;
  invalidatePaneRenderCache();
  renderAllPanes();
  for (const view of paneEditors) {
    if (view) view.dispatch({ effects: liveRebuildEffect.of(null) });
  }
}

// 4T-001594 (Epic 3E-000129): Nachzug nach einer Aenderung am Bestand der
// eingespielten Sprachen.
//
// Die Auswahl wird immer neu aufgebaut — auch in Fenstern, deren eingestellte
// Sprache gar nicht betroffen ist: Sie zeigt den Bestand, und der hat sich
// geaendert. Der Katalog zieht nur nach, wenn die betroffene Sprache die
// eingestellte ist.
//
// @param {{grund: 'import'|'remove', id: string, sprachen: object[]}} nutzlast
async function behandleSprachBestand(nutzlast) {
  await aktualisiereSprachAuswahl();
  const kennung = nutzlast && nutzlast.id;
  if (!kennung || kennung !== state.language) return;
  if (nutzlast.grund === 'import') {
    // Ersetzt oder erstmals eingespielt: Der Katalog wird neu gelesen, die
    // Einstellung steht schon auf dieser Sprache und bleibt unberuehrt.
    await applyLanguageChange(state.language, { persist: false });
  } else if (nutzlast.grund === 'remove') {
    // Das Entfernen ist eine bewusste Handlung des Anwenders; anders als beim
    // Rueckfall wegen einer fehlenden Datei wird die Einstellung deshalb
    // ueberschrieben — die Sprache soll nach dem Neustart nicht wiederkehren.
    await applyLanguageChange(FALLBACK_LOCALE, { persist: true });
  }
}

// 4T-003458: So lange darf ein Durchgang des Schließens ohne offene Frage auf
// einen Aufruf warten, bevor ein weiteres Schließen von vorn beginnt. Eine
// Sekunde länger als die Frist für die letzten Eingaben: Nach ihr fragt er selbst.
const SCHLIESS_FRIST_MS = SICHERUNGS_FRIST_MS + 1000;

// 4T-003458: Rückfrage zu Eingaben der Seitenleiste, die sich vor dem Schließen
// nicht schreiben ließen: je Eingabe das Feld, das Dokument und der Grund.
function frageNachEingaben(eingaben) {
  const detail = eingaben
    .map(({ titelKey, pfad, grundKey }) => `${t(titelKey)}: ${pfad}\n${t(grundKey)}`)
    .join('\n\n');
  return api.confirmCloseDirty({ detail });
}

/**
 * Registriert die Broadcast-Empfaenger des Fensters.
 *
 * @param {object} deps Abhaengigkeiten aus app-init.js.
 * @param {() => boolean} deps.initDone Ist init() durchgelaufen?
 * @param {string[]} deps.pendingExternalFiles Warteschlange der Datei-Argumente.
 * @param {object[]} deps.pendingAppendPayloads Warteschlange fremder Reiter.
 * @param {(wert: string|null) => void} deps.setPendingLanguageChange Merker des Sprachwechsels.
 * @param {(wert: string[]|null) => void} deps.setPendingExtensionsChange Merker des Schalt-Broadcasts.
 */
export function registerAppBroadcasts(deps) {
  initDone = deps.initDone;
  pendingExternalFiles = deps.pendingExternalFiles;
  pendingAppendPayloads = deps.pendingAppendPayloads;
  setPendingLanguageChange = deps.setPendingLanguageChange;
  setPendingExtensionsChange = deps.setPendingExtensionsChange;

  // 4T-000012: Display-Info-Push vom Main. Synchron registrieren, weil der erste
  // Push direkt nach initialState feuert. Wenn der State sich aendert, Titel neu
  // rendern, damit der Suffix sofort sichtbar wird. 4T-000318: zusaetzlich
  // App-Kontext (eigene Fenster-ID, App-Nummer, Bereichs-Daten) uebernehmen.
  api.onWindowDisplayInfo((info) => {
    if (!info) return;
    const prevAreaPath = state.areaPath;
    state.windowId = typeof info.windowId === 'number' ? info.windowId : state.windowId;
    state.displayNumber = info.displayNumber || 1;
    state.totalWindowCount = info.totalCount || 1;
    state.appNumber = info.appNumber || 1;
    state.numberedAppCount = info.numberedAppCount || 1;
    state.appCount = info.appCount || 1;
    state.areaName = info.areaName || null;
    state.areaPath = info.areaPath || null;
    // 4T-000788 (Epic 3E-000125): Wurzel der Bild-Aufloesung fensterlokal nachziehen.
    // Bewusst bei JEDER Meldung und nicht nur im Wechsel-Zweig unten: Der Aufruf
    // ist idempotent und billig, und beim Start ist er der einzige Weg, mit dem
    // die Preload-Pipeline von einem gebundenen Bereich erfaehrt.
    if (typeof api.configureAttachmentArea === 'function') {
      api.configureAttachmentArea(state.areaPath);
    }
    // 4T-000538 (Epic 3E-000098): Arbeitsbereichs-Name der eigenen App.
    state.workspaceName = info.workspaceName || null;
    // 4T-000871 (Buch = Bereich): Buchname der eigenen App (Titel-Stufe "Buch").
    state.bookName = info.bookName || null;
    // 4T-000873 (Regal = Bereich): Regal-Name der eigenen App.
    state.shelfName = info.shelfName || null;
    updateWindowTitle();
    // 4T-000327 (Epic 3E-000059): Bereichs-Wechsel (Bindung einer leeren App)
    // baut die Bereichs-Panels frisch auf.
    if (prevAreaPath !== state.areaPath) {
      // 4T-001758 (Epic 3E-000253): Zuerst die gehaltene Datenbank-Auskunft
      // verwerfen, denn sie gehoert zum alten Bereich. Sie steht vor den
      // Nachzuegen darunter, weil die Einstellungs-Seite sie beim Neuaufbau
      // gleich wieder abfragt.
      verwirfDatenbankAuskunft({ bereichsWechsel: true });
      // 4T-001759 (Epic 3E-000253): Danach die Auskunft fuer den NEUEN Bereich
      // holen. Sie oeffnet die Uebersichts-Seite, wenn der Anwender das fuer
      // diesen Bereich eingestellt hat, und waermt zugleich die synchrone
      // Antwort, auf die Kontextmenue und Menue-Zugang angewiesen sind.
      // Waehrend der Sitzungs-Wiederherstellung unterbleibt der Aufruf, weil
      // sie die Spalten neu aufbaut und einen vorher geoeffneten Reiter
      // verwerfen wuerde; fuer diesen Fall ruft init() am Ende selbst.
      if (initDone()) void zeigeUebersichtBeimBinden();
      refreshAreaPanels();
      // 4T-000612 (Epic 3E-000115): Bereichs-Lesezeichen sind bereichs-gebunden und
      // ziehen beim Binding-Wechsel nach (Bereichs-Abschnitt neu laden bzw.
      // ausblenden).
      void loadAreaBookmarks();
      // 4T-000434 (Epic 3E-000081): der Kalender haengt an der Journal-
      // Konfiguration des Bereichs und zieht mit.
      refreshCalendarPanels();
      // 4T-000546 (Epic 3E-000097): die Kalender-System-Konfiguration ist
      // bereichs-gebunden und zieht beim Binding-Wechsel nach.
      void refreshCalendarSystems();
      // 4T-000555 (Epic 3E-000100): eine offene Einstellungs-Seite baut ihre
      // Navigations-Gruppe „Aktueller Bereich" und die bereichsgebundenen
      // Entwuerfe neu auf.
      refreshSettingsPageForAreaChange();
      // 4T-002355 (Epic 3E-000184): Mit dem Bereich wechselt der wirksame
      // Workflow-Ordner; eine bereits geholte Liste zieht nach.
      void refreshWorkflowFolderList();
      // 4T-000625 (Epic 3E-000119): Bereichs-Varianten der Sidebar sind
      // bereichs-gebunden und ziehen beim Binding-Wechsel nach.
      void refreshAreaVariants();
      // 4T-000788 (Epic 3E-000125): Mit der Wurzel aendert sich, welche Bilder
      // aufgeloest werden. Ein bereits offenes Dokument zeigte seine Anlagen
      // sonst erst nach einem manuellen Neu-Rendern.
      renderAllPanes();
    }
  });

  // Window-Close-Anfrage vom Main-Prozess. Wir pruefen alle dirtigen Tabs in
  // diesem Fenster und fragen pro Tab nach (Speichern/Verwerfen/Abbrechen).
  // Wenn der Nutzer "Abbrechen" waehlt, wird das Schliessen abgebrochen,
  // sonst confirmClose() an Main melden.
  // 4T-000320 (Epic 3E-000057): Registrierung synchron beim Modul-Laden statt in
  // init() — Electron-IPC puffert nicht, und ein Quit direkt nach dem Oeffnen
  // eines frischen Fensters (z.B. Beenden unmittelbar nach "Neue Applikation")
  // verlor die window:requestClose-Nachricht: das Fenster schloss nie, das
  // Beenden hing. Vor Abschluss von init() gibt es keine dirtigen Tabs, der
  // Handler ist dann ein direktes confirmClose.
  // 4T-003458: Ein weiteres Schließen, während das erste noch fragt oder kurz
  // auf ein Schreiben wartet, beginnt keinen zweiten Durchgang; das erste gibt
  // die Antwort für beide. Antwortet ein Aufruf nicht, etwa das Speichern auf
  // ein nicht erreichbares Netzlaufwerk, beginnt es nach der Frist von vorn und
  // fragt wieder. Der überholte Durchgang fragt, schließt und bricht dann
  // nichts mehr ab.
  let durchgang = null;
  // Auch die überholten; jeder hält eine Stufe von `dialogDepth`.
  let laufende = 0;
  function wartetNochKurz() {
    if (dialogDepth > laufende) return true; // Eine Frage ist offen.
    return Date.now() - durchgang.lebtSeit <= SCHLIESS_FRIST_MS;
  }
  api.onWindowRequestClose(async () => {
    if (durchgang && wartetNochKurz()) return;
    const eigener = { lebtSeit: Date.now() };
    durchgang = eigener;
    laufende++;
    try {
      await schliesseFenster(eigener);
    } finally {
      laufende--;
      if (durchgang === eigener) durchgang = null;
    }
  });
  async function schliesseFenster(eigener) {
    // Nach jedem Warten zu fragen: Gilt dieser Durchgang noch? Wenn ja, ist er
    // eben vorangekommen, und die Frist beginnt neu.
    const gilt = () => {
      if (durchgang !== eigener) return false;
      eigener.lebtSeit = Date.now();
      return true;
    };
    const frage = async (stelle) => {
      const antwort = await withDialog(stelle);
      gilt();
      return antwort;
    };
    const beginn = Date.now();
    // 4T-001712: Laesst sich eine offene Zell-Eingabe wegen eines Konflikts
    // nicht uebernehmen, bleibt das Fenster offen, statt sie mitzunehmen.
    // 4T-003458: Dasselbe gilt für die Zelle einer Datentabelle, etwa mit einem
    // ungültigen Datum; das Programm nennt den Grund in der Statusleiste.
    if (!uebernimmOffeneZellEingabe() || !uebernimmOffeneDatentabellenEingabe()) {
      api.cancelWindowClose();
      return;
    }
    // 4T-003458: Eine Eingabe der Dokument-Eigenschaften, die noch auf ihr
    // Schreiben wartet, gehört in den Text, bevor Entwürfe und ungespeicherte
    // Reiter gesammelt werden; sonst fragte das Programm nicht nach ihr.
    for (let p = 0; p < state.panes.length; p++) flushPendingPropertiesSave(p);
    await withDialog(async () => {
      // 4T-000368 (Epic 3E-000068): Bei aktiver Einstellung Unbenannt-Tabs mit Inhalt
      // ohne Dialog als Entwurf sichern; Dialoge nur noch fuer dirty bestehende
      // Dateien. Einzelnes Tab-Schliessen (closeTab) bleibt davon unberuehrt.
      const keepDrafts = (await api.getSetting('keepUnsavedDrafts')) !== false;
      // 4T-003140 (Zweitblick Runde 1, Befund 1): Das Sichern geht auch ohne
      // Entwurf hinaus. Ist beim Start das Aufräumen der Entwürfe gescheitert,
      // trägt der Hauptprozess dabei die vorgemerkten Einträge aus, auch wenn der
      // Anwender den wiederhergestellten Entwurf inzwischen gespeichert oder
      // geschlossen hat. Ohne Vormerkung kehrt er bei leerer Liste sofort zurück.
      // Bei abgeschalteter Einstellung geht eine leere Liste hinaus: Sie sichert
      // keinen Entwurf und trägt allein die Vormerkung aus.
      await api.saveDrafts(keepDrafts ? collectUnsavedDrafts() : []);
      if (!gilt()) return;
      const dirty = [];
      for (let p = 0; p < state.panes.length; p++) {
        for (let i = 0; i < state.panes[p].tabs.length; i++) {
          const tb = state.panes[p].tabs[i];
          if (!tb.dirty) continue;
          // Echte Nutzer-Entwuerfe (kein Pfad, keine System-/Handbuch-Seite) sind
          // bereits als Entwurf gesichert — kein Dialog.
          const isUserDraft = !tb.path && !tb.manualPage && !tb.systemPage;
          if (keepDrafts && isUserDraft) continue;
          dirty.push(tb);
        }
      }
      // 4T-003420: Die Liste merkt sich die Reiter, nicht ihre Stellen. Fällt
      // während einer Rückfrage oder eines Speicherns ein Reiter davor weg,
      // speicherte die gemerkte Stelle sonst den Nachbarn, und das Fenster
      // schlösse mit ungespeichertem Text.
      for (const tab of dirty) {
        const vorher = findeReiterOrt(tab);
        if (!vorher) continue;
        ohneVerlauf(() => {
          activatePane(vorher.paneIdx);
          activateTab(vorher.paneIdx, vorher.tabIdx);
        });
        const detail = tab.path || tabDisplayName(tab);
        const result = await frage(() => api.confirmCloseDirty({ detail }));
        if (result === 'cancel') {
          // M-01 (4T-000173): Abbruch dem Main melden, sonst bleibt
          // isQuitting nach einem abgebrochenen Beenden dauerhaft true
          // und die Session-Persistenz faellt aus.
          api.cancelWindowClose();
          return;
        }
        if (result === 'save') {
          const ort = findeReiterOrt(tab);
          const gespeichert = !ort || (await saveTab(ort.paneIdx, ort.tabIdx));
          if (!gilt()) return;
          if (!gespeichert) {
            // Speichern abgebrochen/gescheitert: ebenfalls Abbruch melden.
            api.cancelWindowClose();
            return;
          }
        }
        // 'discard': fortfahren ohne Speichern
      }
      await merkeAlleSpalten();
      if (!gilt()) return;
      // 4T-003458: Notiz und Block-Eigenschaften zuletzt, damit auch ein
      // Schreiben gilt, das ein Reiterwechsel für die Rückfragen angestoßen hat.
      const frageLetzte = (eingaben) =>
        gilt() ? frage(() => frageNachEingaben(eingaben)) : 'cancel';
      const gesichert = await sichereLetzteEingaben(frageLetzte, beginn);
      if (!gilt()) return;
      if (!gesichert) {
        api.cancelWindowClose();
        return;
      }
      api.confirmClose();
    });
  }

  // Externe Datei-Argumente (kalter Start mit "Öffnen mit" oder Doppelklick auf
  // .md) werden vom Main per 'file:openExternal' geschickt — zeitlich direkt
  // nach 'window:initialState'. Dieser Listener MUSS deshalb auch synchron beim
  // Modul-Laden registriert werden, sonst geht die Nachricht verloren, weil
  // Electron-IPC keine Nachrichten puffert. Solange init() nicht durch ist,
  // sammeln wir die Files; danach werden sie geoeffnet.
  api.onOpenExternal((files) => {
    if (!Array.isArray(files) || files.length === 0) return;
    if (!initDone()) {
      pendingExternalFiles.push(...files);
    } else {
      openInPane(state.activePaneIndex, files);
    }
  });

  // 4T-000012: Append-Tab-Event aus einem anderen Fenster. Synchron registrieren,
  // damit kein Event verloren geht. Solange init() nicht durch ist, sammeln; im
  // Anschluss abarbeiten.
  api.onAppendTabFromOtherWindow((payload) => {
    if (!payload) return;
    if (!initDone()) {
      pendingAppendPayloads.push(payload);
      return;
    }
    handleAppendTabFromOtherWindow(payload);
  });

  // 4T-000871 (Buch = Bereich): Rueckzug einer Datei in die Buch-Applikation;
  // Helfer und Begruendung stehen oben im Modul.
  api.onCloseExternal?.((files) => {
    const ziele = (Array.isArray(files) ? files : []).map(normalisierterPfad).filter(Boolean);
    if (ziele.length === 0) return;
    if (!initDone()) {
      for (let i = pendingExternalFiles.length - 1; i >= 0; i--) {
        if (ziele.includes(normalisierterPfad(pendingExternalFiles[i]))) {
          pendingExternalFiles.splice(i, 1);
        }
      }
      return;
    }
    schliesseZurueckgezogene(ziele);
    setTimeout(() => schliesseZurueckgezogene(ziele), 400);
  });

  // M-08 (4T-000185): Sprachwechsel-Broadcast aus einem anderen Fenster.
  // Synchron beim Modul-Laden registrieren (Electron-IPC puffert nicht);
  // vor initDone ankommende Wechsel werden gemerkt und am Ende von init()
  // angewendet — init() laedt die Sprache ohnehin frisch aus dem Store,
  // der Merker faengt nur das Renn-Fenster zwischen Store-Lesen und
  // initDone ab. Anwendung wie der lokale Wechsel, aber ohne erneutes
  // Persistieren (der Ausloeser hat den Store bereits geschrieben).
  api.onLanguageChanged((newLang) => {
    if (!newLang) return;
    if (!initDone()) {
      setPendingLanguageChange(newLang);
      return;
    }
    if (newLang === state.language) return;
    // 4T-001594: Der Empfang kommt mit einer eigenen Kennung `custom:<code>`
    // unveraendert zurecht — der Wert wird durchgereicht, nicht normalisiert,
    // und applyLanguageChange kennt beide Formen.
    applyLanguageChange(newLang, { persist: false });
  });

  // 4T-001594 (Epic 3E-000129): Der Bestand der eingespielten Sprachen hat sich
  // geaendert — eine wurde eingespielt, ersetzt oder entfernt. Die Meldung geht
  // an ALLE Fenster einschliesslich des ausloesenden, weil auch dort die
  // Auswahl und gegebenenfalls der Katalog nachziehen muessen.
  if (typeof api.onLocalesChanged === 'function') {
    api.onLocalesChanged((nutzlast) => {
      // Vor dem Ende von init() ist nichts zu tun: init() holt die Liste und
      // die eingestellte Sprache ohnehin frisch, und ein Sprachwechsel mitten
      // im Startlauf liefe gegen dessen eigene Reihenfolge.
      if (!initDone()) return;
      void behandleSprachBestand(nutzlast);
    });
  }

  // 4T-000292: extensions-Broadcast (auch das ausloesende Fenster empfaengt
  // ihn — persist:false, und ein unveraenderter Zustand ist dort ein No-op).
  // 4T-000539 (Epic 3E-000098): vor initDone eintreffende Broadcasts werden
  // gemerkt und am Ende von init() angewendet (Muster pendingLanguageChange)
  // — vorher gingen sie endgueltig verloren, wenn ein Fenster in seiner
  // Startphase einen Schalt-Broadcast empfing (aufgedeckt durch WS-05 der
  // Arbeitsbereichs-Spec). Danach zieht der Fenster-Titel nach, weil sein
  // Arbeitsbereichs-Teil am Erweiterungs-Zustand haengt (workspaces).
  if (typeof api.onExtensionsChanged === 'function') {
    api.onExtensionsChanged((ids) => {
      if (!initDone()) {
        setPendingExtensionsChange(ids);
        return;
      }
      void Promise.resolve(applyExtensionsState(ids, { persist: false })).then(() =>
        updateWindowTitle(),
      );
    });
  }

  // 4T-000582 (Epic 3E-000107): Vorschlags-Daten des Main-Prozesses an das
  // Editor-Kontextmenue reichen. Die Meldung folgt jedem Rechtsklick, der das
  // DOM-Ereignis nicht abbricht; ohne Tippfehler unter dem Zeiger ist sie leer
  // und das Menue bleibt unveraendert.
  if (typeof api.onSpellcheckContext === 'function') {
    api.onSpellcheckContext((payload) => handleSpellcheckContext(payload));
  }

  // 4T-000581 (Epic 3E-000107): Broadcast des Rechtschreib-Schalters (auch an das
  // ausloesende Fenster — die Rekonfiguration der Compartments ist idempotent).
  // Vor dem Ende von init() genuegt das Setzen des Zustands: die Editor-Flaechen
  // entstehen erst danach und lesen ihn beim Aufbau.
  if (typeof api.onSpellcheckChanged === 'function') {
    api.onSpellcheckChanged((value) => {
      state.spellcheck = normalizeSpellcheckSetting(value);
      if (initDone()) refreshSpellcheckInEditors();
    });
  }

  // 4T-000298 (Epic 3E-000053): Broadcast der EXTERNEN Erweiterungen (auch das
  // ausloesende Fenster empfaengt ihn — der Host laedt Store und Scan neu
  // und gleicht idempotent an; ein unveraenderter Zustand ist ein No-op).
  if (typeof api.onExternalExtensionsChanged === 'function') {
    api.onExternalExtensionsChanged(() => {
      if (!initDone()) return;
      syncExternalExtensionsFromBroadcast();
    });
  }

  // 4T-000208: hotkeys-Broadcast (auch das ausloesende Fenster empfaengt ihn —
  // Anwendung ist idempotent): Overrides uebernehmen, Dispatcher-Map neu
  // bauen und die Editor-Keymap aller Panes rekonfigurieren. Die Menue-
  // Accelerators baut der Main selbst neu; der Hilfe-Dialog rendert beim
  // naechsten Oeffnen ohnehin frisch aus der Registry.
  if (typeof api.onHotkeysChanged === 'function') {
    api.onHotkeysChanged(async (overrides) => {
      if (!initDone()) return;
      state.hotkeyOverrides =
        overrides && typeof overrides === 'object' && !Array.isArray(overrides) ? overrides : {};
      rebuildHotkeyDispatchMap();
      // 4T-002809: Die Hinweise der Statusleiste nennen sofort das neue Kürzel.
      aktualisiereStatusleistenHinweise(state.hotkeyOverrides);
      for (const view of paneEditors) {
        if (!view) continue;
        view.dispatch({
          effects: editorCompartments.commandKeymap.reconfigure(buildEditorCommandKeymap()),
        });
      }
      // 4T-003274: Die Knöpfe der Format-Toolbar nennen sofort das neue Kürzel.
      refreshFormatToolbarHints();
      // 4T-000212: eine offene Tastenkuerzel-Seite des Handbuchs zeigt die
      // effektiven Bindings — nach Override-Aenderung neu generieren.
      if (await refreshOpenManualTabs()) renderAllPanes();
    });
  }

  // 4T-002809: Ein Sprachwechsel schreibt über applyTranslations die reinen
  // Texte zurück; das Kürzel kommt danach wieder hinzu.
  document.addEventListener('i18n-language-changed', () =>
    aktualisiereStatusleistenHinweise(state.hotkeyOverrides),
  );

  // 4T-000292/4T-000293: Nach jedem Erweiterungs-Umschalten offene Tabs neu
  // rendern (die Preload-Pipeline wurde vom Lebenszyklus bereits neu
  // aufgebaut; Render-Cache und Live-Block-Cache tragen Output des alten
  // Plugin-Satzes und werden invalidiert). Zusätzlich Kommando-Filterung
  // nachziehen (Dispatcher-Map, Editor-Keymap), die dauerhaft aktiven
  // Marker-Felder rebuilden (liveRebuildEffect) und das Live-Preview-
  // Compartment einmal leeren — syncEditorForPane setzt es passend zum
  // Tab-Modus wieder ein, wodurch alle Widgets und Felder mit dem neuen
  // Schalt-Zustand komplett neu entstehen (eq()-gleiche Widgets würden ihr
  // altes DOM sonst behalten). Ein Lint-Nachlauf aktualisiert
  // erweiterungs-abhängige Regeln.
  document.addEventListener('scg:extensions-changed', async () => {
    if (!initDone()) return;
    invalidatePaneRenderCache();
    clearLiveBlockRenderCache();
    rebuildHotkeyDispatchMap();
    applyExtensionButtonVisibility();
    // 4T-000520 (Epic 3E-000094): platzierte Buttons folgen dem Schalt-Zustand
    // ihrer Kommando-Erweiterungen (Konsistenz zu Menue und Palette), das
    // Ein-/Ausblenden von Panel-Buttons aendert zudem die Ueberlauf-Lage.
    applyCommandPlacementUi();
    // 4T-000607 (Epic 3E-000114): Toolbar-Buttons folgen ebenso dem Schalt-
    // Zustand ihrer Kommando-Erweiterungen; die Sichtbarkeit der Leiste
    // selbst zieht der syncEditorForPane-Lauf am Ende dieses Handlers nach.
    applyFormatToolbarUi();
    // 4T-000568 (Epic 3E-000104): das Panel-Untermenue filtert nach dem
    // Erweiterungs-Zustand der gemeldeten Liste — frisch melden.
    reportMenuStateNow();
    for (const view of paneEditors) {
      if (!view) continue;
      view.dispatch({
        effects: [
          editorCompartments.commandKeymap.reconfigure(buildEditorCommandKeymap()),
          editorCompartments.livePreview.reconfigure([]),
          liveRebuildEffect.of(null),
        ],
      });
      scheduleLint(view);
    }
    // 4T-000294: offene generierte Handbuch-Seiten (Tastenkuerzel) zeigen die
    // gefilterten Kommandos — vor dem Neuzeichnen aktualisieren.
    await refreshOpenManualTabs();
    renderAllPanes();
    for (let i = 0; i < state.panes.length; i++) syncEditorForPane(i);
  });

  // 4T-000546 (Epic 3E-000097): Registrierung und Erstabruf bleiben ein Paar (die
  // Begruendung steht oben bei refreshCalendarSystems).
  if (typeof api.onCalendarChanged === 'function') {
    api.onCalendarChanged(() => void refreshCalendarSystems());
  }
  void refreshCalendarSystems();

  document.addEventListener('scg:panel-toggle-order-changed', () => {
    applyPanelButtonOrder();
    // Menue folgt derselben Reihenfolge — Neuaufbau ueber den Meldepfad.
    reportMenuStateNow();
  });
}
