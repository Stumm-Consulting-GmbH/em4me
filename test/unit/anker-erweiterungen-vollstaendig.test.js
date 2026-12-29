// 4T-003267 (Epic 3E-000500): Wächter über die Zuordnung, welche Erweiterungen
// den Anker einer Überschrift ändern (src/shared/markdown/anker-erweiterungen.js).
//
// **Wofür.** Der Bereichs-Index baut nur dann neu auf, wenn eine Erweiterung
// umgelegt wird, die nicht als neutral geführt ist. Eine zu Unrecht neutrale
// Erweiterung ergäbe veraltete Anker. Drei Dinge halten die Listen ehrlich: Sie
// decken die Registry ab; jede Kennung, nach der der Zerleger fragt, hat hier
// ein Beispiel; und jedes Beispiel wird an gegen aus gemessen, im Index und in
// der Anzeige.
//
// **Ein Beispiel muss treffen.** Ein gleicher Anker belegt nichts, wenn die
// Syntax des Beispiels an der Erweiterung vorbeigeht. Bei den neutralen muss
// sich deshalb das HTML unterscheiden: an der Überschrift selbst oder, wo die
// Erweiterung in einer Überschrift nicht greift (`block` nennt den Grund), am
// Block daneben.
import { describe, it, expect, vi, afterAll } from 'vitest';
import { createRequire } from 'node:module';

// Über `require` wie im Programm, damit alle Beteiligten dasselbe Exemplar des
// Zerlegers benutzen.
const require_ = createRequire(import.meta.url);
const { ANKER_NEUTRAL, ANKER_WIRKSAM } = require_(
  '../../src/shared/markdown/anker-erweiterungen.js',
);
const { internalExtensions } = require_('../../src/shared/extensions/extensions.js');
const { effectiveDisabledSet } = require_('../../src/shared/extensions/extensions-core.js');
const zerleger = require_('../../src/shared/markdown/markdown.js');
const { parseContent } = require_('../../src/main/index/parse.js');
const { regelSchluessel, setzeKommentarRegel } = require_(
  '../../src/main/index/index-kommentare.js',
);

const REGISTRY = internalExtensions().map((e) => e.id);

// --- Beispiele --------------------------------------------------------------

const zaun = (sprache, rumpf) => `\`\`\`${sprache}\n${rumpf}\n\`\`\`\n\n## Titel`;

// `grundstand`: weitere abgeschaltete Erweiterungen, ohne die sich die Wirkung
// nicht zeigt.
const WIRKSAM = {
  // Über der Unterstreichung liest die Anzeige die Zeile als Definition.
  abbreviations: { text: '## Titel {#eigen}\n\n*[HTML]: Lang\n===' },
  attributes: { text: '## Titel {#eigen}' },
  'critic-markup': { text: '## Preis {++neu++} heute' },
  'custom-calendars': { text: '## Am @{demo:1 2} Abend' },
  // Über der Unterstreichung beginnt die Zeile einen Container.
  'custom-containers': { text: '## Titel {#eigen}\n\n::: note\n===' },
  emoji: { text: '## Gut :smile: gemacht' },
  figures: { text: '## ![Logo](x.png =10x20) Titel' },
  footnotes: { text: '## Titel[^1]\n\n[^1]: Note' },
  // Mit «attributes» entfernt schon dessen Regel die Klammer.
  'heading-numbering': { text: '## Titel {-}', grundstand: ['attributes'] },
  // Die Hervorhebung trennt die beiden Unterstriche der Betonung.
  highlight: { text: '## ==a _b== c_' },
  'inline-calc': { text: '## Summe {= 2*3 =} Euro' },
  katex: { text: '## Formel $a_b$ hier' },
  spoiler: { text: '## ||a _b|| c_' },
  // Der Unterstrich am Ende gehört zum Schlagwort statt zur Betonung.
  tags: { text: '## _Plan #tag_' },
  typography: { text: '## ++a _b++ c_' },
  'wiki-embeds': { text: '## Bild ![[Bild.png]] hier' },
  'wiki-links': { text: '## Zur [[Ziel|Seite]]' },
};

const ZAUN = 'ein Zaun-Block, in einer Überschrift nicht möglich';
const NEUTRAL = {
  'area-links': { text: '## Wort[[@zt:Datei|Text]]ende' },
  callouts: { text: '> [!note] Hinweis\n> Text\n\n## [!note] Titel', block: 'nur in Zitaten' },
  canvas: { text: zaun('perspective-canvas', 'x'), block: ZAUN },
  'code-highlight': { text: zaun('js', 'const a = 1;'), block: ZAUN },
  'cover-image': {
    text: '---\ncover: bild.png\n---\n\n## Titel',
    block: 'steht im Kopf-Block',
  },
  dashboard: { text: zaun('perspective-dashboard', 'x'), block: ZAUN },
  database: { text: zaun('perspective-records', 'x'), block: ZAUN },
  'definition-lists': { text: 'Wort\n: Definition\n\n## : Titel', block: 'nur unter einem Absatz' },
  events: { text: zaun('perspective-events', 'x'), block: ZAUN },
  journals: { text: zaun('perspective-journal-nav', 'x'), block: ZAUN },
  'line-blocks': { text: '| Zeile\n| Zeile\n\n## | Titel', block: 'nur am Zeilenanfang' },
  // Gefragt wird nur bei einem privaten Kommentar im Diagramm-Text.
  mermaid: { text: zaun('mermaid', 'graph TD\n  A[Wort %%geheim%% Ende]'), block: ZAUN },
  'perspective-chart': { text: zaun('perspective-chart', 'x'), block: ZAUN },
  'perspective-datatable': { text: zaun('perspective-datatable', 'x'), block: ZAUN },
  'perspective-table': {
    text: zaun('perspective-table', '{|\n! Kopf\n|-\n| Wert\n|}'),
    block: ZAUN,
  },
  'task-states': { text: '- [/] Aufgabe\n\n## [/] Titel', block: 'nur in Listen' },
  tasks: {
    text: '- [ ] Aufgabe 📅 2026-12-20\n\n## Titel 📅 2026-12-20',
    block: 'nur in Aufgaben-Zeilen',
  },
  'toc-block': { text: zaun('toc', ''), block: ZAUN },
};

