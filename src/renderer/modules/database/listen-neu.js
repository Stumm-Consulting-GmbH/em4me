// 4T-002251 (Epic 3E-000262, F1 A, F4 A; Festlegung 1): Die Zeile einer
// Neuanlage in der Listen-Maske, gebaut nach dem Kopf des Gitters.
//
// **Die neue Zeile steht oben in der gezeigten Seite**, vor der ersten Zeile:
// Sie ist ohne Blättern sichtbar, und die Sortierung der Abfrage kennt den
// Datensatz noch nicht. In der Spalte des Datensatzes steht «Neu». Nach dem
// Speichern befüllt der Block neu, und der Datensatz steht dort, wo Abfrage
// und Sortierung ihn einordnen.
//
// **Die Zellen folgen den Kopf-Zellen**: Eine Spalte, die genau ein Feld nennt
// (`data-db-list-field` am Kopf, 4T-002249), wird eine bearbeitbare Zelle; die
// Aktions-Spalte wird die Aktions-Zelle; jede andere bleibt eine leere lesende
// Zelle, weil ein gerechneter Wert vor dem Speichern nicht feststeht.
//
// Eigenes Modul, damit das Zeilen-Modul (`listen-zeile.js`) unter seinem
// Budget bleibt; ohne Import des Fenster-Zustands, der Text kommt herein.
//
// 4T-002530: **Über einer Kartei-Tabelle legt «Neue Zeile» eine Karteikarte
// an**, und der Wert des Schlüssel-Feldes wird ihr Dateiname. Eine Karteikarte
// bekommt ihre Kennung erst mit ihrer Datei; das Eröffnen weist deshalb weiter
// ab (`auftragKarteiTabelle`), nennt aber das Feld des einteiligen Schlüssels.
// Ist dieses Feld eine bearbeitbare Spalte der Liste, bleibt die Zeile ohne
// Kennung stehen, und «Speichern» sendet das Anlegen mit `karteikarte: {name}`
// (`benenneKarteikarte`); Name, vorhandene Datei, Rolle und Regeln prüft die
// Schreib-Schnittstelle. Bis dahin entsteht weder eine Datei noch eine Kennung.
// Ohne einteiligen Schlüssel oder ohne dessen Spalte kann die Zeile keinen
// Namen liefern; dann steht der Satz mit dem Verweis auf «Neue Karteikarte» da.
'use strict';

import { tabellenName } from '../../../shared/database/auftrag-text.js';

// Die Lage, mit der das Eröffnen eine Kartei-Tabelle abweist
// (`record-auftrag-pruefung.js`, LAGEN.karteiTabelle).
const LAGE_KARTEI = 'auftragKarteiTabelle';

// 4T-002530: Das Schlüssel-Feld, wie es eine bearbeitbare Zelle der Zeile
// nennt, oder null, wenn die Tabelle keinen einteiligen Schlüssel hat oder
// sein Feld keine Spalte der Liste ist.
function schluesselSpalte(tr, ergebnis) {
  const lage = ergebnis && Array.isArray(ergebnis.lagen) ? ergebnis.lagen[0] : null;
  const schluessel = lage && typeof lage.schluessel === 'string' ? lage.schluessel : '';
  if (schluessel === '') return null;
  const klein = schluessel.toLowerCase();
  const zelle = [...tr.querySelectorAll('td[data-db-list-field]')].find(
    (td) => td.dataset.dbListField.toLowerCase() === klein,
  );
  return zelle ? zelle.dataset.dbListField : null;
}

/**
 * 4T-002530: Trägt in den Auftrag einer neuen Zeile über einer Kartei-Tabelle
 * den Namen der Karteikarte ein, den Wert des Schlüssel-Feldes. Ohne Schlüssel
 * geht kein Auftrag hinaus: Zurück kommt dann der Befund für die Zelle des
 * Schlüssels, in der Gestalt von `verarbeiteErgebnis` (`masken-speichern.js`);
 * die Eingaben der Zeile bleiben stehen.
 *
 * @param {{kartei?: {schluessel: string}, entwurf: object}} zustand
 * @param {{anweisungen: Array<object>}} auftrag Wird um `karteikarte` ergänzt.
 * @param {Function} t Übersetzung.
 * @returns {object|null} null, wenn der Auftrag gesendet werden darf (auch für
 *   jede Zeile, die keine neue Karteikarte ist), sonst der Befund.
 */
export function benenneKarteikarte(zustand, auftrag, t) {
  if (!zustand.kartei) return null;
  const feld = zustand.kartei.schluessel;
  const wert = zustand.entwurf ? zustand.entwurf[feld] : '';
  if (typeof wert === 'string' && wert.trim() !== '') {
    auftrag.anweisungen[0].karteikarte = { name: wert };
    return null;
  }
  const amFeld = { [feld]: [t('database.card.nameEmpty')] };
  return { ok: false, amFeld, markiert: [], kopf: [], fremd: null, fokus: feld };
}

/** Klasse der Zeile einer Neuanlage. */
export const ZEILE_NEU_KLASSE = 'db-list-row-new';

