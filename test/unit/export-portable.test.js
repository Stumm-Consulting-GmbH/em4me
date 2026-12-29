// 4T-000189: Export-Konsistenz des Portable-Exports.
// K-01: Frontmatter bleibt in Zeile 1, der perspective-portable-Marker steht
//       danach; die Render-Weiche erkennt Alt- und Neu-Exporte.
// K-12: KaTeX in Tabellen-Zellen bleibt Quelltext (kein eingefrorenes
//       stylesheet-abhaengiges KaTeX-HTML im Export).
// 4T-000596 (Epic 3E-000111): Inline-Berechnungen werden als selbsttragende
//       Ergebnis-Spans eingebrannt; Fehler/Code/Escape bleiben roh.
// 4T-002072 (Epic 3E-000192): Name der Datentabelle aus der Kopf-Angabe
//       `table:` als Zeile `^Name` hinter der gewöhnlichen Tabelle.
// 4T-001919 (Epic 3E-000371): Code-Block mit Leerzeile in einer Tabellenzelle
//       hält die Tabelle als einen HTML-Block zusammen.
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import { JSDOM } from 'jsdom';
import {
  convertMarkdownPortable,
  renderMarkdown,
  mdPortable,
  configureExtensions,
  PERSPECTIVE_PORTABLE_MARKER,
} from '../../src/shared/markdown/markdown.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { istPortablerExport } from '../../src/shared/markdown/portabel-vermerk.js';
// 4T-001595: Erwartete Beschriftungen kommen aus den Sprachdateien, nicht aus
// der Tastatur — der Wortlaut darf sich ändern, die Aussage nicht.
import EN from '../../src/i18n/en.json';
import DE from '../../src/i18n/de.json';

const PERSPECTIVE_BLOCK = [
  '```perspective-table',
  '{| class="perspective-table"',
  '|-',
  '| $x^2$ || normal',
  '|}',
  '```',
].join('\n');

describe('Portable-Export: Frontmatter (K-01)', () => {
  const src = `---\ntitel: Export\ntags: [a, b]\n---\n\n# Kopf\n\n${PERSPECTIVE_BLOCK}\n`;

  it('Export beginnt mit ---, Marker steht nach dem Frontmatter', () => {
    const out = convertMarkdownPortable(src, true);
    expect(out.startsWith('---\n')).toBe(true);
    const fm = extractFrontmatter(out);
    expect(fm.raw).not.toBeNull();
    expect(fm.data).toEqual({ titel: 'Export', tags: ['a', 'b'] });
    expect(out.slice(fm.endOffset).trimStart().startsWith(PERSPECTIVE_PORTABLE_MARKER)).toBe(true);
  });

  it('Render-Weiche erkennt Neu-Export (Marker nach Frontmatter) als portable', () => {
    // Der Text steht direkt unter dem Schluss-Zaun; der Export trennt ihn mit
    // einer Leerzeile vom HTML-Block der Tabelle (4T-002102).
    const out = convertMarkdownPortable(src + 'Dazu ==wichtig== markiert.\n', true);
    // Eindeutiger Portable-Indikator in Node: mdPortable rendert ==X== mit
    // Inline-Style ('<mark style='), der Viewer-Renderer ohne. (KaTeX und
    // Marker-Escaping unterscheiden die Renderer in Node NICHT — beide
    // haben KaTeX, und der P-02-Sanitizer faellt ohne DOMParser auf
    // Escaping zurueck.)
    const html = renderMarkdown(out, 'de');
    expect(html).toContain('<mark style');
  });

  it('Alt-Export (Marker in Zeile 1, ohne Frontmatter) bleibt portable', () => {
    const alt = `${PERSPECTIVE_PORTABLE_MARKER}\n\nText ==alt== markiert.\n`;
    const html = renderMarkdown(alt, 'de');
    expect(html).toContain('<mark style');
  });

  it('Datei ohne Marker rendert mit dem Viewer-Renderer (kein Inline-Style)', () => {
    const html = renderMarkdown('Text ==normal== markiert.\n', 'de');
    expect(html).toContain('<mark');
    expect(html).not.toContain('<mark style');
  });

  it('Export ohne Frontmatter traegt den Marker in Zeile 1', () => {
    const out = convertMarkdownPortable(`# Nur Text\n\n${PERSPECTIVE_BLOCK}\n`, true);
    expect(out.startsWith(PERSPECTIVE_PORTABLE_MARKER)).toBe(true);
  });
});

