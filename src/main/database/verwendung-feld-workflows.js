// 4T-002552 (Epic 3E-000267, Dm der Konzept-Runde 4T-002543): Der
// Verwendungsnachweis auf Feld-Ebene in Workflow-Dateien, dazu die Lesbarkeit
// eines neuen Namens und die Gegenprobe nach dem Umschreiben.
//
// **Wozu.** Die Befehle der Workflows Stufe D (Da, Dc, Dd, entschieden am
// 2026-11-04) nennen Feldnamen. Nach dem Umbenennen eines Felds fände eine
// Zeile ihr Feld sonst nicht mehr; der Nachweis liefert die Stellen, und das
// Umbenennen zieht sie im selben Auftrag nach wie Masken und Abfragen
// (`verwendung-feld.js`, `schema-umbenennen.js`).
//
// **Workflow-Datei** ist eine Markdown-Datei mit `workflow: true` im Dateikopf
// (`readWorkflowDocument`); gelesen werden die Zeilen jedes Code-Blocks
// `workflow` der obersten Ebene (`workflowBlocks`) mit dem Zeilen-Leser
// (`readLine`), der keine Befehle kennt und die Befehle der Stufe D deshalb
// schon vor ihrer Auslieferung als Schlüsselwort und Bausteine liest.
// Kommentar-Zeilen, unlesbare Zeilen und Zeilen außerhalb der Blöcke zählen nicht.
//
// **Drei Formen einer Fundstelle** (`form`):
//   paar     der Schlüssel eines Paares `feld="Wert"` in `db-create` und
//            `db-update`, wenn das erste Argument als Text die Tabelle nennt
//   record   `{{record:feld}}` in einer Zeile innerhalb eines Blocks
//            `db-for-each "<Abfrage-Datei>"` … `end`, wenn die eine Tabelle
//            dieser Abfrage-Datei die gefragte ist (Auflösung wie bei
//            `{{list:…}}`, vom Aufrufer gegeben); `{{record:id}}`,
//            `{{record:table}}` und `{{record:file}}` sind nie ein Feld
//   db       das Segment `feld` in `{{db:Tabelle:Datensatz:feld}}`, in jedem
//            Text-Argument jeder Befehls-Zeile, wenn `Tabelle` die gefragte nennt
// Platzhalter liest allein die Vorlagen-Engine (`analyzeTemplate`, 4T-002855),
// die beim Lauf dieselben Texte ausführt: `\{{` ist maskiert, der Platzhalter
// endet am ersten `}}`, `{{record:…}}` trägt genau eine, `{{db:…}}` genau drei
// nicht leere Angaben. Einen Text, den die Engine abweist (unbekannter oder
// defekter Platzhalter, nicht geschlossener Platzhalter), führt der Lauf nicht
// aus; er trägt deshalb keine Fundstelle, auch nicht für seine übrigen
// Platzhalter. Die Engine liest den Wert eines Bausteins (`\"` als `"`); die
// Fundstelle nennt die Lage in der geschriebenen Zeile.
//
// **Welche Tabelle eine Zeile nennt**, entscheidet dieselbe Auflösung wie
// `FROM <Tabelle>` einer Abfrage (`findeZielTabelle` aus `datensatz-liste.js`,
// aufgerufen in `recordsQueryFor` von `query-records.js`): Name ohne Endung
// ohne Rücksicht auf die Schreibung oder Pfad. **Grenze:** Trägt mehr als eine
// Tabelle der Sicht diesen Namen (gleicher Name in verschiedenen Ordnern),
// wäre die Zuordnung geraten; die Zeile ist dann keine Fundstelle. Ebenso
// keine Fundstelle ist eine Tabellen-Angabe mit Platzhalter.
//
// Datei-Zugriff allein über den Lese-Kontext `k` des Nachweises. Electron-frei.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { analyzeTemplate } = require('../../shared/template-engine.js');
const { readLine } = require('../../shared/workflows/workflow-line-reader.js');
const {
  frontmatterLineCount,
  readWorkflowDocument,
  workflowBlocks,
} = require('../../shared/workflows/workflow-document.js');
const { findeZielTabelle } = require('./datensatz-liste.js');
const { kopfDateien } = require('./record-regel-hilfen.js');
const { tabellenName } = require('./table-catalog.js');

const FORMEN = Object.freeze({ paar: 'paar', record: 'record', db: 'db' });

