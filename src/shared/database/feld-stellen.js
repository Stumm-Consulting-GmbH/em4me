// 4T-002533 (Epic 3E-000267, F5 A, S9, O2): Die Stellen, an denen ein Text
// einen Feld-Namen nennt — in einem Ausdruck der Abfrage-Sprache, in einer
// Abfrage und in den Platzhaltern eines Masken-Körpers —, je mit ihrer genauen
// Lage im Text, damit das Umbenennen allein dort umschreiben kann.
//
// **Warum der Syntaxbaum allein nicht reicht.** Der Parser der Abfrage-Sprache
// (`perspective-query.js`) führt einen Feld-Bezug als Knoten `{ type: 'field',
// name }` ohne Lage; die Lage tragen nur die Token. Welches Token aber ein
// Feld-Bezug ist, entscheidet erst der Parser: dasselbe Wort ist je nach Stellung
// Klausel, Ebenen-Wort, Funktions-Name, Form einer Darstellung oder Feld. Statt
// diese Regeln hier ein zweites Mal aufzuschreiben, fragt das Modul den Parser
// selbst: Ein Wort-Token ist genau dann ein Feld-Bezug, wenn die Abfrage mit
// einem eindeutigen Ersatz-Namen an seiner Stelle denselben Baum ergibt, in dem
// allein dieser Feld-Knoten den Ersatz-Namen trägt. Damit gilt jede Regel des
// Parsers unverändert, auch eine künftige, und kein Wort wird als Feld gelesen,
// das der Parser anders liest. Verglichen wird ohne die Angabe `pos`, die nur
// Funktions-Aufrufe tragen und die mit der Länge des Ersatzes wandert.
//
// **Drei Rollen eines Feld-Namens in einer Abfrage:** im Ausdruck (Spalte,
// `WHERE`, `SORT`, `GROUP BY`, `HAVING`, Liste nach `LIST`), als Verweis-Feld
// einer Hülle (`ancestors(…, feld)`, `descendants(…, feld)`, als Wort oder als
// Zeichenkette) und als Feld der Darstellung (`DISPLAY tree BY feld`). Eine
// Zeichenkette ist sonst ein Wert und nie ein Feld-Bezug (`FROM "Library"`,
// `book = "A Wizard of Earthsea"`, `AS "Titel"`).
//
// **Der Masken-Körper** wird nach den Regeln von `form-body.js` gelesen:
// `{{field:<name>}}` überall, `{{value:<ausdruck>}}` überall, `{{when:<ausdruck>}}`
// und `{{list:<Abfrage-Datei> BY <feld>}}` nur allein auf ihrer Zeile, ein
// Platzhalter nie über ein Zeilenende, `\{{` nie als Platzhalter. Ein Ausdruck,
// der sich nicht lesen lässt, wird nicht ausgewertet und nennt deshalb nichts.
// Die Regeln stehen hier ein zweites Mal, weil die Zerlegung dort keine Lagen
// liefert; ein Prüffall hält beide Lesarten deckungsgleich.
//
// Was die Stellen bedeuten (welche Tabelle ein Name meint), entscheidet der
// Aufrufer; hier steht allein, wo ein Name steht. Prozess-neutral (kein
// Electron, kein DOM, kein Datei-Zugriff).
'use strict';

const { parseQuery, parseExpression, tokenize } = require('../query/perspective-query.js');
const { liesWertAusdruck } = require('./form-wert.js');
const { schliesstZaun, zaunOeffnung } = require('../markdown/fence-level.js');

/** Die Sprache des Abfrage-Blocks, wie im Katalog (`table-catalog.js`). */
const ABFRAGE_SPRACHE = 'perspective-query';

/** Die Rollen eines Feld-Namens in einer Abfrage. */
const ROLLEN = Object.freeze({
  ausdruck: 'ausdruck',
  huelle: 'huelle',
  darstellung: 'darstellung',
});

