// 4T-002537 (Epic 3E-000267, F8 B, S5): Das Formular «Feld löschen» und die
// Angaben des Löschens in der Vorschau des Abschnitts «Felder».
//
// **Die Vorschau nennt, was wegfällt und was ins Leere zeigt:** die Zahl der
// gefüllten Werte, die entfernt und im Beleg der Definition bewahrt werden, in der
// Kartei-Form die Zahl der Karteikarten, deren Angabe entfällt, eigens den Wegfall
// von Schlüssel und Anzeige-Form, die übrigen Angaben der eigenen Definition, die
// das Feld nennen, die Verweis-Spalten anderer Tabellen, die über den
// Schlüssel-Wert zeigen, und jede Maske oder Abfrage, die das Feld nennt und
// nicht angepasst wird. Ausgeführt wird erst nach «Ausführen» im Abschnitt.
//
// Ein eigenes Modul neben dem Abschnitt «Felder», weil jener am Größen-Budget steht
// (Muster `felder-typ-wechsel.js`).
'use strict';

import { t } from '../../i18n.js';
import { stellenListe, nebenStellen } from './felder-fundstellen.js';

const PRAEFIX = 'database.fields.delete.';

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

// Nacharbeit 4T-002537 (2026-11-05): Einzahl und Mehrzahl eines Textes mit Zahl.
const zahl = (key, n) => key + (n === 1 ? '.one' : '.other');

function txt(key, werte, praefix = PRAEFIX) {
  let s = String(t(praefix + key));
  for (const [name, wert] of Object.entries(werte || {}))
    s = s.split(`{${name}}`).join(String(wert == null ? '' : wert));
  return s;
}

function knopf(className, key, handler) {
  const k = el('button', className, txt(key, null, 'database.fields.'));
  k.type = 'button';
  k.addEventListener('click', handler);
  return k;
}

/**
 * Das Formular «Feld löschen» mit der Wahl des Feldes.
 *
 * @param {{name: string|null}} l Der Zustand des Formulars.
 * @param {Array<{name: string}>} felder Die Felder der Tabelle.
 * @param {{vorschau: Function, abbrechen: Function}} aktionen
 * @returns {HTMLElement}
 */
export function loeschenFormular(l, felder, aktionen) {
  if (l.name === null) l.name = felder.length > 0 ? felder[0].name : '';
  const block = el('div', 'db-fields-delete-form');
  block.appendChild(el('h5', 'db-fields-add-title', txt('title')));
  const rahmen = el('label', 'db-fields-input');
  rahmen.appendChild(el('span', null, txt('field')));
  const wahl = el('select', 'db-fields-delete-field');
  for (const f of felder) {
    const o = el('option', null, f.name);
    o.value = f.name;
    wahl.appendChild(o);
  }
  wahl.value = l.name;
  wahl.addEventListener('change', () => (l.name = wahl.value));
  rahmen.appendChild(wahl);
  block.appendChild(rahmen);
  const leiste = el('div', 'db-fields-add-actions');
  leiste.append(
    knopf('db-fields-delete-preview-open', 'add.preview', () =>
      aktionen.vorschau({ art: 'deleteField', name: l.name }),
    ),
    knopf('db-fields-delete-cancel', 'cancel', () => aktionen.abbrechen()),
  );
  block.appendChild(leiste);
  return block;
}

/**
 * Zeichnet die Angaben des Löschens einer Vorschau.
 *
 * @param {object} antwort Die Antwort der Vorschau.
 * @returns {HTMLElement}
 */
export function loeschenVorschau(antwort) {
  const a = antwort && typeof antwort === 'object' ? antwort : {};
  const l = a.loeschen || {};
  const rahmen = el('div', 'db-fields-delete-preview');
  rahmen.appendChild(el('p', 'db-fields-delete-summary', txt('summary', { feld: l.feld })));
  const n = Number.isSafeInteger(l.werte) ? l.werte : 0;
  rahmen.appendChild(
    el('p', 'db-fields-delete-values', n > 0 ? txt(zahl('values', n), { n }) : txt('noValues')),
  );
  if (a.kartei)
    rahmen.appendChild(
      el(
        'p',
        'db-fields-preview-cards',
        txt(zahl('cards', a.karteikarten || 0), { n: a.karteikarten || 0 }),
      ),
    );
  if (l.schluessel === true) rahmen.appendChild(el('p', 'db-fields-delete-key', txt('key')));
  if (l.anzeige === true) rahmen.appendChild(el('p', 'db-fields-delete-display', txt('display')));
  const uebrige = (Array.isArray(l.entfallen) ? l.entfallen : []).filter(
    (e) => e !== 'key' && e !== 'display',
  );
  if (uebrige.length > 0)
    rahmen.appendChild(
      el('p', 'db-fields-delete-dropped', txt('dropped', { angaben: uebrige.join(', ') })),
    );
  const stellen = Array.isArray(a.fundstellen) ? a.fundstellen : [];
  const verweise = stellen.filter((s) => s.art === 'verweisSpalte');
  if (verweise.length > 0) {
    rahmen.appendChild(el('h5', 'db-fields-places-title', txt('references')));
    rahmen.appendChild(stellenListe('db-fields-places-list db-fields-delete-references', verweise));
  }
  const uebrig = stellen.filter((s) => s.art !== 'verweisSpalte' && s.art !== 'definition');
  // Nacharbeit 4T-002537: ohne Stelle allein der Satz «Keine …», nicht «Diese 0 Stellen …».
  if (uebrig.length > 0) {
    rahmen.appendChild(
      el('h5', 'db-fields-places-title', txt(zahl('places', uebrig.length), { n: uebrig.length })),
    );
    rahmen.appendChild(stellenListe('db-fields-places-list', uebrig));
  } else rahmen.appendChild(el('p', 'db-overview-note', txt('noPlaces')));
  nebenStellen(rahmen, a);
  return rahmen;
}
