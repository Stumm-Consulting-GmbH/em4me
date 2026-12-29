// 4T-002528 (Epic 3E-000494): Eine Programmfassung, die einen Eintrag, ein
// Feld oder einen Wert eines Abschnitts der Bereichsdatei nicht kennt, lässt
// ihn beim Schreiben stehen, statt ihn still zu löschen.
//
// Diese Datei prüft den gemeinsamen Baustein an den echten Normalisierungen
// der Abschnitte: Der Roh-Stand trägt Inhalte einer neueren Fassung, die
// Oberfläche bekommt die normalisierte Form, ändert einen bekannten Eintrag
// und gibt das Ergebnis an den Schreiber.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAreaConfig } from '../../src/main/area/area-config.js';
import mddStore from '../../src/main/documents/mdd-store.js';
import { registerAreaFeaturesIpc } from '../../src/main/ipc/area-features.js';
import {
  unbekannteDurchreichen,
  abschnittSetzen,
  inhaltsKennung,
} from '../../src/shared/unbekannte-durchreichen.js';
import { normalizeJournalsConfig } from '../../src/shared/journal-model.js';
import { normalizeBookmarksTree } from '../../src/shared/bookmark-tree.js';
import { normalisiereAnlagenKonfig } from '../../src/main/documents/attachment-path.js';
import { normalizeSidebarVariantList } from '../../src/shared/sidebar-variants.js';
import { normalizeAreaLinks } from '../../src/main/area/area-links.js';
import { normalizeTemplatesConfig } from '../../src/main/documents/templates.js';
import {
  normalizeProfilesConfig,
  normalizeBindings,
} from '../../src/shared/property-profiles-config.js';

const tief = (v) => JSON.parse(JSON.stringify(v));

// Ablauf der Einstellungen: lesen, normalisieren, ändern, zurückschreiben.
function speichern(roh, normalisiere, aendern, optionen) {
  const sicht = tief(normalisiere(tief(roh)));
  const neu = aendern(sicht) ?? sicht;
  return unbekannteDurchreichen(tief(roh), neu, normalisiere, optionen);
}

describe('gemeinsamer Baustein', () => {
  const norm = (v) => ({
    name: typeof v.name === 'string' ? v.name : '',
    liste: (v.liste || []).filter((e) => e && e.art === 'a').map((e) => ({ id: e.id, art: 'a' })),
  });

  it('erhält unbekannte Felder auf Abschnitt und Eintrag', () => {
    const roh = { name: 'x', kuenftig: 1, liste: [{ id: 'a1', art: 'a', extra: true }] };
    const out = speichern(roh, norm, (s) => {
      s.name = 'y';
    });
    expect(out).toEqual({ name: 'y', kuenftig: 1, liste: [{ id: 'a1', art: 'a', extra: true }] });
  });

  it('reiht einen Eintrag unbekannter Art an seiner Stelle wieder ein', () => {
    const roh = {
      liste: [
        { id: 'z0', art: 'z' },
        { id: 'a1', art: 'a' },
        { id: 'z1', art: 'z' },
        { id: 'a2', art: 'a' },
      ],
    };
    const out = speichern(roh, norm, () => undefined);
    expect(out.liste.map((e) => e.id)).toEqual(['z0', 'a1', 'z1', 'a2']);
  });

  it('löscht, was die Oberfläche kannte und weglässt, samt nachfolgenden Verborgenen am Anker vorbei', () => {
    const roh = {
      liste: [
        { id: 'a1', art: 'a' },
        { id: 'z1', art: 'z' },
        { id: 'a2', art: 'a' },
      ],
    };
    const out = speichern(roh, norm, (s) => {
      s.liste = s.liste.filter((e) => e.id !== 'a1');
    });
    // a1 ist gelöscht, der verborgene z1 bleibt (an den Anfang, weil sein
    // Anker fehlt).
    expect(out.liste.map((e) => e.id)).toEqual(['z1', 'a2']);
  });

  it('ein neu angelegter Eintrag und ein geänderter bekannter Wert gelten', () => {
    const roh = { name: 'x', liste: [{ id: 'a1', art: 'a' }] };
    const out = speichern(roh, norm, (s) => {
      s.name = 'neu';
      s.liste.push({ id: 'a9', art: 'a' });
    });
    expect(out.name).toBe('neu');
    expect(out.liste.map((e) => e.id)).toEqual(['a1', 'a9']);
  });

  it('ohne alten Stand bleibt der neue unverändert', () => {
    expect(unbekannteDurchreichen(undefined, { a: 1 }, norm)).toEqual({ a: 1 });
    expect(unbekannteDurchreichen(null, null, norm)).toBe(null);
  });

  it('entfernt die Oberfläche den ganzen Abschnitt, gilt das; eine geleerte Liste behält Verborgenes', () => {
    const roh = { name: 'x', kuenftig: 1, liste: [{ id: 'z1', art: 'z' }] };
    expect(unbekannteDurchreichen(roh, null, norm)).toBe(null);
    const settings = { anderer: 1, abschnitt: tief(roh) };
    expect(abschnittSetzen(settings, 'abschnitt', null, norm)).toBe(null);
    expect(settings).toEqual({ anderer: 1 });
    const geleert = speichern(roh, norm, (s) => {
      s.liste = [];
    });
    expect(geleert.liste).toEqual([{ id: 'z1', art: 'z' }]);
  });

  it('abschnittSetzen entfernt eine leere Liste und legt sonst den zusammengeführten Stand ab', () => {
    const n = (v) => v.filter((e) => e.art === 'a');
    const settings = { liste: [{ id: 'a1', art: 'a' }] };
    expect(abschnittSetzen(settings, 'liste', [], n)).toBe(null);
    expect('liste' in settings).toBe(false);
    settings.liste = [{ id: 'z1', art: 'z' }];
    expect(abschnittSetzen(settings, 'liste', [], n)).toEqual([{ id: 'z1', art: 'z' }]);
    expect(settings.liste).toEqual([{ id: 'z1', art: 'z' }]);
  });

  it('nimmt eine eigene Kennung je Abschnitt an', () => {
    const n = (v) => v.filter((e) => e.ok).map((e) => ({ prefix: e.prefix, ok: true }));
    const roh = [
      { prefix: 'A', ok: true, mehr: 1 },
      { prefix: 'B', ok: false },
    ];
    const out = speichern(roh, n, () => undefined, { kennung: (e) => (e && e.prefix) || '' });
    expect(out).toEqual(roh);
  });
});

