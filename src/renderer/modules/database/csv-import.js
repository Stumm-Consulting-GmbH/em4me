// 4T-002635 (Epic 3E-000268, Story 4S-001208, F1 A, F3 A, F5 A): Einlesen einer
// CSV-Datei in eine Tabelle, die Seite der Oberfläche.
//
// **Drei Wege, ein Ablauf.** Der Handgriff «CSV einlesen…» an der Tabelle in der
// Übersicht der Datenbank kennt seine Tabelle; das Kommando und der Eintrag
// unter Datei → Weitere Datei-Funktionen → Importieren fragen zuerst nach ihr.
// Den Öffnen-Dialog zeigt der Haupt-Prozess (S3); hierher kommen die
// Vorgangs-Kennung, der Dateiname und der Plan ohne Werte der Zeilen.
//
// **Vorschau, dann Bericht im selben Dialog** (F5 A, Vorbild
// `views/setup-import.js`): Trennzeichen (änderbar, bildet den Plan neu),
// Zuordnung der Spalten, Zahl der Zeilen, die angelegt und die abgewiesen
// würden, je Grund mit den ersten Fällen, dazu die Zahlen-Schreibweise der
// Datei (änderbar) und die Zahl umgeschriebener Werte (4T-002636). Vor «Einlesen» ist nichts
// geschrieben. Nach dem Einlesen derselbe Dialog als Bericht mit «Abgewiesene
// Zeilen sichern…». Hat sich der Stand zwischen Vorschau und Einlesen geändert,
// zeigt der Dialog den neu gebildeten Plan mit einem Satz dazu.
//
// **Bauform des Dialogs** wie beim Ausgeben (`csv-export.js`): zur Laufzeit
// gebaut, mit den Klassen der festen Dialoge. Jeder Ausgang des Dialogs gibt
// den Vorgang im Haupt-Prozess frei.
//
// **Aus-Zustand:** Jeder Weg prüft zuerst das Tor der Erweiterung «Datenbank»;
// der Knopf entsteht nur in der Übersicht, die selbst hinter dem Tor liegt.
'use strict';

import { currentDictionary, t } from '../../i18n.js';
import { loeseLageAuf } from '../../../shared/database/auftrag-text.js';
import { api } from '../app/api.js';
import { showStatusbarHint } from '../views/views.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { datenbankAuskunft } from './datenbank-bereich.js';
// 4T-002637: Haken «Kennungen der Datei übernehmen», Kennungen und Dateinamen.
import { kennungenHaken, kennungenUndNamen } from './csv-import-kennungen.js';
// 4T-002675: Wahl der Zahlen-Schreibweise samt mehrdeutiger Zahl, eigenes Modul.
import { schreibweiseZeile } from './csv-import-schreibweise.js';

// Die Trennzeichen des Lesers, je mit ihrem Text-Schlüssel.
const TRENNZEICHEN = Object.freeze([
  [';', 'database.csvExport.delimiterSemicolon'],
  [',', 'database.csvExport.delimiterComma'],
  ['\t', 'database.csvExport.delimiterTab'],
  ['|', 'database.csvImport.delimiterPipe'],
]);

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

// Ein Text in Einzahl oder Mehrzahl.
function zahlText(key, n, angaben = {}) {
  return setze(t(`${key}.${n === 1 ? 'one' : 'other'}`), { n, ...angaben });
}

function knopf(className, text, primaer = false) {
  const k = el('button', `btn${primaer ? ' btn-primary' : ''} ${className}`, text);
  k.type = 'button';
  return k;
}

function meldeFehler(antwort) {
  if (!antwort || antwort.canceled) return;
  const key = `database.csvImport.error.${antwort.code}`;
  const roh = t(key) !== key ? t(key) : t('database.csvImport.error.unavailable');
  const dateien = Array.isArray(antwort.dateien) ? antwort.dateien.join(', ') : '';
  const text = setze(roh, { dateien, datei: antwort.datei || '' });
  showStatusbarHint(key, { text, duration: 6000, error: true });
}

function hatSchluessel(key) {
  const dict = currentDictionary();
  return !!dict && Object.prototype.hasOwnProperty.call(dict, key);
}