// Ein Ersatz-Name, der in der Quelle nicht vorkommt; klein geschrieben, weil
// Hülle und Darstellung ihre Namen klein führen.
function ersatzFuer(quelle) {
  const klein = quelle.toLowerCase();
  let n = 0;
  while (klein.includes(`zzfeldprobe${n}`)) n += 1;
  return `zzfeldprobe${n}`;
}

// Der Baum als Text ohne die Lage der Funktions-Aufrufe.
function alsVergleich(ast) {
  return JSON.stringify(ast, (schluessel, wert) => (schluessel === 'pos' ? undefined : wert));
}

// Benennt im Baum den Ersatz zurück und sagt, in welcher Rolle er stand, oder
// null, wenn er nirgends als Feld stand.
function zurueck(knoten, ersatz, geschrieben) {
  let rolle = null;
  const geh = (k) => {
    if (Array.isArray(k)) return k.forEach(geh);
    if (!k || typeof k !== 'object') return;
    if (k.type === 'field' && k.name === ersatz) {
      k.name = geschrieben;
      rolle = ROLLEN.ausdruck;
    }
    if (k.type === 'srcHull' && Array.isArray(k.fields)) {
      k.fields = k.fields.map((f) => {
        if (f !== ersatz) return f;
        rolle = ROLLEN.huelle;
        return geschrieben.toLowerCase();
      });
    }
    if (k.display && k.display.by === ersatz) {
      k.display.by = geschrieben.toLowerCase();
      rolle = ROLLEN.darstellung;
    }
    for (const wert of Object.values(k)) if (wert && typeof wert === 'object') geh(wert);
  };
  geh(knoten);
  return rolle;
}

// Die Lage des Namens in einem Token: beim Wort das Wort, bei der Zeichenkette
// ihr Inhalt ohne umgebenden Leerraum.
function lageDes(token) {
  if (token.type === 'field') return { pos: token.pos, name: token.value };
  const name = token.value.trim();
  const vorlauf = token.value.length - token.value.trimStart().length;
  return { pos: token.pos + 1 + vorlauf, name };
}

/**
 * Die Feld-Namen einer Abfrage oder eines Ausdrucks mit ihrer Lage.
 *
 * @param {string} quelle Der Text der Abfrage oder des Ausdrucks.
 * @param {(text: string) => {ok: boolean, ast?: object}} lies Der Leser, der
 *   den Text zum Baum macht (`parseQuery` oder `parseExpression`).
 * @returns {{ast: object, bezuege: Array<{name: string, pos: number, laenge: number,
 *   rolle: string}>}|null} `name` so geschrieben, wie er dasteht; `pos` zählt
 *   ab 0 im Text. Null, wenn der Text sich nicht lesen lässt.
 */
function feldBezuegeMitLage(quelle, lies) {
  const text = typeof quelle === 'string' ? quelle : '';
  const basis = lies(text);
  const zerlegt = tokenize(text);
  if (!basis.ok || !zerlegt.ok) return null;
  const soll = alsVergleich(basis.ast);
  const ersatz = ersatzFuer(text);
  const bezuege = [];
  for (const token of zerlegt.tokens) {
    if (token.type !== 'field' && token.type !== 'string') continue;
    const { pos, name } = lageDes(token);
    if (name === '') continue;
    const probe = lies(text.slice(0, pos) + ersatz + text.slice(pos + name.length));
    if (!probe.ok) continue;
    const rolle = zurueck(probe.ast, ersatz, name);
    if (rolle !== null && alsVergleich(probe.ast) === soll)
      bezuege.push({ name, pos, laenge: name.length, rolle });
  }
  return { ast: basis.ast, bezuege };
}

/** Die Feld-Namen einer Abfrage (Klausel-Form oder Alt-Ausdruck), oder null. */
function feldBezuegeDerAbfrage(quelle) {
  return feldBezuegeMitLage(quelle, (t) => parseQuery(t));
}

