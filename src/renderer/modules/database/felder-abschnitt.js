// 4T-002534 (Epic 3E-000267, F1 A, F3 B, F4 A): Der Abschnitt «Felder» auf der
// Übersichts-Seite der Datenbank — die Felder einer Tabelle in ihrer Reihenfolge
// mit Typ, dazu die Handgriffe «Feld hinzufügen», «Nach oben» und «Nach unten».
//
// **Jeder Handgriff zeigt zuerst die Vorschau** (Kanal `database:schemaVorschau`):
// Zahl der Datensätze, die Dateien, die geschrieben würden, gegebenenfalls das
// Angebot, einen Vorgabewert in die vorhandenen Datensätze zu übernehmen, und die
// Zahl der Datensätze, die dadurch neu regelwidrig würden. Ausgeführt wird erst
// nach «Ausführen» (Kanal `database:schemaAusfuehren`); «Abbrechen» ändert
// nichts. Die folgenden Tasks des Epics fügen ihre Handgriffe hier an.
//
// 4T-002535 (F5 A): «Umbenennen» je Feld, mit dem neuen Namen und einer Vorschau,
// die jede Fundstelle nennt (`felder-fundstellen.js`).
//
// 4T-002536 (F7 A, S8): «Typ ändern» je Feld, mit dem neuen Typ und beim
// Datensatz-Verweis der Ziel-Tabelle; die Vorschau nennt die ungültigen Werte und
// die entfallenden Angaben (`felder-typ-wechsel.js`). Kein Wert wird umgeschrieben.
//
// 4T-002537 (F8 B, S5): «Löschen» je Feld; die Vorschau nennt die gefüllten Werte,
// den Wegfall von Schlüssel und Anzeige-Form und jede Verwendung
// (`felder-loeschen.js`).
//
// 4T-002538 (F1 A, F9 A): «Pflicht-Angabe setzen» je Feld; die Vorschau nennt die
// Zahl der Datensätze, die dadurch regelwidrig werden (`felder-pflicht.js`).
//
// 4T-002772 (E7): Ein Feld aus dem Paket trägt in der Liste die Kennzeichnung
// «geliefert». Die Vorschau eines Handgriffs steht seither in
// `felder-vorschau.js` und nennt dort beim Umbenennen, Typ-Wechsel und Löschen
// eines gelieferten Feldes die Herkunft.
//
// **Ein eigenes Modul mit eigenem Zustand**, nach dem Muster der Abschnitte
// «Verwendet von» und «Änderungen der Definition»: Die Seite ruft den Knopf je
// Tabellen-Zeile und das Zeichnen; beides bekommt ihr Neu-Zeichnen als Rückruf.
// Gelesen wird auf Anforderung, und das Ergebnis verschwindet beim Neu-Öffnen.
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { loeschenFormular } from './felder-loeschen.js';
import { pflichtFormular, pflichtErledigt } from './felder-pflicht.js';
// 4T-002772 (E7): Die Vorschau eines Handgriffs steht in einem eigenen Modul.
import { vorschauBlock, istGeliefert } from './felder-vorschau.js';
import { DB_ORIGIN_KEY, DB_ORIGIN_PACKAGE } from '../../../shared/database/table-definition.js';

const PRAEFIX = 'database.fields.';

// Die Spalten-Typen der Definition, in der Reihenfolge des Formats.
const TYPEN = ['string', 'multiline', 'number', 'boolean', 'date', 'time', 'link', 'record'];

const zustand = {
  tabelle: null,
  felder: null,
  laeuft: false,
  fehler: false,
  formular: null,
  umbenennen: null,
  typWechsel: null,
  loeschen: null,
  pflicht: null,
  vorschau: null,
  meldung: null,
  anfrage: 0,
  vorschauAnfrage: 0,
  zeichneNeu: null,
};

/** Verwirft den Abschnitt (Neu-Öffnen der Seite). */
export function verwirfFelder() {
  zustand.tabelle = null;
  zustand.felder = null;
  zustand.laeuft = false;
  zustand.fehler = false;
  zustand.formular = null;
  zustand.umbenennen = null;
  zustand.typWechsel = null;
  zustand.loeschen = null;
  zustand.pflicht = null;
  zustand.vorschau = null;
  zustand.meldung = null;
  zustand.anfrage += 1;
}