// 4T-003047 (Epic 3E-000463, Story 4S-000451, AK10): Erkannt werden beide
// Schreibweisen der Kennzeichnung, in Zeile 1 und hinter dem Frontmatter;
// geschrieben wird weiter die bisherige. Am Stand vor der Behebung sind die
// Faelle mit `em4me-portable` rot.
describe('Portable-Export: beide Schreibweisen der Kennzeichnung (4T-003047)', () => {
  const SCHREIBWEISEN = ['<!-- perspective-portable -->', '<!-- em4me-portable -->'];
  const RUMPF = 'Text ==wichtig== markiert.\n';
  const FM = '---\ntitel: Export\n---\n';

  describe.each(SCHREIBWEISEN)('%s', (vermerk) => {
    it('in Zeile 1: die Anzeige rendert portabel', () => {
      expect(istPortablerExport(`${vermerk}\n\n${RUMPF}`)).toBe(true);
      expect(renderMarkdown(`${vermerk}\n\n${RUMPF}`, 'de')).toContain('<mark style');
    });

    it('hinter dem Frontmatter: die Anzeige rendert portabel', () => {
      expect(istPortablerExport(`${FM}${vermerk}\n\n${RUMPF}`)).toBe(true);
      expect(renderMarkdown(`${FM}${vermerk}\n\n${RUMPF}`, 'de')).toContain('<mark style');
    });

    it('hinter dem Frontmatter mit Windows-Zeilenenden', () => {
      const crlf = `${FM}${vermerk}\n\n${RUMPF}`.replace(/\n/g, '\r\n');
      expect(istPortablerExport(crlf)).toBe(true);
      expect(renderMarkdown(crlf, 'de')).toContain('<mark style');
    });

    it('weiter unten im Rumpf: keine Kennzeichnung', () => {
      const tief = `# Kopf\n\n${vermerk}\n\n${RUMPF}`;
      expect(istPortablerExport(tief)).toBe(false);
      expect(renderMarkdown(tief, 'de')).not.toContain('<mark style');
    });

    it('hinter einem offenen Frontmatter ohne Schluss: keine Kennzeichnung', () => {
      expect(istPortablerExport(`---\ntitel: x\n${vermerk}\n\n${RUMPF}`)).toBe(false);
    });
  });

  it('andere Namen vor «-portable» zaehlen nicht', () => {
    expect(istPortablerExport(`<!-- fremd-portable -->\n\n${RUMPF}`)).toBe(false);
    expect(istPortablerExport(`<!-- portable -->\n\n${RUMPF}`)).toBe(false);
  });

  it('der Export schreibt weiter die bisherige Schreibweise (AK3)', () => {
    expect(PERSPECTIVE_PORTABLE_MARKER).toBe('<!-- perspective-portable -->');
    const ohneFm = convertMarkdownPortable(`# Nur Text\n\n${PERSPECTIVE_BLOCK}\n`, true);
    expect(ohneFm.startsWith('<!-- perspective-portable -->')).toBe(true);
    const mitFm = convertMarkdownPortable(`${FM}\n# Kopf\n\n${PERSPECTIVE_BLOCK}\n`, true);
    const fm = extractFrontmatter(mitFm);
    expect(mitFm.slice(fm.endOffset).trimStart().startsWith('<!-- perspective-portable -->')).toBe(
      true,
    );
    expect(ohneFm + mitFm).not.toContain('em4me-portable');
  });
});

describe('Portable-Export: KaTeX in Tabellen-Zellen (K-12)', () => {
  it('Zellen behalten $...$ als Quelltext, kein katex-Markup im Export', () => {
    const out = convertMarkdownPortable(`${PERSPECTIVE_BLOCK}\n`, true);
    expect(out).toContain('$x^2$');
    expect(out).not.toContain('katex');
  });

  it('uebrige Zell-Formatierung bleibt erhalten (Tabelle als HTML)', () => {
    const out = convertMarkdownPortable(`${PERSPECTIVE_BLOCK}\n`, true);
    expect(out).toContain('<table');
    expect(out).toContain('normal');
  });
});

// 4T-000596 (Epic 3E-000111): Inline-Berechnungen im Portable-Export.
describe('Portable-Export: Inline-Berechnungen (4T-000596)', () => {
  afterEach(() => {
    configureExtensions([]);
  });

  it('brennt das Ergebnis als Span mit Inline-Style und Tooltip ein', () => {
    const out = convertMarkdownPortable('A {= 2+3 =} B\n', true);
    expect(out).toContain('<span class="inline-calc" style=');
    expect(out).toContain('title="2+3">5</span>');
    expect(out).not.toContain('{= 2+3 =}');
    // Konvertierte Spans sind Roh-HTML — der Marker erzwingt die
    // mdPortable-Ansicht (html:true mit Whitelist-Sanitizer).
    expect(out.startsWith(PERSPECTIVE_PORTABLE_MARKER)).toBe(true);
  });

  it('die Portable-Ansicht rendert den eingebrannten Span (Sanitizer-Whitelist)', () => {
    const out = convertMarkdownPortable('A {= 2+3 =} B\n', true);
    const html = renderMarkdown(out, 'de');
    expect(html).toContain('inline-calc');
    expect(html).toContain('>5</span>');
  });

  it('fehlerhafte Ausdruecke bleiben roh (Quelltext-Erhalt)', () => {
    const out = convertMarkdownPortable('A {= 2+ =} B\n', true);
    expect(out).toContain('{= 2+ =}');
    expect(out).not.toContain('inline-calc');
  });

  it('Code-Span und Fenced-Code bleiben unangetastet', () => {
    const out = convertMarkdownPortable('A `{= 2+3 =}` B\n\n```\n{= 4+4 =}\n```\n', true);
    expect(out).toContain('`{= 2+3 =}`');
    expect(out).toContain('{= 4+4 =}');
    expect(out).not.toContain('inline-calc');
  });

  it('Escape \\{= bleibt escaped erhalten', () => {
    const out = convertMarkdownPortable('A \\{= 2+3 =} B\n', true);
    expect(out).toContain('\\{= 2+3 =}');
    expect(out).not.toContain('inline-calc');
  });

  it('deaktivierte Erweiterung konvertiert nicht', () => {
    configureExtensions(['inline-calc']);
    const out = convertMarkdownPortable('A {= 2+3 =} B\n', true);
    expect(out).toContain('{= 2+3 =}');
    expect(out).not.toContain('inline-calc');
  });
});

