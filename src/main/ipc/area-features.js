// IPC-Kanal-Gruppe der bereichsgebundenen Funktionen: Journale samt Existenz-
// Pruefung und Eintrags-Anlage, Kalender-Systeme, Sidebar-Varianten und
// Bereichs-Lesezeichen. Alle vier lesen und schreiben ihre Sektion der
// Bereichsdatei nach demselben Muster.
//
// Auszug aus main.js, 4T-001000 (Epic 3E-000196). Kanal-Gruppe: journals:*,
// calendar:getConfig/setAreaConfig, sidebarVariants:*, bookmarks:*.
//
// Eigener Zustand: keiner; die Bereichs-Leser kommen als Deps, die
// Normalisierung je Sektion aus den prozess-neutralen Kernen.
'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { isInsideArea } = require('../area/area-path');
// 4T-001407 (Epic 3E-000244): die Journal-Kanaele liegen seit dem Schnitt hier.
const { registerJournalIpc } = require('./area-journals');
// 4T-001588: `configForPersist` ist mit dem Schreiber nach area-config.js
// gewandert; hier bleibt allein die Normalisierung fuer den Lese-Kanal.
const { normalizeCalendarConfig } = require('../../shared/calendar/calendar-config');
// 4T-002361 (Epic 3E-000371): Zahl und Kennungen der Zeitrechnungen, die
// diese Fassung nicht darstellt (Hinweis-Zeile und Kennungs-Vergabe).
const { verborgeneEintraege } = require('../../shared/calendar/calendar-passthrough');
const { normalizeSidebarVariantList } = require('../../shared/sidebar-variants');
const { normalizeBookmarksTree, collectBookmarkFilePaths } = require('../../shared/bookmark-tree');
const { abschnittSetzen } = require('../../shared/unbekannte-durchreichen');

// 4T-003268: Marke eines Bereichs für das Fenster. Der Schreib-Kanal der
// Sidebar-Varianten bekommt sie als Bedingung zurück («schreibe nur, wenn
// dieses Fenster noch diesen Bereich zeigt»). Eine Marke und nicht die Wurzel
// selbst, damit der Kanal weiterhin keinen Pfad aus dem Fenster nimmt; ein Ziel
// lässt sich aus ihr nicht bilden.
function bereichsMarke(rootPath) {
  return crypto.createHash('sha256').update(rootPath, 'utf8').digest('hex');
}

/**
 * Registriert die Kanaele der bereichsgebundenen Funktionen.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {(event: object) => object|null} deps.senderWindow Fenster des Absenders.
 * @param {(win: object) => object|null} deps.areaOfWindow Bereichs-Bindung eines Fensters.
 * @param {(channel: string, ...args: any[]) => void} deps.broadcast Meldung an alle Fenster.
 * @param {Function} deps.readAreaJournalsConfig Journal-Sektion der Bereichsdatei lesen.
 * @param {Function} deps.readAreaCalendarConfig Kalender-Sektion der Bereichsdatei lesen.
 * @param {Function} deps.writeAreaCalendarConfig Kalender-Sektion der Bereichsdatei schreiben.
 * @param {Function} deps.aendereBereichsEinstellungen Der eine Schreiber der Bereichsdatei
 *   (4T-002946, Weg W17; area/area-config.js).
 * @param {Function} deps.readAreaSidebarVariantsConfig Varianten-Sektion der Bereichsdatei lesen.
 * @param {Function} deps.readAreaBookmarksConfig Lesezeichen-Sektion der Bereichsdatei lesen.
 * @param {() => object|null} deps.getStore Einstellungs-Speicher (4T-002737).
 * @param {Function} deps.resolveHistoryFor Aufloesung der Historisierungs-Schaltung.
 * @param {Function} deps.readPreviousTextFor Datei-Stand vor dem Ueberschreiben.
 * @param {Function} deps.recordMddOnSave Historien-Paket beim Speichern schreiben.
 * @param {{ensureIndexForDemand: Function}} [deps.backlinks] Index-Modul; geht an
 *   den Kalender-Eintrag weiter (4T-003401).
 */