describe('Journale', () => {
  const journal = (id, extra = {}) => ({
    id,
    name: id,
    granularity: 'day',
    namePattern: 'YYYY-MM-DD',
    folderPattern: 'Journal',
    ...extra,
  });

  it('ein Journal unbekannter Zeiteinheit und ein künftiges Feld überleben das Ändern eines anderen', () => {
    const roh = {
      shelves: [],
      journals: [
        journal('j1', { kuenftigesFeld: 'x' }),
        journal('j2', { granularity: 'fortnight' }),
        journal('j3'),
      ],
      kuenftigerSchalter: true,
    };
    const out = speichern(roh, normalizeJournalsConfig, (s) => {
      s.journals.find((j) => j.id === 'j3').name = 'Geändert';
    });
    expect(out.journals.map((j) => j.id)).toEqual(['j1', 'j2', 'j3']);
    expect(out.journals[0].kuenftigesFeld).toBe('x');
    expect(out.journals[1]).toEqual(roh.journals[1]);
    expect(out.journals[2].name).toBe('Geändert');
    expect(out.kuenftigerSchalter).toBe(true);
  });

  it('ein unbekannter Übertrags-Modus wird nicht auf «mark» zurückgesetzt', () => {
    const roh = { journals: [journal('j1', { carryOverMode: 'archive' })] };
    const out = speichern(roh, normalizeJournalsConfig, (s) => {
      s.journals[0].name = 'Neu';
    });
    expect(out.journals[0].carryOverMode).toBe('archive');
  });

  it('ein vom Anwender geänderter Übertrags-Modus gilt', () => {
    const roh = { journals: [journal('j1', { carryOverMode: 'archive' })] };
    const out = speichern(roh, normalizeJournalsConfig, (s) => {
      s.journals[0].carryOverMode = 'remove';
    });
    expect(out.journals[0].carryOverMode).toBe('remove');
  });
});

