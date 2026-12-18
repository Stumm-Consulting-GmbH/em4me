// 4T-002775 (Epic 3E-000269): Die Darstellung der Aktualisierung eines
// eingelesenen Pakets im Dialog des Einlesens und der Satz der Übersicht zur
// Marke des Datenschritts. Zuständigkeit in einem Satz: aus Vorschau und
// Bericht des Kanals die Ansichten samt Wahlen bauen und die getroffene Wahl
// wieder einsammeln; den Ablauf mit den Kanal-Aufrufen führt `paket-import.js`.
//
// **Ein Blatt:** Das Modul liest allein die Sprachdatei und die Bau-Helfer des
// Ausgebens und des Einlesens (`paket-export-inhalt.js`,
// `paket-import-inhalt.js`), beide selbst Blätter, und ruft keinen Kanal.
//
// **Wahlen.** Jede angebotene Wahl ist eine Gruppe von Auswahl-Knöpfen mit den
// Wahlen, die das Ergebnis nennt (`wahlen`); vorbelegt ist eine schon getroffene
// Wahl (`gewaehlt`), sonst die Vorgabe (`vorgabe`). Bei gleichem Namen zweier
// Felder steht allein «nicht übernehmen». `gesammelteWahl` liefert je Gruppe
// einen Eintrag in der Gestalt, die die Prüfung der Wahl im Haupt-Prozess liest:
// `{tabelle, row, aspekt, wahl}` für Meldungen und Angaben (auf Tabellen-Ebene
// mit `row: null`), `{rolle, wahl}` für Rollen (die Vorgabe-Rolle mit
// `rolle: null`) und `{datei, wahl}` für Masken und Abfrage-Dateien. Geschickt
// werden alle Gruppen, auch die mit der Vorgabe.
//
// **Feldname einer Meldung.** Eine Meldung trägt die Zeile, nicht den Namen;
// der Name kommt aus `feld`, wenn die Meldung ihn trägt, sonst aus Bericht oder
// Angaben derselben Tabelle mit derselben Zeile. Ohne Namen steht die Meldung mit
// Tabelle und Aspekt allein.
'use strict';

import { t } from '../../i18n.js';
import { el } from './paket-export-inhalt.js';
import { datumText } from './paket-import-inhalt.js';

/** Präfix der Text-Schlüssel der Aktualisierung eines Pakets. */
export const PU = 'database.paketUpdate.';

// Die Werte des Haupt-Prozesses, zu denen es einen Text gibt.
const MELDUNGS_ARTEN = Object.freeze([
  'touched',
  'changedWithoutStep',
  'deletedByRecipient',
  'sameName',
  'notApplicable',
  'droppedAttributes',
]);
const ASPEKTE = Object.freeze(['name', 'type', 'required', 'order', 'exists']);
const ANGABEN = Object.freeze([
  'label',
  'default',
  'values',
  'options',
  'check',
  'editable',
  'key',
  'display',
  'changeLog',
  'checks',
  'form',
  'views',
]);
const DATEI_AUSGAENGE = Object.freeze([
  'replaced',
  'same',
  'choice',
  'created',
  'copyBeside',
  'missing',
  'removedByCreator',
]);
const BERICHT_ARTEN = Object.freeze(['removedByCreator', 'notArrived', 'packageFieldWithoutRow']);
const ABLAGE_FORMEN = Object.freeze(['table', 'cards']);
const MELDUNGS_WAHLEN = Object.freeze(['decline', 'accept']);
const DATEI_WAHLEN = Object.freeze(['takeNew', 'keepMine']);

const istText = (wert) => typeof wert === 'string' && wert !== '';
const liste = (wert) => (Array.isArray(wert) ? wert : []);
const objekt = (wert) => (wert && typeof wert === 'object' && !Array.isArray(wert) ? wert : {});
const objekte = (wert) => liste(wert).map(objekt);

// Setzt Werte über Teilen und Verbinden ein, ohne Muster-Auswertung (Linie aus
// 4T-002688): Ein Name mit `$&` bleibt, wie er ist.
function fuelle(vorlage, werte) {
  let out = String(vorlage);
  for (const [platz, wert] of Object.entries(werte))
    out = out.split(`{${platz}}`).join(String(wert));
  return out;
}

// Ein Text der Aktualisierung mit eingesetzten Werten.
function tx(key, werte = {}) {
  return fuelle(t(`${PU}${key}`), werte);
}