// 4T-001594 (Epic 3E-000129): Beschriftungen des Ereignis-Exports — der dritte
// Lade-Weg des Katalogs (Preload- und Node-Kontext).
//
// Zwei Änderungen, beide vom Product Owner am 2026-09-10 entschieden: Der
// Rückfall bei unbekannter Sprache geht auf Englisch statt auf Deutsch (AK5),
// und eine eingespielte eigene Sprache versorgt den Weg über einen
// mitgegebenen Katalog, weil `src/shared` kein Benutzerprofil kennt.
describe('Portable-Export: Beschriftungen der Ereignis-Tabelle (4T-001594)', () => {
  const EREIGNIS_BLOCK = [
    '```perspective-events',
    '| 2020-01-01 | 2020-06-30 | Projektstart | projekt | Notiz | | | | |',
    '```',
  ].join('\n');

  afterEach(() => {
    configureExtensions([]);
  });

  it('eine unbekannte Sprache fällt auf Englisch zurück, nicht mehr auf Deutsch', () => {
    const out = convertMarkdownPortable(`${EREIGNIS_BLOCK}\n`, true, 'zz');
    expect(out).toContain('Date');
    expect(out).toContain('Event');
    // Die Gegenprobe trägt den Fall: Vor 4T-001594 stand hier Deutsch.
    expect(out).not.toContain('Zeitpunkt');
    expect(out).not.toContain('Ereignis');
  });

  it('eine mitgelieferte Sprache bleibt unverändert bei ihren eigenen Texten', () => {
    const out = convertMarkdownPortable(`${EREIGNIS_BLOCK}\n`, true, 'de');
    expect(out).toContain('Zeitpunkt');
    expect(out).toContain('Ereignis');
  });

  it('ein mitgegebener Katalog versorgt eine eingespielte eigene Sprache', () => {
    const out = convertMarkdownPortable(`${EREIGNIS_BLOCK}\n`, true, 'custom:nds', {
      'events.column.date': 'Tiedpunkt',
      'events.column.text': 'Begeevnis',
    });
    expect(out).toContain('Tiedpunkt');
    expect(out).toContain('Begeevnis');
    expect(out).not.toContain('Date');
    // 4T-001595: Was der Katalog nicht kennt, kommt aus der englischen Fassung
    // statt als roher Schlüssel-Name. Der erwartete Text stammt aus der
    // Sprachdatei, nicht aus der Tastatur — der Wortlaut darf sich ändern, die
    // Aussage nicht.
    expect(out).toContain(EN['events.column.diffOrEnd']);
    expect(out).not.toContain('events.column.diffOrEnd');
  });
});

// 4T-001595 (Epic 3E-000129): Rückfall je Schlüssel auf Englisch im dritten
// Leser. Der Fall ist die eingespielte eigene Sprache, deren Katalog
// unvollständig ist — bei den fünf mitgelieferten, schlüsselgleichen Fassungen
// ist die Kette wirkungslos, und genau das ist die Zusicherung (AK6).
describe('Portable-Export: Rückfall je Beschriftung auf Englisch (4T-001595)', () => {
  const EREIGNIS_BLOCK = [
    '```perspective-events',
    '| 2020-01-01 | 2020-06-30 | Projektstart | projekt | Notiz | | | | |',
    '```',
  ].join('\n');

  afterEach(() => {
    configureExtensions([]);
  });

  it('füllt eine fehlende Beschriftung englisch auf und lässt die übrigen eigen', () => {
    // Der Katalog kennt die Zeitpunkt-Spalte, nicht aber die Differenz-Spalte.
    const out = convertMarkdownPortable(`${EREIGNIS_BLOCK}\n`, true, 'custom:nds', {
      'events.column.date': 'Tiedpunkt',
    });
    expect(out).toContain('Tiedpunkt');
    expect(out).toContain(EN['events.column.diffOrEnd']);
    // AK2: Ein roher Schlüssel-Name erscheint nicht mehr.
    expect(out).not.toContain('events.column.diffOrEnd');
    expect(out).not.toContain('events.column.date');
  });

  it('lässt eine mitgelieferte Fassung unverändert bei ihren eigenen Texten (AK6)', () => {
    const out = convertMarkdownPortable(`${EREIGNIS_BLOCK}\n`, true, 'de');
    expect(out).toContain(DE['events.column.date']);
    expect(out).toContain(DE['events.column.diffOrEnd']);
    // Kein englischer Einschlag: Der Rückfall greift bei schlüsselgleichen
    // Katalogen an keiner Stelle.
    expect(out).not.toContain(EN['events.column.diffOrEnd']);
  });
});

