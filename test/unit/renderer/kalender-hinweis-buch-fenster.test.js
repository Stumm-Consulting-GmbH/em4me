// @vitest-environment jsdom
// Einstellungen, Abschnitt «Kalender-Systeme»: In einem Fenster, das an ein Buch
// oder ein Bücherregal gebunden ist, heißt der Bezug «Buch» bzw. «Bücherregal».
// Diese Datei misst, ob der Hinweis auf nicht darstellbare Zeitrechnungen der
// Einleitung darüber folgt.
import { describe, it, expect, afterEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { renderCalendarSection } =
  await import('../../../src/renderer/modules/settings/settings-calendar-section.js');

function zeichne(bindung, hiddenCount) {
  Object.assign(state, { areaPath: 'C:/welt', bookName: null, shelfName: null }, bindung);
  document.body.innerHTML = '';
  renderCalendarSection(document.body, {
    calendar: { hasArea: true, areaName: 'Welt', hiddenCount, blocks: [], openBlock: null },
  });
  return {
    einleitung: document.querySelector('.settings-row-hint').textContent,
    hinweis: document.getElementById('settings-calsys-hidden').textContent,
  };
}

afterEach(() => {
  Object.assign(state, { areaPath: null, bookName: null, shelfName: null });
  document.body.innerHTML = '';
});

describe('Hinweis auf nicht darstellbare Zeitrechnungen: Bezug des Fensters', () => {
  it.each([1, 3])('Buch-Fenster, Anzahl %i: Der Hinweis nennt das Buch', (anzahl) => {
    const { einleitung, hinweis } = zeichne({ bookName: 'Welt' }, anzahl);
    expect(einleitung).toContain('Buch');
    expect(hinweis).not.toContain('Dieser Bereich');
    expect(hinweis).toContain(`Dieses Buch enthält ${anzahl === 1 ? 'eine' : anzahl} `);
  });

  it.each([1, 3])('Regal-Fenster, Anzahl %i: Der Hinweis nennt das Bücherregal', (anzahl) => {
    const { einleitung, hinweis } = zeichne({ shelfName: 'Welt' }, anzahl);
    expect(einleitung).toContain('Bücherregal');
    expect(hinweis).not.toContain('Dieser Bereich');
    expect(hinweis).toContain(`Dieses Bücherregal enthält ${anzahl === 1 ? 'eine' : anzahl} `);
  });

  it('Gegenprobe: gewöhnlicher Bereich', () => {
    const { einleitung, hinweis } = zeichne({}, 3);
    expect(einleitung).toContain('Bereichs');
    expect(hinweis).toContain('Dieser Bereich enthält 3 Zeitrechnungen');
  });
});
