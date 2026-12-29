// 4T-002769 (Epic 3E-000269, Story 4S-001241, Entwurf A6, A7, A9, A10): Die
// Darstellung im Dialog des Ausgebens als Paket, aus `paket-export.js`
// geschnitten. Hier entstehen die drei Ansichten (Wahl, Bestätigung nach der
// Prüfung, Bericht) und die Sätze zu den Codes des Kanals; den Ablauf mit den
// Kanal-Aufrufen führt `paket-export.js`.
//
// **Ein Blatt:** Das Modul liest allein die Sprachdatei und den Satz eines
// Befunds der Konsistenz-Prüfung (`konsistenz-befund-text.js`, selbst ein Blatt)
// und ruft keinen Kanal.
//
// **Die Wahl ändert allein die übergebenen Mengen** (`daten` mit den Pfaden der
// Tabellen, deren Daten mitreisen, `weitere` mit den Pfaden der gewählten
// Dokumente und Bilder) und den Halter `belege` mit der gewählten Variante der
// Änderungsbelege. In der Vorgabe ist kein Haken gesetzt (F2 A, F3 A) und
// «ohne Änderungsbelege» gewählt (E10.12).
//
// **Die Wege der Änderungsbelege kommen herein** (4T-002770, B5): `paket-export.js`
// reicht sie als Liste je Variante mit Text-Schlüssel und Hinweis-Schlüssel;
// die Namen der Varianten kennt dieses Blatt nicht.
'use strict';

import { currentDictionary, intlLocale, t } from '../../i18n.js';
import { befundText } from './konsistenz-befund-text.js';

/** Präfix der Text-Schlüssel des Ausgebens als Paket. */
export const P = 'database.paketExport.';

export function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

export function knopf(className, text, primaer = false) {
  const k = el('button', `btn${primaer ? ' btn-primary' : ''} ${className}`, text);
  k.type = 'button';
  return k;
}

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

const istText = (wert) => typeof wert === 'string' && wert !== '';

/**
 * Der Satz zu einer Abweisung des Kanals. Ein unbekannter Code und ein Satz,
 * dessen Angabe fehlt, ergeben den allgemeinen Satz; ein nackter Platzhalter
 * steht nie da.
 *
 * @param {{code?: string, grund?: string, pfad?: string, pfade?: string[],
 *   stand?: number}|null} antwort Die Antwort des Kanals.
 * @returns {string}
 */
export function meldungText(antwort) {
  const a = antwort && typeof antwort === 'object' ? antwort : {};
  // A4: Ein Behälter in Fluss-Schreibweise lässt sich nicht sicher kürzen.
  // 4T-003456: Eine Datei, die nicht in UTF-8 vorliegt, trüge Ersatzzeichen.
  const eigene = { behaelterInline: 'zusammenstellenInline', keinUtf8: 'zusammenstellenKeinUtf8' };
  const code =
    a.code === 'zusammenstellenAbgewiesen' && Object.hasOwn(eigene, String(a.grund))
      ? eigene[a.grund]
      : a.code;
  const allgemein = t(`${P}error.unavailable`);
  const key = `${P}error.${code}`;
  if (!istText(code) || !hatSchluessel(key)) return allgemein;
  const werte = {};
  if (istText(a.pfad)) werte.pfad = a.pfad;
  if (istText(a.datei)) werte.datei = a.datei;
  if (Array.isArray(a.pfade) && a.pfade.length > 0) werte.dateien = a.pfade.join(', ');
  if (Number.isSafeInteger(a.stand)) werte.stand = a.stand;
  const text = fuelle(t(key), werte);
  return /\{[a-z]+\}/.test(text) ? allgemein : text;
}

function absatz(className, text) {
  return el('p', className, text);
}

function hinweis(className, text) {
  return el('p', `settings-hint ${className}`, text);
}

// Eine benannte Gruppe: Überschrift und Rahmen, verbunden über aria-labelledby.
function gruppe(className, titelKey) {
  const rahmen = el('div', `db-paket-export-group ${className}`);
  rahmen.setAttribute('role', 'group');
  const kopf = el('p', 'db-paket-export-heading', t(titelKey));
  kopf.id = `${className}-heading`;
  rahmen.setAttribute('aria-labelledby', kopf.id);
  rahmen.appendChild(kopf);
  return rahmen;
}