// 4T-001777 (Epic 3E-000291): Die Canvas-Fläche im portablen Export — hier der
// **Integrations-Fall** über `convertMarkdownPortable`; die Ausgabe-Form selbst
// prüft `test/unit/canvas-portabel.test.js`.
//
// Der Fall ist AK5 und AK6 der Story 4S-000951 und damit die Zusage, die der
// Export macht: Eine Verweis-Karte und eine Bild-Karte erscheinen in **genau
// der** Schreibweise, in der derselbe Verweis und dasselbe Bild im übrigen Text
// desselben Exports erschienen. Deshalb steht beides in einem Dokument — einmal
// auf der Karte, einmal im Fließtext — und wird gegeneinander gehalten.
describe('Portable-Export: Verweis- und Bild-Karten der Canvas (4T-001777)', () => {
  const ZIEL = 'Konzepte/Import.md#Zielbild';
  const BILD = 'Anlagen/Skizze.png';
  const DOKUMENT = [
    `Im Fließtext steht [[${ZIEL}]] und dazu ![[${BILD}]].`,
    '',
    '```perspective-canvas',
    `!karte k1 x=0 y=0 b=200 h=100 doc="${ZIEL}"`,
    `!karte k2 x=300 y=0 b=200 h=100 bild="${BILD}"`,
    '```',
    '',
  ].join('\n');

  afterEach(() => {
    configureExtensions([]);
  });

  it('schreibt beide Konstrukte auf der Karte wie im Fließtext', () => {
    const out = convertMarkdownPortable(DOKUMENT, false, 'de');
    // Der Fließtext bleibt unberührt — das ist der Bezugspunkt.
    expect(out).toContain(`Im Fließtext steht [[${ZIEL}]] und dazu ![[${BILD}]].`);
    // Und die Karten benutzen dieselbe Schreibweise: je ein zweites Vorkommen.
    expect(out.split(`[[${ZIEL}]]`)).toHaveLength(3);
    expect(out.split(`![[${BILD}]]`)).toHaveLength(3);
    expect(out).not.toContain('perspective-canvas');
  });
});

// 4T-001833 (Epic 3E-000254): Der Datensatz-Block schließt im Export nach der
// Standard-Regel — dasselbe Zeichen wie der öffnende Zaun, mindestens so lang,
// dahinter nur Leerraum. Bis dahin erkannte der Export allein einen
// Backtick-Zaun, der mit genau derselben Zeile schloss, mit der er öffnete.
describe('Portable-Export: Zaun des Datensatz-Blocks (4T-001833)', () => {
  // Ein Tabellen-Dokument mit frei wählbaren Zaun-Zeilen und zwei Datensätzen.
  function tabelle(oeffnend, schliessend, innen = []) {
    return [
      '---',
      'db-table:',
      '  fields:',
      '    - name: name',
      '    - name: ort',
      '---',
      '',
      oeffnend + 'perspective-records',
      '|- id="r-00001"',
      '| Anna',
      '| Basel',
      ...innen,
      '|- id="r-00002"',
      '| Bert',
      '| Bern',
      schliessend,
      '',
      'Prosa danach.',
      '',
    ].join('\n');
  }

  afterEach(() => {
    configureExtensions([]);
  });

  // 4T-001833: Tilden sind ein gültiger Zaun.
  it('exportiert einen Block mit Tilden-Zaun als Tabelle', () => {
    const out = convertMarkdownPortable(tabelle('~~~', '~~~'), true, 'de');
    expect(out).toContain('<td>Anna</td>');
    expect(out).toContain('<td>Bern</td>');
    expect(out).not.toContain('perspective-records');
  });

  // 4T-001833: Ein längerer schließender Zaun schließt.
  it('exportiert einen Block mit längerem schließenden als öffnenden Zaun als Tabelle', () => {
    const out = convertMarkdownPortable(tabelle('```', '`````  '), true, 'de');
    expect(out).toContain('<td>Anna</td>');
    expect(out).toContain('<td>Bern</td>');
    expect(out).not.toContain('perspective-records');
    expect(out).toContain('Prosa danach.');
  });

  // 4T-001833: Eine kürzere innere Zaun-Zeile beendet den Block nicht.
  it('lässt den Block nicht an einer kürzeren inneren Zaun-Zeile enden', () => {
    const out = convertMarkdownPortable(
      tabelle('````', '````', ['```', 'code', '```']),
      true,
      'de',
    );
    expect(out).toContain('<td>Basel<br>```<br>code<br>```</td>');
    expect(out).toContain('<td>Bert</td>');
    expect(out).not.toContain('perspective-records');
  });
});

