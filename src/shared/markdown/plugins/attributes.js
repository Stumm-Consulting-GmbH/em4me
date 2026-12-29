// 4T-001922 (Epic 3E-000371): Attribut-Blöcke `{#id}` und `{.klasse}`
// (markdown-it-attrs, seit 4T-000202) mit einem Text-Schutz für
// Klammer-Paare ohne gültiges Attribut.
//
// Die Bibliothek (Version 5.0.0, Muster «end of block») schneidet ein `{…}`
// am Ende eines Absatzes auch dann aus dem Text, wenn darin kein erlaubtes
// Attribut steht: `allowedAttributes` filtert allein, welche Attribute gesetzt
// werden, nicht, ob gekürzt wird, und eine Einstellung gegen die Kürzung kennt
// die Version nicht. `Menge {foo}`, `Menge {x=1}` und `Kaputt @{2026-13-40}`
// erschienen deshalb als «Menge» und «Kaputt @», still und ohne Hinweis.
//
// 4T-002576: Dasselbe geschah am Ende einer Tabellenzelle («end of block»),
// hinter einer Auszeichnung mitten im Text (`*x*{foo}`, Muster «inline
// attributes» und «inline nesting 0») und hinter einer Linie (`--- {foo}`,
// Muster «horizontal rule»). Der Schutz deckt deshalb alle vier Muster.
//
// Der Schutz sind zwei eigene Kern-Regeln unmittelbar um die Regel der
// Bibliothek: Vor ihr wird ein Zeichen eines solchen Klammer-Paars durch einen
// Platzhalter ersetzt, sodass keines ihrer Muster es als Attribut-Block
// erkennt; unmittelbar nach ihr wird es zurückgesetzt, der Text bleibt also
// unverändert. Die Bibliothek selbst bleibt unverändert, gültige Attribute
// wirken wie bisher. Ob ein Klammer-Paar ein Attribut-Block ist, entscheiden
// die Hilfsfunktionen der Bibliothek selbst (`utils.js`), damit die Grenze nie
// von der ihren abweicht.
//
// Überschriften sind bewusst ausgenommen und behalten das Verhalten der
// Bibliothek, weil Gliederung (panel-outline.js) und Live-Ansicht
// (live-scans.js, LIVE_HEADING_ATTRS_RE) das Abschneiden am Überschriften-Ende
// spiegeln und Titel und Sprungziel sonst auseinanderliefen.
'use strict';

const markdownItAttrs = require('markdown-it-attrs');
const attrsUtils = require('markdown-it-attrs/utils.js');

// Standardwerte der Bibliothek (index.js), damit die Hilfsfunktionen dieselben
// Begrenzer sehen wie ihre Kern-Regel.
const VORGABEN = {
  leftDelimiter: '{',
  rightDelimiter: '}',
  allowedAttributes: [],
  allowedAttributeValues: [],
};

// Platzhalter ist das erste Zeichen des privaten Bereichs, das im Inhalt selbst
// nicht vorkommt: Es ist kein Begrenzer, also erkennt kein Muster der Bibliothek
// das Klammer-Paar, und beim Zurücksetzen bleibt ein privates Zeichen des
// Dokuments unberührt, gleich was die Bibliothek davor oder danach abschneidet.
const PRIVATER_BEREICH = 0xe000;

function freiesZeichen(text) {
  let code = PRIVATER_BEREICH;
  while (text.includes(String.fromCharCode(code))) code++;
  return String.fromCharCode(code);
}

// Das letzte Text-Kind eines Blocks in der Lesart der Bibliothek (Suche
// «endOfBlockSearch» in patterns.js): Schließ- und Öffnungs-Tags werden
// paarweise übersprungen, ebenso Leerraum-Text und andere Kinder ohne
// Verschachtelung; Inline-Code und Formeln beenden die Suche.
function letztesTextKind(kinder) {
  let tiefe = 0;
  for (let k = kinder.length - 1; k >= 0; k--) {
    const kind = kinder[k];
    if (kind.type === 'code_inline' || kind.type === 'math_inline') return null;
    if (kind.nesting === -1) {
      tiefe++;
      continue;
    }
    if (kind.nesting === 1) {
      tiefe--;
      if (tiefe < 0) return null;
      continue;
    }
    if (tiefe > 0 || kind.type !== 'text' || kind.content.trim() === '') continue;
    return kind;
  }
  return null;
}

// Ersetzt den Begrenzer an der Stelle durch einen Platzhalter und merkt ihn vor.
function verbergen(verborgen, token, stelle, begrenzer) {
  const zeichen = freiesZeichen(token.content);
  token.content =
    token.content.slice(0, stelle) + zeichen + token.content.slice(stelle + begrenzer.length);
  verborgen.push({ token, zeichen, begrenzer });
}