// Ein Text in Einzahl oder Mehrzahl.
function zahlTx(key, n, werte = {}) {
  const zahl = Number.isSafeInteger(n) && n >= 0 ? n : 0;
  return tx(`${key}.${zahl === 1 ? 'one' : 'other'}`, { n: zahl, ...werte });
}

// Der Text zu einem Wert aus einer bekannten Menge; ein unbekannter Wert steht, wie er kam.
function nachWert(key, wert, bekannt) {
  return bekannt.includes(wert) ? tx(`${key}.${wert}`) : String(wert ?? '');
}

function absatz(className, text) {
  return el('p', className, text);
}

// Eine benannte Gruppe: Überschrift und Liste, verbunden über aria-labelledby;
// ohne Posten entsteht nichts.
function gruppe(className, titelKey, posten) {
  const gefuellt = posten.filter((p) => p !== null && p !== '');
  if (gefuellt.length === 0) return null;
  const rahmen = el('div', `db-paket-import-group ${className}`);
  rahmen.setAttribute('role', 'group');
  const kopf = el('p', 'db-paket-import-heading', tx(titelKey));
  kopf.id = `${className}-heading`;
  rahmen.setAttribute('aria-labelledby', kopf.id);
  const ul = el('ul', `${className}-list`);
  for (const p of gefuellt) ul.appendChild(typeof p === 'string' ? el('li', null, p) : p);
  rahmen.append(kopf, ul);
  return rahmen;
}

// --- Wahlen ----------------------------------------------------------------------

// Je Gruppe der Eintrag, den `gesammelteWahl` mit der getroffenen Wahl ergänzt.
const EINTRAG = new WeakMap();
let gruppenZaehler = 0;

// Eine Gruppe von Auswahl-Knöpfen; null, wenn keine bekannte Wahl angeboten ist.
function wahlGruppe(eintrag, meldung, erlaubt) {
  const m = objekt(meldung);
  const wahlen = liste(m.wahlen).filter((w) => erlaubt.includes(w));
  if (wahlen.length === 0) return null;
  let gewaehlt = wahlen[0];
  if (wahlen.includes(m.gewaehlt)) gewaehlt = m.gewaehlt;
  else if (wahlen.includes(m.vorgabe)) gewaehlt = m.vorgabe;
  const rahmen = el('div', 'db-paket-update-choice');
  rahmen.setAttribute('role', 'radiogroup');
  rahmen.setAttribute('aria-label', tx('choice.legend'));
  gruppenZaehler += 1;
  for (const wahl of wahlen) {
    const zeile = el('label', 'name-input-checkbox db-paket-update-choice-option');
    const feld = el('input', 'db-paket-update-choice-input');
    feld.type = 'radio';
    feld.name = `db-paket-update-choice-${gruppenZaehler}`;
    feld.value = wahl;
    feld.checked = wahl === gewaehlt;
    zeile.append(feld, el('span', null, tx(`choice.${wahl}`)));
    rahmen.appendChild(zeile);
  }
  EINTRAG.set(rahmen, eintrag);
  return rahmen;
}

/**
 * Sammelt die getroffene Wahl aus einer Vorschau der Aktualisierung.
 *
 * @param {HTMLElement|null} wurzel Der Knoten, der die Vorschau enthält.
 * @returns {Array<object>} Je Gruppe ein Eintrag mit `wahl`.
 */
export function gesammelteWahl(wurzel) {
  const wahl = [];
  if (!wurzel) return wahl;
  for (const rahmen of wurzel.querySelectorAll('.db-paket-update-choice')) {
    const eintrag = EINTRAG.get(rahmen);
    const feld = rahmen.querySelector('input:checked');
    if (eintrag && feld) wahl.push({ ...eintrag, wahl: feld.value });
  }
  return wahl;
}

// Ein Posten mit seinen Zeilen und, in der Vorschau, seiner Wahl.
function posten(className, zeilen, wahl = null) {
  const li = el('li', className);
  for (const [klasse, text] of zeilen) if (istText(text)) li.appendChild(absatz(klasse, text));
  if (wahl) li.appendChild(wahl);
  return li;
}

// --- Die Teile von Vorschau und Bericht ---------------------------------------------

// Stand des Pakets und eingelesener Stand, je nur, wenn er kam.
function standZeilen(v) {
  const p = objekt(v.paket);
  const zeilen = [];
  if (istText(p.name)) zeilen.push(tx('packageName', { name: p.name }));
  if (Number.isSafeInteger(p.stand)) zeilen.push(tx('standPackage', { stand: p.stand }));
  const e = objekt(v.eingelesen);
  if (Number.isSafeInteger(e.stand)) zeilen.push(tx('standCurrent', { stand: e.stand }));
  return zeilen;
}