// --- Messung ----------------------------------------------------------------

// Anker im Index und in der Anzeige und das HTML bei diesem Stand.
function miss(text, aus) {
  const stand = effectiveDisabledSet(aus);
  setzeKommentarRegel(stand);
  zerleger.configureExtensions([...stand]);
  const html = zerleger.renderMarkdown(text, 'de', { titelbild: true });
  const koepfe = html.match(/<h[1-6][^>]*>.*?<\/h[1-6]>/gs) || [];
  return {
    index: parseContent('C:/bereich/Ziel.md', text).headings,
    anzeige: koepfe.map((k) => (k.match(/\sid="([^"]*)"/) || [])[1]),
    koepfe,
    html,
    schluessel: regelSchluessel(),
  };
}

const anUndAus = (id, { text, grundstand = [] }) => [
  miss(text, grundstand),
  miss(text, [...grundstand, id]),
];

// Die Kennungen, nach denen der Zerleger den Stand der Erweiterungen fragt. Das
// Anmelden einer wirkungslosen externen Erweiterung baut ihn neu auf, ohne den
// Stand neu zu berechnen; die zuerst gefragte Menge ist deshalb der Stand.
function abgefragteKennungen() {
  const registry = new Set(REGISTRY);
  const gefragt = [];
  let stand = null;
  const echt = Set.prototype.has;
  const spion = vi.spyOn(Set.prototype, 'has').mockImplementation(function (wert) {
    if (this !== registry && typeof wert === 'string' && echt.call(registry, wert)) {
      stand ??= this;
      if (this === stand) gefragt.push(wert);
    }
    return echt.call(this, wert);
  });
  try {
    zerleger.configureExternalMarkdownPlugins([{ id: 'probe', version: '1', plugin: () => {} }]);
    // Beim Zeichnen fragt er nach weiteren, je Zaun-Sprache und beim Titelbild.
    for (const { text } of [...Object.values(WIRKSAM), ...Object.values(NEUTRAL)]) {
      zerleger.renderMarkdown(text, 'de', { titelbild: true });
      zerleger.convertMarkdownPortable(text);
    }
  } finally {
    spion.mockRestore();
    zerleger.configureExternalMarkdownPlugins([]);
  }
  return [...new Set(gefragt)].sort();
}

afterAll(() => {
  setzeKommentarRegel([]);
  zerleger.configureExtensions([]);
});

describe('Zuordnung der Erweiterungen nach ihrer Wirkung auf den Anker', () => {
  it('jede Kennung der Registry steht in genau einer Liste, keine ist unbekannt', () => {
    expect([...ANKER_WIRKSAM, ...ANKER_NEUTRAL].sort()).toEqual([...REGISTRY].sort());
  });

  it('jede Kennung, nach der der Zerleger fragt, hat ein Beispiel in ihrer Liste', () => {
    const gefragt = abgefragteKennungen();
    // Der Nachweis, dass das Mitschreiben greift.
    expect(gefragt).toEqual(
      expect.arrayContaining(['attributes', 'area-links', 'canvas', 'mermaid']),
    );
    const ohneBeispiel = gefragt.filter(
      (id) => !(ANKER_WIRKSAM.includes(id) ? WIRKSAM : NEUTRAL)[id],
    );
    expect(ohneBeispiel).toEqual([]);
    expect(Object.keys(WIRKSAM).sort()).toEqual([...ANKER_WIRKSAM].sort());
    expect(Object.keys(NEUTRAL).filter((id) => !gefragt.includes(id))).toEqual([]);
  });

  it.each(Object.entries(WIRKSAM))('«%s» ändert den Anker', (id, beispiel) => {
    const [an, aus] = anUndAus(id, beispiel);
    expect(aus.index).not.toEqual(an.index);
    expect(aus.anzeige).not.toEqual(an.anzeige);
    expect(aus.schluessel).not.toBe(an.schluessel);
  });

  it.each(Object.entries(NEUTRAL))('«%s» lässt den Anker stehen', (id, beispiel) => {
    const [an, aus] = anUndAus(id, beispiel);
    expect(an.index).toHaveLength(1);
    expect(aus.index).toEqual(an.index);
    expect(aus.anzeige).toEqual(an.anzeige);
    expect(aus.schluessel).toBe(an.schluessel);
    // Das Beispiel trifft: an der Überschrift, sonst am Block daneben.
    expect(aus.html).not.toBe(an.html);
    if (beispiel.block) expect(aus.koepfe).toEqual(an.koepfe);
    else expect(aus.koepfe).not.toEqual(an.koepfe);
  });

  it('alle neutralen zugleich abgeschaltet lassen jeden Anker stehen', () => {
    for (const { text, grundstand = [] } of [
      ...Object.values(WIRKSAM),
      ...Object.values(NEUTRAL),
    ]) {
      const an = miss(text, grundstand);
      const aus = miss(text, [...grundstand, ...ANKER_NEUTRAL]);
      expect(aus.index).toEqual(an.index);
      expect(aus.schluessel).toBe(an.schluessel);
    }
  });
});
