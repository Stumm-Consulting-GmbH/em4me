// 4T-002439: Die Vorschau der Einrichtungs-Datei und der Vorlagen-Ordner.
//
// Gemessen werden zwei Dinge getrennt: ob die Leser der globalen
// Vorlagen-Einstellung einen neuen Wert ohne Neustart liefern, und ob die
// Vorschau die Datenart trotzdem unter «wirkt erst nach Neustart» nennt.
// Gegenprobe ist die Einstellung «Schreibmaschinen-Modus» (`typewriterScroll`)
// in der Datenart `settings`: Sie hat keinen Verteil-Zweig, und das Fenster
// liest sie allein beim Start (src/renderer/modules/app-init.js).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeExchangeFile } from '../../src/shared/exchange-file.js';
import { EXCHANGE_KIND } from '../../src/shared/exchange-data-kinds.js';
import { registerExchangeIpc } from '../../src/main/ipc/exchange.js';
import { createAreaConfig } from '../../src/main/area/area-config.js';
import { registerTemplatesIpc } from '../../src/main/ipc/templates.js';
import { resolveTemplatesConfig } from '../../src/main/documents/templates.js';

// Ein Speicher in der Form von electron-store, lesend und schreibend.
function speicher(inhalt) {
  return {
    get: (pfad) => pfad.split('.').reduce((k, teil) => (k == null ? undefined : k[teil]), inhalt),
    set(pfad, wert) {
      const teile = pfad.split('.');
      const letzter = teile.pop();
      let k = inhalt;
      for (const teil of teile) k = k[teil] = k[teil] || {};
      k[letzter] = wert;
    },
  };
}

let ordner;
beforeEach(() => {
  ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-import-vorlagen-'));
});
afterEach(() => {
  fs.rmSync(ordner, { recursive: true, force: true });
});

async function vorschauFuer(sections) {
  const datei = path.join(ordner, 'einrichtung.md');
  fs.writeFileSync(datei, writeExchangeFile({ kind: EXCHANGE_KIND, sections }).text, 'utf8');
  const handler = {};
  registerExchangeIpc((kanal, fn) => (handler[kanal] = fn), {
    dialog: {},
    getStore: () => speicher({}),
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    readAreaCalendarConfig: async () => undefined,
    writeAreaCalendarConfig: async () => ({ ok: true }),
    broadcast: () => {},
    tForWindow: (_win, key) => key,
    fullVersion: () => '0.0.0',
    app: { getName: () => 'EM4me' },
    checkTarget: async () => null,
  });
  const vorschau = await handler['exchange:plan']({}, datei);
  expect(vorschau.ok).toBe(true);
  return vorschau;
}

const vorlagen = () => ({
  name: 'templates',
  value: { templates: { folder: path.join(ordner, 'Vorlagen'), rules: [] } },
});
const schreibmaschine = () => ({ name: 'settings', value: { typewriterScroll: true } });

describe('Einrichtungs-Datei: wann der Vorlagen-Ordner wirkt', () => {
  it('die Auflösung je Fenster liefert den neuen Ordner ohne Neustart', async () => {
    const store = speicher({ templates: { folder: path.join(ordner, 'Alt'), rules: [] } });
    const { resolveTemplatesForWindow } = createAreaConfig({
      getStore: () => store,
      areaOfWindow: () => null,
      resolveTemplatesConfig,
    });
    expect((await resolveTemplatesForWindow({ id: 1 })).folder).toBe(path.join(ordner, 'Alt'));
    // Wie das Einlesen: der Wert `templates` als Ganzes.
    store.set('templates', { folder: path.join(ordner, 'Neu'), rules: [] });
    expect((await resolveTemplatesForWindow({ id: 1 })).folder).toBe(path.join(ordner, 'Neu'));
  });

  it('der Vorlagen-Wähler listet danach den neuen Ordner', async () => {
    for (const name of ['Alt', 'Neu']) {
      fs.mkdirSync(path.join(ordner, name));
      fs.writeFileSync(path.join(ordner, name, `${name}.md`), '# Vorlage\n', 'utf8');
    }
    const store = speicher({ templates: { folder: path.join(ordner, 'Alt'), rules: [] } });
    const { resolveTemplatesForWindow } = createAreaConfig({
      getStore: () => store,
      areaOfWindow: () => null,
      resolveTemplatesConfig,
    });
    const handler = {};
    registerTemplatesIpc((kanal, fn) => (handler[kanal] = fn), {
      getStore: () => store,
      senderWindow: () => ({ id: 1 }),
      areaOfWindow: () => null,
      readAreaTemplatesConfig: async () => undefined,
      resolveTemplatesForWindow,
      isMarkdownPath: (p) => p.endsWith('.md'),
    });
    const namen = async () => JSON.stringify((await handler['templates:list']({})).templates);
    expect(await namen()).toContain('Alt');
    store.set('templates', { folder: path.join(ordner, 'Neu'), rules: [] });
    expect(await namen()).toContain('Neu');
    expect(await namen()).not.toContain('Alt');
  });

  it('die Vorschau nennt den Vorlagen-Ordner nicht unter «wirkt erst nach Neustart»', async () => {
    const vorschau = await vorschauFuer([vorlagen()]);
    expect(vorschau.kinds.find((k) => k.id === 'templates').action).toBe('replace');
    expect(vorschau.nurNachNeustart).toEqual([]);
  });

  it('Gegenprobe: eine Einstellung, die nur der Start liest, nennt sie dort weiter', async () => {
    const vorschau = await vorschauFuer([schreibmaschine(), vorlagen()]);
    const einstellungen = vorschau.kinds.find((k) => k.id === 'settings');
    expect(einstellungen.action).not.toBe('skip');
    expect(einstellungen.verworfen).toEqual([]);
    expect(vorschau.nurNachNeustart).toContain('settings');
  });
});
