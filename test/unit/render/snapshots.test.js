// 4T-000194: Snapshot-Tests der Markdown-Render-Pipeline.
//
// Jede Fixture unter test/fixtures/render/ wird durch renderMarkdown
// geschickt und das HTML als Vitest-Snapshot eingefroren — das praezise
// Regressionsnetz fuer das Markdown-Erweiterungs-Epic 3E-000017.
// Snapshots sind maschinenunabhaengig: renderMarkdown arbeitet ohne
// Pfad-Aufloesung (die fs-nahe Bild-Einbettung liegt im Preload) und die
// Pipeline erzeugt keine Zufalls-IDs. Snapshot-Updates sind ein bewusster
// Schritt mit Diff-Review (test/README.md, Abschnitt Snapshots).
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  renderMarkdown,
  convertMarkdownPortable,
  setCalendarConfig,
  configureExtensions,
} from '../../../src/shared/markdown/markdown.js';
import { extractFrontmatter, writeFrontmatter } from '../../../src/shared/markdown/frontmatter.js';
// 4T-000546 (Epic 3E-000097): Demo-Konfiguration für die Kalender-Wert-Fixture.
import { normalizeCalendarConfig } from '../../../src/shared/calendar/calendar-config.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = path.resolve(HERE, '..', '..', 'fixtures', 'render');

// 4T-000512 (Epic 3E-000092): fester Stichtag für die zeitabhängigen Teile des
// Ereignis-Fence (Container-Attribut data-ev-today, Staffelungs-Texte im
// Portable-Export) — sonst kippten die Snapshots täglich. Mittag lokal,
// damit der Kalendertag in jeder Zeitzone stabil bleibt; die übrigen
// Fixtures lesen keine Uhr.
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 6, 15, 12, 0, 0));
  // 4T-000546 (Epic 3E-000097): deterministische Kalender-Konfiguration für
  // kalender-werte.md (Fantasie-Kalender „Dreimond" mit Namens-Listen,
  // Schalt-Regel und Epochen — dieselbe Struktur wie in calendar-core.test.js).
  setCalendarConfig(
    normalizeCalendarConfig({
      blocks: [
        {
          id: 'welt',
          name: 'Welt',
          calendars: [
            {
              id: 'dreimond',
              name: 'Dreimond',
              levels: [
                { id: 'tag', name: 'Tag', section: 'Datum', start: 1 },
                {
                  id: 'monat',
                  name: 'Monat',
                  section: 'Datum',
                  start: 1,
                  names: ['Frühmond', 'Mittmond', 'Spätmond'],
                  rel: { type: 'lengths', table: [30, 30, 35] },
                },
                {
                  id: 'jahr',
                  name: 'Jahr',
                  section: 'Datum',
                  start: 1,
                  rel: { type: 'leap', count: 3, rules: [{ cycle: 5 }], targetIndex: 2, extra: 2 },
                },
              ],
              epochs: [
                { name: 'Erste Zeit', abbr: 'EZ', start: null },
                { name: 'Zweite Zeit', abbr: 'ZZ', start: [1, 1, 1] },
                { name: 'Dritte Zeit', abbr: 'DZ', start: [500, 2, 10] },
              ],
            },
            // 4T-000748 (Epic 3E-000138): abgeleitete Zeitrechnungen — einmal auf
            // die eingebaute Standard-Zeitrechnung (Einheiten-Namen aus der
            // i18n samt Mehrzahl) und einmal auf den Fantasie-Kalender
            // (Namen der Definition, weil dort keine Mehrzahl bekannt ist).
            {
              id: 'projekt',
              name: 'Projekt',
              derivedFrom: '@standard',
              zero: [2026, 1, 1],
              labelBefore: 'vor Start',
              labelAfter: 'nach Start',
            },
            {
              id: 'mondzaehlung',
              name: 'Mondzählung',
              derivedFrom: 'dreimond',
              zero: [500, 2, 10],
              labelBefore: 'davor',
              labelAfter: 'danach',
            },
          ],
        },
      ],
    }),
  );
});
afterAll(() => {
  vi.useRealTimers();
  setCalendarConfig(null);
});