describe('Lesezeichen', () => {
  it('ein Knoten unbekannter Art bleibt samt Unterbaum an seiner Stelle, auch in einem Ordner', () => {
    const roh = [
      { type: 'file', id: 'f1', filePath: 'a.md' },
      {
        type: 'folder',
        id: 'o1',
        name: 'Ordner',
        children: [
          { type: 'query', id: 'q1', query: 'tag:x' },
          { type: 'file', id: 'f2', filePath: 'b.md', farbe: 'rot' },
        ],
      },
      { type: 'separator', id: 's1' },
    ];
    const out = speichern(roh, normalizeBookmarksTree, (s) => {
      s[1].name = 'Umbenannt';
    });
    expect(out.map((k) => k.id)).toEqual(['f1', 'o1', 's1']);
    expect(out[1].name).toBe('Umbenannt');
    expect(out[1].children).toEqual([
      { type: 'query', id: 'q1', query: 'tag:x' },
      { type: 'file', id: 'f2', filePath: 'b.md', farbe: 'rot' },
    ]);
    expect(out[2]).toEqual({ type: 'separator', id: 's1' });
  });

  it('ein gelöschter Ordner nimmt seinen verborgenen Inhalt mit', () => {
    const roh = [
      { type: 'folder', id: 'o1', name: 'O', children: [{ type: 'query', id: 'q1' }] },
      { type: 'file', id: 'f1', filePath: 'a.md' },
    ];
    const out = speichern(roh, normalizeBookmarksTree, (s) => s.filter((k) => k.id !== 'o1'));
    expect(out).toEqual([{ type: 'file', id: 'f1', filePath: 'a.md' }]);
  });
});

describe('Anlagen', () => {
  it('eine unbekannte Ablage-Form bleibt, solange die Oberfläche sie nicht ändert', () => {
    const roh = { form: 'cloud', ordnername: 'Anlagen', ziel: 'x' };
    const out = speichern(roh, normalisiereAnlagenKonfig, (s) => {
      s.ordnername = 'Beilagen';
    });
    expect(out).toEqual({ form: 'cloud', ordnername: 'Beilagen', ziel: 'x' });
  });

  it('eine gewählte Ablage-Form gilt', () => {
    const roh = { form: 'cloud', ordnername: 'Anlagen' };
    const out = speichern(roh, normalisiereAnlagenKonfig, (s) => {
      s.form = 'neben';
    });
    expect(out.form).toBe('neben');
  });
});

// Am echten Schreibweg: Kanal der Einstellungen, gemeinsamer Schreiber, echte
// Bereichsdatei in einem Wegwerf-Ordner.
describe('Schreibweg der Lesezeichen an einer echten Bereichsdatei', () => {
  let ordner = [];
  afterEach(() => {
    for (const d of ordner) fs.rmSync(d, { recursive: true, force: true });
    ordner = [];
  });

  it('ein Knoten unbekannter Art überlebt das Speichern aus den Einstellungen', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-durchreichen-'));
    ordner.push(root);
    const datei = path.join(root, mddStore.MDDA_FILENAME);
    const roh = [
      { type: 'file', id: 'f1', filePath: 'a.md' },
      { type: 'query', id: 'q1', query: 'tag:x' },
    ];
    const container = mddStore.emptySettingsContainer();
    container.settings.bookmarks = roh;
    container.settings.startPage = 'Start.md';
    fs.writeFileSync(datei, mddStore.serializeContainer(container), 'utf8');
    const cfg = createAreaConfig({
      getStore: () => null,
      areaOfWindow: () => null,
      markSelfWriting: vi.fn(),
      mddStore,
      attachmentPath: {},
      resolveTemplatesConfig: () => ({}),
    });
    const kanaele = new Map();
    registerAreaFeaturesIpc((kanal, fn) => kanaele.set(kanal, fn), {
      senderWindow: () => ({}),
      areaOfWindow: () => ({ name: 'Bereich', rootPath: root }),
      broadcast: () => {},
      readAreaJournalsConfig: async () => undefined,
      readAreaCalendarConfig: async () => undefined,
      writeAreaCalendarConfig: async () => ({ ok: true }),
      aendereBereichsEinstellungen: cfg.aendereBereichsEinstellungen,
      readAreaSidebarVariantsConfig: async () => undefined,
      readAreaBookmarksConfig: async () => undefined,
    });
    // Die Oberfläche kennt nur den Datei-Knoten und fügt einen zweiten hinzu.
    const sicht = normalizeBookmarksTree(tief(roh));
    sicht.push({ type: 'file', id: 'f2', filePath: 'b.md' });

    const ergebnis = await kanaele.get('bookmarks:setAreaConfig')({}, sicht);

    expect(ergebnis.ok).toBe(true);
    const settings = JSON.parse(fs.readFileSync(datei, 'utf8')).settings;
    expect(settings.bookmarks.map((k) => k.id)).toEqual(['f1', 'q1', 'f2']);
    expect(settings.bookmarks[1]).toEqual(roh[1]);
    expect(settings.startPage).toBe('Start.md');
  });
});