// 4T-002072 (Epic 3E-000192): Trägt eine Datentabelle ihren Namen in der
// Kopf-Angabe `table:`, folgt im Export der gewöhnlichen Tabelle nach einer
// Leerzeile die Zeile `^Name`, damit Verweise im exportierten Dokument ihr Ziel
// behalten. Wo die Tabelle Code-Block bleibt — Namens-Fehler, Tilden-Zaun,
// Erweiterung aus —, steht die Kopf-Angabe darin, und eine Zeile kommt nicht
// dazu (Bestand des Exports).
describe('Portable-Export: Name der Datentabelle aus der Kopf-Angabe (4T-002072)', () => {
  function dokument(oeffnend, schliessend, angabe) {
    return [
      '# Umsatz',
      '',
      oeffnend + 'perspective-datatable',
      angabe,
      'columns: Monat:text, Betrag:number',
      '| Januar | 100 |',
      schliessend,
      '',
      'Schluss.',
      '',
    ].join('\n');
  }

  afterEach(() => {
    configureExtensions([]);
  });

  it('hängt nach der Tabelle eine Leerzeile und ^Umsatz an; wieder gelesen ein leerer Träger', () => {
    const out = convertMarkdownPortable(dokument('```', '```', 'table: Umsatz'), true, 'de');
    expect(out).toContain('</table>\n\n^Umsatz\n\nSchluss.');
    expect(out).not.toContain('table: Umsatz');
    // Am Lese-Ende: eigener Absatz mit der Kennung, der Name nicht als Text.
    const html = renderMarkdown(out, 'de');
    expect(html).toContain('<p id="Umsatz"></p>');
    expect(html).not.toContain('^Umsatz');
  });

  // Nachbesserung F5: Steht unter der Tabelle schon `^Umsatz`, kommt keine
  // zweite Zeile dazu — auch hinter einem Frontmatter, das der Export vor der
  // Fence-Konvertierung abschneidet.
  it('Kopf-Name und Zeile ^Umsatz darunter: die Zeile steht genau einmal', () => {
    const quelle = '---\ntitel: X\n---\n' + dokument('```', '```', 'table: Umsatz');
    const mitZeile = quelle.replace('```\n\nSchluss.', '```\n^Umsatz\n\nSchluss.');
    const out = convertMarkdownPortable(mitZeile, true, 'de');
    expect(out.match(/\^Umsatz/g)).toHaveLength(1);
    expect(out).toContain('</table>\n\n^Umsatz\n\nSchluss.');
    expect(renderMarkdown(out, 'de').match(/ id="Umsatz"/g)).toHaveLength(1);
  });

  it('eine Tabelle ohne Namen bekommt keine Zeile', () => {
    const out = convertMarkdownPortable(dokument('```', '```', ''), true, 'de');
    expect(out).toContain('</table>');
    expect(out).not.toContain('^');
  });

  it('mit Namens-Fehler und bei ausgeschalteter Erweiterung bleibt der Code-Block', () => {
    const fehler = dokument('```', '```', 'table: Umsatz 2026');
    expect(convertMarkdownPortable(fehler, true, 'de')).toContain(fehler);
    configureExtensions(['perspective-datatable']);
    const aus = dokument('```', '```', 'table: Umsatz');
    const out = convertMarkdownPortable(aus, true, 'de');
    expect(out).toContain(aus);
    expect(out).not.toContain('^Umsatz');
  });

  // 4T-002037 (Epic 3E-000360): Bis dahin stand hier, dass eine Datentabelle
  // im Tilden-Zaun Code-Block bleibt. Das war die Festschreibung des damaligen
  // Verhaltens des Exports, keine Entscheidung über das Produkt (4T-002072
  // entscheidet allein den Fall «Erweiterung aus»); die Ansicht zeigt dieselbe
  // Tabelle als Tabelle. Seither wird sie nach der Zaun-Regel umgewandelt wie
  // im Backtick-Zaun, samt Zeile ^Umsatz.
  it('im Tilden-Zaun wird die Tabelle umgewandelt wie im Backtick-Zaun (4T-002037)', () => {
    const out = convertMarkdownPortable(dokument('~~~', '~~~', 'table: Umsatz'), true, 'de');
    expect(out).toContain('</table>\n\n^Umsatz\n\nSchluss.');
    expect(out).not.toContain('~~~');
    expect(out).not.toContain('table: Umsatz');
  });
});

