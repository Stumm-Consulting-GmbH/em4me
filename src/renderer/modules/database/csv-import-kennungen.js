// 4T-002637 (Epic 3E-000268, Story 4S-001208, F7 A, O9 B, F8 A): Kennungen und
// Dateinamen der Karteikarten in Vorschau und Bericht des Einlesens.
//
// Zuständigkeit in einem Satz: den Haken «Kennungen der Datei übernehmen» und
// die Zeilen zu übernommenen Kennungen, zu Kennungen gelöschter Datensätze und
// zu abweichenden Dateinamen bauen. Der Dialog selbst liegt in `csv-import.js`.
'use strict';

import { t } from '../../i18n.js';

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

function setze(text, angaben) {
  let ergebnis = text;
  for (const [name, wert] of Object.entries(angaben)) {
    ergebnis = ergebnis.split(`{${name}}`).join(String(wert));
  }
  return ergebnis;
}

function zahlText(key, n) {
  return setze(t(`${key}.${n === 1 ? 'one' : 'other'}`), { n });
}

/**
 * Der Haken «Kennungen der Datei übernehmen», nur angeboten, wenn die Datei die
 * Spalte `db-record` trägt. Eine Änderung bildet den Plan neu.
 *
 * @param {{kennungsSpalte: boolean, kennungenUebernehmen: boolean}} plan
 * @param {(gesetzt: boolean) => void} beiWahl
 * @returns {HTMLElement|null}
 */
export function kennungenHaken(plan, beiWahl) {
  if (!plan || plan.kennungsSpalte !== true) return null;
  const zeile = el('div', 'settings-row db-csv-import-row db-csv-import-ids-row');
  const haken = el('input', 'db-csv-import-take-ids');
  haken.type = 'checkbox';
  haken.checked = plan.kennungenUebernehmen === true;
  haken.addEventListener('change', () => beiWahl(haken.checked));
  const label = el('label');
  label.append(haken, document.createTextNode(` ${t('database.csvImport.ids.label')}`));
  zeile.append(label, el('p', 'settings-hint', t('database.csvImport.ids.hint')));
  return zeile;
}

/**
 * Die Zahlen zu Kennungen und die Abweichungen der Dateinamen, in der Vorschau
 * in der Ankündigungs-, im Bericht in der Vollzugsform.
 *
 * @param {object} plan Die Sicht des Plans.
 * @param {boolean} bericht
 * @returns {HTMLElement[]}
 */
export function kennungenUndNamen(plan, bericht) {
  const teile = [];
  const praefix = bericht ? 'database.csvImport.done' : 'database.csvImport.preview';
  const kennungen = plan.kennungen || { uebernommen: 0, neuWegenLoeschBeleg: 0 };
  if (kennungen.uebernommen > 0)
    teile.push(
      el('p', 'db-csv-import-ids-taken', zahlText(`${praefix}.idsTaken`, kennungen.uebernommen)),
    );
  if (kennungen.neuWegenLoeschBeleg > 0)
    teile.push(
      el(
        'p',
        'db-csv-import-ids-deleted',
        zahlText(`${praefix}.idsDeleted`, kennungen.neuWegenLoeschBeleg),
      ),
    );
  for (const gruppe of plan.namen || []) {
    const block = el('div', `db-csv-import-names db-csv-import-names-${gruppe.art}`);
    block.appendChild(
      el('p', null, setze(t(`database.csvImport.names.${gruppe.art}`), { n: gruppe.anzahl })),
    );
    const ul = el('ul');
    for (const fall of gruppe.faelle) {
      const key = fall.datei === null ? 'lineNewId' : 'line';
      ul.appendChild(
        el(
          'li',
          null,
          setze(t(`database.csvImport.names.${key}`), {
            zeile: fall.zeile,
            anzeige: fall.anzeige,
            datei: fall.datei || '',
          }),
        ),
      );
    }
    block.appendChild(ul);
    teile.push(block);
  }
  return teile;
}
