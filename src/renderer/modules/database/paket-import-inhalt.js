// 4T-002771 (Epic 3E-000269, Entwurf E3, E5, E7): Die Darstellung im Dialog
// des Einlesens eines Pakets und die Sätze der Übersicht zu einer
// liegengebliebenen Marke, aus `paket-import.js` geschnitten. Hier entstehen
// die drei Ansichten (Vorschau, Abweisung, Bericht) und die Sätze zu den Codes
// des Kanals; den Ablauf mit den Kanal-Aufrufen führt `paket-import.js`.
//
// **Ein Blatt:** Das Modul liest allein die Sprachdatei, den Satz eines Befunds
// der Konsistenz-Prüfung (`konsistenz-befund-text.js`) und die beiden
// Bau-Helfer des Ausgebens (`paket-export-inhalt.js`), beide selbst Blätter,
// und ruft keinen Kanal.
//
// **Die Vorschau nennt die neuen Dateien der Datenbank und die Zahl der
// Datensätze je Tabelle** (AK2; ohne die Folge-Dateien großer Tabellen und die
// Zähler-Datei, E2), dazu die Vorgabe-Rolle ausdrücklich (AK13):
// Sie bestimmt, was jemand ohne eigene Zuordnung darf, und der Empfänger sieht
// sie, bevor sie gilt.
'use strict';

import { currentDictionary, intlLocale, t } from '../../i18n.js';
import { befundText } from './konsistenz-befund-text.js';
import { el, knopf } from './paket-export-inhalt.js';

export { el, knopf };

/** Präfix der Text-Schlüssel des Einlesens eines Pakets. */
export const P = 'database.paketImport.';

// Die Abweisungen, nach denen Dateien des Pakets im Bereich stehen; nach jeder
// anderen ohne Rückweg ist nichts geschrieben. Bei einer teilweise geschriebenen
// Aktualisierung (4T-002775) steht ein Teil im Bereich.
const NACH_DEM_SCHREIBEN = new Set([
  'rollenNichtGesetzt',
  'steckbriefGeaendert',
  'rueckwegUnvollstaendig',
  'auftragTeilweiseGeschrieben',
]);

// Die Varianten der Änderungsbelege mit dem Text des Ausgebens.
const BELEG_TEXTE = Object.freeze({
  none: 'database.paketExport.changeRecordsNone',
  full: 'database.paketExport.changeRecordsFull',
  anonymized: 'database.paketExport.changeRecordsAnonymized',
});

const istText = (wert) => typeof wert === 'string' && wert !== '';

// Setzt Werte über Teilen und Verbinden ein, ohne Muster-Auswertung: Ein
// Dateiname mit `$&` bleibt, wie er ist (Linie aus 4T-002688).
function fuelle(vorlage, werte) {
  let out = String(vorlage);
  for (const [platz, wert] of Object.entries(werte))
    out = out.split(`{${platz}}`).join(String(wert));
  return out;
}

// Ein Text in Einzahl oder Mehrzahl.
function zahlText(key, n, werte = {}) {
  const zahl = Number.isSafeInteger(n) && n >= 0 ? n : 0;
  return fuelle(t(`${key}.${zahl === 1 ? 'one' : 'other'}`), { n: zahl, ...werte });
}

function hatSchluessel(key) {
  const dict = currentDictionary();
  return !!dict && Object.prototype.hasOwnProperty.call(dict, key);
}

// Ein Satz, der nur steht, wenn jeder Platzhalter gefüllt ist; sonst null.
function vollerSatz(key, werte) {
  if (!hatSchluessel(key)) return null;
  const text = fuelle(t(key), werte);
  return /\{[a-zA-Z]+\}/.test(text) ? null : text;
}

function absatz(className, text) {
  return el('p', className, text);
}

function hinweis(className, text) {
  return el('p', `settings-hint ${className}`, text);
}

function liste(className, eintraege) {
  const ul = el('ul', className);
  for (const eintrag of eintraege) ul.appendChild(el('li', null, eintrag));
  return ul;
}

// Eine benannte Gruppe: Überschrift und Rahmen, verbunden über aria-labelledby.
function gruppe(className, titelKey) {
  const rahmen = el('div', `db-paket-import-group ${className}`);
  rahmen.setAttribute('role', 'group');
  const kopf = el('p', 'db-paket-import-heading', t(titelKey));
  kopf.id = `${className}-heading`;
  rahmen.setAttribute('aria-labelledby', kopf.id);
  rahmen.appendChild(kopf);
  return rahmen;
}

