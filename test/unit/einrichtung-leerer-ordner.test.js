// Befund aus 4T-002425: Eine festgelegte und danach geleerte Ordner-Angabe gilt
// in der Einrichtungs-Datei nicht als vorhanden.
//
// Gemessen wird am echten Kanal der Ausgabe und des Einlesens mit einem
// nachgestellten Einstellungs-Speicher. Die geleerten Werte sind die, die die
// eigenen Kanäle schreiben (`workflow:setFolder`, `templates:setGlobalConfig`).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerExchangeIpc, BEIM_EINLESEN } from '../../src/main/ipc/exchange.js';
import { DATA_KINDS } from '../../src/shared/exchange-data-kinds.js';

function speicher(inhalt) {
  return {
    inhalt,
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
  ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-leerer-ordner-'));
});
afterEach(() => {
  fs.rmSync(ordner, { recursive: true, force: true });
});

// Ein Rechner: sein Speicher und die Kanäle des Austauschs.
function rechner(inhalt, checkTarget = async () => null) {
  const store = speicher(inhalt);
  const kanal = {};
  registerExchangeIpc((name, fn) => (kanal[name] = fn), {
    dialog: {},
    getStore: () => store,
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    readAreaCalendarConfig: async () => undefined,
    writeAreaCalendarConfig: async () => ({ ok: true }),
    broadcast: () => {},
    tForWindow: (_win, key) => key,
    fullVersion: () => '0.0.0',
    app: { getName: () => 'EM4me' },
    checkTarget,
  });
  const liste = async () => (await kanal['exchange:list']({})).kinds;
  return {
    store,
    liste,
    zeile: async (id) => (await liste()).find((k) => k.id === id) || null,
    async ausgabe() {
      const gebaut = await kanal['exchange:build'](
        {},
        (await liste()).map((k) => k.id),
      );
      expect(gebaut.ok).toBe(true);
      return gebaut.text;
    },
    async einlesen(text) {
      const datei = path.join(ordner, 'einrichtung.md');
      fs.writeFileSync(datei, text, 'utf8');
      const vorschau = await kanal['exchange:plan']({}, datei);
      expect(vorschau.ok).toBe(true);
      const bericht = await kanal['exchange:apply']({});
      expect(bericht.ok).toBe(true);
      const je = (plan) => Object.fromEntries(plan.kinds.map((k) => [k.id, k]));
      return { vorschau: je(vorschau), bericht: je(bericht) };
    },
  };
}

const GELEERT = {
  workflows: { workflows: { folder: '' } },
  templates: { templates: { folder: '', rules: [] } },
};

describe('Einrichtungs-Datei: geleerte Ordner-Angabe (Befund aus 4T-002425)', () => {
  for (const [id, inhalt] of Object.entries(GELEERT)) {
    it(`${id}: die Auswahl der Ausgabe bietet sie nicht an`, async () => {
      expect(await rechner(structuredClone(inhalt)).zeile(id)).toBeNull();
    });

    it(`${id}: das Einlesen leert den Ordner des anderen Rechners nicht`, async () => {
      const quelle = rechner({ ...structuredClone(inhalt), typewriterScroll: true });
      const eigener = path.join(ordner, 'Eigener');
      const ziel = rechner({ [id]: { folder: eigener, rules: [] } });
      await ziel.einlesen(await quelle.ausgabe());
      // Gegenprobe im selben Lauf: Das Einlesen hat gewirkt.
      expect(ziel.store.get('typewriterScroll')).toBe(true);
      expect(ziel.store.get(`${id}.folder`)).toBe(eigener);
    });

    it(`${id}: ein gesetzter Ordner reist mit (Gegenprobe)`, async () => {
      const gesetzt = path.join(ordner, 'Gesetzt');
      const quelle = rechner({ [id]: { folder: gesetzt, rules: [] } });
      const ziel = rechner({});
      await ziel.einlesen(await quelle.ausgabe());
      expect(ziel.store.get(`${id}.folder`)).toBe(gesetzt);
    });

    it(`${id}: nie festgelegt, nicht angeboten (Gegenprobe)`, async () => {
      expect(await rechner({}).zeile(id)).toBeNull();
    });
  }

  it('abgewählte Schalter und leere Werte anderer Datenarten bleiben vorhanden (Gegenprobe)', async () => {
    expect(await rechner({ typewriterScroll: false }).zeile('settings')).not.toBeNull();
  });
});

// Die Datei einer früheren Fassung: Dort reiste die geleerte Angabe mit. Sie
// entsteht aus einer echten Ausgabe, in der der gesetzte Ordner ersetzt wird.
async function alteDatei(id, angabe, rules = []) {
  const gesetzt = path.join(ordner, 'Alt');
  const text = await rechner({ [id]: { folder: gesetzt, rules } }).ausgabe();
  const teile = text.split(JSON.stringify(gesetzt));
  expect(teile.length).toBe(2);
  return teile.join(JSON.stringify(angabe));
}

const REGEL = (folder) => ({ folder, template: 'Vorlage.md' });