// Ein Haken mit Text; `menge` hält die gesetzten Pfade, `beiAenderung` hört mit.
function haken(className, text, pfad, menge, beiAenderung = null) {
  const zeile = el('label', 'name-input-checkbox db-paket-export-row');
  const feld = el('input', className);
  feld.type = 'checkbox';
  feld.dataset.pfad = pfad;
  feld.checked = menge.has(pfad);
  feld.addEventListener('change', () => {
    if (feld.checked) menge.add(pfad);
    else menge.delete(pfad);
    if (beiAenderung) beiAenderung();
  });
  zeile.append(feld, el('span', null, text));
  return zeile;
}

function liste(className, eintraege) {
  const ul = el('ul', className);
  for (const eintrag of eintraege) ul.appendChild(el('li', null, eintrag));
  return ul;
}

// Die Dateien der Datenbank, die immer mitreisen (Schritt 1).
function festeDateien(wahl) {
  const rahmen = gruppe('db-paket-export-fixed', `${P}fixedHeading`);
  const pfade = [
    wahl.steckbrief,
    ...(wahl.tabellen || []).map((e) => e.pfad),
    ...(wahl.masken || []),
    ...(wahl.abfragen || []),
  ].filter(istText);
  rahmen.append(
    hinweis('db-paket-export-fixed-hint', t(`${P}fixedHint`)),
    liste('db-paket-export-fixed-list', pfade),
  );
  return rahmen;
}

// Die Daten je Tabelle mit den beiden Kurzwahlen (Schritt 2).
function datenJeTabelle(wahl, daten, beiAenderung) {
  const rahmen = gruppe('db-paket-export-tables', `${P}tablesHeading`);
  rahmen.appendChild(hinweis('db-paket-export-tables-hint', t(`${P}tablesHint`)));
  const tabellen = (wahl.tabellen || []).filter((e) => e && istText(e.pfad));
  const zeilen = tabellen.map((e) =>
    haken(
      'db-paket-export-table',
      zahlText(`${P}tableLine`, e.datensaetze, { tabelle: e.name || e.pfad }),
      e.pfad,
      daten,
      beiAenderung,
    ),
  );
  if (tabellen.length > 0) {
    const kurz = el('div', 'db-paket-export-shortcuts');
    const alle = knopf('db-paket-export-all', t(`${P}all`));
    const keine = knopf('db-paket-export-none', t(`${P}none`));
    const setzeAlle = (an) => {
      for (const z of zeilen) {
        const feld = z.querySelector('input');
        feld.checked = an;
        if (an) daten.add(feld.dataset.pfad);
        else daten.delete(feld.dataset.pfad);
      }
      beiAenderung();
    };
    alle.addEventListener('click', () => setzeAlle(true));
    keine.addEventListener('click', () => setzeAlle(false));
    kurz.append(alle, keine);
    rahmen.appendChild(kurz);
  }
  rahmen.append(...zeilen);
  return rahmen;
}

// Die übrigen Dokumente und Bilder, je mit einem Haken (Schritt 1).
function weitereDateien(wahl, weitere) {
  const rahmen = gruppe('db-paket-export-others', `${P}othersHeading`);
  const eintraege = (wahl.weitere || []).filter((e) => e && istText(e.pfad));
  if (eintraege.length === 0) {
    rahmen.appendChild(hinweis('db-paket-export-others-empty', t(`${P}othersEmpty`)));
    return rahmen;
  }
  rahmen.appendChild(hinweis('db-paket-export-others-hint', t(`${P}othersHint`)));
  for (const e of eintraege) {
    const text = e.art === 'bild' ? fuelle(t(`${P}imageLine`), { pfad: e.pfad }) : e.pfad;
    rahmen.appendChild(haken('db-paket-export-other', text, e.pfad, weitere));
  }
  return rahmen;
}