const fixtures = fs
  .readdirSync(FIXTURE_DIR)
  .filter((f) => f.endsWith('.md'))
  .sort();

describe('Render-Pipeline-Snapshots (Viewer-Pfad)', () => {
  for (const name of fixtures) {
    it(`rendert ${name} stabil`, () => {
      const src = fs.readFileSync(path.join(FIXTURE_DIR, name), 'utf8');
      const html = renderMarkdown(src, 'de');
      expect(html).toMatchSnapshot();
    });
  }

  // 4T-002019 (Epic 3E-000192): Der Diagramm-Block geht nur als Container in den
  // Snapshot (Muster Mermaid); die obige Schleife friert den An-Zustand ein,
  // dieser Fall den Aus-Zustand derselben Fixture, in dem der Block ein
  // gewöhnlicher Code-Block ist.
  it('rendert diagramme.md bei ausgeschalteter Erweiterung als Code-Block (4T-002019)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'diagramme.md'), 'utf8');
    try {
      configureExtensions(['perspective-chart']);
      const html = renderMarkdown(src, 'de');
      expect(html).not.toContain('class="perspective-chart"');
      expect(html).toMatchSnapshot();
    } finally {
      configureExtensions([]);
    }
  });

  // 4T-002512 (Epic 3E-000402): Aus-Zustand des Dashboard-Blocks (Story
  // 4S-001188, AK2): der Hinweis der ausgeschalteten Erweiterung über dem
  // gewöhnlichen Code-Block. Seit 4T-002513 steht die Kennung `dashboard` in der
  // Erweiterungs-Registry, und der Fall schaltet sie über
  // configureExtensions(['dashboard']) ab, wie beim Diagramm. Eingefroren wird
  // wie zuvor nur, was das Dashboard beiträgt: je Block der Hinweis, der
  // gewöhnliche Code-Block steht als Platzhalter; dass es ein Code-Block der
  // Fence ist, prüft der Fall selbst. Der Snapshot bleibt so derselbe wie vor
  // der Registrierung.
  it('rendert dashboard.md bei ausgeschalteter Erweiterung als Quelltext mit Hinweis (4T-002512)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'dashboard.md'), 'utf8');
    let seite;
    try {
      configureExtensions(['dashboard']);
      seite = renderMarkdown(src, 'de');
    } finally {
      configureExtensions([]);
    }
    expect(seite).not.toContain('class="perspective-dashboard"');
    const bloecke = [
      ...seite.matchAll(
        /(<div class="dashboard-aus-hinweis"[^>]*>[^<]*<\/div>\n)(<pre[^]*?<\/pre>\n)/g,
      ),
    ];
    expect(bloecke).toHaveLength(3);
    expect(seite.match(/class="dashboard-aus-hinweis"/g)).toHaveLength(3);
    for (const [, , codeBlock] of bloecke) {
      expect(codeBlock).toContain('language-perspective-dashboard');
    }
    const html = bloecke
      .map(([, hinweis], i) => `${hinweis}<pre data-code-block="${i}"></pre>\n`)
      .join('');
    expect(html).toContain('Die Erweiterung «Dashboard» ist ausgeschaltet');
    expect(html).toMatchSnapshot();
  });

  // 4T-002630 (Epic 3E-000395): Das Titelbild entsteht nur mit der Option der
  // Vollansicht; die Schleife oben friert titelbild.md ohne sie ein (kein
  // Kopf-Bereich), dieser Fall mit ihr (Kopf-Bereich vor der Frontmatter-Zeile).
  it('rendert titelbild.md mit der Option der Vollansicht (4T-002630)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'titelbild.md'), 'utf8');
    const html = renderMarkdown(src, 'de', { titelbild: true });
    expect(html.startsWith('<figure class="titelbild"')).toBe(true);
    expect(html).toMatchSnapshot();
  });

  it('Determinismus: drei Laeufe identisch (Stichprobe)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'commonmark-basis.md'), 'utf8');
    const a = renderMarkdown(src, 'de');
    const b = renderMarkdown(src, 'de');
    const c = renderMarkdown(src, 'de');
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it('leere Datei rendert leer; Nur-Frontmatter rendert genau den Frontmatter-Block (4T-000282)', () => {
    expect(renderMarkdown('', 'de')).toBe('');
    const onlyFm = renderMarkdown('---\ntitel: x\n---\n', 'de');
    expect(onlyFm).toContain('frontmatter-block');
    expect(onlyFm).toContain('titel');
    // Kein Body-HTML hinter dem Block.
    expect(onlyFm.trimEnd().endsWith('</div>')).toBe(true);
  });

  it('sehr lange Zeile rendert ohne Fehler', () => {
    const long = 'Wort '.repeat(20000);
    const html = renderMarkdown(long, 'de');
    expect(html.startsWith('<p')).toBe(true);
  });

  // 4T-001716 (Epic 3E-000301): Die Marker einer Aufgabe stehen am Ende ihrer
  // ersten Zeile. Mit einer Folgezeile — nach Rückstrich oder als weicher
  // Umbruch — liest das Aufgaben-Plugin sie dort und nicht aus der Folgezeile;
  // die Folgezeile bleibt Text im selben Listenpunkt.
  it('Termin-Marker einer Aufgabe mit Folgezeile (4T-001716)', () => {
    for (const trenner of [' \\\n', '\n']) {
      const src = `- [ ] Aufgabe mit Termin 📅 2099-12-31${trenner}      zweite Zeile 📅 kein Datum\n`;
      const html = renderMarkdown(src, 'de');
      const punkte = html.match(/<li[\s\S]*?<\/li>/g) || [];
      expect(punkte).toHaveLength(1);
      const [punkt] = punkte;
      // Der Termin steht als Marker, nicht als Text der ersten Zeile.
      expect(punkt).toMatch(/<span class="[^"]*task-marker-due"[^>]*>📅 2099-12-31<\/span>/);
      expect(punkt).toContain('Aufgabe mit Termin<span');
      expect(punkt.indexOf('task-marker-due')).toBeLessThan(punkt.indexOf('zweite Zeile'));
      expect(punkt).toContain('zweite Zeile 📅 kein Datum');
      if (trenner !== '\n') expect(punkt).toContain('<br>');
    }
  });
});