// Je Tabelle die neuen und die umbenannten Felder aus den Schritten.
function felderZeilen(v) {
  const zeilen = [];
  for (const [tabelle, e] of Object.entries(objekt(v.tabellen)))
    for (const s of objekte(objekt(e).schritte)) {
      const feld = objekt(s.field).name;
      if (s.op === 'addField' && istText(feld)) zeilen.push(tx('fields.added', { tabelle, feld }));
      else if (s.op === 'renameField' && istText(s.from) && istText(s.to))
        zeilen.push(tx('fields.renamed', { tabelle, von: s.from, nach: s.to }));
    }
  return zeilen;
}

// Neue, entfernte und fehlende Tabellen.
function tabellenZeilen(v) {
  const anlage = objekte(v.tabellenAnlage);
  const zeilen = anlage.map((a) =>
    zahlTx('tables.newLine', a.datensaetze, { tabelle: istText(a.pfad) ? a.pfad : a.name || '' }),
  );
  if (anlage.length === 0)
    for (const name of liste(v.neueTabellen).filter(istText))
      zeilen.push(tx('tables.newName', { tabelle: name }));
  const entfernt = liste(v.entfernteTabellen).filter(istText);
  if (entfernt.length > 0) zeilen.push(tx('tables.removed', { tabellen: entfernt.join(', ') }));
  const fehlt = liste(v.fehlendeTabellen).filter(istText);
  if (fehlt.length > 0) zeilen.push(tx('tables.missing', { tabellen: fehlt.join(', ') }));
  return zeilen;
}

// Je Tabelle und Zeile ein Feldname, aus Bericht und Angaben.
function feldNamen(v) {
  const karte = new Map();
  const merke = (tabelle, row, feld) => {
    if (Number.isSafeInteger(row) && istText(feld)) karte.set(`${tabelle}|${row}`, feld);
  };
  for (const [tabelle, e] of Object.entries(objekt(v.tabellen)))
    for (const b of objekte(objekt(e).bericht)) merke(tabelle, b.row, b.feld);
  for (const [tabelle, e] of Object.entries(objekt(v.angaben)))
    for (const f of objekte(objekt(e).felder)) merke(tabelle, f.row, f.feld);
  return karte;
}

// Eine Meldung: Ort, Satz ihrer Art und, in der Vorschau, die Wahl (O2).
function meldungPosten(m, namen, bericht) {
  const feld = istText(m.feld) ? m.feld : namen.get(`${m.tabelle}|${m.row}`);
  const aspekt = nachWert('aspect', m.aspekt, ASPEKTE);
  const ort = istText(feld)
    ? tx('notice.where', { tabelle: m.tabelle, feld, aspekt })
    : tx('notice.whereTable', { tabelle: m.tabelle, aspekt });
  const gleicherName = m.art === 'sameName';
  const entfallen = liste(m.entfallen).filter(istText);
  const zeilen = [
    ['db-paket-update-notice-place', ort],
    [
      'db-paket-update-notice-text',
      MELDUNGS_ARTEN.includes(m.art) ? tx(`notice.kind.${m.art}`) : tx('notice.kind.other'),
    ],
    [
      'db-paket-update-notice-dropped',
      entfallen.length > 0 ? tx('notice.dropped', { angaben: entfallen.join(', ') }) : null,
    ],
    ['db-paket-update-notice-same-name', gleicherName ? tx('notice.sameNameHint') : null],
    ['db-paket-update-notice-again', m.erneutGemeldet === true ? tx('notice.again') : null],
  ];
  if (bericht) {
    const ausgang = m.gewaehlt === 'accept' ? 'report.accepted' : 'report.declined';
    zeilen.push(['db-paket-update-notice-outcome', tx(ausgang)]);
    return posten('db-paket-update-notice', zeilen);
  }
  const eintrag = { tabelle: m.tabelle, row: m.row, aspekt: m.aspekt };
  const wahl = gleicherName
    ? wahlGruppe(eintrag, { wahlen: ['decline'] }, MELDUNGS_WAHLEN)
    : wahlGruppe(eintrag, m, MELDUNGS_WAHLEN);
  return posten('db-paket-update-notice', zeilen, wahl);
}