describe('Schreiber der Bereichs-Verknüpfungen und der Datenbank-Sektion an einer echten Bereichsdatei', () => {
  let ordner = [];
  afterEach(() => {
    for (const d of ordner) fs.rmSync(d, { recursive: true, force: true });
    ordner = [];
  });

  function bereich(settings) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-durchreichen-'));
    ordner.push(root);
    const container = mddStore.emptySettingsContainer();
    Object.assign(container.settings, settings);
    fs.writeFileSync(
      path.join(root, mddStore.MDDA_FILENAME),
      mddStore.serializeContainer(container),
      'utf8',
    );
    const cfg = createAreaConfig({
      getStore: () => null,
      areaOfWindow: () => null,
      markSelfWriting: vi.fn(),
      mddStore,
      attachmentPath: {},
      resolveTemplatesConfig: () => ({}),
    });
    const lesen = () =>
      JSON.parse(fs.readFileSync(path.join(root, mddStore.MDDA_FILENAME), 'utf8')).settings;
    return { root, cfg, lesen };
  }

  it('eine Verknüpfung mit künftigem Feld und eine mit relativem Pfad bleiben, ein Kürzel wird geändert', async () => {
    const ziel = path.join(os.tmpdir(), 'em4me-anderer-bereich');
    const roh = [
      { prefix: 'AB', path: ziel, templates: true, workflows: false, farbe: 'blau' },
      { prefix: 'REL', path: 'relativ/ziel', templates: false, workflows: false },
    ];
    const { root, cfg, lesen } = bereich({ areaLinks: roh });
    const sicht = await cfg.readAreaLinks(root);
    expect(sicht.map((e) => e.prefix)).toEqual(['AB']);
    sicht[0].templates = false;
    expect(await cfg.writeAreaLinks(root, sicht)).toEqual({ ok: true });
    const nachher = lesen().areaLinks;
    expect(nachher).toHaveLength(2);
    expect(nachher[0]).toMatchObject({ prefix: 'AB', templates: false, farbe: 'blau' });
    expect(nachher[1]).toEqual(roh[1]);
  });

  it('die Datenbank-Sektion behält ein künftiges Feld, wenn die Übersicht abgeschaltet wird', async () => {
    const { root, cfg, lesen } = bereich({
      database: { overviewOnOpen: true, lockFolderName: '_Sperren', kuenftig: { a: 1 } },
    });
    expect(await cfg.writeAreaDatabaseConfig(root, { overviewOnOpen: false })).toEqual({
      ok: true,
    });
    expect(lesen().database).toEqual({ lockFolderName: '_Sperren', kuenftig: { a: 1 } });
  });

  it('ohne Unbekanntes entfernt das Abschalten die Datenbank-Sektion wie bisher', async () => {
    const { root, cfg, lesen } = bereich({ database: { overviewOnOpen: true }, startPage: 'S.md' });
    expect(await cfg.writeAreaDatabaseConfig(root, { overviewOnOpen: false })).toEqual({
      ok: true,
    });
    expect(lesen()).toEqual({ startPage: 'S.md' });
  });
});