describe('Einrichtungs-Datei ohne Ordner: das Ziel behält seinen (4T-003240)', () => {
  for (const [wie, quelle] of [
    ['leer', { folder: '', rules: [REGEL('Neu')] }],
    ['ohne Angabe', { rules: [REGEL('Neu')] }],
  ]) {
    it(`Vorlagen-Regeln gefüllt, Ordner ${wie}: Regeln ersetzt, Ordner bleibt`, async () => {
      const von = rechner({ templates: quelle });
      expect((await von.zeile('templates')).count).toBe(1);
      const eigener = path.join(ordner, 'Eigener');
      const ziel = rechner({ templates: { folder: eigener, rules: [REGEL('Alt')] } });
      const { vorschau, bericht } = await ziel.einlesen(await von.ausgabe());
      expect(ziel.store.get('templates')).toEqual({ folder: eigener, rules: [REGEL('Neu')] });
      for (const zeile of [vorschau.templates, bericht.templates]) {
        expect(zeile).toMatchObject({ action: 'replace', ordnerBleibt: true });
      }
    });
  }

  for (const angabe of ['', '   ', null, 5]) {
    const als = JSON.stringify(angabe);
    it(`frühere Datei mit Workflow-Ordner ${als}: nichts geschrieben, so benannt`, async () => {
      const eigener = path.join(ordner, 'Eigener');
      const text = await alteDatei('workflows', angabe);
      const ziel = rechner({ workflows: { folder: eigener } });
      const { vorschau } = await ziel.einlesen(text);
      expect(ziel.store.get('workflows.folder')).toBe(eigener);
      expect(vorschau.workflows).toMatchObject({ action: 'skip', grund: 'empty-folder' });
      const leer = rechner({});
      await leer.einlesen(text);
      expect(leer.store.get('workflows.folder')).toBeUndefined();
    });

    it(`frühere Datei mit Vorlagen-Ordner ${als}: Ordner bleibt, Regeln ersetzt`, async () => {
      const eigener = path.join(ordner, 'Eigener');
      const ziel = rechner({ templates: { folder: eigener, rules: [] } });
      await ziel.einlesen(await alteDatei('templates', angabe, [REGEL('Neu')]));
      expect(ziel.store.get('templates')).toEqual({ folder: eigener, rules: [REGEL('Neu')] });
    });
  }

  it('nur Leerzeichen oder kein Text als Workflow-Ordner: nicht angeboten', async () => {
    expect(await rechner({ workflows: { folder: '  ' } }).zeile('workflows')).toBeNull();
    expect(await rechner({ workflows: { folder: 5 } }).zeile('workflows')).toBeNull();
  });

  it('der eigene Ordner des Ziels wird dabei nicht neu geprüft, die Regeln kommen an', async () => {
    const abweisend = async () => ({ ok: false, error: 'guard:protectedFolder' });
    const text = await rechner({ templates: { folder: '', rules: [REGEL('Neu')] } }).ausgabe();
    const eigener = path.join(ordner, 'Eigener');
    const ziel = rechner({ templates: { folder: eigener, rules: [] } }, abweisend);
    await ziel.einlesen(text);
    expect(ziel.store.get('templates')).toEqual({ folder: eigener, rules: [REGEL('Neu')] });
  });

  it('ein gesetzter Ordner ersetzt den eigenen weiterhin (Gegenprobe)', async () => {
    for (const id of ['templates', 'workflows']) {
      const neu = path.join(ordner, 'Neu');
      const ziel = rechner({ [id]: { folder: path.join(ordner, 'Eigener'), rules: [] } });
      const text = await rechner({ [id]: { folder: neu, rules: [] } }).ausgabe();
      const { vorschau } = await ziel.einlesen(text);
      expect(ziel.store.get(`${id}.folder`)).toBe(neu);
      expect(vorschau[id]).toMatchObject({ action: 'replace', ordnerBleibt: false });
    }
  });

  // Das Kennzeichen hat eine Quelle: Die Ordner-Prüfung des Einlesens leitet
  // ihre Schlüssel daraus ab, und Ausgabe wie Zusammenführung rechnen mit einer
  // Stelle unmittelbar im Wert.
  it('die Ordner-Stellen der Datenarten sind gültig und vollständig', () => {
    // Behält das Ziel seinen Ordner, übergeht die Ordner-Prüfung des Einlesens die
    // ganze Datenart; bei einer zweiten Stelle bliebe deren Ordner ungeprüft.
    for (const kind of DATA_KINDS) expect((kind.ordner || []).length).toBeLessThanOrEqual(1);
    const stellen = DATA_KINDS.flatMap((kind) =>
      (kind.ordner || []).map((o) => ({ ...o, paths: kind.paths })),
    );
    for (const { path: pfad, at, paths } of stellen) {
      expect(paths).toContain(pfad);
      expect(at.length).toBeLessThanOrEqual(1);
    }
    const ausPruefung = Object.keys(BEIM_EINLESEN).filter((k) => BEIM_EINLESEN[k] === 'ordner');
    expect(ausPruefung.sort()).toEqual(['templates.folder', 'workflows.folder']);
  });
});