// Befehle mit Paaren (Da); `db-delete` hat keine.
const DATENSATZ_BEFEHLE = new Set(['db-create', 'db-update']);
const SCHLEIFE = 'db-for-each';
const ENDE = 'end';
// Die eigenen Angaben eines Datensatzes in der Schleife (Dc), nie ein Feld.
const RECORD_EIGENE = new Set(['id', 'table', 'file']);
// Die Zeichen, die der Zeilen-Leser am Anfang eines Bausteins als eigenen
// Fehler meldet; im Namen sind sie nirgends lesbar.
const TYPOGRAFISCH = /[„“”«»]/;

// Öffnet die Zeile einen Block bis `end`? Bedingungen und Schleifen der Stufe 3
// und die Schleife der Stufe D.
function oeffnetBlock(keyword) {
  return keyword === SCHLEIFE || keyword === 'for-each' || keyword.startsWith('if-');
}

/**
 * Die Platzhalter eines Textes, gelesen von der Vorlagen-Engine; leer, wenn die
 * Engine den Text abweist.
 *
 * @param {string} text Der Wert eines Bausteins.
 * @returns {Array<{von: number, inhalt: string, knoten: object}>} `von` ist der
 *   Offset des Inhalts hinter `{{`, `knoten` der Knoten der Engine.
 */
function platzhalterIn(text) {
  const analyse = analyzeTemplate(text);
  if (!analyse.ok) return [];
  return analyse.segments
    .filter((s) => s.type !== 'lit')
    .map((s) => ({ von: s.from + 2, inhalt: text.slice(s.from + 2, s.to - 2), knoten: s }));
}

// Das Feld-Segment eines Platzhalters `record` oder `db` nach dem Knoten der
// Engine: Form, Name, sein Offset im Text und bei `db` die Tabellen-Angabe;
// sonst null. Die Lage sucht das Segment hinter dem Trenner, den die Engine
// für die Angabe zählt, ohne Rand-Leerraum wie ihr `trim`.
function feldSegment(p) {
  const k = p.knoten;
  if (!k.befehlsZeile) return null;
  const istDb = !!k.db;
  if (!istDb && !k.name.startsWith(`${FORMEN.record}:`)) return null;
  const index = istDb ? 3 : 1;
  const teile = p.inhalt.split(':');
  const segment = teile[index];
  const vorSegment = teile.slice(0, index).join(':').length + 1;
  const rand = segment.length - segment.trimStart().length;
  return {
    form: istDb ? FORMEN.db : FORMEN.record,
    name: istDb ? k.db.field : k.name.slice(FORMEN.record.length + 1),
    von: p.von + vorSegment + rand,
    tabelle: istDb ? k.db.table : null,
  };
}

// Die Text-Argumente einer Anweisung (Texte und die Werte der Paare): der Wert,
// den die Engine liest, die geschriebene Fassung aus der Zeile und deren Offset
// in der Zeile.
function texteDer(zeile, anweisung) {
  return anweisung.tokens
    .filter((t) => t.type === 'string' || t.type === 'pair')
    .map((t) => {
      const basis = t.type === 'pair' ? t.from + t.key.length + 2 : t.from + 1;
      return { basis, roh: zeile.slice(basis, t.to - 1), wert: t.value };
    });
}

// Der Offset in der geschriebenen Fassung zu einem Offset im Wert: `\"` steht
// geschrieben mit zwei Zeichen für eines im Wert.
function rohOffset(roh, imWert) {
  let i = 0;
  for (let j = 0; j < imWert; j += 1) i += roh[i] === '\\' && roh[i + 1] === '"' ? 2 : 1;
  return i;
}

/**
 * Die Tabelle, die eine Angabe in einer Befehls-Zeile nennt, aufgelöst wie
 * `FROM <Tabelle>`; null bei Platzhalter, unbekanntem oder mehrdeutigem Namen.
 *
 * @param {object} k Der Lese-Kontext des Nachweises (`wurzel`, `sicht`).
 * @param {string} angabe
 * @returns {string|null} Pfad der Kopf-Datei.
 */
function tabelleDerAngabe(k, angabe) {
  if (typeof angabe !== 'string' || angabe.includes('{{')) return null;
  const klein = angabe.trim().toLowerCase();
  const gleichnamig = kopfDateien(k.sicht).filter((p) => tabellenName(p).toLowerCase() === klein);
  if (gleichnamig.length > 1) return null;
  return findeZielTabelle({ wurzel: k.wurzel, sicht: k.sicht, tabelle: angabe });
}

function nenntZiel(k, angabe) {
  const pfad = tabelleDerAngabe(k, angabe);
  return pfad !== null && pathCompareKey(pfad) === k.schluessel;
}

