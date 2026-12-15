// @vitest-environment jsdom
// 4T-003135 (Epic 3E-000488): Gemeinsame Meldung eines gescheiterten Schreibens
// (schreib-meldung.js). Gemessen wird, dass die Meldung die Stelle nennt, den
// Grund aus der Antwort des Hauptprozesses ableitet und als Fehler-Hinweis
// fünf Sekunden steht, und dass eine Antwort nur dann als gelungen gilt, wenn
// sie vorhanden ist und kein `ok: false` trägt.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const lauf = vi.hoisted(() => ({ hinweise: [] }));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts) => lauf.hinweise.push({ key, ...opts }),
}));

const { meldeSchreibFehlschlag, schreibenGelungen, schreibGrundKey } =
  await import('../../../src/renderer/modules/schreib-meldung.js');

beforeEach(() => {
  lauf.hinweise.length = 0;
});

// Die Statusleiste kommt über einen Laufzeit-Import; die Meldung steht einen
// Takt nach dem Aufruf.
const warteAufHinweis = () => vi.waitFor(() => expect(lauf.hinweise.length).toBeGreaterThan(0));

describe('Meldung eines gescheiterten Schreibens (4T-003135)', () => {
  it('leitet den Grund aus Code oder Fehler-Kennung der Antwort ab', () => {
    expect(schreibGrundKey({ ok: false, error: 'busy', code: 'busy' })).toBe('save.writeBusyFile');
    expect(schreibGrundKey({ ok: false, error: 'collision', code: 'collision' })).toBe(
      'save.writeCollision',
    );
    expect(schreibGrundKey({ ok: false, error: 'Unexpected token', code: 'defekt' })).toBe(
      'save.writeDefect',
    );
    expect(schreibGrundKey({ ok: false, error: 'suspended' })).toBe('save.writeDefect');
    // Ohne Code zählt die Fehler-Kennung (Regal-Kanäle reichen nur sie durch).
    expect(schreibGrundKey({ ok: false, error: 'busy' })).toBe('save.writeBusyFile');
    expect(schreibGrundKey({ ok: false, error: 'EACCES: permission denied' })).toBe(
      'save.writeOther',
    );
    expect(schreibGrundKey(null)).toBe('save.writeOther');
  });

  it('nennt Stelle und Grund in einer Fehler-Meldung, die fünf Sekunden steht', async () => {
    const text = meldeSchreibFehlschlag('blockProps.saveFailed', { ok: false, code: 'busy' });
    await warteAufHinweis();
    expect(lauf.hinweise).toHaveLength(1);
    expect(lauf.hinweise[0]).toMatchObject({ error: true, duration: 5000, text });
    expect(text).toBe(`${de['blockProps.saveFailed']} ${de['save.writeBusyFile']}`);
    // Die Texte sind echte Sätze, kein durchgereichter Schlüssel.
    expect(de['blockProps.saveFailed']).toMatch(/nicht gespeichert/);
    expect(de['save.writeBusyFile']).toMatch(/erneut versuchen/);
  });

  it('eine Ausnahme (keine Antwort) meldet den allgemeinen Grund', async () => {
    const text = meldeSchreibFehlschlag('notes.saveFailed', null);
    await warteAufHinweis();
    expect(text).toBe(`${de['notes.saveFailed']} ${de['save.writeOther']}`);
  });

  it('gelungen ist nur eine vorhandene Antwort ohne ok: false', () => {
    expect(schreibenGelungen({ ok: true })).toBe(true);
    expect(schreibenGelungen({ ok: true, note: null })).toBe(true);
    expect(schreibenGelungen({ ok: false, error: 'busy' })).toBe(false);
    expect(schreibenGelungen(null)).toBe(false);
    expect(schreibenGelungen(undefined)).toBe(false);
  });
});