// Der Ausgang einer Angabe oder Rolle; null, wenn nichts zu sagen ist.
function angabeAusgang(a, bericht) {
  if (a.grund === 'typeDiffers' || a.grund === 'removedByCreator') return tx(`reason.${a.grund}`);
  if (a.ausgang === 'updated') return tx('outcome.updated');
  if (a.ausgang !== 'choice') return null;
  if (!bericht) return tx('outcome.choice');
  return tx(objekt(a.meldung).gewaehlt === 'accept' ? 'report.accepted' : 'report.declined');
}

function angabePosten(a, ort, eintrag, bericht) {
  const ausgang = angabeAusgang(a, bericht);
  if (ausgang === null) return null;
  const wahl =
    !bericht && a.ausgang === 'choice' ? wahlGruppe(eintrag, a.meldung, MELDUNGS_WAHLEN) : null;
  return posten(
    'db-paket-update-attribute',
    [['db-paket-update-attribute-text', tx('line', { ort, ausgang })]],
    wahl,
  );
}

// Angaben ohne Schritt je Feld und je Tabelle.
function angabenPosten(v, bericht) {
  const name = (a) => nachWert('attribute', a, ANGABEN);
  const alle = [];
  for (const [tabelle, e] of Object.entries(objekt(v.angaben))) {
    for (const f of objekte(objekt(e).felder))
      for (const a of objekte(f.angaben)) {
        const ort = tx('attributes.field', { tabelle, feld: f.feld, angabe: name(a.angabe) });
        alle.push(angabePosten(a, ort, { tabelle, row: f.row, aspekt: a.angabe }, bericht));
      }
    for (const a of objekte(objekt(e).tabelle)) {
      const ort = tx('attributes.table', { tabelle, angabe: name(a.angabe) });
      alle.push(angabePosten(a, ort, { tabelle, row: null, aspekt: a.angabe }, bericht));
    }
  }
  return alle;
}

// Rollen und Vorgabe-Rolle des Steckbriefs; `rollen` ist null ohne Vergleich.
function rollenPosten(v, bericht) {
  const r = objekt(v.rollen);
  const alle = objekte(r.rollen).map((x) =>
    angabePosten(x, tx('roles.role', { rolle: x.rolle }), { rolle: x.rolle }, bericht),
  );
  if (r.vorgabe)
    alle.push(angabePosten(objekt(r.vorgabe), tx('roles.defaultRole'), { rolle: null }, bericht));
  return alle;
}

// Eine Masken- oder Abfrage-Datei mit ihrem Ausgang und, wo angeboten, der Wahl.
function dateiPosten(d, bericht) {
  const imBericht = bericht && d.ausgang === 'choice';
  const gewaehlt = objekt(d.meldung).gewaehlt === 'keepMine' ? 'keepMine' : 'takeNew';
  const ausgang = imBericht
    ? tx(`report.file.${gewaehlt}`)
    : nachWert('file', d.ausgang, DATEI_AUSGAENGE);
  let kopie = null;
  if (istText(d.kopie))
    kopie = tx(d.ausgang === 'choice' ? 'file.copyOther' : 'file.copyNew', { kopie: d.kopie });
  const zeilen = [
    ['db-paket-update-file-text', tx('line', { ort: d.pfad, ausgang })],
    ['db-paket-update-file-copy', kopie],
    ['db-paket-update-file-again', d.erneutGemeldet === true ? tx('file.again') : null],
  ];
  const wahl =
    !bericht && d.ausgang === 'choice'
      ? wahlGruppe({ datei: d.pfad }, d.meldung, DATEI_WAHLEN)
      : null;
  return posten('db-paket-update-file', zeilen, wahl);
}

// Die Einträge je Tabelle (BERICHT_ARTEN) und die Ablage-Form; `notArrived`
// steht allein im Bericht, in der Vorschau trägt ihn die Meldung.
function eintragZeilen(v, bericht) {
  const ablage = (w) => nachWert('storage', w, ABLAGE_FORMEN);
  const zeilen = [];
  for (const [tabelle, e] of Object.entries(objekt(v.tabellen)))
    for (const b of objekte(objekt(e).bericht)) {
      if (b.art === 'storageDiffers')
        zeilen.push(
          tx('entry.storageDiffers', {
            tabelle,
            empfaenger: ablage(b.empfaenger),
            paket: ablage(b.paket),
          }),
        );
      else if (BERICHT_ARTEN.includes(b.art) && istText(b.feld)) {
        if (b.art !== 'notArrived' || bericht)
          zeilen.push(tx(`entry.${b.art}`, { tabelle, feld: b.feld }));
      }
    }
  return zeilen;
}

