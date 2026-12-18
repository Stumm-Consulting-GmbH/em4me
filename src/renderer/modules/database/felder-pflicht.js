// 4T-002538 (Epic 3E-000267, F1 A, F9 A): Das Formular «Pflicht-Angabe setzen» und
// seine Angaben in der Vorschau des Abschnitts «Felder».
//
// **Die Vorschau nennt vor der Wirkung die Zahl der Datensätze, die dadurch
// regelwidrig werden** (E22.8), oder sagt, dass keiner betroffen ist. Geschrieben
// wird nach «Ausführen» allein die Definition; die betroffenen Datensätze werden
// beim Lesen markiert, und ihre nächste Änderung über die Maske verlangt den
// fehlenden Wert. «Abbrechen» ändert nichts.
//
// Ein eigenes Modul neben dem Abschnitt «Felder», weil jener am Größen-Budget steht
// (Muster `felder-loeschen.js`).
'use strict';

import { t } from '../../i18n.js';

const PRAEFIX = 'database.fields.required.';

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

// Einzahl und Mehrzahl eines Textes mit Zahl.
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
 * Das Formular «Pflicht-Angabe setzen» mit der Wahl des Feldes.
 *
 * @param {{name: string|null}} p Der Zustand des Formulars.
 * @param {Array<{name: string}>} felder Die Felder der Tabelle.
 * @param {{vorschau: Function, abbrechen: Function}} aktionen
 * @returns {HTMLElement}
 */
export function pflichtFormular(p, felder, aktionen) {
  if (p.name === null) p.name = felder.length > 0 ? felder[0].name : '';
  const block = el('div', 'db-fields-required-form');
  block.appendChild(el('h5', 'db-fields-add-title', txt('title')));
  const rahmen = el('label', 'db-fields-input');
  rahmen.appendChild(el('span', null, txt('field')));
  const wahl = el('select', 'db-fields-required-field');
  for (const f of felder) {
    const o = el('option', null, f.name);
    o.value = f.name;
    wahl.appendChild(o);
  }
  wahl.value = p.name;
  wahl.addEventListener('change', () => (p.name = wahl.value));
  rahmen.appendChild(wahl);
  block.appendChild(rahmen);
  const leiste = el('div', 'db-fields-add-actions');
  leiste.append(
    knopf('db-fields-required-preview-open', 'add.preview', () =>
      aktionen.vorschau({ art: 'setRequired', name: p.name }),
    ),
    knopf('db-fields-required-cancel', 'cancel', () => aktionen.abbrechen()),
  );
  block.appendChild(leiste);
  return block;
}

/**
 * Zeichnet die Angaben der Pflicht-Angabe einer Vorschau: das Feld, die Zahl der
 * Datensätze, die dadurch regelwidrig werden, oder dass keiner betroffen ist.
 *
 * @param {object} antwort Die Antwort der Vorschau.
 * @returns {HTMLElement}
 */
export function pflichtVorschau(antwort) {
  const a = antwort && typeof antwort === 'object' ? antwort : {};
  const feld = a.pflicht && typeof a.pflicht.feld === 'string' ? a.pflicht.feld : '';
  const n = Number.isSafeInteger(a.neuRegelwidrig) ? a.neuRegelwidrig : 0;
  const rahmen = el('div', 'db-fields-required-preview');
  rahmen.appendChild(el('p', 'db-fields-required-summary', txt('summary', { feld })));
  rahmen.appendChild(
    n > 0
      ? el('p', 'db-fields-required-affected', txt(zahl('affected', n), { n }))
      : el('p', 'db-fields-required-none', txt('none')),
  );
  rahmen.appendChild(el('p', 'db-overview-note db-fields-required-note', txt('note')));
  return rahmen;
}

/**
 * Die Meldung nach der Ausführung.
 *
 * @param {{name: string}} schritt Der ausgeführte Schritt.
 * @param {{regelwidrig?: number}} antwort Die Antwort der Ausführung.
 * @returns {string}
 */
export function pflichtErledigt(schritt, antwort) {
  const n = antwort && Number.isSafeInteger(antwort.regelwidrig) ? antwort.regelwidrig : 0;
  return txt(zahl('done', n), { feld: schritt.name, n });
}
