// Letzter Durchlauf des Live-Modus: Der übrig gebliebene Text erscheint wie in
// der gerenderten Ansicht (4T-003254, Epic 3E-000498). Er setzt maskierte und
// benannte Zeichen, typografische Ersetzungen, Anführungszeichen und Adressen.
// Er läuft nach den übrigen Durchläufen, weil deren Bausteine sagen, was
// verborgen, ersetzt oder schon ein Verweis ist.
//
// Gelesen wird je Absatz wie in der Anzeige: Der Text zerfällt in Stücke, wie
// markdown-it ihn in Token teilt. Anführungszeichen setzt dessen eigene Regel,
// Adressen findet dessen eigene Suche.
'use strict';

import { Decoration, WidgetType } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import MarkdownIt from 'markdown-it';
import setzeAnfuehrung from 'markdown-it/lib/rules_core/smartquotes.mjs';

import { typografieErsetzungen } from '../../../shared/markdown/typografie.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { htmlBlockBaum } from './live-auszeichnung.js';
import { liveLinkMarkDeco, liveMarkerHiddenDeco } from './live-deco.js';
import { INS_BLOCK_RE, criticTreffer, insTextBeginn, istVerweis } from './live-scans.js';

const anzeige = new MarkdownIt({ linkify: true, typographer: true });

// Ein Absatz darüber wird nur im Sichtbereich gelesen; ein Paar von
// Anführungszeichen über dessen Rand hinaus bleibt dann offen.
const LAENGSTER_ABSATZ = 50_000;

// Text eines ersetzten Zeichens. `editable` ist eine interne Eigenschaft von
// CodeMirror: Ohne sie stellt es neben das Zeichen ein leeres Bild, an dem die
// Zeile mitten im Wort umbrechen dürfte (`it’s`, `“Wort`).
class ZeichenWidget extends WidgetType {
  constructor(text) {
    super();
    this.text = text;
  }
  get editable() {
    return true;
  }
  eq(other) {
    return other instanceof ZeichenWidget && other.text === this.text;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-live-zeichen';
    span.textContent = this.text;
    return span;
  }
  ignoreEvent() {
    return false;
  }
}

// Was die Anzeige zu einer Adresse als Verweis setzt, oder `null`.
function verweisZu(adresse) {
  const href = anzeige.normalizeLink(adresse);
  return anzeige.validateLink(href) ? href : null;
}

// Teile des Absatzes, die kein gewöhnlicher Text sind, als `{ von, bis, art,
// inhalt }`. `inhalt` ist, was die Anzeige an der Stelle zeigt; die Regel der
// Anführungszeichen sieht darauf. `ebenen` sind Konstrukte mit Text darin. Ein
// HTML-Block bringt seinen eigenen Baum mit, der an seinem Anfang bei 0 beginnt.
function leseBaum(state, von, bis, block) {
  const versatz = block ? block.from : 0;
  const baum = block ? htmlBlockBaum(state, block) : syntaxTree(state);
  const teile = [];
  const ebenen = [];
  const text = (k) => state.doc.sliceString(versatz + k.from, versatz + k.to);
  baum.iterate({
    from: von - versatz,
    to: bis - versatz,
    enter(knoten) {
      const { name } = knoten;
      const teil = (art, inhalt = '') => {
        teile.push({ von: versatz + knoten.from, bis: versatz + knoten.to, art, inhalt });
        return false;
      };
      if (name === 'Escape') return teil('maskiert', text(knoten).slice(1));
      if (name === 'Entity') {
        const zeichen = anzeige.utils.unescapeAll(text(knoten));
        return zeichen === text(knoten) ? false : teil('benannt', zeichen);
      }
      if (name === 'InlineCode') return teil('fest', text(knoten).replace(/^`+|`+$/g, ''));
      if (name === 'Autolink') return teil('autolink', text(knoten).slice(1, -1));
      if (name === 'Link') {
        const verweis = block ? knoten.node.getChild('URL') : istVerweis(state, knoten.node);
        if (verweis) ebenen.push({ ...grenzen(knoten), verweis: true });
        return undefined;
      }
      if (/^(?:Strong)?Emphasis$|^Strikethrough$/.test(name)) {
        ebenen.push({ ...grenzen(knoten), verweis: false });
        return undefined;
      }
      if (/Mark$|^(?:Image|URL|LinkTitle|LinkLabel|HardBreak)$/.test(name)) return teil('fest');
      return undefined;
    },
  });
  return { teile, ebenen };

  function grenzen(knoten) {
    return { von: versatz + knoten.from, bis: versatz + knoten.to };
  }
}