function neuZeichnen() {
  if (typeof zustand.zeichneNeu === 'function') zustand.zeichneNeu();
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

/**
 * Holt die Felder einer Tabelle und zeigt den Abschnitt.
 *
 * @param {{name: string, path: string}} eintrag Die Tabellen-Zeile.
 * @param {Function} [zeichneNeu] Neu-Zeichnen der Seite.
 * @param {{hinzufuegen?: boolean, umbenennen?: boolean, typWechsel?: boolean,
 *   loeschen?: boolean, pflicht?: boolean}} [optionen] Das Formular «Feld
 *   hinzufügen», «Umbenennen», «Typ ändern», «Löschen» oder «Pflicht-Angabe
 *   setzen» gleich öffnen.
 * @returns {Promise<void>}
 */
export async function starteFelder(eintrag, zeichneNeu, optionen = {}) {
  if (typeof zeichneNeu === 'function') zustand.zeichneNeu = zeichneNeu;
  zustand.anfrage += 1;
  const nummer = zustand.anfrage;
  zustand.tabelle = { name: eintrag.name, path: eintrag.path };
  zustand.laeuft = true;
  zustand.fehler = false;
  zustand.vorschau = null;
  if (!optionen.behalteMeldung) zustand.meldung = null;
  zustand.formular = optionen.hinzufuegen ? leeresFormular() : null;
  zustand.umbenennen = optionen.umbenennen ? { name: null, neu: '' } : null;
  zustand.typWechsel = optionen.typWechsel ? { name: null, typ: null, ziel: '' } : null;
  zustand.loeschen = optionen.loeschen ? { name: null } : null;
  zustand.pflicht = optionen.pflicht ? { name: null } : null;
  neuZeichnen();
  let antwort;
  try {
    antwort = await api.databaseTable({ filePath: eintrag.path, tabelle: eintrag.path });
  } catch {
    antwort = null;
  }
  if (nummer !== zustand.anfrage) return;
  zustand.laeuft = false;
  const gelesen = antwort && antwort.gefunden && Array.isArray(antwort.fields);
  // 4T-002772 (E7): Die Herkunft aus dem Paket bleibt am Feld, für Kennzeichnung und Vorschau.
  zustand.felder = gelesen
    ? antwort.fields.map((f) => ({
        name: f.name,
        type: f.type,
        ...(istGeliefert([f], f.name) ? { [DB_ORIGIN_KEY]: DB_ORIGIN_PACKAGE } : {}),
      }))
    : null;
  zustand.fehler = !gelesen;
  neuZeichnen();
}

function leeresFormular() {
  return { name: '', typ: 'string', stelle: null, beschriftung: '', vorgabe: '' };
}

/**
 * Der Knopf «Felder» einer Tabellen-Zeile; eine Tabelle ohne Pfad bekommt keinen.
 *
 * @param {{eintrag: object, zeichneNeu: Function}} p
 * @returns {HTMLButtonElement|null}
 */
export function felderKnopf({ eintrag, zeichneNeu }) {
  zustand.zeichneNeu = zeichneNeu;
  if (!eintrag || typeof eintrag.path !== 'string' || eintrag.path === '') return null;
  const knopf = el('button', 'db-overview-fields', txt('action'));
  knopf.type = 'button';
  knopf.addEventListener('click', () => void starteFelder(eintrag, zeichneNeu));
  return knopf;
}

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

function knopf(className, key, handler) {
  const k = el('button', className, txt(key));
  k.type = 'button';
  k.addEventListener('click', handler);
  return k;
}

// --- Vorschau und Ausführung ------------------------------------------------------------

// Der Satz einer Abweisung; ein unbekannter Code fällt auf den allgemeinen.
export function abweisungsText(antwort) {
  const a = antwort && typeof antwort === 'object' ? antwort : {};
  const key = `${PRAEFIX}error.${a.code}`;
  const roh = t(key);
  const satz = roh === key ? t(PRAEFIX + 'error.other') : roh;
  const k = a.konflikt || {};
  return setzeEin(satz, {
    feld: a.feld || '',
    dateien: Array.isArray(a.dateien) ? a.dateien.join(', ') : '',
    datei: a.datei || '',
    angaben: Array.isArray(a.hinweise) ? a.hinweise.join(', ') : '',
    benutzer: k.benutzer || '?',
    rechner: k.rechner || '?',
    zeitpunkt: k.zeitpunkt || '?',
  });
}

// Nacharbeit 4T-002534 (Befund aus DB-SCH-06 vom 2026-11-05): Der Editor meldet
// einen ungespeicherten Stand dem Hauptprozess verzögert (300 ms). Ein Handgriff
// unmittelbar nach dem Tippen fand den Puffer dort noch nicht, und die Abweisung
// «ungespeicherte Änderungen» blieb aus. Vor jedem Schema-Auftrag werden die
// ausstehenden Meldungen aller geänderten Reiter sofort abgeschickt (Muster
// `flushPendingBuffers` vor einem Inhalts-Schritt eines Workflows). Geholt wird
// über die Einspeisung `initFelderAbschnitt` aus `views/pane-render.js`, weil
// dieses Modul weder Editor noch Zustand importieren darf (Muster der Kartei-Sichten);
// ohne Einspeisung, etwa in einer Prüfdatei, wird nichts gemeldet.
let pufferMelden = async () => {};

/**
 * Speist die Meldung der ungespeicherten Stände ein.
 *
 * @param {{meldePuffer?: () => Promise<unknown>}} umgebung
 */
export function initFelderAbschnitt({ meldePuffer } = {}) {
  if (typeof meldePuffer === 'function') pufferMelden = meldePuffer;
}

async function meldeUngespeicherteStaende() {
  try {
    await pufferMelden();
  } catch {
    // Ohne Meldung gilt der Stand, den der Hauptprozess schon kennt.
  }
}

// Nacharbeit Zweitblick 3E-000267 (Runde 1): Die Vorschau führt ihre Tabelle mit.
// Trifft die Antwort erst nach dem Wechsel auf eine andere Tabelle oder nach einer
// jüngeren Vorschau ein, wird sie verworfen (Muster der Anfrage-Nummer in
// `starteFelder`), damit «Ausführen» nie den Schritt an die falsche Tabelle schickt.
async function zeigeVorschau(schritt, uebernehmen = false) {
  const tabelle = zustand.tabelle;
  if (!tabelle) return;
  zustand.vorschauAnfrage += 1;
  const nummer = zustand.vorschauAnfrage;
  zustand.meldung = null;
  let antwort;
  try {
    await meldeUngespeicherteStaende();
    antwort = await api.databaseSchemaVorschau({
      tabelle: tabelle.path,
      schritt,
      vorgabeUebernehmen: uebernehmen,
    });
  } catch {
    antwort = null;
  }
  if (nummer !== zustand.vorschauAnfrage || zustand.tabelle !== tabelle) return;
  if (!antwort || antwort.ok !== true) {
    zustand.vorschau = null;
    zustand.meldung = { text: abweisungsText(antwort), fehler: true };
  } else {
    zustand.vorschau = { schritt, antwort, uebernehmen, tabelle };
  }
  neuZeichnen();
}

// Die Vorschau verlässt den Zustand vor dem Aufruf: Ein zweiter Klick findet keine
// mehr und schickt den Auftrag nicht ein zweites Mal (Zweitblick, Runde 1).
async function fuehreAus() {
  const v = zustand.vorschau;
  if (!v || zustand.tabelle !== v.tabelle) return;
  const tabelle = v.tabelle;
  zustand.vorschau = null;
  zustand.vorschauAnfrage += 1;
  let antwort;
  try {
    await meldeUngespeicherteStaende();
    antwort = await api.databaseSchemaAusfuehren({
      tabelle: tabelle.path,
      schritt: v.schritt,
      vorgabeUebernehmen: v.uebernehmen,
    });
  } catch {
    antwort = null;
  }
  const meldung =
    !antwort || antwort.ok !== true
      ? { text: abweisungsText(antwort), fehler: true }
      : { text: erledigtText(v.schritt, antwort), fehler: false };
  if (zustand.tabelle !== tabelle) {
    // Die Tabelle ist inzwischen gewechselt: Das Ergebnis wird trotzdem gemeldet,
    // damit eine Abweisung nicht verloren geht, und trägt den Namen seiner Tabelle,
    // weil es unter der Überschrift der neuen steht; neu geladen wird nur die
    // Tabelle, die der Abschnitt gerade zeigt (Zweitblick, Runde 2 und 3).
    zustand.meldung = {
      ...meldung,
      text: txt('afterSwitch', { table: tabelle.name, text: meldung.text }),
    };
    neuZeichnen();
    return;
  }
  if (meldung.fehler) {
    zustand.meldung = meldung;
    neuZeichnen();
    return;
  }
  setzeFormular(null, null);
  zustand.meldung = meldung;
  await starteFelder(tabelle, null, { behalteMeldung: true });
}

function erledigtText(schritt, antwort) {
  if (schritt.art === 'renameField')
    return txt(zahl('rename.done', (antwort.dateien || []).length), {
      feld: schritt.neuerName,
      n: (antwort.dateien || []).length,
    });
  if (schritt.art === 'changeType')
    return txt('changeType.done', { feld: schritt.name, typ: schritt.typ });
  if (schritt.art === 'deleteField')
    return txt(zahl('delete.done', antwort.entfernt || 0), {
      feld: schritt.name,
      n: antwort.entfernt || 0,
    });
  if (schritt.art === 'setRequired') return pflichtErledigt(schritt, antwort);
  return txt(zahl('done', antwort.geschriebeneDatensaetze || 0), {
    n: antwort.geschriebeneDatensaetze || 0,
  });
}

// Setzt genau ein Formular (oder keines) und schließt die übrigen.
function setzeFormular(art, wert) {
  zustand.formular = art === 'formular' ? wert : null;
  zustand.umbenennen = art === 'umbenennen' ? wert : null;
  zustand.typWechsel = art === 'typWechsel' ? wert : null;
  zustand.loeschen = art === 'loeschen' ? wert : null;
  zustand.pflicht = art === 'pflicht' ? wert : null;
}

// Öffnet ein Formular und schließt die übrigen.
function oeffne(art, wert) {
  setzeFormular(art, wert);
  zustand.meldung = null;
  neuZeichnen();
}

function verschiebe(name, richtung) {
  void zeigeVorschau({ art: 'moveField', name, richtung });
}

function schrittAusFormular(f) {
  const stelle = f.stelle === null ? zustand.felder.length : f.stelle;
  const schritt = { art: 'addField', name: f.name.trim(), typ: f.typ, stelle };
  if (f.beschriftung.trim() !== '') schritt.beschriftung = f.beschriftung.trim();
  if (f.vorgabe !== '') schritt.vorgabe = f.vorgabe;
  return schritt;
}

// --- Zeichnen ---------------------------------------------------------------------------

function feldListe(felder) {
  const tabelle = el('table', 'db-overview-table db-fields-table');
  const kopf = el('tr');
  for (const key of ['col.field', 'col.type', 'col.actions'])
    kopf.appendChild(el('th', null, txt(key)));
  const thead = el('thead');
  thead.appendChild(kopf);
  tabelle.appendChild(thead);
  const koerper = el('tbody');
  felder.forEach((feld, i) => {
    const zeile = el('tr', 'db-fields-row');
    const name = el('td', 'db-fields-name', feld.name);
    // 4T-002772 (E7): ein Feld aus dem Paket trägt die Kennzeichnung «geliefert».
    if (istGeliefert([feld], feld.name)) {
      const marke = el('span', 'db-fields-origin', t('database.paketHerkunft.badge'));
      marke.title = t('database.paketHerkunft.badgeTitle');
      name.append(' ', marke);
    }
    zeile.appendChild(name);
    zeile.appendChild(el('td', 'db-fields-type', feld.type || 'string'));
    const aktionen = el('td', 'db-fields-actions');
    const hoch = knopf('db-fields-up', 'moveUp', () => verschiebe(feld.name, 'up'));
    hoch.disabled = i === 0;
    const runter = knopf('db-fields-down', 'moveDown', () => verschiebe(feld.name, 'down'));
    runter.disabled = i === felder.length - 1;
    const umbenennen = knopf('db-fields-rename', 'rename.open', () =>
      oeffne('umbenennen', { name: feld.name, neu: '' }),
    );
    const typ = knopf('db-fields-change-type', 'changeType.open', () =>
      oeffne('typWechsel', { name: feld.name, typ: feld.type || 'string', ziel: '' }),
    );
    const loeschen = knopf('db-fields-delete', 'delete.open', () =>
      oeffne('loeschen', { name: feld.name }),
    );
    const pflicht = knopf('db-fields-required', 'required.open', () =>
      oeffne('pflicht', { name: feld.name }),
    );
    aktionen.append(hoch, runter, umbenennen, typ, loeschen, pflicht);
    zeile.appendChild(aktionen);
    koerper.appendChild(zeile);
  });
  tabelle.appendChild(koerper);
  return tabelle;
}

function eingabe(label, className, wert, beiAenderung) {
  const rahmen = el('label', 'db-fields-input');
  rahmen.appendChild(el('span', null, label));
  const feld = el('input', className);
  feld.type = 'text';
  feld.value = wert;
  feld.addEventListener('input', () => beiAenderung(feld.value));
  rahmen.appendChild(feld);
  return rahmen;
}

function auswahl(label, className, optionen, wert, beiAenderung) {
  const rahmen = el('label', 'db-fields-input');
  rahmen.appendChild(el('span', null, label));
  const feld = el('select', className);
  for (const [w, text] of optionen) {
    const o = el('option', null, text);
    o.value = w;
    feld.appendChild(o);
  }
  feld.value = wert;
  feld.addEventListener('change', () => beiAenderung(feld.value));
  rahmen.appendChild(feld);
  return rahmen;
}

function formular(f) {
  const block = el('div', 'db-fields-add');
  block.appendChild(el('h5', 'db-fields-add-title', txt('add.title')));
  block.appendChild(eingabe(txt('add.name'), 'db-fields-add-name', f.name, (v) => (f.name = v)));
  const typen = TYPEN.map((typ) => [typ, typ]);
  block.appendChild(
    auswahl(txt('add.type'), 'db-fields-add-type', typen, f.typ, (v) => (f.typ = v)),
  );
  const stellen = [['0', txt('add.positionStart')]];
  zustand.felder.forEach((feld, i) =>
    stellen.push([String(i + 1), txt('add.positionAfter', { feld: feld.name })]),
  );
  const stelle = f.stelle === null ? String(zustand.felder.length) : String(f.stelle);
  block.appendChild(
    auswahl(txt('add.position'), 'db-fields-add-position', stellen, stelle, (v) => {
      f.stelle = Number(v);
    }),
  );
  block.appendChild(
    eingabe(txt('add.label'), 'db-fields-add-label', f.beschriftung, (v) => (f.beschriftung = v)),
  );
  block.appendChild(
    eingabe(txt('add.default'), 'db-fields-add-default', f.vorgabe, (v) => (f.vorgabe = v)),
  );
  const aktionen = el('div', 'db-fields-add-actions');
  aktionen.append(
    knopf('db-fields-add-preview', 'add.preview', () => void zeigeVorschau(schrittAusFormular(f))),
    knopf('db-fields-add-cancel', 'cancel', () => {
      zustand.formular = null;
      neuZeichnen();
    }),
  );
  block.appendChild(aktionen);
  return block;
}

// 4T-002535: das Formular «Umbenennen» mit Feld und neuem Namen.
function umbenennenFormular(u) {
  if (u.name === null) u.name = zustand.felder.length > 0 ? zustand.felder[0].name : '';
  const block = el('div', 'db-fields-rename-form');
  block.appendChild(el('h5', 'db-fields-add-title', txt('rename.title')));
  const felder = zustand.felder.map((f) => [f.name, f.name]);
  block.appendChild(
    auswahl(txt('rename.field'), 'db-fields-rename-field', felder, u.name, (v) => (u.name = v)),
  );
  block.appendChild(
    eingabe(txt('rename.newName'), 'db-fields-rename-name', u.neu, (v) => (u.neu = v)),
  );
  const aktionen = el('div', 'db-fields-add-actions');
  const schritt = () => ({ art: 'renameField', name: u.name, neuerName: u.neu.trim() });
  aktionen.append(
    knopf('db-fields-rename-preview', 'add.preview', () => void zeigeVorschau(schritt())),
    knopf('db-fields-rename-cancel', 'cancel', () => {
      zustand.umbenennen = null;
      neuZeichnen();
    }),
  );
  block.appendChild(aktionen);
  return block;
}

// 4T-002536: das Formular «Typ ändern» mit Feld, neuem Typ und, beim
// Datensatz-Verweis, der Ziel-Tabelle.
function typWechselFormular(w) {
  if (w.name === null) w.name = zustand.felder.length > 0 ? zustand.felder[0].name : '';
  if (w.typ === null) {
    const feld = zustand.felder.find((f) => f.name === w.name);
    w.typ = feld && feld.type ? feld.type : 'string';
  }
  const rahmen = el('div', 'db-fields-type-form');
  rahmen.appendChild(el('h5', 'db-fields-add-title', txt('changeType.title')));
  const felder = zustand.felder.map((f) => [f.name, f.name]);
  rahmen.appendChild(
    auswahl(txt('changeType.field'), 'db-fields-type-field', felder, w.name, (v) => (w.name = v)),
  );
  const typen = TYPEN.map((typ) => [typ, typ]);
  rahmen.appendChild(
    auswahl(txt('changeType.type'), 'db-fields-type-new', typen, w.typ, (v) => {
      w.typ = v;
      neuZeichnen();
    }),
  );
  if (w.typ === 'record')
    rahmen.appendChild(
      eingabe(txt('changeType.target'), 'db-fields-type-target', w.ziel, (v) => (w.ziel = v)),
    );
  const schritt = () =>
    w.typ === 'record'
      ? { art: 'changeType', name: w.name, typ: w.typ, zielTabelle: w.ziel.trim() }
      : { art: 'changeType', name: w.name, typ: w.typ };
  const aktionen = el('div', 'db-fields-add-actions');
  aktionen.append(
    knopf('db-fields-type-preview-open', 'add.preview', () => void zeigeVorschau(schritt())),
    knopf('db-fields-type-cancel', 'cancel', () => {
      zustand.typWechsel = null;
      neuZeichnen();
    }),
  );
  rahmen.appendChild(aktionen);
  return rahmen;
}

/**
 * Zeichnet den Abschnitt, sobald eine Tabelle gewählt ist.
 *
 * @param {HTMLElement} wurzel Die Seite.
 */
export function zeichneFelder(wurzel) {
  if (!zustand.tabelle) return;
  const block = el('section', 'db-overview-section db-fields');
  block.appendChild(el('h4', 'db-overview-section-title', t('database.overview.section.fields')));
  block.appendChild(
    el('p', 'db-overview-note db-fields-subject', txt('subject', { table: zustand.tabelle.name })),
  );
  wurzel.appendChild(block);
  if (zustand.meldung)
    block.appendChild(
      el(
        'p',
        zustand.meldung.fehler ? 'db-fields-message db-fields-error' : 'db-fields-message',
        zustand.meldung.text,
      ),
    );
  if (zustand.laeuft) {
    block.appendChild(el('p', 'db-overview-note', txt('running')));
    return;
  }
  if (zustand.fehler || !zustand.felder) {
    block.appendChild(el('p', 'db-overview-empty db-fields-failed', txt('failed')));
    return;
  }
  block.appendChild(feldListe(zustand.felder));
  if (zustand.vorschau) {
    block.appendChild(
      vorschauBlock(zustand.vorschau, {
        felder: zustand.felder,
        neuVorschau: (schritt, uebernehmen) => void zeigeVorschau(schritt, uebernehmen),
        ausfuehren: () => void fuehreAus(),
        abbrechen: () => {
          zustand.vorschau = null;
          neuZeichnen();
        },
      }),
    );
    return;
  }
  if (zustand.umbenennen) block.appendChild(umbenennenFormular(zustand.umbenennen));
  else if (zustand.typWechsel) block.appendChild(typWechselFormular(zustand.typWechsel));
  else if (zustand.loeschen)
    block.appendChild(
      loeschenFormular(zustand.loeschen, zustand.felder, {
        vorschau: (schritt) => void zeigeVorschau(schritt),
        abbrechen: () => oeffne(null, null),
      }),
    );
  else if (zustand.pflicht)
    block.appendChild(
      pflichtFormular(zustand.pflicht, zustand.felder, {
        vorschau: (schritt) => void zeigeVorschau(schritt),
        abbrechen: () => oeffne(null, null),
      }),
    );
  else if (zustand.formular) block.appendChild(formular(zustand.formular));
  else
    block.appendChild(
      knopf('db-fields-add-open', 'add.open', () => oeffne('formular', leeresFormular())),
    );
}