// Die Gruppen, die Vorschau und Bericht gemeinsam haben.
function gruppen(v, bericht) {
  const namen = feldNamen(v);
  return [
    gruppe('db-paket-update-fields', 'fields.heading', felderZeilen(v)),
    gruppe('db-paket-update-tables', 'tables.heading', tabellenZeilen(v)),
    gruppe(
      'db-paket-update-notices',
      'notices.heading',
      objekte(v.meldungen).map((m) => meldungPosten(m, namen, bericht)),
    ),
    gruppe('db-paket-update-attributes', 'attributes.heading', angabenPosten(v, bericht)),
    gruppe('db-paket-update-roles', 'roles.heading', rollenPosten(v, bericht)),
    gruppe(
      'db-paket-update-files',
      'files.heading',
      objekte(v.paketDateien).map((d) => dateiPosten(d, bericht)),
    ),
    gruppe(
      'db-paket-update-masks',
      'masks.heading',
      objekte(v.standardMasken).map((s) =>
        tx('masks.line', { tabelle: s.tabelle || '', maske: s.maske || '' }),
      ),
    ),
    gruppe('db-paket-update-entries', 'entries.heading', eintragZeilen(v, bericht)),
  ].filter((g) => g !== null);
}

/**
 * Die Ansicht der Vorschau einer Aktualisierung (O2).
 *
 * @param {object} vorschau Die Vorschau des Kanals.
 * @param {string|null} [satz] Ein Hinweis über der Vorschau, etwa nach geändertem Stand.
 * @returns {HTMLElement}
 */
export function aktualisierungVorschau(vorschau, satz = null) {
  const v = objekt(vorschau);
  const teil = el('div', 'db-paket-import-preview db-paket-update-preview');
  if (satz) {
    const oben = absatz('db-paket-import-notice', satz);
    oben.setAttribute('role', 'status');
    teil.appendChild(oben);
  }
  teil.appendChild(absatz('db-paket-update-intro', tx('intro')));
  for (const zeile of standZeilen(v)) teil.appendChild(absatz('db-paket-update-stand', zeile));
  const alle = gruppen(v, false);
  if (alle.length === 0) teil.appendChild(absatz('db-paket-update-empty', tx('empty')));
  teil.append(...alle);
  return teil;
}

/**
 * Die Ansicht des Berichts einer Aktualisierung (O3): geschriebene Dateien, je
 * Tabelle die angewandten Schritte, je Meldung, Angabe und Datei, was geschah,
 * und der Satz zu den noch ausstehenden Datensätzen neuer Tabellen.
 *
 * @param {object} bericht Der Bericht des Kanals.
 * @returns {HTMLElement}
 */
export function aktualisierungBericht(bericht) {
  const b = objekt(bericht);
  const teil = el('div', 'db-paket-update-report');
  teil.appendChild(absatz('db-paket-update-report-intro', tx('report.intro')));
  const dateien = liste(b.dateien).filter(istText);
  if (dateien.length > 0) {
    teil.appendChild(
      absatz('db-paket-update-report-files', zahlTx('report.files', dateien.length)),
    );
    const ul = el('ul', 'db-paket-update-report-file-list');
    for (const d of dateien) ul.appendChild(el('li', null, d));
    teil.appendChild(ul);
  }
  const schritte = Object.entries(objekt(b.angewandt))
    .map(([tabelle, e]) => [tabelle, liste(objekt(e).angewandt).length])
    .filter(([, n]) => n > 0)
    .map(([tabelle, n]) => zahlTx('report.steps', n, { tabelle }));
  const angewandt = gruppe('db-paket-update-report-steps', 'report.stepsHeading', schritte);
  if (angewandt) teil.appendChild(angewandt);
  teil.append(...gruppen(b, true));
  if (b.daten) teil.appendChild(absatz('db-paket-update-report-data', tx('report.dataPending')));
  return teil;
}

/**
 * Der Satz der Übersicht zur Marke des Datenschritts (O5).
 *
 * @param {{paket?: {name?: string}|null, zeitpunkt?: string|null,
 *   tabellen?: Array<string|object>}} marke
 * @returns {string}
 */
export function datenMarkeText(marke) {
  const m = objekt(marke);
  const p = objekt(m.paket);
  const tabellen = liste(m.tabellen)
    .map((x) => (istText(x) ? x : objekt(x).name || objekt(x).pfad))
    .filter(istText);
  return tx('mark.data', {
    name: istText(p.name) ? p.name : '—',
    zeitpunkt: datumText(m.zeitpunkt) || '—',
    tabellen: tabellen.length > 0 ? tabellen.join(', ') : '—',
  });
}