// Die übrigen sechs Abschnitte am echten Schreibweg: Kanal bzw. Schreiber der
// Einstellungen, gemeinsamer Schreiber, echte Bereichsdatei im Wegwerf-Ordner.
// Je Abschnitt trägt der Roh-Stand einen Eintrag oder ein Feld einer neueren
// Fassung; die Oberfläche bekommt die normalisierte Form, ändert einen
// bekannten Teil und gibt das Ergebnis an den Kanal.
describe('Schreibwege der übrigen sechs Abschnitte an einer echten Bereichsdatei', () => {
  let ordner = [];
  afterEach(() => {
    for (const d of ordner) fs.rmSync(d, { recursive: true, force: true });
    ordner = [];
  });

  function bereich(settings) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-durchreichen-'));
    ordner.push(root);
    const container = mddStore.emptySettingsContainer();
    Object.assign(container.settings, tief(settings));
    container.settings.startPage = 'Start.md';
    fs.writeFileSync(
      path.join(root, mddStore.MDDA_FILENAME),
      mddStore.serializeContainer(container),
      'utf8',
    );
    const cfg = createAreaConfig({
      getStore: () => null,
      areaOfWindow: () => null,
      markSelfWriting: vi.fn(),
      mddStore,
      attachmentPath: {},
      resolveTemplatesConfig: () => ({}),
    });
    const lesen = () =>
      JSON.parse(fs.readFileSync(path.join(root, mddStore.MDDA_FILENAME), 'utf8')).settings;
    // Gemeinsame Abhängigkeiten der Kanal-Module; was der Schreibweg nicht
    // braucht, ist ein wirkungsloser Platzhalter.
    const deps = {
      senderWindow: () => ({}),
      areaOfWindow: () => ({ name: 'Bereich', rootPath: root }),
      broadcast: () => {},
      getStore: () => ({ get: () => undefined, set: () => {} }),
      dialog: {},
      shell: {},
      tForWindow: () => (k) => k,
      aendereBereichsEinstellungen: cfg.aendereBereichsEinstellungen,
    };
    const kanaele = new Map();
    const handle = (kanal, fn) => kanaele.set(kanal, fn);
    const kanal = (name, ...werte) => kanaele.get(name)({}, ...werte);
    return { root, cfg, lesen, deps, handle, kanal };
  }

  it('Journale: ein Journal unbekannter Zeiteinheit und künftige Felder überleben', async () => {
    const roh = {
      journals: [
        {
          id: 'j1',
          name: 'J1',
          granularity: 'day',
          namePattern: 'YYYY-MM-DD',
          folderPattern: 'Journal',
          kuenftigesFeld: 'x',
        },
        { id: 'j2', name: 'J2', granularity: 'fortnight', namePattern: 'YYYY-MM-DD' },
      ],
      kuenftigerSchalter: true,
    };
    const { lesen, deps, handle, kanal } = bereich({ journals: roh });
    registerAreaFeaturesIpc(handle, {
      ...deps,
      readAreaJournalsConfig: async () => undefined,
      readAreaCalendarConfig: async () => undefined,
      writeAreaCalendarConfig: async () => ({ ok: true }),
      readAreaSidebarVariantsConfig: async () => undefined,
      readAreaBookmarksConfig: async () => undefined,
    });
    const sicht = normalizeJournalsConfig(tief(roh));
    sicht.journals.find((j) => j.id === 'j1').name = 'Geändert';

    expect((await kanal('journals:setAreaConfig', sicht)).ok).toBe(true);

    const nachher = lesen();
    expect(nachher.journals.journals.map((j) => j.id)).toEqual(['j1', 'j2']);
    expect(nachher.journals.journals[0]).toMatchObject({ name: 'Geändert', kuenftigesFeld: 'x' });
    expect(nachher.journals.journals[1]).toEqual(roh.journals[1]);
    expect(nachher.journals.kuenftigerSchalter).toBe(true);
    expect(nachher.startPage).toBe('Start.md');
  });

  it('Sidebar-Varianten: eine Variante künftiger Form bleibt an ihrer Stelle', async () => {
    const roh = [
      { id: 'a', name: 'A' },
      { id: 'x', name: '', kuenftigerName: { de: 'X' } },
    ];
    const { lesen, deps, handle, kanal } = bereich({ sidebarLayouts: roh });
    registerAreaFeaturesIpc(handle, {
      ...deps,
      readAreaJournalsConfig: async () => undefined,
      readAreaCalendarConfig: async () => undefined,
      writeAreaCalendarConfig: async () => ({ ok: true }),
      readAreaSidebarVariantsConfig: async () => undefined,
      readAreaBookmarksConfig: async () => undefined,
    });
    const sicht = normalizeSidebarVariantList(tief(roh));
    expect(sicht.map((v) => v.id)).toEqual(['a']);
    sicht[0].name = 'A2';

    // 4T-003268: Der Schreib-Kanal verlangt die Marke des Bereichs aus getConfig.
    const marke = (await kanal('sidebarVariants:getConfig')).areaToken;
    expect((await kanal('sidebarVariants:setAreaConfig', sicht, marke)).ok).toBe(true);

    const nachher = lesen();
    expect(nachher.sidebarLayouts.map((v) => v.id)).toEqual(['a', 'x']);
    expect(nachher.sidebarLayouts[0].name).toBe('A2');
    expect(nachher.sidebarLayouts[1]).toEqual(roh[1]);
    expect(nachher.startPage).toBe('Start.md');
  });

  it('Anlagen: eine unbekannte Ablage-Form und ein künftiges Feld bleiben', async () => {
    const { registerAttachmentsIpc } = await import('../../src/main/ipc/attachments.js');
    const roh = { form: 'cloud', ordnername: 'Anlagen', ziel: 'x' };
    const { lesen, deps, handle, kanal } = bereich({ attachments: roh });
    registerAttachmentsIpc(handle, {
      ...deps,
      readAreaAttachmentsConfig: async () => undefined,
      resolveAttachmentsConfig: async () => ({}),
      bereinigterQuellName: (n) => n,
      checkTarget: () => ({ ok: true }),
    });
    const sicht = normalisiereAnlagenKonfig(tief(roh));
    sicht.ordnername = 'Beilagen';

    expect((await kanal('attachments:setAreaConfig', sicht)).ok).toBe(true);

    const nachher = lesen();
    expect(nachher.attachments).toEqual({ form: 'cloud', ordnername: 'Beilagen', ziel: 'x' });
    expect(nachher.startPage).toBe('Start.md');
  });

  it('Profile: eine Bindung künftiger Form und ein künftiges Feld bleiben', async () => {
    const { registerProfilesIpc } = await import('../../src/main/ipc/profiles.js');
    const roh = {
      folder: 'Profile',
      bindings: [
        { profile: 'a', tags: ['x'], folders: [], gewicht: 2 },
        { profile: 'x', bedingung: 'status = offen' },
      ],
      kuenftig: true,
    };
    const { lesen, deps, handle, kanal } = bereich({ propertyProfiles: roh });
    registerProfilesIpc(handle, {
      ...deps,
      readAreaProfilesConfig: async () => undefined,
      backlinks: {},
      resolveQueryTemplatesFolder: async () => null,
    });
    const sicht = normalizeProfilesConfig(tief(roh));
    sicht.defaultProfile = 'a';

    expect((await kanal('profiles:setAreaConfig', sicht)).ok).toBe(true);

    const nachher = lesen().propertyProfiles;
    expect(nachher.defaultProfile).toBe('a');
    expect(nachher.kuenftig).toBe(true);
    expect(nachher.bindings).toEqual(roh.bindings);
  });

  it('Vorlagen: eine Regel künftiger Form und ein künftiges Feld bleiben', async () => {
    const { registerTemplatesIpc } = await import('../../src/main/ipc/templates.js');
    const roh = {
      folder: 'Vorlagen',
      rules: [
        { folder: 'a', template: 'A.md', prioritaet: 2 },
        { muster: '*.plan.md', template: 'X.md' },
      ],
      kuenftig: 1,
    };
    const { lesen, deps, handle, kanal } = bereich({ templates: roh });
    registerTemplatesIpc(handle, {
      ...deps,
      isMarkdownPath: () => true,
      MAX_EMBED_BYTES: 1024,
      readAreaTemplatesConfig: async () => undefined,
      resolveTemplatesForWindow: async () => ({ sources: [] }),
    });
    const sicht = normalizeTemplatesConfig(tief(roh));
    sicht.folder = 'Vorlagen2';

    expect((await kanal('templates:setAreaConfig', sicht)).ok).toBe(true);

    const nachher = lesen().templates;
    expect(nachher.folder).toBe('Vorlagen2');
    expect(nachher.kuenftig).toBe(1);
    expect(nachher.rules).toEqual(roh.rules);
  });

  it('Workflows: ein künftiges Feld bleibt, wenn der Ordner geändert wird', async () => {
    const { createWorkflowFolderService } =
      await import('../../src/main/workflows/workflow-folder-service.js');
    const { root, cfg, lesen } = bereich({ workflows: { folder: 'alt', kuenftig: 1 } });
    const dienst = createWorkflowFolderService({
      getStore: () => null,
      areaOfWindow: () => null,
      windows: new Map(),
      mddStore,
      aendereBereichsEinstellungen: cfg.aendereBereichsEinstellungen,
      linkedWorkflowSources: {},
    });

    expect(await dienst.writeAreaWorkflowsConfig(root, { folder: 'neu' })).toEqual({ ok: true });

    const nachher = lesen();
    expect(nachher.workflows).toEqual({ folder: 'neu', kuenftig: 1 });
    expect(nachher.startPage).toBe('Start.md');
    dienst.dispose();
  });
});

