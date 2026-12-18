// 4T-002533 (Epic 3E-000267, F5 A, S5, S9, O2, O11): Der Verwendungsnachweis
// auf Feld-Ebene — wer ein einzelnes Feld einer Tabelle nennt, und an welcher
// Stelle genau.
//
// **Wozu.** Jede Vorschau einer Änderung an einem Feld sagt, wer es benutzt, und
// das Umbenennen schreibt allein an den gelieferten Stellen um (F5 A). Der
// Nachweis der Schreib-Stufe (`verwendungsnachweis.js`) endet bei Tabelle und
// Datensatz; dieses Modul steht daneben und nicht darin, weil jenes eine andere
// Frage beantwortet und beide unabhängig wachsen.
//
// **Die Quellen, je mit eigener Art der Fundstelle:**
//   maske          Platzhalter der Masken-Dateien: `{{field:…}}` der eigenen
//                  Tabelle, Ausdrücke in `{{value:…}}` und `{{when:…}}` auch über
//                  einen Verweis-Pfad aus einer anderen Tabelle, das Feld hinter
//                  `BY` in `{{list:…}}`, wenn die Positionen aus dieser Tabelle kommen
//   abfrage        Abfrage-Blöcke einer Abfrage-Datei (Marke `query`)
//   listenmaske    ebenso, wenn die Datei eine Listen-Maske ist (`editable: true`)
//   abfrageBlock   Abfrage-Blöcke in einem gewöhnlichen Dokument (O11, Entscheidung
//                  des Product Owners vom 2026-11-04)
//   definition     Angaben der eigenen Definition: `key`, `display`, die Feld-Regel
//                  `check` des Feldes selbst, `checks`, `editable` der Tabelle und
//                  `editable` jedes Feldes (S5)
//   verweisSpalte  bei einem einteiligen Schlüssel aus diesem Feld die
//                  Verweis-Spalten, die auf die Tabelle zeigen und damit über den
//                  Schlüssel-Wert zeigen können
//   dateiAbfrage   mögliche Fundstelle (O13, Entscheidung des Product Owners vom
//                  2026-11-04): eine Abfrage der Datei-Ebene, deren Quelle der
//                  Ordner einer Kartei-Tabelle ist und die das Feld als
//                  Dokument-Eigenschaft nennt. Welche Tabelle sie meint, ist aus
//                  `FROM` nicht eindeutig bestimmbar; sie trägt deshalb
//                  `umschreiben: false`, und das Umbenennen schreibt sie nicht um.
//   workflow       Befehls-Zeilen einer Workflow-Datei (4T-002552, Dm der
//                  Konzept-Runde 4T-002543): Paare der Datensatz-Befehle,
//                  `{{record:…}}` in einer Schleife über die Tabelle und
//                  `{{db:…}}`; Regeln und Grenzen in `verwendung-feld-workflows.js`
//
// **Sichten einer Kartei-Tabelle** (O12, Entscheidung vom selben Tag): In einer
// Abfrage-Datei, die eine Kartei-Tabelle unter `views` nennt, meint
// `this.<Name>` die gezeigte Karteikarte (`karteikarte-sichten.js` gibt sie als
// Träger-Datei an die Auswertung). Dort ist `this.<Name>` deshalb eine
// Fundstelle des Feldes dieser Tabelle, mit dem Segment `<Name>` als Stelle,
// auf jeder Ebene der Abfrage, weil der Selbstbezug überall gleich aufgelöst
// wird.
//
// **Welche Tabelle ein Name meint**, entscheidet dieselbe Regel wie in der
// Auswertung: In einer Abfrage der Datensatz-Ebene jede positiv genannte Tabelle
// und das Ziel jeder positiv genannten Hülle; in einer Maske ihre Tabelle. Ein
// Name, den die Tabelle wörtlich führt, ist ihr Feld; sonst liest der längste
// Anfang aus ganzen Segmenten, der ein Feld nennt, und über ein Verweis-Feld geht
// es mit dem Rest in der Ziel-Tabelle weiter (`query-record-fields.js`, E6.2).
// Nicht genannt werden `this.<Name>` außerhalb einer Sicht, `file.<Name>`,
// `record.id` und `record.table`, ein gleichnamiges Feld einer anderen Tabelle,
// eine Abfrage außerhalb der Datensatz-Ebene (bis auf die mögliche Fundstelle
// `dateiAbfrage`) und freier Text. Das Verweis-Feld einer Hülle
// zählt für jede Tabelle, die es als Verweis-Feld führt, weil die Hülle über alle
// solchen Tabellen läuft (`record-hull.js`).
//
// **Die Stelle.** In einer Datei Zeile und Spalte (beide ab 1, Spalten in
// UTF-16-Einheiten wie im Editor), Länge und der geschriebene Text, der dort
// steht; bei einem Pfad nur das Segment, das dieses Feld nennt. In der eigenen
// Definition die Angabe mit Index und, bei einer Regel, Spalte und Länge im Text
// der Regel. Die Feld-Regel `check` nennt das Feld nicht beim Namen (sie spricht
// es als `value` an) und hängt an ihm; sie wird genannt, weil sie mit dem Feld
// entfällt, trägt aber keine Lage.
//
// **Frisch gelesen, nie geschrieben.** Welche Dateien es gibt, sagt die Sicht;
// was sie nennen, sagen die frisch gelesenen Texte, ohne Bestand im Index. Eine
// nicht lesbare Datei steht in `unlesbar`, damit die Auskunft ihre Lücke nennt.
// Mit `definition` läuft der Nachweis gegen eine geänderte, noch nicht
// gespeicherte Definition der Tabelle (Vorschau). Electron-frei.
'use strict';

