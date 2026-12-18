// 4T-002536 (Epic 3E-000267, F7 A, S8): Die Angaben eines Typ-Wechsels in der
// Vorschau des Abschnitts «Felder» — alter und neuer Typ, die Zahl der gefüllten
// Werte, die im neuen Typ ungültig sind, beim Wechsel zu einem Datensatz-Verweis
// die Zahl der Werte, die keinen Datensatz der Ziel-Tabelle treffen, der Satz,
// dass Verweis-Prüfung und Lösch-Schutz beginnen oder enden, und die Angaben,
// die zum neuen Typ nicht passen und entfallen.
//
// Ein eigenes Modul neben dem Abschnitt «Felder», weil es allein zeichnet und
// keinen Zustand trägt (Muster `felder-fundstellen.js`).
'use strict';

import { t } from '../../i18n.js';

const PRAEFIX = 'database.fields.changeType.';

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

// Nacharbeit 4T-002537 (2026-11-05): Einzahl und Mehrzahl eines Textes mit Zahl.
const zahl = (key, n) => key + (n === 1 ? '.one' : '.other');

function txt(key, werte) {
  let s = String(t(PRAEFIX + key));
  for (const [name, wert] of Object.entries(werte || {}))
    s = s.split(`{${name}}`).join(String(wert == null ? '' : wert));
  return s;
}

/**
 * Zeichnet die Angaben des Typ-Wechsels einer Vorschau.
 *
 * @param {{typWechsel?: object}} antwort Die Antwort der Vorschau.
 * @returns {HTMLElement}
 */
export function typWechselVorschau(antwort) {
  const w = antwort && antwort.typWechsel ? antwort.typWechsel : {};
  const rahmen = el('div', 'db-fields-type-preview');
  rahmen.appendChild(
    el('p', 'db-fields-type-summary', txt('summary', { feld: w.feld, alt: w.alt, neu: w.neu })),
  );
  const n = Number.isSafeInteger(w.ungueltig) ? w.ungueltig : 0;
  rahmen.appendChild(
    el('p', 'db-fields-type-invalid', n > 0 ? txt(zahl('invalid', n), { n }) : txt('noInvalid')),
  );
  if (typeof w.ziel === 'string' && w.ziel !== '')
    rahmen.appendChild(
      el(
        'p',
        'db-fields-type-unresolved',
        txt(zahl('unresolved', w.nichtAufloesbar || 0), {
          n: w.nichtAufloesbar || 0,
          ziel: w.ziel,
        }),
      ),
    );
  if (w.verweisBeginnt === true)
    rahmen.appendChild(el('p', 'db-fields-type-reference', txt('referenceBegins')));
  if (w.verweisEndet === true)
    rahmen.appendChild(el('p', 'db-fields-type-reference', txt('referenceEnds')));
  const entfallen = Array.isArray(w.entfallen) ? w.entfallen : [];
  if (entfallen.length > 0)
    rahmen.appendChild(
      el('p', 'db-fields-type-dropped', txt('dropped', { angaben: entfallen.join(', ') })),
    );
  return rahmen;
}