describe('Portable-Export-Snapshots', () => {
  it('konvertiert Perspective-Tabellen und erhaelt Frontmatter (K-01)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'perspective-tabellen.md'), 'utf8');
    const withFm = `---\ntitel: Export\n---\n\n${src}`;
    expect(convertMarkdownPortable(withFm, true)).toMatchSnapshot();
  });

  it('konvertiert Perspective-Datatables zu statischen Tabellen (4T-000418)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'datentabelle.md'), 'utf8');
    const out = convertMarkdownPortable(src, true);
    expect(out).toMatchSnapshot();
    // Struktur-fehlerhafte Fences bleiben unveraendert im Export.
    expect(out).toContain('columns: A:zahl');
  });

  // 4T-000512 (Epic 3E-000092): Art 1 wird zur statischen Tabelle (Staffelung
  // zum eingefrorenen Stichtag, lokalisierte Labels aus de.json); der
  // Fehler-Fence und die Aggregations-Art (query:) bleiben unveraendert.
  it('konvertiert Ereignis-Blöcke zu statischen Tabellen (4T-000512)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'ereignisse.md'), 'utf8');
    const out = convertMarkdownPortable(src, true, 'de');
    expect(out).toMatchSnapshot();
    expect(out).toContain('spalten: kaputt');
    expect(out).toContain('query: FROM "Personen"');
    expect(out).toContain('Differenz zu heute oder zum Ende');
  });

  // 4T-001548 (Epic 3E-000251, E29.2): Der Datensatz-Block wird zur statischen
  // Tabelle — **vollständig**, weil der Export kein Anzeige-Fenster kennt, und
  // mit den Spalten aus der Definition im Frontmatter derselben Datei. Der
  // Snapshot friert dazu die beiden Formen ein, die es nur hier gibt: die
  // Inline-Ausrichtung je Typ und den mehrzeiligen Wert mit `<br>`.
  it('konvertiert Datensatz-Blöcke zu statischen Tabellen (4T-001548)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'datensatz-block.md'), 'utf8');
    const out = convertMarkdownPortable(src, true, 'de');
    expect(out).toMatchSnapshot();
    // Das Frontmatter mit der Definition bleibt am Datei-Anfang stehen (K-01).
    expect(out.startsWith('---\n')).toBe(true);
    expect(out).toContain('db-table:');
    expect(out).toContain('<td>Anna Beispiel</td>');
  });

  it('mark- und Footnote-Rendering des Portable-Renderers (Inline-Styles)', () => {
    const portable =
      '<!-- perspective-portable -->\n\nText ==markiert== mit Fussnote[^a].\n\n[^a]: Definition.\n';
    expect(renderMarkdown(portable, 'de')).toMatchSnapshot();
  });

  // 4T-000498 (Epic 3E-000090): Task-Marker-Badges im Portable-Export tragen
  // vollstaendige Inline-Styles (Muster Status-Box); der Portable-HTML-Pfad
  // laeuft ueber renderMarkdown mit vorangestelltem perspective-portable-
  // Marker. Stabile Datums-Werte (2020 ueberfaellig, 2099 nie) machen den
  // Snapshot zeitunabhaengig.
  it('konvertiert Task-Marker zu Badges mit Inline-Styles (4T-000498)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'task-marker.md'), 'utf8');
    const portable = `<!-- perspective-portable -->\n\n${src}`;
    const html = renderMarkdown(portable, 'de');
    expect(html).toMatchSnapshot();
    // Badge-Span mit Inline-Styles (kein CSS-Klassen-Rueckfall im Export).
    // In purem Node faellt der Sanitizer auf Escaping zurueck, daher die
    // Klassen als Text (nicht das rohe class="…"-Attribut) pruefen.
    expect(html).toContain('task-marker task-marker-date task-marker-due');
    expect(html).toContain('border-radius:0.7em');
    // Ueberfaelliger Faellig-Termin (2020) traegt die Fehler-Randfarbe.
    expect(html).toContain('task-marker-overdue');
    expect(html).toContain('border-color:#dc3545');
  });

  // 4T-000891 (Epic 3E-000168, Befund L-02): Nicht-Bild-Embeds (PDF, Markdown,
  // Sonstiges) erschienen im Portable-Output als leere Span-Elemente, weil
  // das Renderer-Postprocessing dort nicht läuft. Sie tragen jetzt einen
  // sichtbaren Verweis auf das Ziel in der Optik eines gewöhnlichen
  // Wiki-Links; Bild-Embeds bleiben unverändert. Der Viewer-Pfad behält
  // seinen leeren Platzhalter (sein Postprocessing füllt ihn).
  it('zeigt Nicht-Bild-Embeds im Portable-Pfad als sichtbaren Verweis (4T-000891)', () => {
    const src = fs.readFileSync(path.join(FIXTURE_DIR, 'wiki-embeds-portable.md'), 'utf8');
    const html = renderMarkdown(src, 'de');
    // Kein Platzhalter bleibt leer.
    expect(html).not.toMatch(/<span class="wiki-embed[^>]*><\/span>/);
    // Markdown-, PDF- und Sonstiges-Embed verweisen sichtbar auf ihr Ziel.
    expect(html).toContain('<a href="Andere Notiz.md" class="wikilink">Andere Notiz.md</a>');
    expect(html).toContain('<a href="dokument.pdf" class="wikilink">dokument.pdf</a>');
    expect(html).toContain('<a href="archiv.zip" class="wikilink">archiv.zip</a>');
    // Anker: href folgt der Wiki-Link-Auflösung (Heading-Slug bzw. Block-ID),
    // der Linktext nennt das Ziel so, wie der Embed es adressiert.
    expect(html).toContain(
      '<a href="Andere Notiz.md#abschnitt" class="wikilink">Andere Notiz.md#Abschnitt</a>',
    );
    expect(html).toContain(
      '<a href="Andere Notiz.md#block-id" class="wikilink">Andere Notiz.md#^block-id</a>',
    );
    // Gleiche Optik wie ein gewöhnlicher Wiki-Link desselben Zweigs.
    expect(html).toContain('<a href="Andere Notiz.md" class="wikilink">Andere Notiz</a>');
    // Bild-Embeds unverändert (kein Verweis, weiterhin <img>).
    expect(html).toContain('<img class="wiki-embed wiki-embed-image" src="bild.png" alt="">');
    // Viewer-Pfad unberührt: dort bleibt der Platzhalter leer.
    const viewerSrc = fs.readFileSync(path.join(FIXTURE_DIR, 'wiki-embeds.md'), 'utf8');
    const viewer = renderMarkdown(viewerSrc, 'de');
    expect(viewer).toContain('data-embed-path="dokument.pdf"></span>');
    expect(viewer).not.toContain('class="wikilink"');
  });

  // 4T-000596 (Epic 3E-000111): Inline-Berechnungen werden beim Export als
  // selbsttragende Ergebnis-Spans eingebrannt; Fehler-Konstrukte bleiben
  // roh und rendern in der Portable-Ansicht das Fehlerbild.
  it('brennt Inline-Berechnungen als Ergebnis-Spans ein (4T-000596)', () => {
    const src =
      'Summe {= 2+3*4 =} und Datum {= date(2026-01-01) + dur(30d) =}.\n\n' +
      'Fehler bleibt roh: {= 2+ =}, Code bleibt roh: `{= 1+1 =}`.\n';
    const out = convertMarkdownPortable(src, true);
    expect(out).toMatchSnapshot();
    expect(out).toContain('title="2+3*4">14</span>');
    expect(out).toContain('{= 2+ =}');
    expect(out).toContain('`{= 1+1 =}`');
  });
});