/**
 * Baut die Zeile einer Neuanlage nach dem Kopf des Gitters und setzt sie oben
 * in dessen Körper.
 *
 * @param {HTMLTableElement} table Das Gitter `table.db-list-table`.
 * @param {string} beschriftung Der Text der Datensatz-Spalte («Neu»).
 * @returns {{tr: HTMLTableRowElement, aktionen: HTMLTableCellElement|null}|null}
 *   null, wenn das Gitter keinen Kopf oder Körper hat.
 */
export function baueNeueZeile(table, beschriftung) {
  const kopf = table && table.tHead ? table.tHead.rows[0] : null;
  const tbody = table && table.tBodies.length > 0 ? table.tBodies[0] : null;
  if (!kopf || !tbody) return null;
  const tr = document.createElement('tr');
  tr.className = `db-list-row ${ZEILE_NEU_KLASSE}`;
  let aktionen = null;
  for (const th of kopf.cells) {
    const td = document.createElement('td');
    if (th.classList.contains('db-list-col-actions')) {
      td.className = 'db-list-actions db-list-col-readonly';
      aktionen = td;
    } else if (th.classList.contains('db-list-col-record')) {
      td.className = 'db-list-col-record db-list-col-readonly';
      td.textContent = beschriftung;
    } else if (th.dataset.dbListField) {
      td.className = 'db-list-col-field';
      td.dataset.dbListField = th.dataset.dbListField;
    } else {
      td.className = 'db-list-col-readonly';
    }
    tr.appendChild(td);
  }
  tbody.prepend(tr);
  return { tr, aktionen };
}

/**
 * Entfernt die Zeile einer Neuanlage samt dem Block darunter.
 *
 * @param {HTMLTableRowElement} tr
 */
export function entferneNeueZeile(tr) {
  const block = tr.nextElementSibling;
  if (block && block.classList.contains('db-list-row-block')) block.remove();
  tr.remove();
}

/**
 * Der Ablauf einer Neuanlage (Festlegung 3): die Zeile oben im Gitter, die
 * Kennung über `database:neuanlage`, danach der leere Stand und die
 * Feld-Elemente über das Zeilen-Modul. Gezogen wird beim Eröffnen wie in der
 * Einzel-Maske (`neuerDatensatz`); eine nie gespeicherte Neuanlage lässt die
 * Kennung verbraucht (E5.1).
 *
 * @param {object} p
 * @param {HTMLElement} p.container Das Element `div.db-list`.
 * @param {string} p.tabellenPfad Pfad der Tabellen-Datei.
 * @param {Function} p.t Übersetzung.
 * @param {(params: object) => Promise<object>} [p.neuanlage] Kanal `database:neuanlage`.
 * @param {(key: string, mehr?: object) => void} p.hinweis Hinweis in der
 *   Statuszeile; `mehr` trägt Text, Dauer und Fehler-Kennzeichen.
 * @param {object} p.kern Der Kern des Zeilen-Moduls: `frei()` (keine Zeile in
 *   Bearbeitung, alter Block vergessen), `oeffne(tr, info)` (Zustand im Beginn),
 *   `gilt(zustand)`, `entferne(zustand)` und `lade(zustand)`.
 * @returns {Promise<void>}
 */
export async function eroeffneNeuanlage({ container, tabellenPfad, t, neuanlage, hinweis, kern }) {
  const table = container ? container.querySelector('table.db-list-table') : null;
  if (!table || !tabellenPfad || typeof neuanlage !== 'function' || !kern.frei()) return;
  const neu = baueNeueZeile(table, t('database.list.newRow'));
  if (!neu) return;
  // Ohne Aktions-Zelle hätten «Speichern» und «Abbrechen» keinen Ort.
  if (!neu.aktionen) {
    neu.tr.remove();
    return;
  }
  const zustand = kern.oeffne(neu.tr, {
    tabellenPfad,
    kennung: null,
    aktionen: neu.aktionen,
    neu: true,
  });
  let ergebnis;
  try {
    ergebnis = await neuanlage({ tabelle: tabellenPfad });
  } catch {
    ergebnis = null;
  }
  if (!kern.gilt(zustand)) return;
  if (!ergebnis || ergebnis.ok !== true || typeof ergebnis.kennung !== 'string') {
    const kartei = !!ergebnis && ergebnis.code === LAGE_KARTEI;
    const schluessel = kartei ? schluesselSpalte(neu.tr, ergebnis) : null;
    if (schluessel !== null) {
      // 4T-002530: ohne Kennung weiter; die Karteikarte entsteht beim Speichern.
      zustand.kartei = { schluessel };
      await kern.lade(zustand);
      return;
    }
    // 4T-002530: Die Zeile kann keinen Namen liefern; der Satz nennt den Weg
    // über «Neue Karteikarte». Jede andere Abweisung behält den allgemeinen Satz.
    const satz = () =>
      t('database.auftrag.auftragKarteiTabelle').replace('{tabelle}', () =>
        tabellenName(tabellenPfad),
      );
    if (kartei) hinweis('database.form.newFailed', { text: satz(), duration: 6000, error: true });
    else hinweis('database.form.newFailed');
    kern.entferne(zustand);
    return;
  }
  zustand.kennung = ergebnis.kennung;
  await kern.lade(zustand);
}
