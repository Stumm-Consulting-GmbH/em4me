// 4T-002637 (Epic 3E-000268, Story 4S-001208, F8 A): Der Name einer neuen
// Karteikarte beim Einlesen einer CSV-Datei in eine Tabelle der Kartei-Form.
//
// Zuständigkeit in einem Satz: aus dem Anzeige-Wert einer Zeile den Namen der
// Datei bilden, die als Karteikarte entsteht, samt der Art der Abweichung vom
// Anzeige-Wert. Ohne Electron und ohne Dateizugriff: Die belegten Dateinamen des
// Ordners reicht der Aufrufer herein.
//
// **Die Regel der Namens-Bildung:**
//   1. Der Anzeige-Wert der Zeile (Feld der Anzeige-Form nach `anzeigeSpalte`,
//      nach Entschützen und Umschreiben) wird für das Dateisystem bereinigt, mit
//      der Regel des Bestands für den Dateinamen einer Kanban-Notiz
//      (`dateinameAusTitel`): Schrägstriche, Unterseiten-Trennzeichen und die
//      unter Windows verbotenen Zeichen werden `_`, Steuerzeichen Leerraum,
//      Leerraum wird zusammengezogen, Leerraum und Punkte am Rand fallen weg.
//   2. Besteht der bereinigte Name die Prüfung beim Anlegen nicht
//      (`sanitizeNewFileName` muss genau `<name>.md` ergeben, etwa nicht bei einem
//      Namen mit Markdown-Endung) oder bleibt nichts übrig, gibt es keine
//      Anzeige-Form oder ist der Wert leer, ist der Name die Kennung.
//   3. Ein belegter Name bekommt Bindestrich und Zahl angehängt (`-2`, `-3`, …),
//      geprüft gegen die Dateien des Ordners der Tabelle und gegen die übrigen
//      Namen desselben Plans, ohne Unterschied von Groß- und Kleinschreibung.
//   4. Wird die Kennung erst beim Planen der Schreib-Schnittstelle gezogen, bildet
//      dort die Angabe `{ nameAusKennung: true }` den Namen aus ihr; der Plan des
//      Einlesens kennt diesen Namen nicht und kann ihn nicht nummerieren.
'use strict';

const { dateinameAusTitel } = require('../../shared/kanban/kanban-notiz.js');
const { sanitizeNewFileName } = require('../area/area-path.js');

// Die Arten, in denen ein Dateiname vom Anzeige-Wert abweicht. `anzeige` ist
// keine Abweichung.
const NAMENS_ARTEN = Object.freeze({
  anzeige: 'anzeige',
  bereinigt: 'bereinigt',
  nummeriert: 'nummeriert',
  kennung: 'kennung',
});

/**
 * Besteht ein Name die Prüfung der Schreib-Schnittstelle für eine neue
 * Karteikarte (`neueDatei`): `sanitizeNewFileName` ergibt genau `<name>.md`.
 *
 * @param {string} name
 * @returns {boolean}
 */
function tauglicherName(name) {
  return typeof name === 'string' && name !== '' && sanitizeNewFileName(name) === `${name}.md`;
}

/**
 * Der bereinigte Anzeige-Wert, oder die leere Zeichenkette, wenn er als
 * Dateiname nicht taugt.
 *
 * @param {string|null|undefined} anzeigeWert
 * @returns {string}
 */
function bereinigterName(anzeigeWert) {
  const name = dateinameAusTitel(anzeigeWert == null ? '' : String(anzeigeWert));
  return tauglicherName(name) ? name : '';
}

/**
 * Die Namens-Vergabe eines Plans.
 *
 * @param {Iterable<string>} belegteDateinamen Die Namen der Dateien im Ordner der
 *   Tabelle, mit Endung, in beliebiger Schreibung.
 * @returns {{vergib: (p: {anzeigeWert: string|null, kennung: string|null}) =>
 *   {name: string|null, art: string}}} `name: null` heißt: Die Schnittstelle
 *   bildet den Namen aus der gezogenen Kennung (Art `kennung`).
 */
function erzeugeNamensVergabe(belegteDateinamen) {
  const belegt = new Set();
  for (const datei of belegteDateinamen || []) belegt.add(String(datei).toLowerCase());
  const istFrei = (name) => !belegt.has(`${name}.md`.toLowerCase());

  function vergib({ anzeigeWert, kennung }) {
    const roh = anzeigeWert == null ? '' : String(anzeigeWert).trim();
    const bereinigt = bereinigterName(roh);
    let basis;
    let art;
    if (bereinigt !== '') {
      basis = bereinigt;
      art = bereinigt === roh ? NAMENS_ARTEN.anzeige : NAMENS_ARTEN.bereinigt;
    } else if (kennung) {
      basis = kennung;
      art = NAMENS_ARTEN.kennung;
    } else {
      return { name: null, art: NAMENS_ARTEN.kennung };
    }
    let name = basis;
    for (let zahl = 2; !istFrei(name); zahl += 1) {
      name = `${basis}-${zahl}`;
      if (art !== NAMENS_ARTEN.kennung) art = NAMENS_ARTEN.nummeriert;
    }
    belegt.add(`${name}.md`.toLowerCase());
    return { name, art };
  }

  return { vergib };
}

module.exports = { NAMENS_ARTEN, tauglicherName, bereinigterName, erzeugeNamensVergabe };