// 4T-002770 (B5, AK5): die Wahl der Änderungsbelege, je Weg ein Knopf der
// Auswahl. Die Wege mit Änderungsbelegen sind nur wählbar, solange mindestens
// eine Tabelle den Haken «Daten mitgeben» trägt; fällt der letzte Haken,
// springt die Wahl zurück auf den Weg ohne. Der Hinweis darunter nennt, was der
// gewählte Weg mitgibt.
function belegeWahl(wege, belege, daten) {
  const rahmen = el('div', 'db-paket-export-group db-paket-export-change-records');
  rahmen.setAttribute('role', 'radiogroup');
  const kopf = el('p', 'db-paket-export-heading', t(`${P}changeRecordsHeading`));
  kopf.id = 'db-paket-export-change-records-heading';
  rahmen.setAttribute('aria-labelledby', kopf.id);
  rahmen.appendChild(kopf);
  const felder = wege.map((weg) => {
    const zeile = el('label', 'name-input-checkbox db-paket-export-row');
    const feld = el('input', 'db-paket-export-change-record');
    feld.type = 'radio';
    feld.name = 'db-paket-export-change-records';
    feld.value = weg.wert;
    feld.addEventListener('change', () => {
      if (feld.checked) belege.wert = weg.wert;
      aktualisiere();
    });
    zeile.append(feld, el('span', null, t(`${P}${weg.text}`)));
    rahmen.appendChild(zeile);
    return { feld, weg };
  });
  const satz = hinweis('db-paket-export-change-records-hint', '');
  rahmen.appendChild(satz);
  function aktualisiere() {
    const ohneDaten = daten.size === 0;
    const gewaehlt = wege.find((w) => w.wert === belege.wert);
    if (!gewaehlt || (ohneDaten && gewaehlt.mitDaten)) belege.wert = wege[0].wert;
    for (const { feld, weg } of felder) {
      feld.disabled = ohneDaten && weg.mitDaten;
      feld.checked = weg.wert === belege.wert;
    }
    const aktiv = wege.find((w) => w.wert === belege.wert);
    const key = ohneDaten ? 'changeRecordsNeedsData' : aktiv.hinweis;
    satz.textContent = key ? t(`${P}${key}`) : '';
    satz.hidden = !key;
  }
  aktualisiere();
  return { rahmen, aktualisiere };
}

/**
 * Die Ansicht der Wahl.
 *
 * @param {object} wahl Die Wahl-Liste des Kanals.
 * @param {{daten: Set<string>, weitere: Set<string>, belege: {wert: string},
 *   wege: Array<object>}} mengen Die gesetzten Haken, die gewählte Variante der
 *   Änderungsbelege und ihre Wege.
 * @param {string|null} satz Ein Satz über der Wahl, etwa nach dem Neuladen.
 * @returns {HTMLElement}
 */
export function wahlInhalt(wahl, { daten, weitere, belege, wege }, satz) {
  const teil = el('div', 'db-paket-export-choice');
  teil.appendChild(
    absatz('db-paket-export-name', fuelle(t(`${P}databaseLabel`), { name: wahl.name || '' })),
  );
  if (satz) teil.appendChild(hinweis('db-paket-export-changed', satz));
  // Ein ungespeicherter Steckbrief sperrt das Ausgeben (A5); jede andere
  // ungespeicherte Datei ist eine Warnung, ausgegeben wird der gespeicherte Stand.
  if (wahl.steckbriefUngespeichert === true)
    teil.appendChild(hinweis('db-paket-export-unsaved-profile', t(`${P}unsavedProfile`)));
  const offen = (wahl.ungespeichert || []).filter((p) => p !== wahl.steckbrief);
  if (offen.length > 0)
    teil.appendChild(
      hinweis('db-paket-export-unsaved', fuelle(t(`${P}unsaved`), { dateien: offen.join(', ') })),
    );
  const belegTeil = belegeWahl(wege, belege, daten);
  teil.append(
    festeDateien(wahl),
    datenJeTabelle(wahl, daten, belegTeil.aktualisiere),
    weitereDateien(wahl, weitere),
  );

  // Schema-Version zur Bestätigung, nicht änderbar (A6), und der nächste Stand.
  const version = istText(wahl.schemaVersion)
    ? fuelle(t(`${P}versionLabel`), { version: wahl.schemaVersion })
    : t(`${P}versionNone`);
  teil.append(
    absatz('db-paket-export-version', version),
    hinweis('db-paket-export-version-hint', t(`${P}versionHint`)),
    absatz(
      'db-paket-export-revision',
      fuelle(t(`${P}revisionLabel`), { stand: wahl.naechsterStand }),
    ),
    hinweis(
      'db-paket-export-revision-hint',
      t(istText(wahl.kennung) ? `${P}revisionHint` : `${P}firstExport`),
    ),
    belegTeil.rahmen,
    hinweis('db-paket-export-users', t(`${P}usersHint`)),
  );
  return teil;
}

