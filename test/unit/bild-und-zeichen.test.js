// 4T-003049 (Epic 3E-000463, Story 4S-000687, AK1): Ein Bild mit `&` im
// Dateinamen erscheint in allen drei Schreibweisen.
//
// **Befund.** Die Markdown-Pipeline maskiert `&` im Attribut zu `&amp;`, wie
// es HTML verlangt. Die Bild-Umwandlung der Anzeige (`resolveImagesForBase`,
// src/main/preload-images.js) liest die Adresse aber als Text aus dem HTML und
// suchte die Datei unter dem maskierten Namen `a&amp;b.png`; das Bild fehlte.
// Betroffen waren `![](a&b.png)` und der Pfad im Kopf `cover: "a&b.png"`.
// Die Wiki-Formen `![[a&b.png]]` und `cover: "[[a&b.png]]"` gehen in der
// Anzeige über einen Platzhalter, dessen Attribut das Fenster beim Einlesen
// entmaskiert; sie erschienen schon vorher und sind hier mit abgesichert.
//
// **Verhalten nach der Behebung.** Die Umwandlung entmaskiert die Adresse,
// bevor sie den Pfad bildet; die Herkunft im Attribut bleibt maskiert und
// damit attribut-sicher.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { createRequire } from 'node:module';
import { resolveImagesForBase } from '../../src/main/preload-images.js';
import { renderMarkdown } from '../../src/shared/markdown/markdown.js';

const require = createRequire(import.meta.url);
const { resolveContainedEmbedPath } = require('../../src/main/documents/embed-path.js');

const INHALT = Buffer.from('PNG-Probe');
const DATEN = `data:image/png;base64,${INHALT.toString('base64')}`;
const NAME = 'a&b.png';

let wurzel;
let dokPfad;

beforeEach(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-bild-und-'));
  dokPfad = path.join(wurzel, 'notiz.md');
  fs.writeFileSync(dokPfad, '# Notiz\n');
  fs.writeFileSync(path.join(wurzel, NAME), INHALT);
});

afterEach(() => {
  fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

// Die Adresse des ersten Bild-Elements, wie das Fenster sie liest.
function quelle(html) {
  const img = new JSDOM(html).window.document.querySelector('img');
  return img ? img.getAttribute('src') : null;
}

// Der Platzhalter einer Wiki-Einbettung, wie das Fenster ihn liest.
function einbettungsPfad(html) {
  const span = new JSDOM(html).window.document.querySelector('[data-embed-kind="image"]');
  return span ? span.dataset.embedPath : null;
}

describe('Bild mit & im Dateinamen (4T-003049, AK2)', () => {
  it('Markdown-Einbettung ![](a&b.png) wird Daten-Adresse', () => {
    const html = resolveImagesForBase(renderMarkdown(`![x](${NAME})\n`, 'de'), dokPfad, wurzel);
    expect(quelle(html)).toBe(DATEN);
    // Die Herkunft bleibt maskiert im Attribut und liest sich entmaskiert.
    expect(html).toContain('data-src-original="a&amp;b.png"');
    const img = new JSDOM(html).window.document.querySelector('img');
    expect(img.getAttribute('data-src-original')).toBe(NAME);
  });

  it('Pfad im Kopf cover: "a&b.png" wird Daten-Adresse', () => {
    const md = `---\ncover: "${NAME}"\n---\nText\n`;
    const html = resolveImagesForBase(
      renderMarkdown(md, 'de', { titelbild: true, frontmatterBlock: false }),
      dokPfad,
      wurzel,
    );
    expect(quelle(html)).toBe(DATEN);
  });

  it('Wiki-Einbettung ![[a&b.png]]: der Platzhalter nennt den Namen, und die Auflösung findet die Datei', () => {
    const name = einbettungsPfad(renderMarkdown(`![[${NAME}]]\n`, 'de'));
    expect(name).toBe(NAME);
    const ziel = resolveContainedEmbedPath(dokPfad, name, wurzel, 'image');
    expect(ziel.ok).toBe(true);
    expect(fs.existsSync(ziel.abs)).toBe(true);
  });

  it('Titelbild in Wiki-Form cover: "[[a&b.png]]": der Platzhalter nennt den Namen', () => {
    const md = `---\ncover: "[[${NAME}]]"\n---\nText\n`;
    const html = renderMarkdown(md, 'de', { titelbild: true, frontmatterBlock: false });
    expect(einbettungsPfad(html)).toBe(NAME);
  });

  it('die Adresse wird genau einmal entmaskiert', () => {
    const html = resolveImagesForBase('<p><img src="a&amp;b.png" alt=""></p>', dokPfad, wurzel);
    expect(quelle(html)).toBe(DATEN);
    const fehlt = resolveImagesForBase(
      '<p><img src="a&amp;amp;b.png" alt=""></p>',
      dokPfad,
      wurzel,
    );
    expect(quelle(fehlt)).toBeNull();
  });
});