describe('Frontmatter-API (extractFrontmatter / writeFrontmatter)', () => {
  it('CRLF-Frontmatter wird erkannt', () => {
    const fm = extractFrontmatter('---\r\ntitel: crlf\r\n---\r\nBody\r\n');
    expect(fm.raw).not.toBeNull();
    expect(fm.data).toEqual({ titel: 'crlf' });
  });

  it('`...`-Ende schliesst den Block', () => {
    const fm = extractFrontmatter('---\ntitel: punkte\n...\nBody\n');
    expect(fm.raw).not.toBeNull();
    expect(fm.data).toEqual({ titel: 'punkte' });
  });

  it('defektes YAML liefert parseError, Body bleibt intakt', () => {
    const fm = extractFrontmatter('---\ntitel: [kaputt\n---\nBody\n');
    expect(fm.parseError).toBeTruthy();
    expect(fm.data).toBeNull();
    expect(fm.body).toContain('Body');
  });

  it('einzelnes `---` ohne Schluss ist kein Frontmatter', () => {
    const fm = extractFrontmatter('---\nnur eine Trennlinie als Anfang');
    expect(fm.raw).toBeNull();
  });

  it('writeFrontmatter-Roundtrip erhaelt Kommentare und ergaenzt Felder', () => {
    const src = '---\n# Kommentar bleibt\ntitel: alt\n---\nBody\n';
    const result = writeFrontmatter(src, { titel: 'neu', extra: 'dazu' });
    expect(result.ok).toBe(true);
    expect(result.text).toContain('# Kommentar bleibt');
    expect(result.text).toContain('titel: neu');
    expect(result.text).toContain('extra: dazu');
    expect(result.text).toContain('Body');
    const re = extractFrontmatter(result.text);
    expect(re.data).toMatchObject({ titel: 'neu', extra: 'dazu' });
  });

  it('writeFrontmatter baut bei defektem YAML neu auf (Schreibschutz liegt im Properties-Editor)', () => {
    // Dokumentiertes IST-Verhalten: die Funktion selbst ersetzt einen
    // unparsebaren Block durch sauberes YAML; der R5-02-Schutz (kein
    // Schreiben ueber defektem Frontmatter) sitzt im Renderer-Pfad, der
    // bei parseError gar nicht erst speichert (Add-Button deaktiviert).
    const src = '---\ntitel: [kaputt\n---\nBody\n';
    const result = writeFrontmatter(src, { titel: 'neu' });
    expect(result.ok).toBe(true);
    expect(result.text).toContain('titel: neu');
    expect(result.text).toContain('Body');
  });
});