// Auflage 1 der Antwort 6 der Steuerung (2026-12-16): Anlegen, Umbenennen,
// Umsortieren und Löschen eines anderen Eintrags lassen den unbekannten
// stehen, an seinem Platz hinter seinem Vorgänger.
describe('Listen-Abschnitte: jede Änderung eines anderen Eintrags lässt den unbekannten an seinem Platz', () => {
  const ziel = (n) => `${os.tmpdir()}${path.sep}bereich-${n}`;
  const faelle = [
    {
      name: 'Journale',
      normalisiere: normalizeJournalsConfig,
      liste: (s) => s.journals,
      setze: (s, l) => ({ ...s, journals: l }),
      roh: {
        journals: [
          { id: 'a', name: 'A', granularity: 'day', namePattern: 'D' },
          { id: 'x', name: 'X', granularity: 'fortnight', namePattern: 'D' },
          { id: 'b', name: 'B', granularity: 'week', namePattern: 'W' },
        ],
      },
      neuerEintrag: { id: 'c', name: 'C', granularity: 'month', namePattern: 'M' },
      kennung: (e) => e.id,
      umbenennen: (e) => ({ ...e, name: 'A2' }),
    },
    {
      name: 'Lesezeichen',
      normalisiere: normalizeBookmarksTree,
      liste: (s) => s,
      setze: (s, l) => l,
      roh: [
        { type: 'file', id: 'a', filePath: 'a.md' },
        { type: 'query', id: 'x', query: 'tag:x' },
        { type: 'file', id: 'b', filePath: 'b.md' },
      ],
      neuerEintrag: { type: 'file', id: 'c', filePath: 'c.md' },
      kennung: (e) => e.id,
      umbenennen: (e) => ({ ...e, displayName: 'A2' }),
    },
    {
      name: 'Sidebar-Varianten',
      normalisiere: normalizeSidebarVariantList,
      liste: (s) => s,
      setze: (s, l) => l,
      roh: [
        { id: 'a', name: 'A' },
        { id: 'x', name: '', kuenftigerName: { de: 'X' } },
        { id: 'b', name: 'B' },
      ],
      neuerEintrag: { id: 'c', name: 'C', layout: { left: [], right: [] }, visibility: {} },
      kennung: (e) => e.id,
      umbenennen: (e) => ({ ...e, name: 'A2' }),
    },
    {
      name: 'Bereichs-Verknüpfungen',
      normalisiere: (v) => normalizeAreaLinks(v),
      optionen: { kennung: (e) => (e && typeof e.prefix === 'string' ? e.prefix.trim() : '') },
      liste: (s) => s,
      setze: (s, l) => l,
      roh: [
        { prefix: 'A', path: ziel('a'), templates: false, workflows: false },
        { prefix: 'X', path: 'relativ/x', templates: false, workflows: false },
        { prefix: 'B', path: ziel('b'), templates: false, workflows: false },
      ],
      neuerEintrag: { prefix: 'C', path: ziel('c'), templates: false, workflows: false },
      kennung: (e) => e.prefix,
      umbenennen: (e) => ({ ...e, templates: true }),
    },
  ];

  function lauf(fall, aendern) {
    const out = speichern(
      fall.roh,
      fall.normalisiere,
      (s) => fall.setze(s, aendern(fall.liste(s))),
      fall.optionen,
    );
    return fall.liste(out);
  }

  for (const fall of faelle) {
    describe(fall.name, () => {
      const unbekannt = () => (Array.isArray(fall.roh) ? fall.roh : fall.roh.journals)[1];

      it('Anlegen', () => {
        const l = lauf(fall, (liste) => [...liste, tief(fall.neuerEintrag)]);
        expect(l.map(fall.kennung).map((k) => k.toLowerCase())).toEqual(['a', 'x', 'b', 'c']);
        expect(l[1]).toEqual(unbekannt());
      });

      it('Umbenennen', () => {
        const l = lauf(fall, (liste) => liste.map((e, i) => (i === 0 ? fall.umbenennen(e) : e)));
        expect(l).toHaveLength(3);
        expect(l[1]).toEqual(unbekannt());
      });

      it('Umsortieren', () => {
        const l = lauf(fall, (liste) => [...liste].reverse());
        // Der unbekannte folgt seinem Vorgänger a, der jetzt am Ende steht.
        expect(l.map(fall.kennung).map((k) => k.toLowerCase())).toEqual(['b', 'a', 'x']);
        expect(l[2]).toEqual(unbekannt());
      });

      it('Löschen eines anderen', () => {
        const l = lauf(fall, (liste) => liste.filter((e) => fall.kennung(e).toLowerCase() !== 'b'));
        expect(l.map(fall.kennung).map((k) => k.toLowerCase())).toEqual(['a', 'x']);
        expect(l[1]).toEqual(unbekannt());
      });
    });
  }
});

