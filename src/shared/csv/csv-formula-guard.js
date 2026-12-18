// 4T-002633 (Epic 3E-000268, Story 4S-001206, Entscheidung F12 A): das
// Schutz-Zeichen gegen Formeln, die eine Tabellenkalkulation ausführen würde.
//
// Zuständigkeit in einem Satz: einen Zellen-Wert schützen und den Schutz
// wieder abnehmen, sodass beide Richtungen genau gegeneinander aufgehen.
// Prozess-neutral, ein Blatt ohne Importe.
//
// **Die Maßnahme** folgt der Empfehlung des OWASP-Projekts zur «CSV
// Injection»: Ein Wert, den eine Tabellenkalkulation als Formel deuten würde,
// bekommt ein Hochkomma voran. Auslöser sind Gleichheitszeichen, Plus, Minus,
// At-Zeichen, Tabulator und Wagenrücklauf am Anfang.
//
// **Warum jede Zahl von Hochkommas zählt.** Damit das Entschützen eindeutig
// ist, muss auch ein Wert geschützt werden, der schon wie ein geschützter
// aussieht; sonst nähme das Entschützen ihm ein Hochkomma, das er selbst
// trug. Geschützt wird deshalb jeder Wert der Form «beliebig viele Hochkommas,
// dann ein Auslöser», und entschützt wird jeder Wert der Form «mindestens ein
// Hochkomma, dann ein Auslöser». Die zweite Menge ist genau das Bild der
// ersten, und darauf ruht die Zusicherung: entschützen(schützen(w)) === w für
// jeden Wert w. Für Werte mit höchstens einem führenden Hochkomma deckt sich
// die Regel mit der Fassung im Task, die einen Wert wie «''=1» nicht
// zurückgeben konnte.
//
// **Der Baustein entscheidet nicht, ob geschützt wird.** Er kennt keine
// Feld-Typen; eine negative Zahl in der Speicher-Schreibweise beginnt mit
// einem Minus und darf nie ein Hochkomma bekommen. Der Aufrufer ruft die
// Funktionen je Zelle nach dem Feld-Typ auf; für Typen mit eigener Auslegung
// (Zahl, Datum, Uhrzeit, Wahrheitswert) mit `protectCellUnlessValid` und der
// Gültigkeit, die er selbst bestimmt (4T-002688).
'use strict';

// Die Auslöser als Zeichen-Klasse: = + - @ Tabulator Wagenrücklauf.
const SCHUTZ_BEDARF = /^'*[=+\-@\t\r]/;
const GESCHUETZT = /^'+[=+\-@\t\r]/;

/**
 * Stellt einem Wert, den eine Tabellenkalkulation als Formel deuten würde,
 * ein Hochkomma voran.
 *
 * @param {string} value Zellen-Wert.
 * @returns {string}
 */
function protectCell(value) {
  if (typeof value !== 'string') throw new TypeError('protectCell erwartet Text');
  return SCHUTZ_BEDARF.test(value) ? `'${value}` : value;
}

/**
 * Nimmt das Hochkomma wieder ab, das protectCell vorangestellt hat.
 *
 * @param {string} value Zellen-Wert.
 * @returns {string}
 */
function unprotectCell(value) {
  if (typeof value !== 'string') throw new TypeError('unprotectCell erwartet Text');
  return GESCHUETZT.test(value) ? value.slice(1) : value;
}

// 4T-002688: Tabulator und Wagenrücklauf am Anfang. Ein Wert, dessen Typ nach
// dem getrimmten Text ausgelegt wird, ist mit ihnen noch gültig («\t-5» ist
// die Zahl -5) und würde trotzdem als Formel gedeutet.
const LEERRAUM_AUSLOESER = /^[\t\r]/;

/**
 * 4T-002688 (Sicherheits-Review, Befund 2): schützt einen Wert, außer der
 * Aufrufer bestätigt ihn als gültigen Wert seines Typs. Der Baustein kennt
 * weiter keine Feld-Typen; die Gültigkeit bestimmt der Aufrufer. Ausgenommen
 * vom Schutz wird damit allein ein gültiger Wert, der nicht mit Tabulator oder
 * Wagenrücklauf beginnt und nicht schon wie ein geschützter aussieht,
 * praktisch die negative Zahl wie «-5». Entschützt wird mit `unprotectCell`;
 * die Zusicherung des Rundlaufs gilt für jede Gültigkeits-Angabe.
 *
 * @param {string} value Zellen-Wert.
 * @param {boolean} gueltig Wahr, wenn der Wert ein gültiger Wert seines Typs ist.
 * @returns {string}
 */
function protectCellUnlessValid(value, gueltig) {
  if (typeof value !== 'string') throw new TypeError('protectCellUnlessValid erwartet Text');
  // Ein Wert, der wie ein geschützter aussieht, wird immer geschützt; sonst
  // nähme das Entschützen ihm ein Hochkomma, und der Rundlauf hinge an der
  // Gültigkeits-Angabe des Aufrufers.
  const ausgenommen =
    gueltig === true && !LEERRAUM_AUSLOESER.test(value) && !GESCHUETZT.test(value);
  return ausgenommen ? value : protectCell(value);
}

module.exports = { protectCell, unprotectCell, protectCellUnlessValid };
