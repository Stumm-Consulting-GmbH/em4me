// 4T-002400 (Epic 3E-000267, F12 A, S9): Der Abschnitt «Änderungen der
// Definition» auf der Übersichts-Seite der Datenbank — die Definitions-Belege
// einer Tabelle, jüngster zuerst, mit Zeitpunkt, Benutzer, Art, Feld und Umfang.
//
// **Ein eigenes Modul mit eigenem Zustand**, nach dem Muster des Abschnitts
// «Verwendet von» (`verwendung-abschnitt.js`): Die Seite ruft den Knopf je
// Tabellen-Zeile und das Zeichnen des Abschnitts; beides bekommt ihr
// Neu-Zeichnen als Rückruf. Die Beleg-Ansicht am Datensatz bleibt unverändert.
//
// **Gelesen wird auf Anforderung**, über den Kanal `database:definitionsBelege`,
// nie beim Öffnen der Seite: Eine Beleg-Datei kann groß sein, und die Seite
// zeigt viele Tabellen. Das Ergebnis lebt allein im Seiten-Zustand und
// verschwindet beim Neu-Öffnen (`verwirfDefinitionsBelege`).
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { localTimestamp } from '../time-format.js';

const PRAEFIX = 'database.definitionLog.';

// Seiten-Zustand. `anfrage` zählt die Anfragen, damit die Antwort einer
// überholten nichts mehr zeichnet.
const zustand = {
  tabelle: null,
  ergebnis: null,
  laeuft: false,
  anfrage: 0,
};

/** Verwirft Ergebnis und laufende Anfrage (Neu-Öffnen der Seite). */
export function verwirfDefinitionsBelege() {
  zustand.tabelle = null;
  zustand.ergebnis = null;
  zustand.laeuft = false;
  zustand.anfrage += 1;
}

/**
 * Holt die Definitions-Belege einer Tabelle.
 *
 * @param {{name: string, path: string}} eintrag Die Tabellen-Zeile des Überblicks.
 * @param {Function} zeichneNeu Neu-Zeichnen der Seite.
 * @returns {Promise<void>}
 */
export async function starteDefinitionsBelege(eintrag, zeichneNeu) {
  zustand.anfrage += 1;
  const nummer = zustand.anfrage;
  zustand.tabelle = eintrag.name;
  zustand.laeuft = true;
  zustand.ergebnis = null;
  zeichneNeu();
  let antwort;
  try {
    antwort = await api.databaseDefinitionsBelege({ tabelle: eintrag.path });
  } catch {
    antwort = null;
  }
  if (nummer !== zustand.anfrage) return;
  zustand.laeuft = false;
  zustand.ergebnis = antwort && typeof antwort === 'object' ? antwort : { status: 'unavailable' };
  zeichneNeu();
}

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

// Nacharbeit 4T-002537 (2026-11-05): Einzahl und Mehrzahl; der Schema-Schritt
// ist eine Nummer und hat keine.
function mitZahl(key, n) {
  const form = key === 'scope.step' ? '' : n === 1 ? '.one' : '.other';
  return t(PRAEFIX + key + form)
    .split('{n}')
    .join(String(n));
}

/**
 * Der Knopf «Änderungen der Definition» einer Tabellen-Zeile. Eine Tabelle ohne
 * Pfad bekommt keinen; sie hat keine Beleg-Datei.
 *
 * @param {{eintrag: object, zeichneNeu: Function}} p
 * @returns {HTMLButtonElement|null}
 */
export function definitionsBelegeKnopf({ eintrag, zeichneNeu }) {
  if (!eintrag || typeof eintrag.path !== 'string' || eintrag.path === '') return null;
  const knopf = el('button', 'db-overview-definition-log', t(PRAEFIX + 'action'));
  knopf.type = 'button';
  knopf.addEventListener('click', () => void starteDefinitionsBelege(eintrag, zeichneNeu));
  return knopf;
}

// Die Art einer Zeile: die eine Art aller Einträge, sonst «Mehrere Änderungen».
function artText(eintraege) {
  const arten = new Set(eintraege.map((e) => (e.angabe ? 'setting' : artSchluessel(e.art))));
  if (arten.size !== 1) return t(PRAEFIX + 'kind.several');
  return t(`${PRAEFIX}kind.${[...arten][0]}`);
}