// 4T-001922 (Epic 3E-000371): Fremde Uhrzeit und Klammer-Paar am Absatzende,
// je in der Lese-Ansicht und der portablen Ansicht. Die Inline-Regel der
// Kalender-Werte folgt dem gemeinsamen Ausdruck samt Sperre `(?<!@)`, und ein
// Klammer-Paar ohne erlaubtes Attribut am Absatzende bleibt Text. Rot-Probe:
// Vor der Behebung zeigte `Karte @@{14:00}` ein Abzeichen «@{14: 00}» mit dem
// Kalendernamen «14», und `Menge {foo}` erschien als «Menge».
describe('Fremde Schreibweisen in beiden Ansichten (4T-001922)', () => {
  const ansichten = [
    ['Lese-Ansicht', (src) => renderMarkdown(src, 'de')],
    ['portable Ansicht', (src) => renderMarkdown(`<!-- perspective-portable -->\n\n${src}`, 'de')],
  ];
  for (const [ansicht, render] of ansichten) {
    it(`liest @@{14:00} nicht als Kalender-Wert (${ansicht}, AK1)`, () => {
      const html = render('Karte @@{14:00}\n');
      expect(html).toContain('Karte @@{14:00}</p>');
      expect(html).not.toContain('title="14"');
    });

    it(`lässt einen Kalender-Wert neben der Uhrzeit stehen (${ansicht}, AK2)`, () => {
      const html = render('Termin @{Dreimond: 1-2-13} @@{14:00}\n');
      expect(html).toMatch(
        /<span [^>]*title="Dreimond: 1-2-13"[^>]*>1-Mittmond-13<\/span> @@\{14:00\}<\/p>/,
      );
      expect(html.match(/<span /g)).toHaveLength(1);
    });

    it(`lässt ein Klammer-Paar ohne erlaubtes Attribut am Absatzende stehen (${ansicht}, AK3)`, () => {
      expect(render('Kaputt @{2026-13-40}\n')).toContain('Kaputt @{2026-13-40}</p>');
      expect(render('Menge {foo}\n')).toContain('Menge {foo}</p>');
      expect(render('Menge {x=1}\n')).toContain('Menge {x=1}</p>');
      expect(render('- Punkt {foo}\n')).toContain('Punkt {foo}</li>');
      expect(render('- a\n\n{foo}\n')).toContain('{foo}</p>');
    });

    it(`wendet gültige Attribute unverändert an (${ansicht}, AK4)`, () => {
      expect(render('Klasse {.rot}\n')).toMatch(/<p class="rot"[^>]*>Klasse<\/p>/);
      expect(render('Gemischt {#a .b foo}\n')).toMatch(/<p id="a" class="b"[^>]*>Gemischt<\/p>/);
      expect(render('# Titel {#anker}\n')).toMatch(/<h1 id="anker"[^>]*>Titel<\/h1>/);
      expect(render('[Spanne]{.rot}\n')).toContain('<span class="rot">Spanne</span>');
      // Überschriften behalten das Verhalten der Bibliothek, weil Gliederung
      // und Live-Ansicht das Abschneiden dort spiegeln.
      expect(render('# Titel {foo}\n')).toMatch(/<h1 id="titel"[^>]*>Titel<\/h1>/);
    });
  }
});