function registerAreaFeaturesIpc(handle, deps) {
  const {
    senderWindow,
    areaOfWindow,
    broadcast,
    readAreaJournalsConfig,
    readAreaCalendarConfig,
    writeAreaCalendarConfig,
    aendereBereichsEinstellungen,
    readAreaSidebarVariantsConfig,
    readAreaBookmarksConfig,
    getStore,
    resolveHistoryFor,
    readPreviousTextFor,
    recordMddOnSave,
    definitionsSchutz,
    tForWindow,
    backlinks,
  } = deps;

  // 4T-001407 (Epic 3E-000244): Journal-Kanaele aus dem Nachbar-Modul; die
  // Abhaengigkeiten gehen unveraendert weiter. 4T-002737 (Epic 3E-000396): Der
  // Übertrag offener Aufgaben braucht dazu die Einstellungen des Programms
  // (Erweiterungs-Zustand, Aufgaben-Umgebung) und die Dokument-Historie.
  registerJournalIpc(handle, {
    senderWindow,
    areaOfWindow,
    broadcast,
    readAreaJournalsConfig,
    aendereBereichsEinstellungen,
    getStore,
    resolveHistoryFor,
    readPreviousTextFor,
    recordMddOnSave,
    // 4T-002949: Rechte-Prüfung einer neuen Definition und ihre Meldung.
    definitionsSchutz,
    tForWindow,
    // 4T-003401 (Nachtrag Fehler-Release 2): Der Kalender-Eintrag aus einer
    // Vorlage stößt damit das Einlesen des Bereichs für die Prüfung an.
    backlinks,
  });

  // --- 4T-000543 (Epic 3E-000097): Kalender-Systeme (calendarSystems-Sektion) -----

  // Konfigurations-Stand des Bereichs, normalisiert. Kalender-Systeme gelten
  // nur pro Bereich (Architekturentscheidung 4 des Epics, Journal-Muster):
  // ohne Bereich liefert der Handler hasArea false und config null; die
  // Aufrufer (Einstellungen, Picker, Wert-Syntax) deaktivieren sich dann.
  handle('calendar:getConfig', async (event) => {
    const area = areaOfWindow(senderWindow(event));
    const raw = area ? await readAreaCalendarConfig(area.rootPath) : undefined;
    // 4T-002361: Roh- gegen normalisierte Sektion — was diese Fassung nicht
    // darstellen kann, meldet die Einstellung als Zahl; die Kennungen braucht
    // die Oberfläche, damit eine neue Zeitrechnung keine belegte bekommt.
    const verborgen = verborgeneEintraege(raw);
    return {
      ok: true,
      hasArea: !!area,
      areaName: area ? area.name : null,
      rootPath: area ? area.rootPath : null,
      config: normalizeCalendarConfig(raw),
      hiddenCalendars: verborgen.anzahl,
      reservedIds: { blocks: verborgen.bloecke, calendars: verborgen.kalender },
    };
  });

  // calendarSystems-Sektion der Bereichsdatei schreiben (config = Objekt)
  // bzw. entfernen (config = null). Muster journals:setAreaConfig: die
  // Bereichsdatei entsteht erst beim ersten tatsaechlichen Setzen, eine
  // defekte Bereichsdatei wird nie ueberschrieben. Nach dem Schreiben geht
  // 'calendar:changed' an alle Fenster (Payload rootPath; die Renderer
  // desselben Bereichs ziehen Einstellungs-Sektion und Dokument-Werte nach).
  handle('calendar:setAreaConfig', async (event, config) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    // 4T-001588 (Epic 3E-000160): Der Rumpf liegt seit dem Einlese-Weg in
    // area-config.js — unveraendert, aber mit zwei Aufrufern. Die Meldung an
    // die Fenster bleibt hier: Der Schreiber kennt keine Fenster.
    const ergebnis = await writeAreaCalendarConfig(area.rootPath, config);
    if (ergebnis.ok) broadcast('calendar:changed', { rootPath: area.rootPath });
    return ergebnis;
  });

  // --- 4T-000625 (Epic 3E-000119): Bereichs-Varianten (sidebarLayouts-Sektion) ---

  // Varianten-Liste des Bereichs, normalisiert. Ohne Bereich liefert der
  // Handler hasArea false und eine leere Liste; die Bereichs-Gruppe der
  // Verwaltung und des Menüs entfällt dann.
  handle('sidebarVariants:getConfig', async (event) => {
    const area = areaOfWindow(senderWindow(event));
    const raw = area ? await readAreaSidebarVariantsConfig(area.rootPath) : undefined;
    return {
      ok: true,
      hasArea: !!area,
      areaName: area ? area.name : null,
      rootPath: area ? area.rootPath : null,
      // 4T-003268: Gebildet aus der Bindung vor dem Lesen, passend zur Liste.
      areaToken: area ? bereichsMarke(area.rootPath) : null,
      config: normalizeSidebarVariantList(raw),
    };
  });

  // sidebarLayouts-Sektion der Bereichsdatei schreiben (config = Liste)
  // bzw. bei leerer Liste entfernen. Muster profiles:setAreaConfig: die
  // Bereichsdatei entsteht erst beim ersten tatsächlichen Setzen, eine
  // defekte Bereichsdatei wird nie überschrieben, fremde Sektionen bleiben
  // erhalten. Nach dem Schreiben geht 'sidebarVariants:changed' an alle
  // Fenster (Payload rootPath; die Renderer desselben Bereichs ziehen
  // Verwaltung und Menü nach).
  //
  // 4T-003268: `areaToken` nennt den Bereich, für den das Fenster den Befehl
  // gebildet hat (Marke aus `sidebarVariants:getConfig`). Zeigt das Fenster
  // inzwischen einen anderen, wird nichts geschrieben; die Liste des alten
  // Bereichs geriete sonst in den neuen. Die Marke ist nur Bedingung: Das Ziel
  // ist stets die Bindung des Fensters, und sie wird im selben Zug gelesen und
  // geprüft, ohne `await` dazwischen.
  handle('sidebarVariants:setAreaConfig', async (event, config, areaToken) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area', code: 'area-changed' };
    if (typeof areaToken !== 'string' || areaToken !== bereichsMarke(area.rootPath)) {
      return { ok: false, error: 'area-changed', code: 'area-changed' };
    }
    try {
      // 4T-002946 (Weg W17): Lesen, Vergleichen und Schreiben über den einen
      // Schreiber; hier steht nur die Änderung am übergebenen Behälter, ohne
      // Wirkung nach außen.
      const normalized = normalizeSidebarVariantList(config);
      const ergebnis = await aendereBereichsEinstellungen(area.rootPath, (container, { neu }) => {
        // 4T-002528: Was diese Fassung im Abschnitt nicht kennt, bleibt stehen.
        abschnittSetzen(
          container.settings,
          'sidebarLayouts',
          normalized,
          normalizeSidebarVariantList,
        );
        if (neu && normalized.length === 0) return null; // nichts gesetzt und keine Datei: nichts anzulegen
        return container;
      });
      if (!ergebnis.ok) return ergebnis;
      // Der Rundruf steht hinter dem gelungenen Schreiben und nur dort.
      if (ergebnis.geschrieben) broadcast('sidebarVariants:changed', { rootPath: area.rootPath });
      return ergebnis.geschrieben ? { ok: true, config: normalized } : { ok: true, config: [] };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  // --- 4T-000611 (Epic 3E-000115): Bereichs-Lesezeichen (bookmarks-Sektion) ------

  // Lesezeichen-Baum des Bereichs, sanitisiert. Ohne Bereich liefert der
  // Handler hasArea false und eine leere Liste; das Panel zeigt dann nur die
  // globalen Lesezeichen (Sichtbarkeits-Regel des Epics). Datei-Ziele sind
  // wurzel-relativ und werden beim Oeffnen gegen die aktuelle Wurzel aufgeloest.
  handle('bookmarks:getConfig', async (event) => {
    const area = areaOfWindow(senderWindow(event));
    const raw = area ? await readAreaBookmarksConfig(area.rootPath) : undefined;
    return {
      ok: true,
      hasArea: !!area,
      areaName: area ? area.name : null,
      rootPath: area ? area.rootPath : null,
      config: normalizeBookmarksTree(raw),
    };
  });

  // bookmarks-Sektion der Bereichsdatei schreiben (config = Knoten-Liste) bzw.
  // bei leerer Liste entfernen. Muster sidebarVariants:setAreaConfig: die
  // Bereichsdatei entsteht erst beim ersten tatsaechlichen Setzen, eine defekte
  // Bereichsdatei wird nie ueberschrieben, fremde Sektionen bleiben erhalten.
  // Grenz-Regel (harte Bereichs-Grenze): jeder Datei-Knoten muss innerhalb der
  // Bereichs-Wurzel liegen. Die Roh-Ziele werden gegen die Wurzel aufgeloest
  // und ueber isInsideArea geprueft; ein Ziel ausserhalb (auch ein
  // ausbrechendes '../x') bricht die Relativitaet des Bereichs-Baums und lehnt
  // den GANZEN Schreibvorgang ab (Fehler-Kennung 'outside-area', kein stilles
  // Verwerfen einzelner Knoten). Nach dem Schreiben geht 'bookmarks:changed' an
  // alle Fenster (Payload rootPath; die Renderer desselben Bereichs ziehen das
  // Panel nach).
  handle('bookmarks:setAreaConfig', async (event, config) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    for (const rel of collectBookmarkFilePaths(config)) {
      const abs = path.resolve(area.rootPath, rel);
      if (!isInsideArea(area.rootPath, abs)) return { ok: false, error: 'outside-area' };
    }
    try {
      // 4T-002946 (Weg W17): Lesen, Vergleichen und Schreiben über den einen
      // Schreiber; hier steht nur die Änderung am übergebenen Behälter, ohne
      // Wirkung nach außen.
      const normalized = normalizeBookmarksTree(config);
      const ergebnis = await aendereBereichsEinstellungen(area.rootPath, (container, { neu }) => {
        // 4T-002528: Was diese Fassung im Abschnitt nicht kennt, bleibt stehen.
        abschnittSetzen(container.settings, 'bookmarks', normalized, normalizeBookmarksTree);
        if (neu && normalized.length === 0) return null; // nichts gesetzt und keine Datei: nichts anzulegen
        return container;
      });
      if (!ergebnis.ok) return ergebnis;
      // Der Rundruf steht hinter dem gelungenen Schreiben und nur dort.
      if (ergebnis.geschrieben) broadcast('bookmarks:changed', { rootPath: area.rootPath });
      return ergebnis.geschrieben ? { ok: true, config: normalized } : { ok: true, config: [] };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
}

module.exports = { registerAreaFeaturesIpc };