// Die Zeile der Änderungsbelege im Bericht: der Text des gewählten Wegs, bei
// einer unbekannten Variante der des ersten.
function aenderungsbelegeZeile(wert, wege) {
  const weg = wege.find((w) => w.wert === wert) || wege[0];
  return fuelle(t(`${P}changeRecordsLine`), { wert: t(`${P}${weg.text}`) });
}

// Ein Befund als Zeile: Datensatz und Grund, ohne Datensatz allein der Grund.
function befundZeile(befund) {
  const grund = befundText(befund, { sprache: intlLocale() });
  if (!befund || !istText(befund.id)) return grund;
  const datensatz = istText(befund.anzeige) ? `${befund.anzeige} (${befund.id})` : befund.id;
  return fuelle(t(`${P}checkFindingLine`), { datensatz, grund });
}

function befundBlock(className, kopfText, eintrag) {
  const block = el('div', `db-paket-export-check-block ${className}`);
  block.appendChild(absatz('db-paket-export-check-line', kopfText));
  const befunde = Array.isArray(eintrag.befunde) ? eintrag.befunde : [];
  block.appendChild(liste('db-paket-export-check-findings', befunde.map(befundZeile)));
  const mehr =
    (Number.isSafeInteger(eintrag.befundeGesamt) ? eintrag.befundeGesamt : 0) - befunde.length;
  if (mehr > 0)
    block.appendChild(hinweis('db-paket-export-check-more', zahlText(`${P}checkMore`, mehr)));
  return block;
}

/**
 * Die Ansicht der Bestätigung: das Prüf-Ergebnis je Tabelle mit der Zahl der
 * regelwidrigen Datensätze und den ersten Befunden samt Grund (A7).
 *
 * @param {{tabellen?: Array<object>, uebrige?: object}} pruefung
 * @returns {HTMLElement}
 */
export function pruefungInhalt(pruefung) {
  const teil = el('div', 'db-paket-export-check');
  const intro = absatz('db-paket-export-check-intro', t(`${P}checkIntro`));
  intro.setAttribute('role', 'alert');
  teil.appendChild(intro);
  for (const e of (pruefung && pruefung.tabellen) || []) {
    if (!e || !(e.befundeGesamt > 0)) continue;
    const tabelle = e.name || e.pfad || '';
    const kopf =
      e.regelwidrig > 0
        ? zahlText(`${P}checkTable`, e.regelwidrig, { tabelle })
        : zahlText(`${P}checkFindings`, e.befundeGesamt, { tabelle });
    teil.appendChild(befundBlock('db-paket-export-check-table', kopf, e));
  }
  const uebrige = pruefung && pruefung.uebrige;
  if (uebrige && uebrige.befundeGesamt > 0)
    teil.appendChild(
      befundBlock(
        'db-paket-export-check-other',
        zahlText(`${P}checkOther`, uebrige.befundeGesamt),
        uebrige,
      ),
    );
  return teil;
}

/**
 * Die Ansicht des Berichts (A9).
 *
 * @param {object} bericht Der Bericht des Kanals.
 * @param {Array<{wert: string, text: string}>} wege Die Wege der Änderungsbelege.
 * @returns {HTMLElement}
 */
export function berichtInhalt(bericht, wege) {
  const b = bericht || {};
  // 4T-002770 (B5): beim Weg mit ersetzten Namen die Zahl der Platzhalter.
  const ersetzt = Number.isSafeInteger(b.ersetztePersonen)
    ? [
        zahlText(`${P}report.replacedPeople`, b.ersetztePersonen),
        zahlText(`${P}report.replacedHosts`, b.ersetzteRechner),
      ]
    : [];
  const zeilen = [
    fuelle(t(`${P}report.file`), { pfad: b.pfad || b.datei || '' }),
    fuelle(t(`${P}report.revision`), { stand: b.stand }),
    zahlText(`${P}report.tablesWith`, b.tabellenMitDaten),
    zahlText(`${P}report.tablesWithout`, b.tabellenOhneDaten),
    zahlText(`${P}report.records`, b.datensaetze),
    zahlText(`${P}report.documents`, b.weitereDokumente),
    zahlText(`${P}report.images`, b.bilder),
    aenderungsbelegeZeile(b.aenderungsbelege, wege),
    ...ersetzt,
    t(`${P}report.users`),
  ];
  return liste('db-paket-export-report', zeilen);
}