/**
 * Ein Zeitpunkt in UTC als Datum und Uhrzeit der Oberfläche; ohne lesbaren
 * Zeitpunkt der Text, wie er kam.
 *
 * @param {string|null} zeitpunkt
 * @returns {string}
 */
export function datumText(zeitpunkt) {
  if (!istText(zeitpunkt)) return '';
  const datum = new Date(zeitpunkt);
  if (Number.isNaN(datum.getTime())) return zeitpunkt;
  return datum.toLocaleString(intlLocale(), { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Der Satz zu einer Abweisung des Kanals. Ein unbekannter Code und ein Satz,
 * dessen Angabe fehlt, ergeben den allgemeinen Satz; ein nackter Platzhalter
 * steht nie da.
 *
 * @param {object|null} antwort Die Antwort des Kanals.
 * @returns {string}
 */
export function meldungText(antwort) {
  const a = antwort && typeof antwort === 'object' ? antwort : {};
  const werte = {};
  for (const feld of ['pfad', 'steckbrief', 'datei']) if (istText(a[feld])) werte[feld] = a[feld];
  if (Number.isSafeInteger(a.anzahl)) werte.anzahl = a.anzahl;
  if (a.paket && istText(a.paket.name)) werte.name = a.paket.name;
  return (
    (istText(a.code) && vollerSatz(`${P}error.${a.code}`, werte)) || t(`${P}error.unavailable`)
  );
}

// Die Hinweise, die das Einlesen selbst beifügt, mit ihrem Satz unter `hint.*`;
// alle übrigen sind Befunde der Konsistenz-Prüfung.
const EIGENE_HINWEISE = new Set(['angabenAmMarker']);

function grundText(befund) {
  if (befund && EIGENE_HINWEISE.has(befund.code))
    return fuelle(t(`${P}hint.${befund.code}`), {
      angaben: istText(befund.angaben) ? befund.angaben : '',
    });
  return befundText(befund, { sprache: intlLocale() });
}

// Ein Befund der Prüfung als Zeile: Ort, Datensatz und Grund. Nachtrag vom
// 2026-12-23 (von der Steuerung entschieden, Antwort 111): Werte im reservierten
// Feld haben hier einen eigenen, vollen Satz. Er nennt die Tabelle selbst und
// wendet sich an den Empfänger, der die Tabelle des Pakets nicht ändern kann;
// der Satz der Konsistenz-Prüfung riete ihm genau das.
function befundZeile(befund) {
  if (befund && befund.code === 'konsistenzFeldReserviert') {
    const { tabelle, feld } = befund;
    if (istText(tabelle) && istText(feld))
      return fuelle(t(`${P}fieldReservedLine`), { tabelle, feld });
  }
  const grund = grundText(befund);
  const ort = befund && (befund.datei || befund.pfad || befund.tabelle);
  if (!istText(ort)) return grund;
  if (!istText(befund.id)) return fuelle(t(`${P}findingLine`), { ort, grund });
  return fuelle(t(`${P}findingRecordLine`), { ort, datensatz: befund.id, grund });
}

// Eine Lage der Schreib-Schnittstelle als Zeile: ihr Satz, wo es ihn gibt,
// davor die Datei oder Tabelle und, wo die Lage ihn nennt, der Datensatz
// (Nachtrag vom 2026-12-23, Antwort 111): Ohne ihn standen Lagen gleichen
// Grunds als gleichlautende Zeilen untereinander.
function lageZeile(lage) {
  if (!lage || typeof lage !== 'object') return null;
  const satz = istText(lage.code)
    ? vollerSatz(`database.auftrag.${lage.code}`, {
        ...(istText(lage.tabelle) ? { tabelle: lage.tabelle } : {}),
        ...(istText(lage.id) ? { id: lage.id } : {}),
        // 4T-002668: Sätze wie der zum reservierten Feld nennen das Feld; ohne
        // den Namen bliebe der Platzhalter offen und der Grund fiele weg.
        ...(istText(lage.feld) ? { feld: lage.feld } : {}),
      })
    : null;
  const ort = istText(lage.datei) ? lage.datei : istText(lage.tabelle) ? lage.tabelle : null;
  if (satz && ort && istText(lage.id))
    return fuelle(t(`${P}findingRecordLine`), { ort, datensatz: lage.id, grund: satz });
  if (satz && ort) return fuelle(t(`${P}findingLine`), { ort, grund: satz });
  return satz || ort;
}

// Was vom Rückweg zu sagen ist: alles fort, oder was blieb.
function rueckwegZeile(rueckweg) {
  if (rueckweg && rueckweg.ok === true) return t(`${P}rollbackDone`);
  const blieb = ((rueckweg && rueckweg.verblieben) || []).map((x) => x && x.pfad).filter(istText);
  return blieb.length > 0
    ? fuelle(t(`${P}rollbackPartial`), { dateien: blieb.join(', ') })
    : t(`${P}rollbackUnknown`);
}

// Die Angaben zum Paket: Name, Schema-Version, Stand, Herkunft.
function paketAngaben(paket) {
  const p = paket || {};
  const zeilen = [fuelle(t(`${P}packageName`), { name: istText(p.name) ? p.name : '—' })];
  if (istText(p.version)) zeilen.push(fuelle(t(`${P}packageVersion`), { version: p.version }));
  if (Number.isSafeInteger(p.stand))
    zeilen.push(fuelle(t(`${P}packageRevision`), { stand: p.stand }));
  if (istText(p.erstellt))
    zeilen.push(fuelle(t(`${P}packageCreated`), { zeitpunkt: datumText(p.erstellt) }));
  const rahmen = el('div', 'db-paket-import-package');
  for (const zeile of zeilen) rahmen.appendChild(absatz('db-paket-import-package-line', zeile));
  return rahmen;
}

// Rollen und Vorgabe-Rolle (AK13), die Vorgabe-Rolle in eigener Zeile.
function rollenAngaben(vorschau) {
  const rahmen = gruppe('db-paket-import-roles', `${P}rolesHeading`);
  const rollen = (vorschau.rollen || []).filter(istText);
  if (rollen.length === 0) {
    rahmen.appendChild(absatz('db-paket-import-roles-none', t(`${P}rolesNone`)));
    return rahmen;
  }
  rahmen.appendChild(
    absatz('db-paket-import-roles-line', fuelle(t(`${P}rolesLine`), { rollen: rollen.join(', ') })),
  );
  const vorgabe = istText(vorschau.vorgabeRolle)
    ? absatz(
        'db-paket-import-default-role',
        fuelle(t(`${P}defaultRole`), { rolle: vorschau.vorgabeRolle }),
      )
    : absatz('db-paket-import-default-role', t(`${P}defaultRoleNone`));
  rahmen.append(vorgabe, hinweis('db-paket-import-users', t(`${P}usersHint`)));
  return rahmen;
}

function artText(art) {
  return hatSchluessel(`${P}art.${art}`) ? t(`${P}art.${art}`) : art;
}

function tabellenZeilen(tabellen) {
  return (tabellen || []).map((e) =>
    zahlText(`${P}tableLine`, e.datensaetze, { tabelle: e.pfad || '' }),
  );
}

/**
 * Die Ansicht der Vorschau (E3).
 *
 * @param {object} vorschau Die Vorschau des Kanals.
 * @param {string|null} [satz] Ein Hinweis über der Vorschau, etwa nach geändertem Stand.
 * @returns {HTMLElement}
 */
export function vorschauInhalt(vorschau, satz = null) {
  const v = vorschau || {};
  const teil = el('div', 'db-paket-import-preview');
  if (satz) {
    const oben = absatz('db-paket-import-notice', satz);
    oben.setAttribute('role', 'status');
    teil.appendChild(oben);
  }
  teil.append(absatz('db-paket-import-intro', t(`${P}previewIntro`)), paketAngaben(v.paket));
  if (istText(v.belege) && BELEG_TEXTE[v.belege])
    teil.appendChild(
      absatz(
        'db-paket-import-change-records',
        fuelle(t(`${P}changeRecordsLine`), { wert: t(BELEG_TEXTE[v.belege]) }),
      ),
    );
  teil.appendChild(rollenAngaben(v));

  const dateien = gruppe('db-paket-import-files', `${P}filesHeading`);
  dateien.appendChild(
    liste(
      'db-paket-import-file-list',
      (v.dateien || []).map((d) =>
        fuelle(t(`${P}fileLine`), { pfad: d.pfad, art: artText(d.art) }),
      ),
    ),
  );
  const tabellen = gruppe('db-paket-import-tables', `${P}tablesHeading`);
  tabellen.appendChild(liste('db-paket-import-table-list', tabellenZeilen(v.tabellen)));
  teil.append(dateien, tabellen);

  const befunde = Array.isArray(v.hinweise) ? v.hinweise : [];
  if (befunde.length > 0) {
    const rahmen = gruppe('db-paket-import-hints', `${P}hintsHeading`);
    rahmen.append(
      hinweis('db-paket-import-hints-intro', t(`${P}hintsIntro`)),
      liste('db-paket-import-hint-list', befunde.map(befundZeile)),
    );
    teil.appendChild(rahmen);
  }
  return teil;
}

/**
 * Die Ansicht einer Abweisung: der Satz, die betroffenen Dateien, Datensätze
 * oder Lagen, und was geschrieben ist (AK3, AK5, AK7).
 *
 * @param {object} antwort Die Abweisung des Kanals.
 * @returns {HTMLElement}
 */
export function abweisungInhalt(antwort) {
  const a = antwort || {};
  const teil = el('div', 'db-paket-import-rejected');
  const satz = absatz('db-paket-import-rejected-text', meldungText(a));
  satz.setAttribute('role', 'alert');
  teil.appendChild(satz);
  const zeilen = [];
  for (const fall of Array.isArray(a.faelle) ? a.faelle : []) {
    const vorhanden = (fall.vorhanden || []).filter(istText);
    zeilen.push(
      vorhanden.length > 0
        ? fuelle(t(`${P}caseLine`), { pfad: fall.pfad, vorhanden: vorhanden.join(', ') })
        : fall.pfad,
    );
  }
  for (const befund of Array.isArray(a.befunde) ? a.befunde : []) zeilen.push(befundZeile(befund));
  for (const lage of Array.isArray(a.lagen) ? a.lagen : []) zeilen.push(lageZeile(lage));
  const gefuellt = zeilen.filter(istText);
  if (gefuellt.length > 0) teil.appendChild(liste('db-paket-import-rejected-list', gefuellt));
  if (a.rueckweg) teil.appendChild(absatz('db-paket-import-rollback', rueckwegZeile(a.rueckweg)));
  else if (!NACH_DEM_SCHREIBEN.has(a.code))
    teil.appendChild(absatz('db-paket-import-nothing', t(`${P}nothingWritten`)));
  return teil;
}

/**
 * Die Ansicht des Berichts (Schritt 7): angelegte Dateien und Datensätze je
 * Tabelle.
 *
 * @param {{dateien?: string[], tabellen?: Array<object>, rollenGesetzt?: boolean}} bericht
 * @returns {HTMLElement}
 */
export function berichtInhalt(bericht) {
  const b = bericht || {};
  const teil = el('div', 'db-paket-import-report');
  const dateien = (b.dateien || []).filter(istText);
  teil.appendChild(
    absatz('db-paket-import-report-files', zahlText(`${P}report.files`, dateien.length)),
  );
  teil.appendChild(liste('db-paket-import-report-file-list', dateien));
  const tabellen = gruppe('db-paket-import-report-tables', `${P}tablesHeading`);
  tabellen.appendChild(liste('db-paket-import-report-table-list', tabellenZeilen(b.tabellen)));
  teil.appendChild(tabellen);
  if (b.rollenGesetzt === true)
    teil.appendChild(absatz('db-paket-import-report-roles', t(`${P}report.roles`)));
  return teil;
}

/**
 * Der Satz der Übersicht zu einer Marke (E5).
 *
 * @param {{phase: string|null, paket: object|null, zeitpunkt: string|null,
 *   laeuft: boolean, unlesbar: boolean}} marke
 * @returns {string}
 */
export function markeText(marke) {
  const m = marke || {};
  const werte = {
    name: m.paket && istText(m.paket.name) ? m.paket.name : '—',
    zeitpunkt: datumText(m.zeitpunkt) || '—',
  };
  let key = `${P}mark.unreadable`;
  if (m.unlesbar !== true && m.laeuft === true) key = `${P}mark.running`;
  else if (m.unlesbar !== true && m.phase === 'struktur') key = `${P}mark.structure`;
  else if (m.unlesbar !== true && m.phase === 'rollen') key = `${P}mark.roles`;
  return fuelle(t(key), werte);
}
