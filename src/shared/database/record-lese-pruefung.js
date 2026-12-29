// 4T-002409: Pflicht-Angabe und Feld-Regel beim Lesen eines Datensatzes — die
// eine Stelle, an der die Leser der Datensatz-Ebene (Tabellen-Form, Kartei-Form
// und der Entwurfs-Datensatz der Einzel-Maske) fragen, ob ein Wert aus
// abgeleiteten Ergebnissen fällt.
//
// **Warum es die Stelle gibt.** Die Story «Prüfregeln beim Schreiben hart und
// beim Lesen weich» sagt zu, dass ein Wert, der seine Pflicht-Angabe oder die
// Regel seines Feldes verletzt, beim Lesen wie ein Typ-Fehler «fehlend» ist.
// Der Datensatz-Block der Lese-Ansicht hielt das ein (`legeWerteAus` in
// `record-block.js`), der Leser der Abfrage nicht: Er legte allein den Typ aus,
// und ein regelwidriger Wert floss stumm in Summen und Bedingungen.
//
// **Dieselbe Bedeutung wie im Datensatz-Block, über denselben Auswerter.**
//   - Pflicht: leerer getrimmter Text, nie beim Wahrheitswert, dessen leere
//     Zelle der geschriebene Wert «nein» ist (`markierePflicht`).
//   - Feld-Regel: `pruefeFeldRegeln` über dem Kontext aus `baueRegelKontext`
//     (`markiereRegeln`). Ein nicht gesetzter Wert und ein Typ-Fehler werden
//     dort nicht geprüft; eine Regel, die sich nicht auswerten lässt, gilt als
//     verletzt. Verweis-Felder tragen ihren Text und werden gegen ihn geprüft.
//   - Datensatz-Regeln der Tabelle wirken beim Lesen nicht; was sie im Bestand
//     verletzt, findet die Konsistenz-Prüfung.
//
// **Der Kontext trägt nur das eigene Feld.** Eine Feld-Regel darf allein
// `value` ansprechen (`feldRegel` in `table-checks.js` weist jeden anderen Bezug
// ab); die übrigen Felder des Datensatzes braucht die Auswertung deshalb nicht,
// und ein Feld ohne Regel wird kein zweites Mal ausgelegt.
//
// **Kosten nur bei Bedarf.** Vorbereitet wird je Feld-Liste einmal; eine
// Tabelle ohne Pflicht-Angabe und ohne Feld-Regel bekommt das eine geteilte
// Objekt mit `aktiv: false`, und der Leser fragt dann je Wert gar nicht.
//
// Prozess-neutral (kein Electron, kein Dateizugriff, kein DOM).
'use strict';

const { baueRegelKontext, pruefeFeldRegeln } = require('./record-check-eval.js');

// Die Prüfung einer Tabelle, in der es nichts zu prüfen gibt.
const OHNE_PRUEFUNG = Object.freeze({ aktiv: false, faelltAus: () => false });

// Je Feld-Liste einer gelesenen Definition einmal vorbereitet. Die Liste ist der
// Schlüssel, weil jede gelesene Definition ihre eigene trägt und niemand sie
// danach verändert; mit ihr verschwindet auch der Eintrag.
const vorbereitet = new WeakMap();

function planFuer(feld) {
  if (!feld || typeof feld !== 'object') return null;
  const pflicht = feld.required === true && feld.type !== 'boolean';
  const regeln = Array.isArray(feld.checks) && feld.checks.length > 0;
  return pflicht || regeln ? { pflicht, regeln, feld, einzeln: [feld] } : null;
}

/**
 * Bereitet die Lese-Prüfung einer Tabelle vor.
 *
 * @param {Array<{name: string, type?: string, required?: boolean,
 *   checks?: Array<object>}>} fields Die Felder der Definition.
 * @returns {{aktiv: boolean, faelltAus: (i: number, text: string) => boolean}}
 *   `aktiv` sagt, ob überhaupt ein Feld eine Pflicht-Angabe oder eine Regel
 *   trägt. `faelltAus(i, text)` sagt für den Zell-Text des Feldes an der Stelle
 *   `i` (demaskiert, ohne Trennabstand), ob sein Wert «fehlend» zu lesen ist;
 *   die Funktion wirft nie.
 */
function bereiteLesePruefung(fields) {
  if (!Array.isArray(fields)) return OHNE_PRUEFUNG;
  const bekannt = vorbereitet.get(fields);
  if (bekannt) return bekannt;
  const plan = fields.map(planFuer);
  let pruefung = OHNE_PRUEFUNG;
  if (plan.some((eintrag) => eintrag !== null)) {
    const faelltAus = (i, text) => {
      const eintrag = plan[i];
      if (!eintrag) return false;
      const zellText = typeof text === 'string' ? text : '';
      if (eintrag.pflicht && zellText.trim() === '') return true;
      if (!eintrag.regeln) return false;
      try {
        const kontext = baueRegelKontext(eintrag.einzeln, [zellText]);
        return pruefeFeldRegeln(eintrag.feld, zellText, kontext).length > 0;
      } catch {
        // Das Lesen bricht an einer Regel nie ab. Was sich nicht auswerten
        // lässt, gilt wie im Auswerter selbst als verletzt.
        return true;
      }
    };
    pruefung = { aktiv: true, faelltAus };
  }
  vorbereitet.set(fields, pruefung);
  return pruefung;
}

module.exports = { bereiteLesePruefung };