// 4T-002037 (Epic 3E-000360): Jede Ersetzung des portablen Exports erkennt ihr
// Konstrukt nach der Zaun-Regel der Anwendung (src/shared/markdown/fence-level.js)
// — in jeder Form, die die Ansicht als Konstrukt zeigt. Gemessen am 2026-10-11:
// Tabelle, Datentabelle und Ereignis-Liste wurden allein im Backtick-Zaun mit
// gleich langem Schluss-Zaun umgewandelt, der Datensatz-Block nicht mit
// Leerzeichen vor dem Info-Wort.
describe('Portable-Export: Zaun-Formen aller Ersetzungen (4T-002037)', () => {
  afterEach(() => {
    configureExtensions([]);
  });

  const ARTEN = [
    {
      name: 'perspective-table',
      kopf: '',
      rumpf: ['{|', '! Kopf', '|-', '| Wert', '|}'],
      erkannt: /<table[\s\S]*Wert/,
    },
    {
      name: 'perspective-datatable',
      kopf: '',
      rumpf: ['columns: Monat:text, Betrag:number', '| Januar | 100 |'],
      erkannt: /<table[\s\S]*Januar/,
    },
    {
      name: 'perspective-events',
      kopf: '',
      rumpf: ['| 2020-01-01 | 2020-06-30 | Projektstart | projekt | Notiz | | | | |'],
      erkannt: /<table[\s\S]*Projektstart/,
    },
    {
      name: 'perspective-records',
      kopf: [
        '---',
        'db-table:',
        '  fields:',
        '    - name: name',
        '    - name: ort',
        '---',
        '',
      ].join('\n'),
      rumpf: ['|- id="r-00001"', '| Anna', '| Basel'],
      erkannt: /<td>Anna<\/td>/,
    },
  ];
  const FORMEN = [
    ['Backtick-Zaun (Gegenprobe)', (n) => '```' + n, '```'],
    ['Tilde-Zaun', (n) => '~~~' + n, '~~~'],
    ['Leerzeichen vor dem Info-Wort', (n) => '``` ' + n, '```'],
    ['Schluss-Zaun länger als der öffnende', (n) => '```' + n, '`````'],
    ['eingerückter Zaun mit Titel', (n) => '  ~~~~ ' + n + ' Titel', '   ~~~~~'],
  ];

  function dokument(art, auf, zu) {
    return (
      (art.kopf ? art.kopf + '\n' : '') + [auf, ...art.rumpf, zu, '', 'Danach.', ''].join('\n')
    );
  }

  for (const art of ARTEN) {
    for (const [form, auf, zu] of FORMEN) {
      it(`${art.name}: ${form} wird umgewandelt`, () => {
        const out = convertMarkdownPortable(dokument(art, auf(art.name), zu), true, 'de');
        expect(out, out).toMatch(art.erkannt);
        expect(out).not.toContain(art.name);
        expect(out).toContain('Danach.');
      });
    }

    it(`${art.name}: Gegenproben bleiben Code-Block`, () => {
      // Ein äußerer Zaun macht den Block zu zitiertem Text.
      const zitiert = '````markdown\n' + dokument(art, '~~~' + art.name, '~~~') + '````\n';
      expect(convertMarkdownPortable(zitiert, true, 'de')).toContain('~~~' + art.name);
      // Ein kürzerer Schluss-Zaun schließt nicht; ohne Schluss bleibt der Block stehen.
      const kurz = dokument(art, '~~~~' + art.name, '~~~');
      expect(convertMarkdownPortable(kurz, true, 'de')).toContain('~~~~' + art.name);
      // Ein anderes Info-Wort mit demselben Anfang ist ein anderes Konstrukt.
      const anders = dokument(art, '```' + art.name + 'x', '```');
      expect(convertMarkdownPortable(anders, true, 'de')).toContain('```' + art.name + 'x');
    });
  }

  it('abgeschaltete Erweiterungen lassen jede Form als Code-Block stehen', () => {
    const SCHALTER = {
      'perspective-table': 'perspective-table',
      'perspective-datatable': 'perspective-datatable',
      'perspective-events': 'events',
      'perspective-records': 'database',
    };
    for (const art of ARTEN) {
      configureExtensions([SCHALTER[art.name]]);
      const doc = dokument(art, '~~~' + art.name, '~~~');
      expect(convertMarkdownPortable(doc, true, 'de'), art.name).toContain('~~~' + art.name);
    }
  });
});