function artSchluessel(art) {
  if (art === 'hinzugefuegt') return 'added';
  if (art === 'entfernt') return 'removed';
  return 'changed';
}

// Der Umfang: geschriebene Datensätze, bewahrte Werte und Schema-Schritt; ohne
// geschriebene Datensätze «Nur die Definition».
function umfangText(beleg) {
  const teile = [];
  if (typeof beleg.datensaetze === 'number' && beleg.datensaetze > 0)
    teile.push(mitZahl('scope.records', beleg.datensaetze));
  else teile.push(t(PRAEFIX + 'scope.definitionOnly'));
  // 4T-002537 (F8 B): eine Löschung nennt die Zahl der entfernten und bewahrten Werte.
  if (typeof beleg.entfernt === 'number') teile.push(mitZahl('scope.removed', beleg.entfernt));
  else if (typeof beleg.werte === 'number' && beleg.werte > 0)
    teile.push(mitZahl('scope.values', beleg.werte));
  // 4T-002534 (F3 B): ein übernommener Vorgabewert nennt seine Zahl.
  if (typeof beleg.vorgaben === 'number' && beleg.vorgaben > 0)
    teile.push(mitZahl('scope.defaults', beleg.vorgaben));
  // 4T-002536 (F7 A): ein Typ-Wechsel nennt beide Typen und die ungültigen Werte.
  if (typeof beleg.typAlt === 'string' && typeof beleg.typNeu === 'string')
    teile.push(
      t(PRAEFIX + 'scope.type')
        .replace('{alt}', beleg.typAlt)
        .replace('{neu}', beleg.typNeu),
    );
  if (typeof beleg.ungueltig === 'number') teile.push(mitZahl('scope.invalid', beleg.ungueltig));
  // 4T-002538 (F9 A): eine Pflicht-Angabe nennt die Zahl der regelwidrigen Datensätze.
  if (typeof beleg.regelwidrig === 'number')
    teile.push(mitZahl('scope.nonCompliant', beleg.regelwidrig));
  // 4T-002539 (S7, E-E): Ein Speichern mit mehreren Schritten nennt den ersten und den letzten.
  if (typeof beleg.schritt === 'number' && typeof beleg.schrittBis === 'number')
    teile.push(
      t(PRAEFIX + 'scope.steps')
        .replace('{von}', String(beleg.schritt))
        .replace('{bis}', String(beleg.schrittBis)),
    );
  else if (typeof beleg.schritt === 'number') teile.push(mitZahl('scope.step', beleg.schritt));
  return teile.join(', ');
}

// Nacharbeit 4T-002534: Art und Feld einer Zeile mit der Angabe der Änderung am
// Beleg; Hinzufügen, Verschieben und Umbenennen nennen allein ihr Feld, nicht die
// Felder, die dabei ihre Stelle wechseln. Ohne die Angabe (ältere Belege,
// Speichern im Editor) oder für Typ-Wechsel und Löschen gilt die Deutung der
// Einträge wie bisher.
const GEFUEHRTE_ARTEN = Object.freeze({
  addField: 'added',
  moveField: 'moved',
  renameField: 'renamed',
  // 4T-002538: Pflicht-Angabe gesetzt.
  setRequired: 'required',
  // N4 (4T-002539): Löschen und Typ-Wechsel aus dem Text nennen ihr Feld wie der
  // geführte Weg, auch wenn das Speichern daneben eine Angabe änderte.
  deleteField: 'deleted',
  changeType: 'changed',
});