const path = require('node:path');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const {
  DB_TABLE_KEY,
  istKarteiForm,
  parseFormDefinition,
  parseTableDefinition,
} = require('../../shared/database/table-definition.js');
const { normFolder } = require('../../shared/query/query-sources.js');
const { parseListAngaben } = require('../../shared/database/list-angaben.js');
const { istEinfachesObjekt, alsText } = require('../../shared/database/beschriftung.js');
const {
  ROLLEN,
  abfrageBloecke,
  feldBezuegeDerAbfrage,
  feldBezuegeDesAusdrucks,
  maskenPlatzhalter,
  selbstBezug,
  zeileUndSpalte,
} = require('../../shared/database/feld-stellen.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { LAGEN } = require('./record-auftrag-pruefung.js');
const { neuerLauf, VERWEIS_TYP } = require('./record-regel-hilfen.js');
const { abhaengigeTabellen } = require('./record-regel-loeschschutz.js');
const { findeZielTabelle } = require('./datensatz-liste.js');
const { checkRecordsQuery } = require('../index/query-records.js');
const { abfrageDesTextes, tabelleDerAbfrage } = require('./listen-auskunft.js');
const { markierteDateien, tabellenName, trifftMaskenAngabe } = require('./table-catalog.js');
const { stellenDerWorkflowDatei } = require('./verwendung-feld-workflows.js');

/** Die Arten der Fundstelle, in der Reihenfolge der Antwort. */
const ARTEN = Object.freeze([
  'definition',
  'verweisSpalte',
  'maske',
  'listenmaske',
  'abfrage',
  'abfrageBlock',
  'dateiAbfrage',
  'workflow',
]);

// Die eigenen Angaben eines Datensatzes und die Namensräume, die nie ein Feld
// der Tabelle meinen (`query-record-fields.js`, `perspective-query-eval.js`).
const EIGENE = new Set(['record.id', 'record.table']);
const NAMENSRAEUME = ['this.', 'file.'];
const MD_RE = /\.md$/i;

function fehler(code) {
  return { status: 'error', code };
}

function ohneBom(roh) {
  const text = String(roh);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

// Der Lese-Kontext eines Aufrufs: frisch gelesene Texte und Definitionen, je
// Datei einmal, und die Liste der nicht lesbaren Dateien.
function neuerKontext({ fsp, wurzel, sicht, kopf, feld, definition }) {
  const texte = new Map();
  const definitionen = new Map();
  const unlesbar = [];
  const k = { fsp, wurzel, sicht, kopf, schluessel: pathCompareKey(kopf), unlesbar };
  k.feldKlein = feld.toLowerCase();
  k.liesText = async (pfad) => {
    const s = pathCompareKey(pfad);
    if (!texte.has(s)) {
      let text = null;
      try {
        text = ohneBom(await fsp.readFile(pfad, 'utf8'));
      } catch {
        unlesbar.push(pfad);
      }
      texte.set(s, text);
    }
    return texte.get(s);
  };
  k.tabelle = (angabe) =>
    typeof angabe === 'string' ? findeZielTabelle({ wurzel, sicht, tabelle: angabe }) : null;
  k.definitionVon = async (pfad) => {
    const s = pathCompareKey(pfad);
    if (!definitionen.has(s)) {
      const text = await k.liesText(pfad);
      const data = text === null ? null : extractFrontmatter(text).data;
      definitionen.set(s, { roh: data && data[DB_TABLE_KEY], ...parseTableDefinition(data) });
    }
    return definitionen.get(s);
  };
  // Die geänderte Definition ersetzt die gelesene der eigenen Tabelle.
  if (istEinfachesObjekt(definition))
    definitionen.set(k.schluessel, {
      roh: definition,
      ...parseTableDefinition({ [DB_TABLE_KEY]: definition }),
    });
  return k;
}

function feldZu(felder, klein) {
  return felder.find((f) => f && typeof f.name === 'string' && f.name.toLowerCase() === klein);
}

// Die Felder einer Tabelle für die Zuordnung. In der eigenen Tabelle gilt das
// gefragte Feld immer als vorhanden, auch wenn eine geänderte Definition es
// nicht mehr führt: Gefragt wird nach den Stellen, die den Namen noch tragen.
async function felderVon(k, pfad) {
  const def = await k.definitionVon(pfad);
  const felder = Array.isArray(def.fields) ? def.fields : [];
  if (pathCompareKey(pfad) !== k.schluessel || feldZu(felder, k.feldKlein)) return felder;
  return [...felder, { name: k.feldKlein, type: 'string' }];
}

/**
 * Welche Segmente eines geschriebenen Namens welche Felder welcher Tabellen
 * nennen, nach der Regel der Auswertung (längster Anfang, weiter über ein
 * Verweis-Feld).
 *
 * @returns {Promise<Array<{pfad: string, feld: string, von: number, laenge: number}>>}
 *   `von` zählt ab 0 im geschriebenen Namen.
 */
async function ordneZu(k, name, pfad, von = 0) {
  const klein = name.toLowerCase();
  if (EIGENE.has(klein) || NAMENSRAEUME.some((r) => klein.startsWith(r))) return [];
  const felder = await felderVon(k, pfad);
  const ganz = feldZu(felder, klein);
  if (ganz) return [{ pfad, feld: ganz.name, von, laenge: name.length }];
  for (
    let schnitt = name.lastIndexOf('.');
    schnitt > 0;
    schnitt = name.lastIndexOf('.', schnitt - 1)
  ) {
    const kopfFeld = feldZu(felder, klein.slice(0, schnitt));
    if (!kopfFeld) continue;
    const treffer = [{ pfad, feld: kopfFeld.name, von, laenge: schnitt }];
    const ziel =
      kopfFeld.type === VERWEIS_TYP && kopfFeld.options ? k.tabelle(kopfFeld.options.table) : null;
    if (ziel === null) return treffer;
    return treffer.concat(await ordneZu(k, name.slice(schnitt + 1), ziel, von + schnitt + 1));
  }
  return [];
}

// Die Lagen eines Namens, die das gefragte Feld der eigenen Tabelle nennen, aus
// der Sicht der Tabellen `kontexte`; jede Lage einmal.
async function eigeneLagen(k, name, kontexte) {
  const lagen = new Map();
  for (const pfad of kontexte) {
    for (const z of await ordneZu(k, name, pfad)) {
      if (pathCompareKey(z.pfad) !== k.schluessel || z.feld.toLowerCase() !== k.feldKlein) continue;
      lagen.set(z.von, {
        von: z.von,
        laenge: z.laenge,
        geschrieben: name.slice(z.von, z.von + z.laenge),
      });
    }
  }
  return [...lagen.values()];
}

// Die Fundstelle in einer Datei aus einer Lage im Text.
function dateiStelle(art, pfad, text, pos, laenge, extra) {
  return {
    art,
    pfad,
    ...zeileUndSpalte(text, pos),
    laenge,
    geschrieben: text.slice(pos, pos + laenge),
    ...extra,
  };
}

// --- Masken -------------------------------------------------------------------------

// Die Tabelle der Positionen eines `{{list:…}}`: die eine Tabelle der genannten
// Abfrage-Datei, wie im Positions-Bereich (`positions-auskunft.js`).
async function tabelleDerListe(k, datei) {
  const pfad = markierteDateien(k.sicht).abfragen.find((p) => trifftMaskenAngabe(p, datei));
  const text = pfad ? await k.liesText(pfad) : null;
  const query = text === null ? null : abfrageDesTextes(extractFrontmatter(text).body);
  const tabelle = query === null ? null : tabelleDerAbfrage(query);
  return tabelle === null ? null : k.tabelle(tabelle);
}

async function stellenDerMaske(k, pfad) {
  const text = await k.liesText(pfad);
  if (text === null) return [];
  const fm = extractFrontmatter(text);
  const form = parseFormDefinition(fm.data);
  const maskenKopf = form.istMaske ? k.tabelle(form.table) : null;
  if (maskenKopf === null) return [];
  const eigen = pathCompareKey(maskenKopf) === k.schluessel;
  const basis = text.length - fm.body.length;
  const stellen = [];
  for (const p of maskenPlatzhalter(fm.body)) {
    if (p.platzhalter === 'field') {
      if (eigen && p.name.toLowerCase() === k.feldKlein)
        stellen.push(
          dateiStelle('maske', pfad, text, basis + p.pos, p.name.length, { platzhalter: 'field' }),
        );
    } else if (p.platzhalter === 'list') {
      if (!p.by || p.by.name.toLowerCase() !== k.feldKlein) continue;
      const ziel = await tabelleDerListe(k, p.datei);
      if (ziel !== null && pathCompareKey(ziel) === k.schluessel)
        stellen.push(
          dateiStelle('maske', pfad, text, basis + p.by.pos, p.by.name.length, {
            platzhalter: 'list',
          }),
        );
    } else {
      for (const b of p.bezuege)
        for (const lage of await eigeneLagen(k, b.name, [maskenKopf]))
          stellen.push(
            dateiStelle('maske', pfad, text, basis + b.pos + lage.von, lage.laenge, {
              platzhalter: p.platzhalter,
            }),
          );
    }
  }
  return stellen;
}

// --- Abfragen -----------------------------------------------------------------------

// Die Tabellen, aus deren Sicht die Namen einer Abfrage der Datensatz-Ebene
// gelesen werden, oder null außerhalb dieser Ebene.
function kontexteDer(k, ast) {
  if (ast.scope !== 'records') return null;
  const geprueft = checkRecordsQuery(ast);
  if (geprueft.error) return null;
  const angaben = [
    ...geprueft.tables.positive,
    ...geprueft.tables.positiveHulls.map((h) => h.table),
  ];
  return angaben.map((a) => k.tabelle(a)).filter((p) => p !== null);
}

async function lagenDesBezugs(k, b, kontexte) {
  if (b.rolle !== ROLLEN.huelle) return eigeneLagen(k, b.name, kontexte);
  const eigenes = feldZu(await felderVon(k, k.kopf), b.name.toLowerCase());
  if (!eigenes || eigenes.name.toLowerCase() !== k.feldKlein || eigenes.type !== VERWEIS_TYP)
    return [];
  return [{ von: 0, laenge: b.name.length }];
}

// O12: Die Lage des Feld-Namens in `this.<Name>`, wenn er das gefragte Feld nennt.
function selbstLage(k, b) {
  const s = b.rolle === ROLLEN.ausdruck ? selbstBezug(b.name) : null;
  return s && s.name.toLowerCase() === k.feldKlein ? { von: s.von, laenge: s.name.length } : null;
}

// O13: Liest eine Abfrage der Datei-Ebene aus dem Ordner der Kartei-Tabelle?
// Gezählt wird ein positiv genannter Ordner (nicht unter `-`), verglichen nach
// der Ordner-Regel der Quellen-Ebene (`normFolder`).
function liestKarteiOrdner(k, ast) {
  if (k.karteiOrdner === null || ast.scope !== 'files') return false;
  const positiv = (q) =>
    !!q &&
    (q.type === 'srcOr' || q.type === 'srcAnd'
      ? positiv(q.left) || positiv(q.right)
      : q.type === 'srcFolder' && normFolder(q.value) === k.karteiOrdner);
  return positiv(ast.source);
}

async function stellenDerBloecke(k, pfad, art) {
  const text = await k.liesText(pfad);
  if (text === null || !text.includes('perspective-query')) return [];
  const fm = extractFrontmatter(text);
  const vorKoerper = text.slice(0, text.length - fm.body.length).split('\n').length - 1;
  const dateiArt = art || (parseListAngaben(fm.data).istListe ? 'listenmaske' : 'abfrage');
  const istSicht = k.sichtDateien.has(pathCompareKey(pfad));
  const stellen = [];
  const stelle = (block, b, lage, artDerStelle, extra) => {
    const anfang = b.pos + lage.von;
    const im = zeileUndSpalte(block.text, anfang);
    stellen.push({
      art: artDerStelle,
      pfad,
      zeile: vorKoerper + block.zeile + im.zeile - 1,
      spalte: im.spalte,
      laenge: lage.laenge,
      geschrieben: block.text.slice(anfang, anfang + lage.laenge),
      rolle: b.rolle,
      ...extra,
    });
  };
  for (const block of abfrageBloecke(fm.body)) {
    const gelesen = feldBezuegeDerAbfrage(block.text);
    if (!gelesen) continue;
    if (istSicht)
      for (const b of gelesen.bezuege) {
        const lage = selbstLage(k, b);
        if (lage) stelle(block, b, lage, dateiArt);
      }
    const kontexte = kontexteDer(k, gelesen.ast);
    if (kontexte && kontexte.length > 0) {
      for (const b of gelesen.bezuege)
        for (const lage of await lagenDesBezugs(k, b, kontexte)) stelle(block, b, lage, dateiArt);
    } else if (liestKarteiOrdner(k, gelesen.ast)) {
      for (const b of gelesen.bezuege)
        if (b.rolle === ROLLEN.ausdruck && b.name.toLowerCase() === k.feldKlein)
          stelle(block, b, { von: 0, laenge: b.name.length }, 'dateiAbfrage', {
            umschreiben: false,
          });
    }
  }
  return stellen;
}

// Die Abfrage-Dateien, die eine Kartei-Tabelle unter `views` nennt, zugeordnet
// wie im Katalog (`ordneSichtenZu`, erste passende Datei nach Pfad).
function sichtDateienDer(k, def) {
  const dateien = new Set();
  if (!istKarteiForm(def) || !Array.isArray(def.views)) return dateien;
  const abfragen = markierteDateien(k.sicht).abfragen;
  for (const angabe of def.views) {
    const treffer = abfragen.find((p) => trifftMaskenAngabe(p, angabe));
    if (treffer) dateien.add(pathCompareKey(treffer));
  }
  return dateien;
}

// Alle Markdown-Dateien der Sicht, nach Pfad sortiert; die markierten auch dann,
// wenn die Sicht keine Datei-Liste trägt.
function alleDokumente(sicht) {
  const pfade = new Map();
  const aufnehmen = (p) => {
    if (typeof p === 'string' && MD_RE.test(p)) pfade.set(pathCompareKey(p), p);
  };
  if (sicht.files instanceof Map) for (const p of sicht.files.keys()) aufnehmen(p);
  for (const p of (sicht.dbKindsPerFile || new Map()).keys()) aufnehmen(p);
  return [...pfade.values()].sort();
}

// --- Eigene Definition --------------------------------------------------------------

function regelText(eintrag) {
  const text = alsText(eintrag);
  if (text !== null) return text;
  return istEinfachesObjekt(eintrag) ? alsText(eintrag.rule) : null;
}

function regelStellen(angabe, quelle, feldKlein, extra) {
  const gelesen = typeof quelle === 'string' ? feldBezuegeDesAusdrucks(quelle) : null;
  if (!gelesen) return [];
  return gelesen.bezuege
    .filter((b) => b.name.toLowerCase() === feldKlein)
    .map((b) => ({
      art: 'definition',
      angabe,
      ...extra,
      spalte: b.pos + 1,
      laenge: b.laenge,
      geschrieben: b.name,
    }));
}

function definitionsStellen(k, roh) {
  if (!istEinfachesObjekt(roh)) return [];
  const klein = k.feldKlein;
  const gleich = (wert) => alsText(wert) !== null && alsText(wert).toLowerCase() === klein;
  const basis = { art: 'definition', pfad: k.kopf };
  const stellen = [];
  if (Array.isArray(roh.key))
    roh.key.forEach((w, index) => gleich(w) && stellen.push({ ...basis, angabe: 'key', index }));
  else if (gleich(roh.key)) stellen.push({ ...basis, angabe: 'key', index: null });
  if (gleich(roh.display)) stellen.push({ ...basis, angabe: 'display' });
  const felder = Array.isArray(roh.fields) ? roh.fields : [];
  for (const eintrag of felder) {
    if (!istEinfachesObjekt(eintrag)) continue;
    const name = alsText(eintrag.name);
    if (name !== null && name.toLowerCase() === klein && eintrag.check !== undefined)
      stellen.push({ ...basis, angabe: 'check', feld: name });
    const quelle = regelText(eintrag.editable);
    if (name !== null)
      stellen.push(...regelStellen('fieldEditable', quelle, klein, { pfad: k.kopf, feld: name }));
  }
  if (Array.isArray(roh.checks))
    roh.checks.forEach((eintrag, index) =>
      stellen.push(...regelStellen('checks', regelText(eintrag), klein, { pfad: k.kopf, index })),
    );
  stellen.push(...regelStellen('editable', regelText(roh.editable), klein, { pfad: k.kopf }));
  return stellen;
}

// Bei einem einteiligen Schlüssel aus diesem Feld die Verweis-Spalten, die auf
// die Tabelle zeigen; dieselbe Suche wie der Lösch-Schutz.
async function verweisSpalten(k, def) {
  if (!Array.isArray(def.key) || def.key.length !== 1 || def.key[0].toLowerCase() !== k.feldKlein)
    return [];
  const lauf = neuerLauf({
    bereichsWurzel: k.wurzel,
    schritte: [],
    bestaende: new Map(),
    tabellenSicht: () => ({ status: 'ready', sicht: k.sicht }),
    fsp: k.fsp,
  });
  const karte = await abhaengigeTabellen(lauf, k.sicht, new Set([k.schluessel]));
  return (karte.get(k.schluessel) || []).flatMap(({ kopf, felder }) =>
    [...felder].map((feld) => ({
      art: 'verweisSpalte',
      pfad: kopf,
      tabelle: tabellenName(kopf),
      feld,
    })),
  );
}

// --- Auskunft -----------------------------------------------------------------------

function ordne(stellen) {
  const rang = (s) => ARTEN.indexOf(s.art);
  return stellen.sort(
    (a, b) =>
      rang(a) - rang(b) ||
      (a.pfad < b.pfad ? -1 : a.pfad > b.pfad ? 1 : 0) ||
      (a.zeile || 0) - (b.zeile || 0) ||
      (a.spalte || 0) - (b.spalte || 0),
  );
}

/**
 * Die Stellen, die ein Feld einer Tabelle nennen.
 *
 * @param {object} p Parameter.
 * @param {object} p.fsp Dateizugriff (`readFile`); **Pflicht**.
 * @param {string} p.wurzel Wurzel des Bereichs.
 * @param {object|null} p.sicht Die bereite Tabellen-Sicht des Bereichs-Index.
 * @param {string} p.tabelle Name oder Pfad der Tabelle.
 * @param {string} p.feld Der Feld-Name, ohne Rücksicht auf die Schreibung.
 * @param {object|null} [p.definition] Der Behälter `db-table` einer geänderten,
 *   noch nicht gespeicherten Definition; ohne ihn gilt die gelesene.
 * @returns {Promise<object>} `{status: 'ready', tabelle, pfad, feld, fundstellen,
 *   unlesbar}`; ohne Sicht `status: 'unavailable'`, bei unbekannter Tabelle
 *   `{status: 'error', code}` mit einem Code aus `LAGEN`.
 */
async function verwendungDesFeldes({ fsp, wurzel, sicht, tabelle, feld, definition = null }) {
  if (!fsp || typeof fsp.readFile !== 'function')
    throw new TypeError('verwendungDesFeldes: fsp ist Pflicht und muss readFile tragen');
  const name = typeof feld === 'string' ? feld.trim() : '';
  if (!sicht || typeof wurzel !== 'string' || wurzel === '' || name === '')
    return { status: 'unavailable', tabelle: null, fundstellen: [] };
  try {
    const kopf = findeZielTabelle({ wurzel, sicht, tabelle });
    if (kopf === null) return fehler(LAGEN.tabelleUnbekannt);
    const k = neuerKontext({ fsp, wurzel, sicht, kopf, feld: name, definition });
    const eigene = await k.definitionVon(kopf);
    k.sichtDateien = sichtDateienDer(k, eigene);
    k.karteiOrdner = istKarteiForm(eigene)
      ? normFolder(path.relative(wurzel, path.dirname(kopf)))
      : null;
    const stellen = [...definitionsStellen(k, eigene.roh), ...(await verweisSpalten(k, eigene))];
    for (const pfad of markierteDateien(sicht).masken)
      stellen.push(...(await stellenDerMaske(k, pfad)));
    const abfragen = new Set(markierteDateien(sicht).abfragen.map(pathCompareKey));
    const tabelleDerAbfrage = (datei) => tabelleDerListe(k, datei);
    for (const pfad of alleDokumente(sicht)) {
      const art = abfragen.has(pathCompareKey(pfad)) ? null : 'abfrageBlock';
      stellen.push(...(await stellenDerBloecke(k, pfad, art)));
      stellen.push(...(await stellenDerWorkflowDatei(k, pfad, tabelleDerAbfrage)));
    }
    return {
      status: 'ready',
      tabelle: tabellenName(kopf),
      pfad: kopf,
      feld: name,
      fundstellen: ordne(stellen),
      unlesbar: [...k.unlesbar].sort(),
    };
  } catch {
    // Ein Bruch, den keine benannte Lage beschreibt, bekommt deren eigenen Code.
    return fehler(LAGEN.unerwartet);
  }
}

module.exports = { ARTEN, verwendungDesFeldes };
