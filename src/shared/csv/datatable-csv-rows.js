// 4T-002639 (Epic 3E-000268, Story 4S-001210, F10 A): die Zeilen einer
// Datentabelle für das Ausgeben als CSV-Datei.
//
// Zuständigkeit in einem Satz: aus dem Modell einer Datentabelle
// (`parsePerspectiveDatatable`) die Zeilen der CSV-Datei, die Spalten-Typen
// und den Namens-Vorschlag bilden. Prozess-neutral, ohne DOM und ohne
// Electron, damit es ohne Anzeige prüfbar ist; den Schutz vor Formeln und das
// Schreiben übernimmt der Haupt-Prozess (`ipc/datatable-csv-export.js`).
//
// **Inhalt:** Kopfzeile mit den Spalten-Namen (`name`, nicht die
// Anzeige-Überschrift `label`), danach je Zeile der Rohtext jeder Zelle. Die
// Datentabelle speichert in denselben Schreibweisen wie die Datenbank (Zahl mit
// Punkt, Datum JJJJ-MM-TT, Uhrzeit HH:MM, Wahrheitswert `x` oder leer); der
// Rohtext geht deshalb unverändert hinaus. Eine Fehler-Zelle (Rohtext passt
// nicht zum Typ) behält ihren Rohtext; das Einlesen weist die Zeile dann mit
// Grund ab, statt dass hier still ein Wert verloren geht. Ob eine Zelle gültig
// ist, gibt dieses Modul bewusst nicht weiter: Der Haupt-Prozess bestimmt es für
// den Schutz vor Formeln selbst aus Typ und Rohtext (4T-002688).
//
// **Berechnete Spalten** (`expr` gesetzt) bleiben draußen, weil eine
// Datenbank-Tabelle keine berechneten Felder kennt; ihre Namen gehen an den
// Aufrufer, der sie meldet. Das Modell führt in `rows` ohnehin nur die Zellen
// der gespeicherten Spalten, in deren Reihenfolge; Zellen über deren Zahl
// hinaus (Struktur-Fehler `rowCellCount`) gehören zu keiner Spalte und fehlen.
'use strict';

// Die Spalten-Typen der Datentabelle (`COLUMN_TYPES` in
// perspective-datatable-kopf.js); der Haupt-Prozess prüft gegen dieselbe Liste.
const DATENTABELLE_SPALTEN_TYPEN = Object.freeze(['text', 'number', 'date', 'time', 'boolean']);

// Unter Windows in Dateinamen verbotene Zeichen und Steuerzeichen (gleiche
// Menge wie `VERBOTENE_ZEICHEN` in src/main/documents/attachment-path.js).
// eslint-disable-next-line no-control-regex
const NICHT_IM_DATEINAMEN = /[\\/<>:"|?*\u0000-\u001f]/g;

// Länge des Namens ohne Endung; Windows erlaubt 255 Zeichen je Namens-Teil.
const NAME_MAX = 120;

/**
 * Fasst eine Datentabelle in Zeilen für die CSV-Datei.
 *
 * @param {{columns: Array<{name: string, type: string, expr: (string|null)}>,
 *   rows: Array<Array<{text: string}>>}} model Ergebnis von
 *   `parsePerspectiveDatatable`.
 * @returns {{ok: true, zeilen: string[][], typen: string[], berechnet: string[],
 *   datenzeilen: number}|{ok: false, grund: 'keineSpalten'}}
 */
function csvAusDatentabelle(model) {
  const spalten = model && Array.isArray(model.columns) ? model.columns : [];
  const gespeichert = spalten.filter((s) => s.expr === null || s.expr === undefined);
  const berechnet = spalten.filter((s) => !gespeichert.includes(s)).map((s) => String(s.name));
  if (gespeichert.length === 0) return { ok: false, grund: 'keineSpalten' };
  const zeilen = [gespeichert.map((s) => String(s.name))];
  for (const zeile of (model && model.rows) || []) {
    zeilen.push(
      gespeichert.map((_, i) => {
        const zelle = zeile[i];
        return zelle && typeof zelle.text === 'string' ? zelle.text : '';
      }),
    );
  }
  const typen = gespeichert.map((s) =>
    DATENTABELLE_SPALTEN_TYPEN.includes(s.type) ? s.type : 'text',
  );
  return { ok: true, zeilen, typen, berechnet, datenzeilen: zeilen.length - 1 };
}

function bereinige(name) {
  return String(name == null ? '' : name)
    .replace(NICHT_IM_DATEINAMEN, '_')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, NAME_MAX)
    .trim();
}

/**
 * Der Namens-Vorschlag der CSV-Datei: der Name der Datentabelle aus der
 * Kopf-Angabe, sonst der Name des Dokuments ohne Endung, sonst der feste
 * Rückfall; bereinigt wie ein Dateiname und mit der Endung `.csv`.
 *
 * @param {string|null} tabellenName Name aus der Kopf-Angabe `table`.
 * @param {string|null} dokumentPfad Pfad des Dokuments, nur sein Name zählt.
 * @param {string} rueckfall Fester Text, etwa «Datentabelle».
 * @returns {string} Dateiname ohne Pfad-Anteil.
 */
function csvDateiname(tabellenName, dokumentPfad, rueckfall) {
  const dokument = String(dokumentPfad || '')
    .split(/[\\/]/)
    .pop()
    .replace(/\.[^.]*$/, '');
  for (const kandidat of [tabellenName, dokument, rueckfall, 'datatable']) {
    const name = bereinige(kandidat);
    if (name !== '' && !/^\.+$/.test(name)) return `${name}.csv`;
  }
  return 'datatable.csv';
}

module.exports = { csvAusDatentabelle, csvDateiname, DATENTABELLE_SPALTEN_TYPEN };
