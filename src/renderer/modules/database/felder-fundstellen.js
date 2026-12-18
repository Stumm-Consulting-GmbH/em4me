// 4T-002535 (Epic 3E-000267, F5 A, O13): Die Fundstellen in der Vorschau des
// Umbenennens — jede Stelle, die das Feld nennt, mit Datei, Art, Zeile und dem
// Text dieser Zeile; darunter getrennt die möglichen Fundstellen (Abfragen der
// Datei-Ebene über den Kartei-Ordner), die nicht umgeschrieben werden und von
// Hand zu prüfen sind, und die Dateien, die sich nicht lesen ließen.
//
// Ein eigenes Modul neben dem Abschnitt «Felder», weil es allein zeichnet und
// keinen Zustand trägt.
'use strict';

import { t } from '../../i18n.js';

const PRAEFIX = 'database.fields.rename.';

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

function setzeEin(text, werte) {
  let s = String(text);
  for (const [name, wert] of Object.entries(werte || {}))
    s = s.split(`{${name}}`).join(String(wert == null ? '' : wert));
  return s;
}

// Nacharbeit 4T-002537 (2026-11-05): Einzahl und Mehrzahl eines Textes mit Zahl.
const zahl = (key, n) => key + (n === 1 ? '.one' : '.other');

function txt(key, werte) {
  return setzeEin(t(PRAEFIX + key), werte);
}

// Die Sprach-Schlüssel der Arten einer Fundstelle (`verwendung-feld.js`, `ARTEN`).
// Eigene Namen statt der Art selbst: Ein Schlüssel mit «lock» gehörte sonst zur
// Familie des Sperr-Ordners (Wächter in `db-sperr-ordnername.test.js`).
const ART_SCHLUESSEL = Object.freeze({
  definition: 'definition',
  verweisSpalte: 'referenceColumn',
  maske: 'form',
  listenmaske: 'listForm',
  abfrage: 'queryFile',
  abfrageBlock: 'documentQuery',
  dateiAbfrage: 'folderQuery',
  // 4T-002552: Befehls-Zeilen einer Workflow-Datei.
  workflow: 'workflow',
});

// Die Art einer Stelle in Worten; eine unbekannte Art steht als solche da.
function artText(stelle) {
  const name = ART_SCHLUESSEL[stelle.art];
  if (!name) return String(stelle.art);
  const key = `${PRAEFIX}kind.${name}`;
  const roh = t(key);
  return roh === key ? String(stelle.art) : roh;
}

// Eine Zeile der Liste: Datei, Art und entweder Zeile mit Text oder die Angabe.
function stellenZeile(stelle) {
  const zeile = el('li', 'db-fields-place');
  zeile.appendChild(el('span', 'db-fields-place-file', stelle.datei || ''));
  zeile.appendChild(el('span', 'db-fields-place-kind', artText(stelle)));
  if (typeof stelle.zeile === 'number') {
    zeile.appendChild(el('span', 'db-fields-place-line', txt('line', { n: stelle.zeile })));
    zeile.appendChild(el('code', 'db-fields-place-text', stelle.text || ''));
  } else if (stelle.angabe || stelle.feld) {
    zeile.appendChild(el('code', 'db-fields-place-text', stelle.angabe || stelle.feld));
  }
  return zeile;
}

// 4T-002537: auch für die Vorschau des Löschens.
export function stellenListe(className, stellen) {
  const ul = el('ul', className);
  for (const stelle of stellen) ul.appendChild(stellenZeile(stelle));
  return ul;
}

/**
 * Der Block der Fundstellen einer Vorschau des Umbenennens.
 *
 * @param {object} antwort Die Antwort der Vorschau.
 * @returns {HTMLElement}
 */
export function fundstellenBlock(antwort) {
  const a = antwort && typeof antwort === 'object' ? antwort : {};
  const block = el('div', 'db-fields-places');
  if (a.kartei)
    block.appendChild(
      el(
        'p',
        'db-fields-preview-cards',
        txt(zahl('cards', a.karteikarten || 0), { n: a.karteikarten || 0 }),
      ),
    );
  const stellen = Array.isArray(a.fundstellen) ? a.fundstellen : [];
  // Nacharbeit 4T-002537: ohne Stelle allein der Satz «Keine …», nicht «Diese 0 Stellen …».
  if (stellen.length > 0) {
    block.appendChild(
      el(
        'h5',
        'db-fields-places-title',
        txt(zahl('places', stellen.length), { n: stellen.length }),
      ),
    );
    block.appendChild(stellenListe('db-fields-places-list', stellen));
  } else block.appendChild(el('p', 'db-overview-note', txt('noPlaces')));
  nebenStellen(block, a);
  return block;
}

/**
 * Hängt die möglichen Fundstellen und die nicht lesbaren Dateien an einen Block;
 * 4T-002537 teilt es mit der Vorschau des Löschens.
 *
 * @param {HTMLElement} block
 * @param {object} a Die Antwort der Vorschau.
 */
export function nebenStellen(block, a) {
  const moeglich = Array.isArray(a.moeglicheFundstellen) ? a.moeglicheFundstellen : [];
  if (moeglich.length > 0) {
    block.appendChild(el('h5', 'db-fields-places-title db-fields-possible-title', txt('possible')));
    block.appendChild(el('p', 'db-overview-note db-fields-possible-note', txt('possibleNote')));
    block.appendChild(stellenListe('db-fields-places-list db-fields-possible-list', moeglich));
  }
  const unlesbar = Array.isArray(a.unlesbar) ? a.unlesbar : [];
  if (unlesbar.length > 0)
    block.appendChild(
      el('p', 'db-fields-unreadable', txt('unreadable', { dateien: unlesbar.join(', ') })),
    );
}