// Listen ohne eigene Kennung: Vorlagen-Regeln und Profil-Bindungen werden
// über ihren Inhalt zugeordnet, gleiche Einträge über ihre Zählung. Die
// Kennungen sind dieselben wie in src/main/ipc/templates.js und profiles.js.
describe('Listen ohne Kennung: Vorlagen-Regeln und Profil-Bindungen', () => {
  const regelKennung = inhaltsKennung((regel) => {
    const form = normalizeTemplatesConfig({ rules: [regel] });
    return form ? form.rules[0] : null;
  });
  const bindungsKennung = inhaltsKennung((bindung) => normalizeBindings([bindung])[0]);

  const faelle = [
    {
      name: 'Vorlagen-Regeln',
      normalisiere: normalizeTemplatesConfig,
      optionen: { kennung: regelKennung },
      feld: 'rules',
      roh: {
        folder: 'Vorlagen',
        rules: [
          { folder: 'a', template: 'A.md', prioritaet: 2 },
          { muster: '*.plan.md', template: 'X.md' },
          { folder: 'b', template: 'B.md' },
        ],
      },
      name1: (e) => e.folder,
      neuerEintrag: { folder: 'c', template: 'C.md' },
      aendern: (e) => ({ ...e, template: 'A2.md' }),
    },
    {
      name: 'Profil-Bindungen',
      normalisiere: normalizeProfilesConfig,
      optionen: { kennung: bindungsKennung },
      feld: 'bindings',
      roh: {
        folder: 'Profile',
        bindings: [
          { profile: 'a', tags: ['x'], folders: [], gewicht: 2 },
          { profile: 'x', bedingung: 'status = offen' },
          { profile: 'b', tags: [], folders: ['f'] },
        ],
      },
      name1: (e) => e.profile,
      neuerEintrag: { profile: 'c', tags: ['c'], folders: [] },
      aendern: (e) => ({ ...e, tags: ['y'] }),
    },
  ];

  for (const fall of faelle) {
    describe(fall.name, () => {
      const lauf = (aendern) =>
        speichern(
          fall.roh,
          fall.normalisiere,
          (s) => ({ ...s, [fall.feld]: aendern(s[fall.feld]) }),
          fall.optionen,
        )[fall.feld];
      const unbekannt = fall.roh[fall.feld][1];

      it('ohne Änderung bleibt die Liste wie abgelegt', () => {
        expect(lauf((l) => l)).toEqual(fall.roh[fall.feld]);
      });

      it('Anlegen', () => {
        const l = lauf((liste) => [...liste, tief(fall.neuerEintrag)]);
        expect(l.map(fall.name1)).toEqual(
          ['a', 'x', 'b', 'c'].map((k) => (k === 'x' ? fall.name1(unbekannt) : k)),
        );
        expect(l[1]).toEqual(unbekannt);
      });

      it('Ändern eines anderen Eintrags', () => {
        const l = lauf((liste) => liste.map((e, i) => (i === 1 ? fall.aendern(e) : e)));
        expect(l).toHaveLength(3);
        expect(l[1]).toEqual(unbekannt);
        // Der unveränderte erste Eintrag behält sein unbekanntes Feld.
        expect(l[0]).toEqual(fall.roh[fall.feld][0]);
      });

      it('Umsortieren', () => {
        const l = lauf((liste) => [...liste].reverse());
        expect(l.map(fall.name1)).toEqual(['b', 'a', fall.name1(unbekannt)]);
        expect(l[2]).toEqual(unbekannt);
      });

      it('Löschen eines anderen', () => {
        const l = lauf((liste) => liste.filter((e) => fall.name1(e) !== 'b'));
        expect(l.map(fall.name1)).toEqual(['a', fall.name1(unbekannt)]);
      });
    });
  }

  it('gleiche Regeln vermehren sich nicht und lassen sich einzeln löschen', () => {
    const regel = { folder: 'a', template: 'A.md' };
    const roh = { rules: [regel, { muster: 'neu', template: 'N.md' }, regel] };
    const opt = { kennung: regelKennung };
    const einmal = speichern(roh, normalizeTemplatesConfig, (s) => s, opt);
    expect(einmal.rules).toEqual(roh.rules);
    const zweimal = speichern(einmal, normalizeTemplatesConfig, (s) => s, opt);
    expect(zweimal.rules).toEqual(roh.rules);
    const geloescht = speichern(
      roh,
      normalizeTemplatesConfig,
      (s) => ({ ...s, rules: s.rules.slice(0, 1) }),
      opt,
    );
    expect(geloescht.rules).toEqual([regel, roh.rules[1]]);
  });
});