// Bausteine der vorigen Durchläufe: Verborgenes und Ersetztes ist kein Text,
// eine Auszeichnung teilt ihn, ein Verweis nimmt keine Adresse auf.
function leseBausteine(ranges, von, bis) {
  const teile = [];
  const verweise = [];
  const kanten = [];
  for (const r of ranges) {
    if (r.to <= r.from || r.to <= von || r.from >= bis) continue;
    if (r.value === liveMarkerHiddenDeco || r.value.spec.widget) {
      teile.push({ von: r.from, bis: r.to, art: 'fest', inhalt: '' });
      continue;
    }
    kanten.push(r.from, r.to);
    if (r.value.spec.attributes?.['data-live-link-href'] !== undefined)
      verweise.push({ von: r.from, bis: r.to });
  }
  return { teile, verweise, kanten };
}

// Zerlegt den Absatz lückenlos in Stücke. Überschneiden sich zwei Teile, gilt
// der frühere, bei gleichem Anfang der längere.
function stuecke(state, von, bis, teile, kanten) {
  teile.sort((a, b) => a.von - b.von || b.bis - a.bis);
  const grenzen = [...new Set(kanten)].filter((k) => k > von && k < bis).sort((a, b) => a - b);
  const liste = [];
  let grenze = 0;
  const text = (ab, ende) => {
    let pos = ab;
    while (grenze < grenzen.length && grenzen[grenze] <= pos) grenze++;
    while (pos < ende) {
      while (grenze < grenzen.length && grenzen[grenze] <= pos) grenze++;
      const naechste = Math.min(ende, grenzen[grenze] ?? ende);
      for (const zeile of state.doc.sliceString(pos, naechste).split(/(\n)/)) {
        if (zeile === '') continue;
        const art = zeile === '\n' ? 'umbruch' : 'text';
        liste.push({ von: pos, bis: pos + zeile.length, art, inhalt: zeile });
        pos += zeile.length;
      }
    }
  };
  let pos = von;
  for (const teil of teile) {
    if (teil.bis <= pos || teil.von >= bis) continue;
    if (teil.von < pos) {
      // Der Rest eines überschnittenen Teils bleibt ebenfalls unberührt.
      liste.push({ von: pos, bis: teil.bis, art: 'fest', inhalt: '' });
    } else {
      text(pos, teil.von);
      liste.push(teil);
    }
    pos = teil.bis;
  }
  if (pos < bis) text(pos, bis);
  return liste;
}

// Teilt Text-Stücke an den Adressen, wie die Regel `linkify` von markdown-it.
function mitAdressen(liste, inVerweis) {
  return liste.flatMap((stueck, i) => {
    if (stueck.art !== 'text' || inVerweis(stueck.von)) return [stueck];
    if (!anzeige.linkify.pretest(stueck.inhalt)) return [stueck];
    let treffer = anzeige.linkify.match(stueck.inhalt) ?? [];
    const davor = liste[i - 1]?.art;
    // `http\://…` ist absichtlich keine Adresse.
    if (treffer[0]?.index === 0 && (davor === 'maskiert' || davor === 'benannt'))
      treffer = treffer.slice(1);
    const neu = [];
    let pos = 0;
    const text = (bis) => {
      if (bis > pos)
        neu.push({
          von: stueck.von + pos,
          bis: stueck.von + bis,
          art: 'text',
          inhalt: stueck.inhalt.slice(pos, bis),
        });
      pos = bis;
    };
    for (const t of treffer) {
      const href = verweisZu(t.url);
      if (href === null) continue;
      text(t.index);
      const [von, bis] = [stueck.von + t.index, stueck.von + t.lastIndex];
      neu.push({ von, bis, art: 'adresse', inhalt: t.text, href });
      pos = t.lastIndex;
    }
    text(stueck.inhalt.length);
    return neu;
  });
}