function attributesPlugin(mdInstance, opts) {
  const options = { ...VORGABEN, ...opts };
  const { leftDelimiter: auf, rightDelimiter: zu } = options;
  const amEnde = attrsUtils.hasDelimiters('end', options);
  const amAnfang = attrsUtils.hasDelimiters('start', options);
  const alsGanzes = attrsUtils.hasDelimiters('only', options);
  const ohneAttribut = (text, stelle) => attrsUtils.getAttrs(text, stelle, options).length === 0;
  // Gleicher Ausdruck wie `__hr` in patterns.js, das ihn nicht herausgibt.
  const linie = new RegExp(
    `^( {0,3}[-*_]{3,} ?)${attrsUtils.escapeRegExp(auf)}[^${attrsUtils.escapeRegExp(zu)}]`,
  );
  mdInstance.use(markdownItAttrs, opts);

  // Klammer-Paar am Ende des Blocks: Das schließende Zeichen wird verborgen.
  function schuetzeEnde(verborgen, inline) {
    const kind = letztesTextKind(inline.children);
    if (!kind || !amEnde(kind.content)) return;
    if (!ohneAttribut(kind.content, attrsUtils.findLeftDelimiter(kind.content, options))) return;
    verbergen(verborgen, kind, kind.content.length - zu.length, zu);
    // Auch der Roh-Inhalt des Absatzes: Das Muster «list double softbreak»
    // liest ihn statt der Kinder und entfernte sonst einen Absatz `{foo}`
    // unmittelbar nach einer Liste.
    if (inline.content.endsWith(zu)) {
      verbergen(verborgen, inline, inline.content.length - zu.length, zu);
    }
  }

  // Klammer-Paar unmittelbar hinter Auszeichnung, Verweis, Bild oder Code. Die
  // Bibliothek wiederholt dieses Muster, deshalb zählt nach einem gültigen
  // Block auch der nächste (`*x*{.rot}{foo}`). Verborgen wird das öffnende
  // Zeichen: Ohne das schließende fände sie ein späteres im selben Text.
  function schuetzeHinterAuszeichnung(verborgen, kinder) {
    for (let k = 1; k < kinder.length; k++) {
      const davor = kinder[k - 1];
      if (kinder[k].type !== 'text') continue;
      if (davor.nesting !== -1 && davor.type !== 'image' && davor.type !== 'code_inline') continue;
      const text = kinder[k].content;
      let stelle = 0;
      while (amAnfang(text.slice(stelle)) && !ohneAttribut(text, stelle)) {
        stelle = text.indexOf(zu, stelle) + zu.length;
      }
      if (amAnfang(text.slice(stelle))) verbergen(verborgen, kinder[k], stelle, auf);
    }
  }

  // Zeile, die mit einer Klammer beginnt und mit einer endet (`{foo} b {.rot}`):
  // Die Muster «tables», «list …» und «softbreak then curly» halten sie für
  // einen einzigen Attribut-Block, lesen allein das erste Paar und entfernen die
  // ganze Zeile.
  function schuetzeGanzeZeile(verborgen, token) {
    if (!token || !alsGanzes(token.content) || !ohneAttribut(token.content, 0)) return;
    verbergen(verborgen, token, 0, auf);
  }

  // Klammer-Paar hinter einer Linie: Das Muster liest allein den Roh-Inhalt und
  // ersetzt den ganzen Absatz.
  function schuetzeHinterLinie(verborgen, inline) {
    const treffer = inline.children.length === 1 && linie.exec(inline.content);
    if (!treffer || !ohneAttribut(inline.content, inline.content.lastIndexOf(auf))) return;
    verbergen(verborgen, inline, treffer[1].length, auf);
  }

  mdInstance.core.ruler.before('curly_attributes', 'curly_attributes_text_guard', (state) => {
    const verborgen = [];
    const tokens = state.tokens;
    // Ab dem ersten Token: `renderInline` (Zelle einer Perspective-Tabelle im
    // portablen Export) liefert den Inhalt ohne umgebenden Block.
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== 'inline' || tokens[i - 1]?.type === 'heading_open') continue;
      schuetzeEnde(verborgen, tokens[i]);
      schuetzeHinterAuszeichnung(verborgen, tokens[i].children);
      schuetzeGanzeZeile(verborgen, tokens[i]);
      schuetzeGanzeZeile(verborgen, tokens[i].children.at(-1));
      schuetzeHinterLinie(verborgen, tokens[i]);
    }
    state.curlyAttributesTextGuard = verborgen;
  });

  mdInstance.core.ruler.after('curly_attributes', 'curly_attributes_text_restore', (state) => {
    for (const { token, zeichen, begrenzer } of state.curlyAttributesTextGuard || []) {
      token.content = token.content.replaceAll(zeichen, begrenzer);
    }
    state.curlyAttributesTextGuard = null;
  });
}

module.exports = { attributesPlugin };
