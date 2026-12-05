// @vitest-environment jsdom
// 4T-002879 (Epic 3E-000451, Weg W12): Fehlersätze beim Schreiben der eigenen
// Angaben von Buch und Regal im Einstellungs-Abschnitt.
//
// Der Hauptprozess schreibt die Angaben über den zentralen Schreib-Baustein und
// meldet neben den bisherigen Fehlern die Codes `busy` (kurze Schreib-Sperre
// belegt) und `collision` (dritter Zusammenstoß). Diese beiden zeigen die
// gemeinsamen Sätze des Bausteins, alle übrigen den eigenen Satz des Abschnitts.
import { describe, it, expect, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const { angabenFehlerText } =
  await import('../../../src/renderer/modules/settings/settings-buch-angaben.js');

describe('Fehlersätze der eigenen Angaben (4T-002879)', () => {
  it('belegte Schreib-Sperre zeigt den gemeinsamen Satz des Bausteins', () => {
    expect(de['save.writeBusy']).toBeTruthy();
    expect(angabenFehlerText({ ok: false, error: 'busy' })).toBe(de['save.writeBusy']);
  });

  it('der dritte Zusammenstoß zeigt den gemeinsamen Satz des Bausteins', () => {
    expect(de['save.writeCollision']).toBeTruthy();
    expect(angabenFehlerText({ ok: false, error: 'collision' })).toBe(de['save.writeCollision']);
  });

  it('jeder andere Fehler und ein fehlendes Ergebnis zeigen den eigenen Satz', () => {
    const eigener = de['settings.bookInfo.writeFailed'];
    expect(eigener).toBeTruthy();
    for (const ergebnis of [
      { ok: false, error: 'write-failed' },
      { ok: false, error: 'read-failed' },
      { ok: false, error: 'invalid-frontmatter' },
      null,
    ]) {
      expect(angabenFehlerText(ergebnis)).toBe(eigener);
    }
  });
});
