// @vitest-environment jsdom
// Regal-Ansicht: Lehnt das Regal ein Buch fachlich ab (Ordner fehlt, Ordner ist
// kein Buch, Buch schon aufgenommen), ist nichts am Schreiben gescheitert. Diese
// Datei misst, welchen Grund die Statusleiste dann nennt.
//
// Die Ablehnungen kommen aus der echten Zuordnung des Hauptprozesses
// (src/main/books/shelves.js) an echten Ordnern, der Text aus dem echten Baustein
// der Anzeige (schreib-meldung.js). Ersetzt ist allein die Statusleiste.
import { afterEach, describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { SHELF_SETTINGS_FILENAME, assignBookDir } from '../../../src/main/books/shelves.js';
import {
  BOOK_SETTINGS_FILENAME,
  emptyBookContainer,
  serializeBookContainer,
} from '../../../src/shared/books/book-core.js';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
vi.mock('../../../src/renderer/modules/views/views.js', () => ({ showStatusbarHint: () => {} }));
const { meldeSchreibFehlschlag, schreibenGelungen } =
  await import('../../../src/renderer/modules/schreib-meldung.js');

const ordner = [];
afterEach(() => {
  for (const dir of ordner.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

// Regal mit einem Buch («roman») und einem Ordner, der keines ist («bilder»).
function regal() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-regal-meldung-'));
  ordner.push(dir);
  fs.writeFileSync(path.join(dir, 'Regal.md'), '# Regal\n');
  fs.writeFileSync(
    path.join(dir, SHELF_SETTINGS_FILENAME),
    JSON.stringify({ schemaVersion: 1, shelf: { file: 'Regal.md' }, books: [] }, null, 2),
  );
  fs.mkdirSync(path.join(dir, 'roman'));
  fs.writeFileSync(path.join(dir, 'roman', 'roman.md'), '# Roman\n');
  fs.writeFileSync(
    path.join(dir, 'roman', BOOK_SETTINGS_FILENAME),
    serializeBookContainer(emptyBookContainer('roman.md')),
  );
  fs.mkdirSync(path.join(dir, 'bilder'));
  return dir;
}

async function lehneAb(dir, name) {
  const antwort = await assignBookDir(dir, name);
  return {
    kennung: antwort.error,
    text: meldeSchreibFehlschlag('shelfView.assignFailed', {
      ok: antwort.ok,
      error: antwort.error,
    }),
  };
}

const SCHREIB_GRUND = de['save.writeOther'];

describe('Regal lehnt ein Buch fachlich ab: Grund in der Statusleiste', () => {
  it('der Ordner ist kein Buch', async () => {
    const { kennung, text } = await lehneAb(regal(), 'bilder');
    expect(kennung).toBe('not-a-book');
    expect(text).not.toContain(SCHREIB_GRUND);
  });

  it('der Ordner ist inzwischen verschwunden', async () => {
    const { kennung, text } = await lehneAb(regal(), 'weg');
    expect(kennung).toBe('unknown-dir');
    expect(text).not.toContain(SCHREIB_GRUND);
  });

  it('das Buch ist schon aufgenommen', async () => {
    const dir = regal();
    expect((await assignBookDir(dir, 'roman')).ok).toBe(true);
    const { kennung, text } = await lehneAb(dir, 'roman');
    expect(kennung).toBe('duplicate-book');
    expect(text).not.toContain(SCHREIB_GRUND);
  });

  it('Gegenprobe: gelungene Zuordnung und belegte Datei melden zutreffend', async () => {
    const dir = regal();
    expect(schreibenGelungen(await assignBookDir(dir, 'roman'))).toBe(true);
    expect(meldeSchreibFehlschlag('shelfView.assignFailed', { ok: false, error: 'busy' })).toBe(
      `${de['shelfView.assignFailed']} ${de['save.writeBusyFile']}`,
    );
  });

  it('Gegenprobe: Eine Ablehnung lässt die Begleitdatei des Regals unverändert', async () => {
    const dir = regal();
    const datei = path.join(dir, SHELF_SETTINGS_FILENAME);
    const vorher = fs.readFileSync(datei, 'utf8');
    await lehneAb(dir, 'bilder');
    await lehneAb(dir, 'weg');
    expect(fs.readFileSync(datei, 'utf8')).toBe(vorher);
  });
});