function gefuehrteZeile(aenderung, eintraege) {
  // N4: Umsortieren mit voller Reihenfolge, ohne einzelnes Feld; genannt werden
  // die Felder, deren Stelle sich geändert hat.
  if (aenderung && aenderung.art === 'moveField' && typeof aenderung.feld !== 'string')
    return {
      art: t(PRAEFIX + 'kind.reordered'),
      feld: eintraege
        .filter((e) => !e.angabe)
        .map((e) => e.name)
        .join(', '),
    };
  if (!aenderung || !GEFUEHRTE_ARTEN[aenderung.art] || typeof aenderung.feld !== 'string')
    return null;
  const art = t(`${PRAEFIX}kind.${GEFUEHRTE_ARTEN[aenderung.art]}`);
  if (aenderung.art !== 'renameField' || typeof aenderung.neuerName !== 'string')
    return { art, feld: aenderung.feld };
  const feld = t(PRAEFIX + 'field.renamed')
    .split('{alt}')
    .join(aenderung.feld)
    .split('{neu}')
    .join(aenderung.neuerName);
  return { art, feld };
}

function artUndFeld(beleg) {
  const alle = Array.isArray(beleg.eintraege) ? beleg.eintraege : [];
  const gefuehrt = gefuehrteZeile(beleg.aenderung, alle);
  if (gefuehrt) return gefuehrt;
  // 4T-002537: Eine Löschung zeigt als Art «Feld gelöscht» und als Feld das
  // gelöschte, nicht die Felder, die dabei ihre Stelle wechseln.
  if (typeof beleg.entfernt === 'number') {
    const eintraege = alle.filter((e) => !e.angabe && e.art === 'entfernt');
    return { art: t(PRAEFIX + 'kind.deleted'), feld: eintraege.map((e) => e.name).join(', ') };
  }
  return { art: artText(alle), feld: alle.map((e) => e.name).join(', ') };
}

function belegListe(belege) {
  const tabelle = el('table', 'db-overview-table db-definition-log-table');
  const thead = document.createElement('thead');
  const kopf = document.createElement('tr');
  for (const key of ['col.time', 'col.user', 'col.kind', 'col.field', 'col.scope'])
    kopf.appendChild(el('th', null, t(PRAEFIX + key)));
  thead.appendChild(kopf);
  tabelle.appendChild(thead);
  const koerper = document.createElement('tbody');
  for (const beleg of belege) {
    const { art, feld } = artUndFeld(beleg);
    const zeile = el('tr', 'db-definition-log-row');
    zeile.appendChild(
      el('td', 'db-definition-log-time', beleg.zeitpunkt ? localTimestamp(beleg.zeitpunkt) : ''),
    );
    zeile.appendChild(el('td', 'db-definition-log-user', beleg.benutzer || ''));
    zeile.appendChild(el('td', 'db-definition-log-kind', art));
    zeile.appendChild(el('td', 'db-definition-log-field', feld));
    zeile.appendChild(el('td', 'db-definition-log-scope', umfangText(beleg)));
    koerper.appendChild(zeile);
  }
  tabelle.appendChild(koerper);
  return tabelle;
}

/**
 * Zeichnet den Abschnitt, sobald eine Anfrage läuft oder ein Ergebnis vorliegt.
 *
 * @param {HTMLElement} wurzel Die Seite.
 */
export function zeichneDefinitionsBelege(wurzel) {
  if (!zustand.laeuft && !zustand.ergebnis) return;
  const block = el('section', 'db-overview-section db-definition-log');
  block.appendChild(
    el('h4', 'db-overview-section-title', t('database.overview.section.definitionLog')),
  );
  wurzel.appendChild(block);
  const gegenstand = t(PRAEFIX + 'subject')
    .split('{table}')
    .join(zustand.tabelle || '');
  block.appendChild(el('p', 'db-overview-note db-definition-log-subject', gegenstand));
  if (zustand.laeuft) {
    block.appendChild(el('p', 'db-overview-note', t(PRAEFIX + 'running')));
    return;
  }
  const ergebnis = zustand.ergebnis;
  if (ergebnis.status !== 'ready') {
    block.appendChild(el('p', 'db-overview-empty db-definition-log-failed', t(PRAEFIX + 'failed')));
    return;
  }
  const belege = Array.isArray(ergebnis.belege) ? ergebnis.belege : [];
  if (belege.length === 0) {
    block.appendChild(el('p', 'db-overview-empty db-definition-log-none', t(PRAEFIX + 'none')));
    return;
  }
  block.appendChild(belegListe(belege));
}
