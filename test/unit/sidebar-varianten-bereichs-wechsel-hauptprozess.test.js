// 4T-003268 (Epic 3E-000500): Der Schreib-Kanal der Sidebar-Varianten des
// Bereichs schreibt nur, wenn das Fenster noch den Bereich zeigt, für den der
// Befehl gedacht war. Gemessen am echten Kanal-Modul (area-features.js) mit dem
// echten Schreiber und zwei echten Bereichsdateien in Wegwerf-Ordnern.
//
// Ersetzt ist allein die Auskunft, welchen Bereich das Fenster zeigt.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAreaConfig } from '../../src/main/area/area-config.js';
import mddStore from '../../src/main/documents/mdd-store.js';
import { registerAreaFeaturesIpc } from '../../src/main/ipc/area-features.js';

const eintrag = (name) => ({
  id: `id-${name}`,
  name,
  layout: { spalten: [['notes']] },
  visibility: { notes: [true, false] },
});
const namen = (liste) => (liste || []).map((v) => v.name);

describe('sidebarVariants:setAreaConfig beim Bereichs-Wechsel (4T-003268)', () => {
  let ordner = [];
  let a;
  let b;
  let fenster;
  let rundrufe;
  let kanal;

  function bereich(varianten) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-varianten-wechsel-'));
    ordner.push(root);
    const container = mddStore.emptySettingsContainer();
    container.settings.sidebarLayouts = varianten;
    fs.writeFileSync(
      path.join(root, mddStore.MDDA_FILENAME),
      mddStore.serializeContainer(container),
      'utf8',
    );
    return { name: 'Roman', rootPath: root };
  }
  const gespeichert = (area) =>
    namen(
      JSON.parse(fs.readFileSync(path.join(area.rootPath, mddStore.MDDA_FILENAME), 'utf8')).settings
        .sidebarLayouts,
    );

  beforeEach(() => {
    // Beide Bereiche heißen gleich; unterscheiden lassen sie sich nur am Ort.
    a = bereich([eintrag('Lesen')]);
    b = bereich([eintrag('Fremd')]);
    fenster = a;
    rundrufe = [];
    const cfg = createAreaConfig({
      getStore: () => null,
      areaOfWindow: () => null,
      markSelfWriting: vi.fn(),
      mddStore,
      attachmentPath: {},
      resolveTemplatesConfig: () => ({}),
    });
    const kanaele = new Map();
    registerAreaFeaturesIpc((name, fn) => kanaele.set(name, fn), {
      senderWindow: () => ({}),
      areaOfWindow: () => fenster,
      broadcast: (name, wert) => rundrufe.push([name, wert]),
      getStore: () => ({ get: () => undefined, set: () => {} }),
      tForWindow: () => (k) => k,
      aendereBereichsEinstellungen: cfg.aendereBereichsEinstellungen,
      readAreaJournalsConfig: async () => undefined,
      readAreaCalendarConfig: async () => undefined,
      writeAreaCalendarConfig: async () => ({ ok: true }),
      readAreaSidebarVariantsConfig: cfg.readAreaSidebarVariantsConfig,
      readAreaBookmarksConfig: async () => undefined,
    });
    kanal = (name, ...werte) => kanaele.get(name)({}, ...werte);
  });
  afterEach(() => {
    for (const d of ordner) fs.rmSync(d, { recursive: true, force: true });
    ordner = [];
  });

  it('Fehler 1: ein Befehl für den alten Bereich landet nicht im neuen, den das Fenster inzwischen zeigt', async () => {
    const stand = await kanal('sidebarVariants:getConfig');
    expect(namen(stand.config)).toEqual(['Lesen']);
    // Das Fenster bildet seine Liste aus dem Stand von A; inzwischen zeigt es B.
    fenster = b;
    const antwort = await kanal(
      'sidebarVariants:setAreaConfig',
      [...stand.config, eintrag('Neu')],
      stand.areaToken,
    );
    expect(gespeichert(b)).toEqual(['Fremd']);
    expect(gespeichert(a)).toEqual(['Lesen']);
    expect(antwort).toEqual({ ok: false, error: 'area-changed', code: 'area-changed' });
    expect(rundrufe).toEqual([]);
  });

  it('Fehler 1: ein Befehl ohne Bereichs-Angabe oder mit einer unbrauchbaren wird nicht geschrieben', async () => {
    for (const angabe of [undefined, null, '', 42, a.rootPath, { rootPath: a.rootPath }]) {
      const antwort = await kanal('sidebarVariants:setAreaConfig', [eintrag('Neu')], angabe);
      expect(antwort).toEqual({ ok: false, error: 'area-changed', code: 'area-changed' });
    }
    expect(gespeichert(a)).toEqual(['Lesen']);
    expect(rundrufe).toEqual([]);
  });

  it('Fehler 2: zeigt das Fenster keinen Bereich mehr, nennt die Antwort denselben Grund', async () => {
    const stand = await kanal('sidebarVariants:getConfig');
    fenster = null;
    const antwort = await kanal('sidebarVariants:setAreaConfig', [], stand.areaToken);
    expect(antwort).toEqual({ ok: false, error: 'no area', code: 'area-changed' });
    expect(gespeichert(a)).toEqual(['Lesen']);
  });

  it('die Bereichs-Angabe ist eine Marke und kein Pfad; gleichnamige Bereiche tragen verschiedene', async () => {
    const markeA = (await kanal('sidebarVariants:getConfig')).areaToken;
    fenster = b;
    const markeB = (await kanal('sidebarVariants:getConfig')).areaToken;
    expect(markeA).toMatch(/^[0-9a-f]{64}$/);
    expect(markeB).toMatch(/^[0-9a-f]{64}$/);
    expect(markeA).not.toBe(markeB);
    fenster = null;
    expect((await kanal('sidebarVariants:getConfig')).areaToken).toBeNull();
  });

  it('Wächter: mit der Marke des gezeigten Bereichs wird geschrieben und gemeldet', async () => {
    const stand = await kanal('sidebarVariants:getConfig');
    const antwort = await kanal(
      'sidebarVariants:setAreaConfig',
      [...stand.config, eintrag('Neu')],
      stand.areaToken,
    );
    expect(antwort.ok).toBe(true);
    expect(namen(antwort.config)).toEqual(['Lesen', 'Neu']);
    expect(gespeichert(a)).toEqual(['Lesen', 'Neu']);
    expect(gespeichert(b)).toEqual(['Fremd']);
    expect(rundrufe).toEqual([['sidebarVariants:changed', { rootPath: a.rootPath }]]);
  });

  it('Wächter: wechselt der Bereich nach der Annahme, bleibt das Ziel der geprüfte Bereich', async () => {
    const stand = await kanal('sidebarVariants:getConfig');
    const laufend = kanal(
      'sidebarVariants:setAreaConfig',
      [...stand.config, eintrag('Neu')],
      stand.areaToken,
    );
    // Der Wechsel fällt zwischen Annahme und Ende des Schreibens.
    fenster = b;
    expect((await laufend).ok).toBe(true);
    expect(gespeichert(a)).toEqual(['Lesen', 'Neu']);
    expect(gespeichert(b)).toEqual(['Fremd']);
    expect(rundrufe).toEqual([['sidebarVariants:changed', { rootPath: a.rootPath }]]);
  });
});
