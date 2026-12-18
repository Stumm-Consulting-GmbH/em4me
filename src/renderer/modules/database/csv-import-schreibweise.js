// 4T-002636 (Epic 3E-000268), seit 4T-002675 eigenes Modul: die Wahl der
// Zahlen-Schreibweise in der Vorschau des Einlesens einer CSV-Datei.
//
// Zuständigkeit in einem Satz: aus der Angabe `zahlSchreibweise` des Plans die
// Zeile mit Wahl, Herkunft, Hinweis auf widersprüchliche Zellen und, seit
// 4T-002675, die Zeile zur mehrdeutigen Zahl bauen. Herausgelöst aus
// `csv-import.js`, weil jene Datei nahe am Größen-Budget liegt.
//
// **Regel (4T-002675):** Verlangt der Plan die Wahl (`wahlNoetig`) und ist noch
// nichts gewählt, hat die Wahl keinen vorbelegten Wert; ihr erster Eintrag
// fordert zur Wahl auf und ist als Ergebnis nicht wählbar, darunter steht das
// Beispiel in beiden Lesarten. «Einlesen» sperrt der Dialog über die
// Einlesbarkeit des Plans, die ohne Wahl falsch ist. Gilt der Vorschlag aus dem
// Austausch-Format, nennt eine Zeile als Auskunft, wie das Beispiel gelesen wird.
'use strict';

import { t, intlLocale } from '../../i18n.js';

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

/**
 * Eine Lesart in Speicher-Schreibweise als Zahl in der Schreibweise der
 * Oberflächen-Sprache: ohne Rundung (höchstens zwanzig Nachkommastellen) und
 * ohne Tausender-Trennung. Eine unbekannte Sprach-Kennung fällt auf die
 * Speicher-Schreibweise zurück.
 *
 * @param {string} wert Die Lesart, etwa `0.125` oder `0125`.
 * @returns {string}
 */
export function lesartText(wert) {
  const zahl = Number(wert);
  if (!Number.isFinite(zahl)) return String(wert);
  try {
    return new Intl.NumberFormat(intlLocale(), {
      useGrouping: false,
      maximumFractionDigits: 20,
    }).format(zahl);
  } catch {
    return String(wert);
  }
}

// Der Zusatz der Herkunft je Wert von `herkunft`.
const HERKUNFT_TEXTE = Object.freeze({
  datei: 'fromFile',
  region: 'fromRegion',
  austausch: 'fromExchange',
});

// Die Zeile zur mehrdeutigen Zahl: bei offener Wahl mit beiden Lesarten, mit
// einem Vorschlag aus dem Austausch-Format mit der geltenden Lesart.
function mehrdeutigZeile(angabe) {
  const m = angabe.mehrdeutig;
  if (!m || !m.beispiel) return null;
  const { roh, punkt, komma } = m.beispiel;
  if (angabe.wahlNoetig && angabe.wert === null)
    return el(
      'p',
      'db-csv-import-number-ambiguous',
      setze(t('database.csvImport.numberFormat.ambiguous'), {
        roh,
        punkt: lesartText(punkt),
        komma: lesartText(komma),
      }),
    );
  if (angabe.herkunft === 'austausch' && angabe.wert === angabe.vorschlag)
    return el(
      'p',
      'settings-hint db-csv-import-number-read-as',
      setze(t('database.csvImport.numberFormat.readAs'), {
        roh,
        wert: lesartText(angabe.wert === 'komma' ? komma : punkt),
      }),
    );
  return null;
}

/**
 * Die Zahlen-Schreibweise der Datei (4T-002636, 4T-002675): Wahl zwischen
 * Dezimalkomma und Dezimalpunkt, dahinter die Herkunft, solange der Vorschlag
 * gilt, bei widersprüchlichen Zellen ein Hinweis und bei mehrdeutigen Zellen
 * die Zeile mit dem Beispiel. Eine Änderung bildet den Plan neu.
 *
 * @param {{wert: string|null, vorschlag: string|null, herkunft: string|null,
 *   widerspruch: boolean, wahlNoetig?: boolean, mehrdeutig?: object|null}} angabe
 * @param {(wert: string) => void} beiWahl
 * @returns {HTMLElement}
 */
export function schreibweiseZeile(angabe, beiWahl) {
  const zeile = el('div', 'settings-row db-csv-import-row db-csv-import-number-row');
  const wahl = el('select', 'db-csv-import-number-format');
  const offen = angabe.wert === null;
  if (offen) {
    // Aufforderung als erster Eintrag, nicht wählbar als Ergebnis.
    const aufforderung = el('option', null, t('database.csvImport.numberFormat.choose'));
    aufforderung.value = '';
    aufforderung.disabled = true;
    wahl.appendChild(aufforderung);
  }
  for (const wert of ['komma', 'punkt']) {
    const option = el('option', null, t(`database.csvImport.numberFormat.${wert}`));
    option.value = wert;
    wahl.appendChild(option);
  }
  wahl.value = offen ? '' : angabe.wert;
  wahl.addEventListener('change', () => {
    if (wahl.value !== '') beiWahl(wahl.value);
  });
  const label = el('label', null, t('database.csvImport.numberFormat.label'));
  label.appendChild(wahl);
  zeile.appendChild(label);
  if (!offen && angabe.wert === angabe.vorschlag && HERKUNFT_TEXTE[angabe.herkunft]) {
    zeile.appendChild(
      el(
        'span',
        'settings-hint db-csv-import-number-origin',
        t(`database.csvImport.numberFormat.${HERKUNFT_TEXTE[angabe.herkunft]}`),
      ),
    );
  }
  if (angabe.widerspruch)
    zeile.appendChild(
      el(
        'p',
        'settings-hint db-csv-import-number-mixed',
        t('database.csvImport.numberFormat.mixed'),
      ),
    );
  const beispiel = mehrdeutigZeile(angabe);
  if (beispiel) zeile.appendChild(beispiel);
  return zeile;
}