// Die Stellen einer Anweisung; `inSchleife` sagt, ob sie in einer Schleife über
// die Datensätze der gefragten Tabelle steht.
function stellenDerAnweisung(k, pfad, zeile, nr, anweisung, inSchleife) {
  const stellen = [];
  const stelle = (form, von, laenge) =>
    stellen.push({
      art: 'workflow',
      pfad,
      zeile: nr,
      spalte: von + 1,
      laenge,
      geschrieben: zeile.slice(von, von + laenge),
      form,
      befehl: anweisung.keyword,
    });
  const [erstes] = anweisung.tokens;
  if (
    DATENSATZ_BEFEHLE.has(anweisung.keyword) &&
    erstes &&
    erstes.type === 'string' &&
    nenntZiel(k, erstes.value)
  )
    for (const t of anweisung.tokens)
      if (t.type === 'pair' && t.key.toLowerCase() === k.feldKlein)
        stelle(FORMEN.paar, t.from, t.key.length);
  for (const { basis, roh, wert } of texteDer(zeile, anweisung))
    for (const p of platzhalterIn(wert)) {
      const s = feldSegment(p);
      if (!s || s.name.toLowerCase() !== k.feldKlein) continue;
      if (s.form === FORMEN.record && (!inSchleife || RECORD_EIGENE.has(s.name.toLowerCase())))
        continue;
      if (s.form === FORMEN.db && !nenntZiel(k, s.tabelle)) continue;
      const von = rohOffset(roh, s.von);
      stelle(s.form, basis + von, rohOffset(roh, s.von + s.name.length) - von);
    }
  return stellen;
}

/**
 * Die Stellen einer Datei, wenn sie eine Workflow-Datei ist.
 *
 * @param {object} k Der Lese-Kontext des Nachweises (`liesText`, `wurzel`,
 *   `sicht`, `schluessel`, `feldKlein`).
 * @param {string} pfad Absoluter Pfad der Datei.
 * @param {(datei: string) => Promise<string|null>} tabelleDerAbfrage Die eine
 *   Tabelle einer Abfrage-Datei, wie bei `{{list:…}}`.
 * @returns {Promise<object[]>} Stellen mit `art: 'workflow'`, `pfad`, `zeile`,
 *   `spalte`, `laenge`, `geschrieben`, `form` und `befehl`.
 */
async function stellenDerWorkflowDatei(k, pfad, tabelleDerAbfrage) {
  const text = await k.liesText(pfad);
  if (text === null || !text.includes('workflow') || !readWorkflowDocument(text).isWorkflow)
    return [];
  const zeilen = text.split(/\r?\n/);
  const stellen = [];
  const von = frontmatterLineCount(extractFrontmatter(text).raw);
  for (const block of workflowBlocks(zeilen, von)) {
    const rahmen = [];
    for (let i = 0; i < block.lines.length; i += 1) {
      const zeile = block.lines[i];
      const gelesen = readLine(zeile);
      if (!gelesen.ok || !gelesen.statement) continue;
      const a = gelesen.statement;
      if (a.keyword === ENDE) {
        rahmen.pop();
        continue;
      }
      const schleife = [...rahmen].reverse().find((r) => r.schleife);
      const inSchleife = !!schleife && schleife.trifft;
      stellen.push(...stellenDerAnweisung(k, pfad, zeile, block.contentLine + i, a, inSchleife));
      if (!oeffnetBlock(a.keyword)) continue;
      const quelle = a.tokens[0];
      let trifft = false;
      if (
        a.keyword === SCHLEIFE &&
        quelle &&
        quelle.type === 'string' &&
        !quelle.value.includes('{{')
      ) {
        const ziel = await tabelleDerAbfrage(quelle.value);
        trifft = ziel !== null && pathCompareKey(ziel) === k.schluessel;
      }
      rahmen.push({ schleife: a.keyword === SCHLEIFE, trifft });
    }
  }
  return stellen;
}

/**
 * Liest sich der neue Name an einer Stelle der Form `form` wieder als genau
 * dieser Name? `paar`: als Schlüssel eines Paares einer Befehls-Zeile;
 * `record` und `db`: als Feld-Segment des Platzhalters in einem Text-Argument.
 *
 * @param {string} neu
 * @param {string} form `paar`, `record` oder `db`.
 * @returns {boolean}
 */