// 4T-002102: Ein umgewandelter Block ist ein HTML-Block, und der endet nach
// CommonMark erst an einer Leerzeile. Bis dahin nahm die Ersetzung die
// Leerzeile nach dem Schluss-Zaun mit in ihren Treffer; der folgende Absatz
// stand direkt unter `</table>` und wurde Teil der Tabelle (gemessen am
// 2026-10-30 für alle vier Arten: `"</table>\nNach dem Block.\n"`).
describe('Portable-Export: Leerzeile nach einem umgewandelten Block (4T-002102)', () => {
  const KOPF_DATENSATZ = ['---', 'db-table:', '  fields:', '    - name: name', '---', ''];
  const ARTEN = [
    ['perspective-table', [], ['{|', '! Kopf', '|-', '| Wert', '|}']],
    ['perspective-datatable', [], ['columns: Posten:text, Betrag:number', '| Miete | 800 |']],
    ['perspective-events', [], ['| 2020-01-01 | | Projektstart | projekt | | | | | |']],
    ['perspective-records', KOPF_DATENSATZ, ['|- id="r-00001"', '| Anna']],
  ];
  const ABSATZ = /<p[^>]*>Nach dem Block\.<\/p>/;

  function dokument(kopf, name, rumpf, danach) {
    return [...kopf, '# Kopf', '', '```' + name, ...rumpf, '```'].join('\n') + danach;
  }

  for (const [name, kopf, rumpf] of ARTEN) {
    it(`${name}: Leerzeile nach dem Block bleibt erhalten, der Folgetext ist ein eigener Absatz`, () => {
      const out = convertMarkdownPortable(
        dokument(kopf, name, rumpf, '\n\nNach dem Block.\n'),
        true,
        'de',
      );
      expect(out, out).toContain('</table>\n\nNach dem Block.\n');
      expect(renderMarkdown(out, 'de')).toMatch(ABSATZ);
    });

    it(`${name}: Text direkt unter dem Zaun wird durch eine Leerzeile getrennt`, () => {
      const out = convertMarkdownPortable(
        dokument(kopf, name, rumpf, '\nNach dem Block.\n'),
        true,
        'de',
      );
      expect(out, out).toContain('</table>\n\nNach dem Block.\n');
      expect(renderMarkdown(out, 'de')).toMatch(ABSATZ);
    });

    it(`${name}: am Dokument-Ende folgt der Tabelle genau ein Zeilenende`, () => {
      for (const ende of ['', '\n']) {
        const out = convertMarkdownPortable(dokument(kopf, name, rumpf, ende), true, 'de');
        expect(out.endsWith('</table>\n'), JSON.stringify(ende)).toBe(true);
      }
    });
  }

  it('Zeilenenden CRLF: die Trenn-Leerzeile folgt der Form des Dokuments', () => {
    const [name, kopf, rumpf] = ARTEN[1];
    const quelle = dokument(kopf, name, rumpf, '\nNach dem Block.\n').replace(/\n/g, '\r\n');
    const out = convertMarkdownPortable(quelle, true, 'de');
    expect(out).toContain('</table>\r\n\r\nNach dem Block.');
  });
});

// 4T-001919: Die Tabelle steht im portablen Dokument als HTML-Block, und der
// endet nach CommonMark an der ersten Leerzeile. Eine Leerzeile eines
// Code-Blocks in einer Zelle stand wörtlich im erzeugten `<pre><code>`; die
// Tabelle brach dort ab, der Rest erschien als Absatz mit sichtbarem
// `</code></pre>` (gemessen am 2026-10-30: Block-Token `html_block, html_block,
// paragraph_open, paragraph_close, html_block`). Geprüft am Token-Strom des
// portablen Parsers und am Lese-Ende, der Anzeige mit echtem DOMParser.
describe('Portable-Export: Code-Block mit Leerzeile in einer Tabellenzelle (4T-001919)', () => {
  beforeAll(() => {
    globalThis.DOMParser = new JSDOM('').window.DOMParser;
  });
  afterAll(() => {
    delete globalThis.DOMParser;
  });

  const F3 = '```';
  const HEIL = ['html_block', 'html_block', 'paragraph_open', 'paragraph_close'];

  function exportiere(zelle) {
    const quelle = ['````perspective-table', '{|', '! Kopf', '|-', '| ' + zelle, '|}', '````'];
    return convertMarkdownPortable(quelle.join('\n') + '\nNach der Tabelle.\n', true, 'de');
  }

  // Block-Token der obersten Ebene: Marker, Tabelle, der Absatz danach.
  function blockToken(datei) {
    return mdPortable
      .parse(datei, {})
      .filter((t) => t.level === 0)
      .map((t) => t.type);
  }

  function anzeige(datei) {
    const html = renderMarkdown(datei, 'de');
    const doc = new JSDOM(`<body>${html}</body>`).window.document;
    const absaetze = [...doc.querySelectorAll('body > p')].map((p) => p.textContent);
    const code = [...doc.querySelectorAll('table pre code')].map((c) => c.textContent);
    return { html, tabellen: doc.querySelectorAll('table').length, absaetze, code };
  }

  function pruefeHeil(zelle, codeText) {
    const datei = exportiere(zelle);
    expect(blockToken(datei), datei).toEqual(HEIL);
    const a = anzeige(datei);
    expect(a.tabellen).toBe(1);
    expect(a.absaetze).toEqual(['Nach der Tabelle.']);
    expect(a.code).toEqual([codeText]);
    expect(a.html).not.toContain('&lt;/code&gt;');
    return datei;
  }

  it('eingezäunter Code mit Sprache und Leerzeile bleibt in seiner Zelle', () => {
    const datei = pruefeHeil(
      `Code:\n\n${F3}bash\nmkdir src\n\nnpm init -y\n${F3}`,
      'mkdir src\n\nnpm init -y\n',
    );
    expect(datei).toContain('src\n&#10;npm init -y\n</code></pre>');
  });

  it('Code ohne Sprache mit mehreren und mit Leerzeichen gefüllten Leerzeilen', () => {
    pruefeHeil(`${F3}\na\n\n\n  \nb\n${F3}`, 'a\n\n\n  \nb\n');
  });

  it('eingerückter Code mit Leerzeile bleibt in seiner Zelle', () => {
    pruefeHeil('Text:\n\n    a\n\n    b', 'a\n\nb\n');
  });

  it('Leerzeile in einem hervorgehobenen Kommentar über zwei Zeilen', () => {
    pruefeHeil(`${F3}js\n/* a\n\nb */\nlet x;\n${F3}`, '/* a\n\nb */\nlet x;\n');
  });

  it('Absatz und lockere Liste bleiben wie bisher', () => {
    for (const [zelle, stueck] of [
      ['Absatz eins.\n\nAbsatz zwei.', '<p>Absatz eins.</p>\n<p>Absatz zwei.</p>'],
      ['- Punkt eins\n\n- Punkt zwei', '<li>\n<p>Punkt eins</p>\n</li>\n<li>\n<p>Punkt zwei</p>'],
    ]) {
      const datei = exportiere(zelle);
      expect(blockToken(datei), datei).toEqual(HEIL);
      expect(datei).toContain(stueck);
      expect(datei).not.toContain('&#10;');
      expect(anzeige(datei).tabellen).toBe(1);
    }
  });
});