// Setzt die Anführungszeichen mit der Regel von markdown-it. Sie ersetzt
// Zeichen für Zeichen, die Stellen bleiben also gleich.
function anfuehrungen(liste, ebenen) {
  const inhalt = liste.map((s) => s.inhalt).join('');
  if (!/['"]/.test(inhalt)) return liste.map((s) => s.inhalt);
  const children = liste.map((s) => ({
    type: s.art === 'text' ? 'text' : s.art === 'umbruch' ? 'softbreak' : 'fest',
    content: s.art === 'umbruch' ? '' : s.inhalt,
    level: ebenen.filter((e) => e.von <= s.von && s.von < e.bis).length,
  }));
  setzeAnfuehrung({ md: anzeige, tokens: [{ type: 'inline', content: inhalt, children }] });
  return children.map((t) => t.content);
}

function setzeAbsatz(ctx, von, bis, block) {
  const { state, activeLines, from, to, commentRanges, mathBlockRanges } = ctx;
  const baum = leseBaum(state, von, bis, block);
  const bausteine = leseBausteine(ctx.ranges, von, bis);
  const teile = [...baum.teile, ...bausteine.teile];
  for (const r of [...commentRanges, ...mathBlockRanges]) {
    if (r.to > von && r.from < bis) teile.push({ von: r.from, bis: r.to, art: 'fest', inhalt: '' });
  }
  if (isExtensionActive('critic-markup')) {
    for (const m of criticTreffer(state.doc.sliceString(von, bis))) {
      const ab = von + m.index;
      teile.push({ von: ab, bis: ab + m[0].length, art: 'fest', inhalt: m[0] });
    }
  }
  const verweise = [...bausteine.verweise, ...baum.ebenen.filter((e) => e.verweis)];
  const inVerweis = (pos) => verweise.some((v) => v.von <= pos && pos < v.bis);
  const liste = mitAdressen(stuecke(state, von, bis, teile, bausteine.kanten), inVerweis);
  const gesetzt = anfuehrungen(liste, baum.ebenen);

  const setze = (deko, a, b) => {
    if (a >= b || a < from || b > to) return;
    if (!activeLines.has(state.doc.lineAt(a).number)) ctx.ranges.push(deko.range(a, b));
  };
  const zeige = (text, a, b) =>
    setze(Decoration.replace({ widget: new ZeichenWidget(text) }), a, b);
  liste.forEach((s, i) => {
    if (s.art === 'maskiert') setze(liveMarkerHiddenDeco, s.von, s.von + 1);
    else if (s.art === 'benannt') zeige(s.inhalt, s.von, s.bis);
    else if (s.art === 'adresse') setze(liveLinkMarkDeco(s.href, false), s.von, s.bis);
    else if (s.art === 'autolink') {
      const mail = !/^[a-z][a-z\d+.-]*:/i.test(s.inhalt);
      const href = verweisZu(mail ? `mailto:${s.inhalt}` : s.inhalt);
      if (href === null) return;
      setze(liveMarkerHiddenDeco, s.von, s.von + 1);
      setze(liveLinkMarkDeco(href, false), s.von + 1, s.bis - 1);
      setze(liveMarkerHiddenDeco, s.bis - 1, s.bis);
    } else if (s.art === 'text') {
      for (const e of typografieErsetzungen(s.inhalt)) zeige(e.text, s.von + e.von, s.von + e.bis);
      for (let n = 0; n < s.inhalt.length; n++) {
        if (gesetzt[i][n] !== s.inhalt[n]) zeige(gesetzt[i][n], s.von + n, s.von + n + 1);
      }
    }
  });
}

/** Schriftbild der Absätze, die den Sichtbereich berühren. */
export function runSchriftbildPass(ctx) {
  const { state, from, to, frontmatterEndLine } = ctx;
  const koepfe = new Set(ctx.calloutInfos.map((info) => info.headerLineNo));
  const textAb =
    frontmatterEndLine > 0 && frontmatterEndLine < state.doc.lines
      ? state.doc.line(frontmatterEndLine + 1).from
      : 0;
  syntaxTree(state).iterate({
    from,
    to,
    enter(knoten) {
      const { name } = knoten;
      // Eine Tabelle setzt ihr eigenes Widget; mit der Schreibmarke darin steht
      // sie als Quelltext da.
      if (name === 'Table') return false;
      if (!INS_BLOCK_RE.test(name)) return undefined;
      let von = Math.max(insTextBeginn(state, knoten, koepfe), textAb);
      let bis = knoten.to;
      if (name === 'LinkReference' && state.doc.sliceString(von, von + 2) !== '[^') return false;
      if (bis - von > LAENGSTER_ABSATZ) [von, bis] = [Math.max(von, from), Math.min(bis, to)];
      if (von >= bis) return false;
      setzeAbsatz(ctx, von, bis, name === 'HTMLBlock' ? knoten.node : null);
      return false;
    },
  });
}
