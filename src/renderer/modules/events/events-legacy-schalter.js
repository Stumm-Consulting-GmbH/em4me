// 4T-003294 (Epic 3E-000504): Die Schalter «Bisheriges Verhalten» der Ereignisse
// im Anzeige-Prozess — Laden, Setzen, Übernehmen aus anderen Fenstern.
//
// Welche Schalter es gibt, steht in der geteilten Liste
// `src/shared/events/events-legacy.js`. Dieses Modul hält den laufenden Stand
// des Fensters, spiegelt ihn in die Render-Pipeline des Preloads und meldet
// einen Wechsel als Dokument-Ereignis `scg:events-legacy-changed`; daran hängen
// das Neuzeichnen des Lesemodus (`app-settings-broadcasts.js`) und der Neubau
// im Modus «Live» (`live-interaction.js`).
//
// Der Weg ist der der Kanban-Vorgaben (`kanban-anzeige-schalter.js`): Das
// auslösende Fenster übernimmt sofort und speichert danach; der Hauptprozess
// meldet jeden Wert an alle Fenster, und das auslösende nimmt die Rückmeldung
// als gleichbleibenden Wert ohne Wirkung entgegen.
'use strict';

import { api } from '../app/api.js';
import {
  EVENTS_LEGACY_SCHALTER,
  EVENTS_LEGACY_VORGABE,
  eventsLegacySchalter,
  eventsLegacySignatur,
  normalisiereEventsLegacy,
} from '../../../shared/events/events-legacy.js';

// Offene Bearbeitung einer Tabellen-Zeile der Ereignisse oder einer Zelle der
// Datentabelle — dieselben Merkmale wie beim Vorschau-Aufbau (editor-preview.js).
const OFFENE_BEARBEITUNG = 'tr.pev-editing, .pdt-editing';
const WARTE_MS = 300;

let stand = EVENTS_LEGACY_VORGABE;
let abonniert = false;
let wartendeMeldung = null;

// Meldet den Wechsel als Dokument-Ereignis. Das Neuzeichnen, das daran hängt,
// ersetzt die Anzeige vollständig und nähme eine offene Bearbeitung samt ihrer
// Eingaben mit; solange eine offen ist, wartet die Meldung deshalb. Der Stand
// gilt schon vorher, sodass jedes Zeichnen aus anderem Anlass ihn trägt.
function meldeWechsel() {
  if (wartendeMeldung) clearTimeout(wartendeMeldung);
  wartendeMeldung = null;
  if (document.querySelector(OFFENE_BEARBEITUNG)) {
    wartendeMeldung = setTimeout(meldeWechsel, WARTE_MS);
    return;
  }
  document.dispatchEvent(new CustomEvent('scg:events-legacy-changed'));
}

/**
 * Der laufende Stand: zehn Wahrheitswerte unter den kurzen Namen der Liste,
 * etwa `eventsLegacyStand().spanDiff`. Das Objekt wird bei jedem Wechsel
 * ersetzt und nie verändert.
 */
export function eventsLegacyStand() {
  return stand;
}

/**
 * Übernimmt einen oder mehrere Werte in den Stand dieses Fensters.
 *
 * Mehrere Werte lösen ein einziges Neuzeichnen aus, ein unveränderter Stand
 * keines. Bei offener Bearbeitung folgt das Neuzeichnen nach ihrem Ende.
 *
 * @param {object} werte { name: wert }, Namen der geteilten Liste.
 * @returns {boolean} `true`, wenn sich etwas geändert hat.
 */
export function uebernimmEventsLegacy(werte) {
  const neu = normalisiereEventsLegacy({ ...stand, ...werte });
  if (eventsLegacySignatur(neu) === eventsLegacySignatur(stand)) return false;
  stand = neu;
  if (api && typeof api.configureEventsLegacy === 'function') {
    try {
      api.configureEventsLegacy(neu);
    } catch (err) {
      console.warn('configureEventsLegacy (Preload) fehlgeschlagen:', err);
    }
  }
  meldeWechsel();
  return true;
}

/**
 * Liest alle Schalter aus der Einstellung und hört auf die Meldungen der
 * anderen Fenster. Einmal je Fenster; ein zweiter Aufruf liest nur neu.
 *
 * @returns {Promise<void>}
 */
export async function ladeEventsLegacy() {
  if (!abonniert && api && typeof api.onEventsLegacyChanged === 'function') {
    abonniert = true;
    api.onEventsLegacyChanged((meldung) => {
      const schalter = meldung && eventsLegacySchalter(meldung.schluessel);
      if (schalter) uebernimmEventsLegacy({ [schalter.name]: meldung.wert });
    });
  }
  if (!api || typeof api.getSetting !== 'function') return;
  // Jede Antwort gilt sofort und nicht erst nach der letzten: Eine Meldung, die
  // während des Ladens eintrifft, würde sonst mit einem älteren Wert überschrieben.
  await Promise.all(
    EVENTS_LEGACY_SCHALTER.map(async ({ name, schluessel }) => {
      let wert;
      try {
        wert = await api.getSetting(schluessel);
      } catch (err) {
        console.warn('Schalter der Ereignisse laden fehlgeschlagen:', err);
      }
      uebernimmEventsLegacy({ [name]: wert });
    }),
  );
}

/**
 * Setzt die Schalter — der Weg der Einstellungs-Seite «Ereignisse». Gespeichert
 * wird nur, was sich geändert hat.
 *
 * Scheitert das Speichern, gilt im Fenster nur, was gespeichert ist: Die übrigen
 * Schalter gehen auf den vorigen Wert zurück, und der Fehler geht an die Seite,
 * die damit weiter «geändert» zeigt.
 *
 * @param {object} werte { name: wert }
 * @returns {Promise<void>}
 */
export async function setzeEventsLegacy(werte) {
  const alt = stand;
  if (!uebernimmEventsLegacy(werte)) return;
  if (!api || typeof api.setSetting !== 'function') return;
  const neu = stand;
  const offen = EVENTS_LEGACY_SCHALTER.filter(({ name }) => neu[name] !== alt[name]);
  while (offen.length > 0) {
    // Der Name `schluessel` ist die Form, an der der Wächter der Schreib-Stellen
    // (test/unit/settings-classes.test.js) diese Stelle ihren Schlüsseln zuordnet.
    const { name, schluessel } = offen[0];
    try {
      await api.setSetting(schluessel, neu[name]);
    } catch (err) {
      uebernimmEventsLegacy(Object.fromEntries(offen.map(({ name }) => [name, alt[name]])));
      throw err;
    }
    offen.shift();
  }
}