// 4T-002558 (Epic 3E-000390, V7): Der Inhaltsverzeichnis-Block wird im
// portablen Export zur statischen verschachtelten Markdown-Liste mit Verweisen
// auf die GitHub-artigen Anker; ohne Überschriften bleibt eine leere Zeile.
describe('Portable-Export: Inhaltsverzeichnis-Block (4T-002558)', () => {
  const ZAUN = '```toc\n```';

  it('ersetzt den Zaun durch die Liste, mit Tiefe, Duplikat-Anker und explizitem {#id}', () => {
    const src =
      `# Eins\n\n${ZAUN}\n\n## Teil\n\n## Teil\n\n### Tief {#eigen}\n\n` +
      '```toc\ndepth: 2\n```\n\nSchluss.\n';
    const out = convertMarkdownPortable(src, true, 'de');
    const liste = '- [Eins](#eins)\n  - [Teil](#teil)\n  - [Teil](#teil-1)';
    expect(out).toContain(`${liste}\n    - [Tief](#eigen)\n`);
    expect(out).toContain(`${liste}\n\nSchluss.`);
    expect(out).not.toContain('```toc');
    // Die Verweise treffen die Anker, die der Export selbst trägt.
    const html = renderMarkdown(out, 'de');
    for (const anker of ['eins', 'teil', 'teil-1', 'eigen']) {
      expect(html).toContain(`id="${anker}"`);
      expect(html).toContain(`href="#${anker}"`);
    }
  });

  it('lässt Überschriften im Code-Block aus und maskiert Klammern im Text', () => {
    const src = `# [Klammer] und *Stern*\n\n${ZAUN}\n\n\`\`\`md\n# Kein Eintrag\n\`\`\`\n`;
    const out = convertMarkdownPortable(src, true, 'de');
    expect(out).toContain('- [\\[Klammer\\] und Stern](#klammer-und-stern)\n');
    expect(out).not.toContain('(#kein-eintrag)');
  });

  // Zweitblick zu 3E-000390 (Runde 2): Ein eigener Anker mit Klammer läuft
  // durch den ganzen Weg (Attribut-Erweiterung, Verzeichnis, Verweis-Ziel);
  // ohne die Maskierung endete der Verweis an der ersten Klammer.
  it('maskiert die Klammer eines eigenen Ankers {#id} im Verweis-Ziel', () => {
    const out = convertMarkdownPortable(`# A {#x)y}\n\n${ZAUN}\n`, true, 'de');
    expect(out).toContain('- [A](#x\\)y)\n');
    const html = renderMarkdown(out, 'de');
    expect(html).toContain('id="x)y"');
    expect(html).toContain('href="#x)y"');
  });

  it('setzt ohne Überschriften eine leere Zeile', () => {
    const out = convertMarkdownPortable(`Text.\n\n${ZAUN}\n\nMehr.\n`, true, 'de');
    expect(out).not.toContain('```toc');
    expect(out).toMatch(/Text\.\n\n+Mehr\.\n$/);
  });

  it('ersetzt einen Zaun in einem äußeren Zaun nicht', () => {
    const src = `# Eins\n\n\`\`\`\`markdown\n${ZAUN}\n\`\`\`\`\n`;
    expect(convertMarkdownPortable(src, true, 'de')).toContain(`\`\`\`\`markdown\n${ZAUN}\n`);
  });
});