// 4T-002688: Der Satz zu einem Auftrag, der vor dem Schreiben gescheitert ist,
// mit dem Text seiner Lage. Den Text setzt `auftrag-text.js` ein, dieselbe
// Stelle wie für Maske und Karteikarte: Tabellen als Namen, Listen mit «und»,
// kein nackter Platzhalter; ohne bekannten Code der allgemeine Satz.
function auftragsSatz(antwort) {
  const lage = loeseLageAuf(
    {
      code: antwort.lage,
      tabelle: antwort.tabelle,
      tabellen: antwort.tabellen,
      datei: antwort.datei,
    },
    { t, hat: hatSchluessel },
  );
  return setze(t('database.csvImport.error.csvAuftragGescheitert'), { lage: lage.text });
}

// Ein Kanal-Aufruf, der nie wirft.
async function rufe(name, params) {
  try {
    return await api[name](params);
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

// --- Inhalt des Dialogs ---------------------------------------------------------

function spaltenText(spalte) {
  const name = spalte.name === '' ? t('database.csvImport.column.empty') : spalte.name;
  if (spalte.art === 'feld')
    return setze(t('database.csvImport.column.field'), { spalte: name, feld: spalte.feld });
  if (spalte.art === 'kennung') return setze(t('database.csvImport.column.id'), { spalte: name });
  return setze(t('database.csvImport.column.none'), { spalte: name });
}

function liste(className, eintraege) {
  const ul = el('ul', className);
  for (const eintrag of eintraege) ul.appendChild(el('li', null, eintrag));
  return ul;
}

// Zahlen und Gründe; in der Vorschau in der Ankündigungs-, im Bericht in der
// Vollzugsform.
function zahlen(plan, bericht) {
  const teil = el('div', 'db-csv-import-counts');
  const praefix = bericht ? 'database.csvImport.done' : 'database.csvImport.preview';
  teil.appendChild(el('p', 'db-csv-import-created', zahlText(`${praefix}.create`, plan.angelegt)));
  teil.appendChild(
    el('p', 'db-csv-import-rejected', zahlText(`${praefix}.reject`, plan.abgewiesen)),
  );
  // Umgeschriebene Werte der angelegten Zeilen (4T-002636); null zeigt nichts.
  if (plan.umgeschrieben > 0)
    teil.appendChild(
      el('p', 'db-csv-import-converted', zahlText(`${praefix}.converted`, plan.umgeschrieben)),
    );
  for (const zeile of kennungenUndNamen(plan, bericht)) teil.appendChild(zeile);
  if (plan.gruende.length > 0) {
    teil.appendChild(
      liste(
        'db-csv-import-reasons',
        plan.gruende.map((g) =>
          setze(t('database.csvImport.reasonLine'), {
            n: g.anzahl,
            zeilen: g.faelle.join(', '),
            grund: g.grund,
          }),
        ),
      ),
    );
  }
  return teil;
}

function vorschauInhalt(plan, hinweis, beiSchreibweise, beiKennungen) {
  const teil = el('div', 'db-csv-import-preview');
  if (hinweis) teil.appendChild(el('p', 'settings-hint db-csv-import-changed', hinweis));
  if (plan.formatFehler.length > 0 || plan.meldungen.length > 0) {
    teil.appendChild(
      el('p', 'db-csv-import-format-heading', t('database.csvImport.formatHeading')),
    );
    teil.appendChild(
      liste('db-csv-import-format', [
        ...plan.formatFehler.map((f) =>
          setze(t('database.csvImport.formatLine'), { zeile: f.zeile, text: f.text }),
        ),
        ...plan.meldungen,
      ]),
    );
  }
  if (plan.spalten.length > 0) {
    teil.appendChild(el('p', null, t('database.csvImport.columnsHeading')));
    teil.appendChild(liste('db-csv-import-columns', plan.spalten.map(spaltenText)));
  }
  if (plan.felderOhneSpalte.length > 0)
    teil.appendChild(
      el(
        'p',
        'settings-hint db-csv-import-fields-without',
        setze(t('database.csvImport.fieldsWithoutColumn'), {
          felder: plan.felderOhneSpalte.join(', '),
        }),
      ),
    );
  if (plan.zahlSchreibweise)
    teil.appendChild(schreibweiseZeile(plan.zahlSchreibweise, beiSchreibweise));
  const haken = kennungenHaken(plan, beiKennungen);
  if (haken) teil.appendChild(haken);
  // 4T-002675: Ohne die nötige Wahl der Zahlen-Schreibweise ist nichts geprüft;
  // statt der Zahlen steht dann allein die Zeile mit dem Beispiel da.
  if (plan.formatFehler.length === 0 && plan.geprueft !== false)
    teil.appendChild(zahlen(plan, false));
  return teil;
}

// --- Der Dialog -------------------------------------------------------------------

// Die Sätze der Lauf-Anzeige je Art des Laufs.
const LAUF_TEXTE = Object.freeze({
  vorschau: 'database.csvImport.busy.preview',
  anwenden: 'database.csvImport.busy.apply',
});

/**
 * Setzt die Lauf-Anzeige des Dialogs: Während die Vorschau gebildet wird oder
 * das Anwenden läuft, steht ein Satz da, und «Einlesen» und die Wahl des
 * Trennzeichens sind gesperrt; «Abbrechen» ist allein während des Anwendens
 * gesperrt, weil sich ein laufender Auftrag nicht abbrechen lässt. Ohne Lauf
 * ist «Einlesen» frei, wenn der Plan einlesbar ist.
 *
 * @param {{lauf: HTMLElement, trenner: HTMLSelectElement, ok?: HTMLButtonElement|null,
 *   abbrechen?: HTMLButtonElement|null, koerper?: HTMLElement|null}} teile Die
 *   Elemente des Dialogs; im Körper steht die Wahl der Zahlen-Schreibweise.
 * @param {'vorschau'|'anwenden'|null} art Die Art des Laufs, null ohne Lauf.
 * @param {boolean} einlesbar Ist der gezeigte Plan einlesbar?
 */
export function setzeLaufAnzeige(teile, art, einlesbar) {
  const { lauf, trenner, ok, abbrechen, koerper } = teile;
  lauf.hidden = art === null;
  lauf.textContent = art === null ? '' : t(LAUF_TEXTE[art]);
  trenner.disabled = art !== null;
  // Die Wahl der Zahlen-Schreibweise sperrt mit dem Trennzeichen (4T-002636).
  const zahlWahl = koerper ? koerper.querySelector('.db-csv-import-number-format') : null;
  if (zahlWahl) zahlWahl.disabled = art !== null;
  // 4T-002637: ebenso der Haken «Kennungen der Datei übernehmen».
  const haken = koerper ? koerper.querySelector('.db-csv-import-take-ids') : null;
  if (haken) haken.disabled = art !== null;
  if (ok) ok.disabled = art !== null || !einlesbar;
  if (abbrechen) abbrechen.disabled = art === 'anwenden';
}

/**
 * Zeigt Vorschau und Bericht eines Vorgangs. Die Vorschau bildet der Dialog
 * selbst, mit Lauf-Anzeige. Löst sich auf, wenn der Dialog geschlossen ist; der
 * Vorgang ist dann im Haupt-Prozess freigegeben.
 *
 * @param {{vorgang: string, datei: string, trennzeichen: string}} p
 * @returns {Promise<boolean>} true, wenn eingelesen wurde.
 */
function zeigeEinleseDialog({ vorgang, datei, trennzeichen }) {
  const modal = el('div', 'bookmark-modal db-csv-import-modal');
  const hintergrund = el('div', 'bookmark-modal-backdrop');
  const inhalt = el('div', 'bookmark-modal-content db-csv-import-content');
  inhalt.setAttribute('role', 'dialog');
  inhalt.setAttribute('aria-modal', 'true');
  inhalt.setAttribute('aria-labelledby', 'db-csv-import-title');
  const titel = el('h2', null, t('database.csvImport.title'));
  titel.id = 'db-csv-import-title';
  const dateiZeile = el(
    'p',
    'db-csv-import-file',
    setze(t('database.csvImport.fileLabel'), { datei }),
  );
  const trenner = el('select', 'db-csv-import-delimiter');
  for (const [wert, key] of TRENNZEICHEN) {
    const option = el('option', null, t(key));
    option.value = wert;
    trenner.appendChild(option);
  }
  trenner.value = trennzeichen;
  const trennerZeile = el('div', 'settings-row db-csv-import-row');
  const label = el('label', null, t('database.csvExport.delimiterLabel'));
  label.appendChild(trenner);
  trennerZeile.appendChild(label);
  const koerper = el('div', 'db-csv-import-body');
  const lauf = el('p', 'settings-hint db-csv-import-busy');
  lauf.setAttribute('role', 'status');
  lauf.hidden = true;
  const knoepfe = el('div', 'bookmark-modal-buttons');
  const abbrechen = knopf('db-csv-import-cancel', t('dialog.cancel'));
  const ok = knopf('db-csv-import-ok', t('database.csvImport.ok'), true);
  knoepfe.append(abbrechen, ok);
  inhalt.append(titel, dateiZeile, trennerZeile, koerper, lauf, knoepfe);
  modal.append(hintergrund, inhalt);
  const teile = { lauf, trenner, ok, abbrechen, koerper };

  let plan = null;
  // Die vom Anwender gewählte Zahlen-Schreibweise, null solange der Vorschlag gilt.
  let schreibweise = null;
  // 4T-002637: der Haken «Kennungen der Datei übernehmen», in der Vorgabe nicht gesetzt.
  let kennungenUebernehmen = false;
  let eingelesen = false;
  let laeuft = null;
  let offen = true;
  // 4T-002688: Das Schreiben hat begonnen; «Einlesen» bleibt danach gesperrt.
  let unterbrochen = false;
  const setzeLauf = (art) => {
    laeuft = art;
    setzeLaufAnzeige(teile, art, !unterbrochen && !!(plan && plan.einlesbar));
  };

  return new Promise((resolve) => {
    const schliesse = () => {
      // Ein laufender Auftrag lässt sich nicht abbrechen.
      if (!offen || laeuft === 'anwenden') return;
      offen = false;
      modal.removeEventListener('keydown', beiTaste, true);
      modal.remove();
      void rufe('databaseCsvImportClose', { vorgang });
      resolve(eingelesen);
    };
    const beiTaste = (ereignis) => {
      if (ereignis.key !== 'Escape') return;
      ereignis.preventDefault();
      ereignis.stopPropagation();
      schliesse();
    };

    const zeigeVorschau = (hinweis) => {
      trenner.value = plan.trennzeichen;
      koerper.replaceChildren(
        vorschauInhalt(
          plan,
          hinweis,
          (wert) => {
            schreibweise = wert;
            void plane(trenner.value);
          },
          (gesetzt) => {
            kennungenUebernehmen = gesetzt;
            void plane(trenner.value);
          },
        ),
      );
      setzeLauf(null);
    };

    const zeigeBericht = (bericht) => {
      setzeLauf(null);
      trenner.disabled = true;
      titel.textContent = t('database.csvImport.reportTitle');
      koerper.replaceChildren(zahlen(bericht, true));
      const elemente = [];
      if (bericht.abgewiesen > 0) {
        const sichern = knopf('db-csv-import-save-rejected', t('database.csvImport.saveRejected'));
        sichern.addEventListener('click', () => void sichereAbgewiesene());
        elemente.push(sichern);
      }
      const zu = knopf('db-csv-import-close', t('dialog.close'), true);
      zu.addEventListener('click', schliesse);
      elemente.push(zu);
      knoepfe.replaceChildren(...elemente);
    };

    // Bildet die Vorschau mit dem gewählten Trennzeichen; ein Fehlschlag beim
    // ersten Mal schließt den Dialog, danach bleibt die letzte Vorschau stehen.
    const plane = async (zeichen) => {
      // 4T-002688: Nach begonnenem Schreiben gibt es keine Vorschau mehr; der
      // Satz bleibt stehen, auch wenn ein Ereignis die Wahl noch erreicht.
      if (unterbrochen) return;
      setzeLauf('vorschau');
      const antwort = await rufe('databaseCsvImportPlan', {
        vorgang,
        trennzeichen: zeichen,
        angaben: {
          ...(schreibweise === null ? {} : { zahlSchreibweise: schreibweise }),
          ...(kennungenUebernehmen ? { kennungenUebernehmen: true } : {}),
        },
      });
      if (!offen || unterbrochen) return;
      if (antwort.ok !== true) {
        meldeFehler(antwort);
        if (plan === null) {
          setzeLauf(null);
          schliesse();
        } else zeigeVorschau(null);
        return;
      }
      plan = antwort.plan;
      zeigeVorschau(null);
    };

    // 4T-002688: Nach begonnenem Schreiben steht allein der Satz da; «Einlesen»
    // und die Wahlen sind gesperrt, «Schließen» bleibt. Die Übersicht frischt
    // sich danach auf, weil sich die Tabelle geändert haben kann.
    const zeigeUnterbrochen = () => {
      unterbrochen = true;
      eingelesen = true;
      koerper.replaceChildren(
        el(
          'p',
          'settings-hint db-csv-import-interrupted',
          t('database.csvImport.error.csvSchreibenBegonnen'),
        ),
      );
      setzeLauf(null);
      trenner.disabled = true;
      abbrechen.textContent = t('dialog.close');
    };

    const einlesen = async () => {
      if (laeuft !== null || unterbrochen || !plan || !plan.einlesbar) return;
      setzeLauf('anwenden');
      const antwort = await rufe('databaseCsvImportApply', {
        vorgang,
        trennzeichen: plan.trennzeichen,
        // Das Anwenden bekommt die gezeigte Schreibweise ausdrücklich mit.
        angaben: {
          ...(plan.zahlSchreibweise && plan.zahlSchreibweise.wert !== null
            ? { zahlSchreibweise: plan.zahlSchreibweise.wert }
            : {}),
          ...(plan.kennungenUebernehmen ? { kennungenUebernehmen: true } : {}),
        },
        signatur: plan.signatur,
      });
      setzeLauf(null);
      if (antwort.ok === true) {
        eingelesen = true;
        zeigeBericht(antwort.bericht);
        return;
      }
      if (antwort.code === 'csvSchreibenBegonnen') {
        zeigeUnterbrochen();
        return;
      }
      // Vor dem Schreiben gescheitert: die Vorschau bleibt, ein neuer Versuch geht.
      if (antwort.code === 'csvAuftragGescheitert') {
        zeigeVorschau(auftragsSatz(antwort));
        return;
      }
      if (antwort.plan) {
        plan = antwort.plan;
        zeigeVorschau(t(`database.csvImport.error.${antwort.code}`));
        return;
      }
      meldeFehler(antwort);
    };

    const sichereAbgewiesene = async () => {
      const antwort = await rufe('databaseCsvImportSaveRejected', { vorgang });
      if (antwort.ok !== true) {
        meldeFehler(antwort);
        return;
      }
      const text = zahlText('database.csvImport.saved', antwort.zeilen, { datei: antwort.datei });
      showStatusbarHint('database.csvImport.saved.other', { text, duration: 4000 });
    };

    abbrechen.addEventListener('click', schliesse);
    ok.addEventListener('click', () => void einlesen());
    trenner.addEventListener('change', () => void plane(trenner.value));
    hintergrund.addEventListener('click', schliesse);
    modal.addEventListener('keydown', beiTaste, true);
    document.body.appendChild(modal);
    void plane(trennzeichen);
    setTimeout(() => abbrechen.focus(), 0);
  });
}

/**
 * Fragt nach der Tabelle (Kommando und Datei-Menü).
 *
 * @param {Array<{name: string, path: string}>} tabellen
 * @returns {Promise<string|null>} Pfad der Tabelle, null bei Abbruch.
 */
export function zeigeTabellenWahl(tabellen) {
  const modal = el('div', 'bookmark-modal db-csv-import-modal');
  const hintergrund = el('div', 'bookmark-modal-backdrop');
  const inhalt = el('div', 'bookmark-modal-content db-csv-import-content');
  inhalt.setAttribute('role', 'dialog');
  inhalt.setAttribute('aria-modal', 'true');
  inhalt.appendChild(el('h2', null, t('database.csvImport.title')));
  const wahl = el('select', 'db-csv-import-table');
  for (const eintrag of tabellen) {
    const option = el('option', null, eintrag.name);
    option.value = eintrag.path;
    wahl.appendChild(option);
  }
  const zeile = el('div', 'settings-row db-csv-import-row');
  const label = el('label', null, t('database.csvExport.tableLabel'));
  label.appendChild(wahl);
  zeile.appendChild(label);
  const knoepfe = el('div', 'bookmark-modal-buttons');
  const abbrechen = knopf('db-csv-import-cancel', t('dialog.cancel'));
  const weiter = knopf('db-csv-import-choose', t('database.csvImport.chooseFile'), true);
  knoepfe.append(abbrechen, weiter);
  inhalt.append(zeile, knoepfe);
  modal.append(hintergrund, inhalt);
  return new Promise((resolve) => {
    const schliesse = (ergebnis) => {
      modal.removeEventListener('keydown', beiTaste, true);
      modal.remove();
      resolve(ergebnis);
    };
    const beiTaste = (ereignis) => {
      if (ereignis.key !== 'Escape') return;
      ereignis.preventDefault();
      ereignis.stopPropagation();
      schliesse(null);
    };
    abbrechen.addEventListener('click', () => schliesse(null));
    hintergrund.addEventListener('click', () => schliesse(null));
    weiter.addEventListener('click', () => schliesse(wahl.value));
    modal.addEventListener('keydown', beiTaste, true);
    document.body.appendChild(modal);
    setTimeout(() => wahl.focus(), 0);
  });
}

// Was nach einem geglückten Einlesen geschieht, eingetragen von der Übersicht der
// Datenbank (`datenbank-uebersicht-seite.js`). Eingetragen statt importiert, weil
// die Übersicht dieses Modul für ihren Handgriff einbindet.
let nachEinlesen = null;

/**
 * Trägt ein, was nach einem geglückten Einlesen geschieht, gleich über welchen
 * Bedienort (Handgriff, Kommando, Datei-Menü) es gestartet wurde.
 *
 * @param {(() => void)|null} fn
 */
export function setzeNachEinlesen(fn) {
  nachEinlesen = typeof fn === 'function' ? fn : null;
}

/**
 * Liest eine CSV-Datei in eine Tabelle ein. Ohne Tabelle fragt ein Dialog nach
 * ihr (Kommando und Datei-Menü), mit Tabelle nicht (Handgriff in der Übersicht).
 *
 * @param {{name: string, path: string}|null} [eintrag] Die Tabelle aus der Übersicht.
 * @returns {Promise<void>}
 */
export async function csvInTabelleEinlesen(eintrag = null) {
  if (!isExtensionActive('database')) return;
  let tabelle = eintrag ? eintrag.path : null;
  if (!tabelle) {
    const auskunft = await datenbankAuskunft();
    const tabellen = (auskunft.tabellen || []).filter(
      (e) => e && typeof e.path === 'string' && e.path,
    );
    if (tabellen.length === 0) {
      showStatusbarHint('database.csvImport.noTables', { duration: 3000, error: true });
      return;
    }
    tabelle = await zeigeTabellenWahl(tabellen);
    if (!tabelle) return;
  }
  const offen = await rufe('databaseCsvImportOpen', { tabelle });
  if (offen.ok !== true) {
    meldeFehler(offen);
    return;
  }
  // Der Dialog steht sofort und bildet die Vorschau selbst, mit Lauf-Anzeige.
  const eingelesen = await zeigeEinleseDialog({
    vorgang: offen.vorgang,
    datei: offen.datei,
    trennzeichen: offen.trennzeichen,
  });
  // Ein Weg für alle drei Bedienorte: Die Übersicht frischt sich auf, wenn sie offen ist.
  if (eingelesen && nachEinlesen !== null) nachEinlesen();
}

/**
 * Der Handgriff «CSV einlesen…» an einer Tabelle der Übersicht.
 *
 * @param {{eintrag: object}} p Der Eintrag der Tabelle.
 * @returns {HTMLButtonElement|null} null für eine Tabelle ohne Pfad.
 */
export function csvImportKnopf({ eintrag }) {
  if (!eintrag || typeof eintrag.path !== 'string' || eintrag.path === '') return null;
  const k = el('button', 'db-overview-import-csv', t('database.csvImport.action'));
  k.type = 'button';
  k.addEventListener('click', () => void csvInTabelleEinlesen(eintrag));
  return k;
}
