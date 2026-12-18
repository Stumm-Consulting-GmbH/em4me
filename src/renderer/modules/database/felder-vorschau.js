// 4T-002772 (Epic 3E-000269, E7, Nachschnitt): Die Vorschau eines
// Schema-Handgriffs im Abschnitt «Felder».
//
// Zuständigkeit in einem Satz: die Antwort des Kanals `database:schemaVorschau`
// als Block zeigen, mit Zahl der Datensätze, den Dateien, die geschrieben
// würden, den Angaben des jeweiligen Handgriffs und den Knöpfen «Ausführen» und
// «Abbrechen». Ausgelagert aus `felder-abschnitt.js` an der fachlichen Naht
// «Vorschau eines Schema-Handgriffs», weil jener am Größen-Budget steht; der
// Zustand bleibt dort, dieses Modul bekommt ihn mit seinen Rückrufen.
//
// **Herkunft aus dem Paket** (E7): Beim Umbenennen, beim Typ-Wechsel und beim
// Löschen eines gelieferten Feldes nennt die Vorschau, dass eine spätere
// Aktualisierung des Pakets die Änderung melden wird. Der Handgriff bleibt
// ausführbar; die Bedingung liest die Feld-Liste, die die Angabe kennt.
'use strict';

import { t } from '../../i18n.js';
import { DB_ORIGIN_KEY, DB_ORIGIN_PACKAGE } from '../../../shared/database/table-definition.js';
import { fundstellenBlock } from './felder-fundstellen.js';
import { typWechselVorschau } from './felder-typ-wechsel.js';
import { loeschenVorschau } from './felder-loeschen.js';
import { pflichtVorschau } from './felder-pflicht.js';

const PRAEFIX = 'database.fields.';

/** Die Handgriffe, deren Vorschau die Herkunft aus dem Paket nennt. */
export const HERKUNFT_HANDGRIFFE = Object.freeze(['renameField', 'changeType', 'deleteField']);

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

// Einzahl und Mehrzahl eines Textes mit Zahl.
const zahl = (key, n) => key + (n === 1 ? '.one' : '.other');

function txt(key, werte) {
  let s = String(t(PRAEFIX + key));
  for (const [name, wert] of Object.entries(werte || {}))
    s = s.split(`{${name}}`).join(String(wert == null ? '' : wert));
  return s;
}

function knopf(className, key, handler) {
  const k = el('button', className, txt(key));
  k.type = 'button';
  k.addEventListener('click', handler);
  return k;
}

/**
 * Ob ein Feld der Liste aus dem Paket stammt.
 *
 * @param {Array<object>|null} felder Die Felder der Tabelle.
 * @param {string} name Der Name des Feldes.
 * @returns {boolean}
 */
export function istGeliefert(felder, name) {
  const gesucht = String(name || '').toLowerCase();
  return (felder || []).some(
    (f) => f && String(f.name).toLowerCase() === gesucht && f[DB_ORIGIN_KEY] === DB_ORIGIN_PACKAGE,
  );
}

/**
 * Der Block der Vorschau.
 *
 * @param {{antwort: object, schritt: object, uebernehmen: boolean}} v Die Vorschau.
 * @param {{felder: Array<object>|null, neuVorschau: Function, ausfuehren: Function,
 *   abbrechen: Function}} aktionen `neuVorschau(schritt, uebernehmen)` fragt die
 *   Vorschau neu an, etwa nach dem Haken für den Vorgabewert.
 * @returns {HTMLElement}
 */
export function vorschauBlock(v, aktionen) {
  const a = v.antwort;
  const block = el('div', 'db-fields-preview');
  block.appendChild(
    el(
      'p',
      'db-fields-preview-records',
      txt(zahl('preview.records', a.datensaetze), { n: a.datensaetze }),
    ),
  );
  const dateien = Array.isArray(a.dateien) ? a.dateien : [];
  block.appendChild(
    el(
      'p',
      'db-fields-preview-files',
      dateien.length > 0
        ? txt('preview.files', { dateien: dateien.join(', ') })
        : txt('preview.noFiles'),
    ),
  );
  if (a.kartei && v.schritt.art === 'addField' && !v.uebernehmen)
    block.appendChild(el('p', 'db-fields-preview-cards', txt('preview.cardsUntouched')));
  if (a.vorgabeAngebot) {
    const rahmen = el('label', 'db-fields-preview-default');
    const box = el('input', 'db-fields-preview-default-box');
    box.type = 'checkbox';
    box.checked = v.uebernehmen;
    box.addEventListener('change', () => aktionen.neuVorschau(v.schritt, box.checked));
    rahmen.append(
      box,
      el('span', null, txt(zahl('preview.defaultOffer', a.datensaetze), { n: a.datensaetze })),
    );
    block.appendChild(rahmen);
  }
  if (v.schritt.art === 'renameField') block.appendChild(fundstellenBlock(a));
  if (v.schritt.art === 'changeType') block.appendChild(typWechselVorschau(a));
  if (v.schritt.art === 'deleteField') block.appendChild(loeschenVorschau(a));
  if (v.schritt.art === 'setRequired') block.appendChild(pflichtVorschau(a));
  else if (a.neuRegelwidrig > 0)
    block.appendChild(
      el(
        'p',
        'db-fields-preview-invalid',
        txt(zahl('preview.newlyInvalid', a.neuRegelwidrig), { n: a.neuRegelwidrig }),
      ),
    );
  if (HERKUNFT_HANDGRIFFE.includes(v.schritt.art) && istGeliefert(aktionen.felder, v.schritt.name))
    block.appendChild(el('p', 'db-fields-preview-origin', t('database.paketHerkunft.previewNote')));
  const knoepfe = el('div', 'db-fields-preview-actions');
  knoepfe.append(
    knopf('db-fields-confirm', 'confirm', (ereignis) => {
      ereignis.currentTarget.disabled = true;
      aktionen.ausfuehren();
    }),
    knopf('db-fields-cancel', 'cancel', () => aktionen.abbrechen()),
  );
  block.appendChild(knoepfe);
  return block;
}