function workflowNameLesbar(neu, form) {
  if (typeof neu !== 'string' || neu === '' || TYPOGRAFISCH.test(neu)) return false;
  if (form === FORMEN.paar) {
    const gelesen = readLine(`db-update "T" "D" ${neu}="x"`);
    const t = gelesen.ok && gelesen.statement ? gelesen.statement.tokens : [];
    return t.length === 3 && t[2].type === 'pair' && t[2].key === neu && t[2].value === 'x';
  }
  if (form === FORMEN.record && RECORD_EIGENE.has(neu.toLowerCase())) return false;
  const muster = form === FORMEN.db ? `{{db:T:D:${neu}}}` : `{{record:${neu}}}`;
  const gelesen = readLine(`notify "${muster}"`);
  const t = gelesen.ok && gelesen.statement ? gelesen.statement.tokens : [];
  if (t.length !== 1 || t[0].type !== 'string' || t[0].value !== muster) return false;
  const p = platzhalterIn(muster);
  const s = p.length === 1 ? feldSegment(p[0]) : null;
  return !!s && s.form === form && s.name === neu;
}

// Gleichen sich zwei Werte bis auf Feld-Segmente, die vom alten zum neuen Namen
// wechseln? Text außerhalb der Platzhalter muss zeichengleich bleiben.
function wertGleich(vorher, nachher, altKlein, neu) {
  const a = platzhalterIn(vorher);
  const b = platzhalterIn(nachher);
  if (a.length !== b.length) return false;
  const ohne = (text, liste) => {
    let rest = '';
    let ab = 0;
    for (const p of liste) {
      rest += text.slice(ab, p.von - 2);
      ab = p.von + p.inhalt.length + 2;
    }
    return rest + text.slice(ab);
  };
  if (ohne(vorher, a) !== ohne(nachher, b)) return false;
  return a.every((p, i) => {
    const q = b[i];
    if (p.inhalt === q.inhalt) return true;
    const s = feldSegment(p);
    const r = feldSegment(q);
    if (!s || !r || s.form !== r.form || s.name.toLowerCase() !== altKlein || r.name !== neu)
      return false;
    const vor = p.inhalt.slice(0, s.von - p.von);
    const nach = q.inhalt.slice(0, r.von - q.von);
    return (
      vor === nach &&
      p.inhalt.slice(s.von - p.von + s.name.length) ===
        q.inhalt.slice(r.von - q.von + r.name.length)
    );
  });
}

function zeileGleich(vorher, nachher, altKlein, neu) {
  const a = readLine(vorher);
  const b = readLine(nachher);
  if (!a.ok || !b.ok || !a.statement || !b.statement) return false;
  if (a.statement.keyword !== b.statement.keyword) return false;
  const x = a.statement.tokens;
  const y = b.statement.tokens;
  return (
    x.length === y.length &&
    x.every((t, i) => {
      const u = y[i];
      if (t.type !== u.type) return false;
      if (t.type === 'word') return t.value === u.value;
      if (
        t.type === 'pair' &&
        t.key !== u.key &&
        !(t.key.toLowerCase() === altKlein && u.key === neu)
      )
        return false;
      return wertGleich(t.value, u.value, altKlein, neu);
    })
  );
}

/**
 * Die Gegenprobe nach dem Umschreiben einer Workflow-Datei: gleiche Zahl der
 * Zeilen, und jede umgeschriebene Befehls-Zeile liest der Zeilen-Leser als
 * denselben Befehl mit denselben Bausteinen, bis auf den neuen Namen an den
 * Feld-Stellen. Andere Zeilen derselben Datei (etwa ein Abfrage-Block) prüft die
 * Gegenprobe ihrer eigenen Art.
 *
 * @param {string} vorher Text vor dem Umschreiben.
 * @param {string} nachher Text danach.
 * @param {string} alt Der bisherige Feld-Name.
 * @param {string} neu Der neue Feld-Name.
 * @param {number[]} zeilen Die Zeilen (ab 1) der Workflow-Stellen.
 * @returns {boolean}
 */
function workflowGegenprobe(vorher, nachher, alt, neu, zeilen) {
  const a = String(vorher).split('\n');
  const b = String(nachher).split('\n');
  if (a.length !== b.length) return false;
  const altKlein = String(alt).toLowerCase();
  return [...new Set(zeilen)].every(
    (nr) => typeof a[nr - 1] === 'string' && zeileGleich(a[nr - 1], b[nr - 1], altKlein, neu),
  );
}

module.exports = {
  FORMEN,
  stellenDerWorkflowDatei,
  tabelleDerAngabe,
  workflowGegenprobe,
  workflowNameLesbar,
};