/** Die Feld-Namen eines Ausdrucks (Regel, Wert-Platzhalter), oder null. */
function feldBezuegeDesAusdrucks(quelle) {
  return feldBezuegeMitLage(quelle, (t) => parseExpression(t));
}

/**
 * Die Abfrage-Blöcke der obersten Ebene eines Textes, nach der Zaun-Regel des
 * Katalogs; ein Block in einem umschließenden Zaun ist zitierter Text.
 *
 * @param {string} text Der Körper eines Dokuments.
 * @returns {Array<{zeile: number, text: string}>} `zeile` ist die erste Zeile
 *   des Inhalts im Text (ab 1); der Text ohne Zeilenende-Zeichen `\r`.
 */
function abfrageBloecke(text) {
  const bloecke = [];
  let offen = null;
  let block = null;
  const zeilen = String(text == null ? '' : text).split('\n');
  zeilen.forEach((zeile, index) => {
    if (offen) {
      if (schliesstZaun(zeile, offen)) {
        if (block) bloecke.push({ zeile: block.zeile, text: block.zeilen.join('\n') });
        offen = null;
        block = null;
      } else if (block) block.zeilen.push(zeile.replace(/\r$/, ''));
      return;
    }
    offen = zaunOeffnung(zeile);
    if (offen && offen.sprache === ABFRAGE_SPRACHE) block = { zeile: index + 2, zeilen: [] };
  });
  return bloecke;
}

// Die Platzhalter-Muster von `form-body.js`.
const FELD_RE = /^\s*field\s*:(.*)$/i;
const WERT_RE = /^\s*value\s*:(.*)$/i;
const WHEN_RE = /^\s*when\s*:(.*)$/i;
const LISTE_RE = /^\s*list\s*:(.*)$/i;
const LISTE_BY_RE = /^(.*?)\s+by\s+(\S.*)$/i;

function alleinAufZeile(quelle, anfang, ende) {
  const zeilenAnfang = quelle.lastIndexOf('\n', anfang - 1) + 1;
  let zeilenEnde = quelle.indexOf('\n', ende);
  if (zeilenEnde < 0) zeilenEnde = quelle.length;
  return (
    quelle.slice(zeilenAnfang, anfang).trim() === '' && quelle.slice(ende, zeilenEnde).trim() === ''
  );
}

// Lage und Text des Restes nach dem Doppelpunkt, ohne Leerraum an den Rändern.
function rest(innen, treffer, start) {
  const roh = treffer[1];
  const vorlauf = roh.length - roh.trimStart().length;
  return { text: roh.trim(), pos: start + innen.length - roh.length + vorlauf };
}

function ausdruckStelle(platzhalter, innen, treffer, start) {
  const { text, pos } = rest(innen, treffer, start);
  // Ein Ausdruck, der sich nicht lesen lässt, wird nicht ausgewertet (form-body.js).
  const gelesen = liesWertAusdruck(text) === null ? null : feldBezuegeDesAusdrucks(text);
  const bezuege = gelesen ? gelesen.bezuege.map((b) => ({ ...b, pos: pos + b.pos })) : [];
  return { platzhalter, ausdruck: text, bezuege };
}

function listenStelle(innen, treffer, start) {
  const { text, pos } = rest(innen, treffer, start);
  const mitBy = LISTE_BY_RE.exec(text);
  const datei = (mitBy ? mitBy[1] : text).trim();
  if (datei === '') return null;
  if (!mitBy) return { platzhalter: 'list', datei, by: null };
  const name = mitBy[2].trim();
  return { platzhalter: 'list', datei, by: { name, pos: pos + text.length - mitBy[2].length } };
}

