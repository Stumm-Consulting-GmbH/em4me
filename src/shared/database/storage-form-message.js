// 4T-002638 (Epic 3E-000268, Story 4S-001209, F9 A): Die Zeilen der Meldung vor
// dem Wechsel der Ablage-Form einer Tabelle.
//
// **Eine Meldung, zwei Orte.** Der Dialog des Handgriffs in der Übersicht der
// Datenbank (Anzeige-Prozess) und die Rückfrage beim Speichern im Editor
// (Haupt-Prozess) zeigen dieselben Zeilen aus denselben Zahlen
// (`storage-form-count.js`). Beide reichen ihr Übersetzungs-Werkzeug hinein; hier
// entsteht kein Text ohne Schlüssel.
//
// **Unterschied des Text-Wegs:** Er überträgt keine Belege (Antwort des Product
// Owners vom 2026-11-12, O10 B). Statt der Zahl der übertragenen Belege sagt die
// Rückfrage das in der Richtung Kartei nach Tabelle ausdrücklich.
//
// Prozess-neutral (kein Electron, kein DOM, kein Dateizugriff).
'use strict';

const PRAEFIX = 'database.storageSwitch.';

// Die Verlust-Arten in der Reihenfolge der Meldung; dieselben Namen wie in
// `VERLUST_ARTEN` der Zählung.
const ARTEN = Object.freeze([
  'freitext',
  'textAnker',
  'eingehendeVerweise',
  'anhaenge',
  'dateinameWeichtAb',
]);

function ersetze(text, werte) {
  let s = String(text);
  for (const [name, wert] of Object.entries(werte || {}))
    s = s.split(`{${name}}`).join(String(wert == null ? '' : wert));
  return s;
}

function zahlWort(n) {
  return n === 1 ? 'one' : 'other';
}

/**
 * Die Zeilen der Meldung.
 *
 * @param {object} zahlen Die Zahlen der Zählung (`richtung`, `datensaetze`,
 *   `verluste`, `belegeKarteikarten`).
 * @param {(key: string) => string} t Übersetzung.
 * @param {{tabelle: string, textWeg?: boolean}} angaben Name der Tabelle; im
 *   Text-Weg der Hinweis, dass Belege nicht übertragen werden.
 * @returns {{nachricht: string, zeilen: string[]}}
 */
function ablageFormMeldung(zahlen, t, { tabelle, textWeg = false }) {
  const z = zahlen || {};
  const zuTabelle = z.richtung === 'zuTabelle';
  const richtung = zuTabelle ? 'zuTabelle' : 'zuKartei';
  const nachricht = ersetze(t(`${PRAEFIX}direction.${richtung}`), { tabelle });
  const zeilen = [];
  // Ohne Zahlen (Bestand nicht lesbar) bleiben Richtung, Hinweise und Schritte.
  const n = z.datensaetze;
  if (Number.isSafeInteger(n)) zeilen.push(ersetze(t(`${PRAEFIX}records.${zahlWort(n)}`), { n }));
  if (zuTabelle && z.verluste) {
    zeilen.push('', t(`${PRAEFIX}lossHeading`));
    for (const art of ARTEN) {
      const wert = z.verluste[art];
      const name = t(`${PRAEFIX}loss.${art}`);
      zeilen.push(
        typeof wert === 'number'
          ? ersetze(t(`${PRAEFIX}lossCount`), { art: name, n: wert })
          : ersetze(t(`${PRAEFIX}lossUnknown`), { art: name }),
      );
    }
  }
  if (zeilen.length > 0) zeilen.push('');
  zeilen.push(t(`${PRAEFIX}history`));
  if (zuTabelle && textWeg) zeilen.push(t(`${PRAEFIX}noTransfer`));
  else if (zuTabelle) {
    const k = Number.isSafeInteger(z.belegeKarteikarten) ? z.belegeKarteikarten : 0;
    zeilen.push(ersetze(t(`${PRAEFIX}changeLog.zuTabelle.${zahlWort(k)}`), { n: k }));
  } else zeilen.push(t(`${PRAEFIX}changeLog.zuKartei`));
  zeilen.push('', t(`${PRAEFIX}stepsHeading`));
  for (const schritt of ['export', 'switch', 'import', `remove.${richtung}`])
    zeilen.push(t(`${PRAEFIX}steps.${schritt}`));
  return { nachricht, zeilen };
}

module.exports = { ablageFormMeldung, STORAGE_SWITCH_PRAEFIX: PRAEFIX };