/**
 * Die Platzhalter eines Masken-Körpers, die Feld-Namen tragen können.
 *
 * @param {string} text Der Körper der Masken-Datei.
 * @returns {Array<object>} In Text-Reihenfolge: `{platzhalter: 'field', name, pos}`,
 *   `{platzhalter: 'value'|'when', ausdruck, bezuege: Array<{name, pos, laenge, rolle}>}`
 *   und `{platzhalter: 'list', datei, by: {name, pos}|null}`; jede `pos` zählt
 *   ab 0 im Körper.
 */
function maskenPlatzhalter(text) {
  const quelle = typeof text === 'string' ? text : '';
  const stellen = [];
  let i = 0;
  while (i < quelle.length) {
    if (quelle[i] === '\\' && quelle.startsWith('{{', i + 1)) {
      i += 3;
      continue;
    }
    const zeilenEnde = quelle.indexOf('\n', i);
    const schluss = quelle.startsWith('{{', i) ? quelle.indexOf('}}', i + 2) : -1;
    if (schluss < 0 || (zeilenEnde >= 0 && schluss > zeilenEnde)) {
      i += 1;
      continue;
    }
    const start = i + 2;
    const innen = quelle.slice(start, schluss);
    const allein = alleinAufZeile(quelle, i, schluss + 2);
    const feld = FELD_RE.exec(innen);
    const wert = feld ? null : WERT_RE.exec(innen);
    const when = feld || wert ? null : WHEN_RE.exec(innen);
    const liste = feld || wert || when ? null : LISTE_RE.exec(innen);
    if (feld) {
      const { text: name, pos } = rest(innen, feld, start);
      if (name !== '') stellen.push({ platzhalter: 'field', name, pos });
    } else if (wert) stellen.push(ausdruckStelle('value', innen, wert, start));
    else if (when && allein) stellen.push(ausdruckStelle('when', innen, when, start));
    else if (liste && allein) {
      const stelle = listenStelle(innen, liste, start);
      if (stelle) stellen.push(stelle);
    }
    i = schluss + 2;
  }
  return stellen;
}

// Das Präfix des Selbstbezugs; die Auswertung vergleicht es ohne Rücksicht auf
// die Schreibung (`resolveField` in `perspective-query-eval.js`).
const SELBST_PRAEFIX = 'this.';

/**
 * Der Selbstbezug `this.<Name>` eines geschriebenen Feld-Namens: der Name hinter
 * dem Präfix und seine Lage im geschriebenen Namen. In einer Sicht einer
 * Kartei-Tabelle meint er ein Feld der gezeigten Karteikarte (Entscheidung des
 * Product Owners vom 2026-11-04, O12 des Epics 3E-000267); was er dort meint,
 * entscheidet der Aufrufer.
 *
 * @param {string} name Der geschriebene Name, wie ihn `feldBezuegeDerAbfrage` liefert.
 * @returns {{von: number, name: string}|null} `von` zählt ab 0 im geschriebenen
 *   Namen; null ohne das Präfix oder ohne Namen dahinter.
 */
function selbstBezug(name) {
  if (typeof name !== 'string') return null;
  if (name.slice(0, SELBST_PRAEFIX.length).toLowerCase() !== SELBST_PRAEFIX) return null;
  const rest = name.slice(SELBST_PRAEFIX.length);
  return rest === '' ? null : { von: SELBST_PRAEFIX.length, name: rest };
}

/**
 * Zeile und Spalte einer Lage in einem Text, beide ab 1.
 *
 * @param {string} text Der Text.
 * @param {number} pos Die Lage ab 0.
 * @returns {{zeile: number, spalte: number}}
 */
function zeileUndSpalte(text, pos) {
  const davor = text.slice(0, pos);
  const umbruch = davor.lastIndexOf('\n');
  return { zeile: davor.split('\n').length, spalte: pos - umbruch };
}

module.exports = {
  ROLLEN,
  feldBezuegeDerAbfrage,
  feldBezuegeDesAusdrucks,
  abfrageBloecke,
  maskenPlatzhalter,
  selbstBezug,
  zeileUndSpalte,
};
