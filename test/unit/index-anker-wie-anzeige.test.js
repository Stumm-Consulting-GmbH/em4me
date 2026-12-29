// 4T-003267 (Epic 3E-000500, Stories 4S-000204 und 4S-000124): Der
// Bereichs-Index bildet die Sprungziele der Überschriften nach derselben Regel
// wie die Anzeige.
//
// **Der Vergleich trägt, nicht der Erwartungswert allein.** Jeder Fall liest
// die Anker einmal aus dem Einlesen des Index (`parseContent`) und einmal aus
// dem HTML von `renderMarkdown`; beide müssen gleich sein. Der genannte Wert
// steht daneben, damit ein Fall nicht grün bleibt, wenn sich beide Seiten
// gemeinsam ändern.
//
// Die Anker-Sprünge der Anzeige selbst prüft
// `renderer/anker-ausgezeichnete-ueberschriften.test.js`, die Vorschlagsliste
// im Editor `renderer/autocomplete-anker.test.js`.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';
import { BESTAND_ZEITLIMIT } from '../zeitlimits.js';

// Der erste Zugriff auf den Zerleger lädt den Bestand erst im Rumpf eines Falls.
vi.setConfig({ testTimeout: BESTAND_ZEITLIMIT });

// Über `require` wie im Programm: Ein `import` erzeugte unter vitest ein zweites
// Exemplar der Module, und der Stand der Erweiterungen träfe das Einlesen nicht.
const require_ = createRequire(import.meta.url);
const { parseContent } = require_('../../src/main/index/parse.js');
const { regelSchluessel, setzeKommentarRegel } = require_(
  '../../src/main/index/index-kommentare.js',
);
const { renderMarkdown } = require_('../../src/shared/markdown/markdown.js');
const { githubLikeSlug } = require_('../../src/shared/markdown/slug.js');
const { indexes } = require_('../../src/main/index/store.js');
const { setzeDatensatzErfassung } = require_('../../src/main/index/index-schalter.js');
const { loadAreaCache } = require_('../../src/main/index/cache.js');
const { MDDA_CACHE_FILENAME, MDDA_CACHE_SCHEMA_VERSION } = require_(
  '../../src/main/documents/mdd-store.js',
);
const { createSettingsVerteilung } = require_('../../src/main/ipc/settings-verteilung.js');
const backlinks = require_('../../src/main/backlinks.js');

const BESITZER = 'test-index-anker:0';

const ankerIndex = (...zeilen) => parseContent('C:/bereich/Ziel.md', zeilen.join('\n')).headings;
const ankerAnzeige = (...zeilen) =>
  [...renderMarkdown(zeilen.join('\n')).matchAll(/<h[1-6][^>]*\sid="([^"]*)"/g)].map((m) => m[1]);

// Beide Seiten gegen denselben Erwartungswert.
function erwarteGleich(zeilen, anker) {
  expect(ankerAnzeige(...zeilen)).toEqual(anker);
  expect(ankerIndex(...zeilen)).toEqual(anker);
}

// --- Wegwerf-Bereiche -------------------------------------------------------

const offeneWurzeln = new Set();
let ordner = [];

function bereich(dateien) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-index-anker-'));
  ordner.push(wurzel);
  for (const [name, inhalt] of Object.entries(dateien)) {
    fs.writeFileSync(path.join(wurzel, name), inhalt, 'utf8');
  }
  return wurzel;
}

async function warteAufIndex(datei, wurzel) {
  offeneWurzeln.add(wurzel);
  let r = backlinks.backlinksFor(datei, BESITZER, wurzel);
  for (let i = 0; i < 500 && r.status === 'indexing'; i++) {
    await new Promise((fertig) => setTimeout(fertig, 10));
    r = backlinks.backlinksFor(datei, BESITZER, wurzel);
  }
  expect(r.status).toBe('ready');
}

afterEach(async () => {
  setzeKommentarRegel([]);
  setzeDatensatzErfassung(true);
  const gemerkt = merkeZwischenspeicher(offeneWurzeln);
  vi.useFakeTimers();
  for (const wurzel of offeneWurzeln) backlinks.releaseRoot(wurzel, BESITZER);
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  await warteAufZwischenspeicher(gemerkt);
  offeneWurzeln.clear();
  for (const dir of ordner) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  ordner = [];
});

// --- Die gemeldeten Fälle ---------------------------------------------------

describe('Eigene Kennung und Auszeichnung mit Unterstrichen (AK1, AK2)', () => {
  it('Fall 1: eine eigene Kennung gewinnt', () => {
    erwarteGleich(['## Titel {#eigen}'], ['eigen']);
  });

  it('Fall 1 im Bereich: der Verweis ist nicht gebrochen und wird vorgeschlagen', async () => {
    const wurzel = bereich({
      'Ziel.md': '## Titel {#eigen}\n\n## Ein _betonter_ Titel\n',
      'Quelle.md': '[[Ziel#eigen]] und [[Ziel#ein-betonter-titel]]\n',
    });
    const quelle = path.join(wurzel, 'Quelle.md');
    await warteAufIndex(quelle, wurzel);
    const ziele = ['Ziel#eigen', 'Ziel#ein-betonter-titel'];
    const urteil = backlinks.existingWikiTargets(quelle, ziele, wurzel);
    const liste = backlinks.anchorAutocompleteSuggestions(quelle, 'Ziel', 'heading', wurzel);
    expect({ gebrochen: urteil.brokenAnchor, vorschlaege: liste.suggestions }).toEqual({
      gebrochen: [],
      vorschlaege: ['eigen', 'ein-betonter-titel'],
    });
  });

  it('ein Verweis mit den Zeichen der Auszeichnung springt nicht und gilt als gebrochen', async () => {
    const wurzel = bereich({
      'Ziel.md': '## Ein _schräger_ Titel\n',
      'Quelle.md': '[[Ziel#Ein _schräger_ Titel]]\n',
    });
    const quelle = path.join(wurzel, 'Quelle.md');
    await warteAufIndex(quelle, wurzel);
    const ziele = ['Ziel#Ein _schräger_ Titel', 'Ziel#Ein schräger Titel'];
    const urteil = backlinks.existingWikiTargets(quelle, ziele, wurzel);
    expect(urteil.brokenAnchor).toEqual([ziele[0]]);
    expect(urteil.existing).toEqual([ziele[1]]);
  });

  it('Fall 2: Unterstriche der Auszeichnung zählen nicht zum Anker', () => {
    erwarteGleich(
      ['## Ein _betonter_ Titel', '', '## Ein __starker__ Titel'],
      ['ein-betonter-titel', 'ein-starker-titel'],
    );
  });
});

// --- Weitere Formen einer Überschrift ---------------------------------------

describe('Index-Anker gleich Anker der Anzeige', () => {
  it('Fall 3: ein Unterstrich im Wort bleibt', () => {
    erwarteGleich(['## snake_case Wort'], ['snake_case-wort']);
  });

  it('Fall 4: gleichnamige Überschriften nehmen die nächste freie Nummer', () => {
    erwarteGleich(
      ['## Gleich', '', '### Gleich', '', '## Gleich 1'],
      ['gleich', 'gleich-1', 'gleich-1-1'],
    );
    erwarteGleich(
      ['## Gleich', '', '## Gleich 1', '', '## Gleich'],
      ['gleich', 'gleich-1', 'gleich-2'],
    );
  });

  it('Fall 6: ein Code-Stück zählt samt Inhalt', () => {
    erwarteGleich(['## Befehl `a_b` ausführen'], ['befehl-a_b-ausfuhren']);
  });

  it('Fall 7: Verweise zählen mit ihrer Beschriftung', () => {
    erwarteGleich(
      ['## Zum [Ziel](url.md)', '', '## Zu [[Start]]', '', '## Zur [[Start|Seite]]'],
      ['zum-ziel', 'zu-start', 'zur-seite'],
    );
  });

  it('Fall 7: ein Verweis über eine Definition am Ende des Dokuments', () => {
    erwarteGleich(
      ['## Zum [Ziel][z]', '', 'Text', '', '[z]: https://example.org "Titel"'],
      ['zum-ziel'],
    );
  });

  it('Fall 7: eine Fußnote zählt nicht', () => {
    erwarteGleich(['## Titel[^1]', '', 'Text', '', '[^1]: Anmerkung'], ['titel']);
  });

  it('Fall 8: ein Bild zählt nicht', () => {
    // Das Leerzeichen hinter dem Bild bleibt als Bindestrich stehen.
    erwarteGleich(['## ![Logo](x.png) Titel'], ['-titel']);
  });

  it('Fall 9: Überschriften mit Unterstreichung', () => {
    erwarteGleich(
      ['Ein _betonter_ Titel', '===', '', 'Zweiter {#zwei}', '---', '', 'Text'],
      ['ein-betonter-titel', 'zwei'],
    );
  });

  it('Fall 10: Code-Block, Kopf-Block und privater Kommentar zählen nicht', () => {
    erwarteGleich(
      [
        '---',
        'notiz: |',
        '  # Titel',
        '---',
        '',
        '```',
        '# Titel',
        '```',
        '',
        '%%',
        '# Titel',
        '%%',
        '',
        '# Titel',
        '',
        '# Titel %%geheim%%',
      ],
      ['titel', 'titel-1'],
    );
  });

  it('Fall 14: schlichte Überschriften behalten ihre Anker (AK3)', () => {
    const texte = [
      'Einleitung',
      'Lösungsansatz und Maß',
      'Kapitel 2: Vorgehen (Entwurf)',
      'Was ist neu?',
      'A/B-Vergleich',
      'Stand 2026-12-20',
      '1. Schritt',
      'Einleitung',
      'Preis & Menge',
      'Einleitung',
    ];
    const gezaehlt = new Map();
    const alteRegel = texte.map((text) => {
      const slug = githubLikeSlug(text);
      const n = gezaehlt.get(slug) || 0;
      gezaehlt.set(slug, n + 1);
      return n === 0 ? slug : `${slug}-${n}`;
    });
    expect(alteRegel).toContain('einleitung-2');
    erwarteGleich(
      texte.flatMap((text) => [`## ${text}`, '']),
      alteRegel,
    );
  });
});

// --- Rückfall und Grenzen ---------------------------------------------------

describe('Rückfall auf die bisherige Regel', () => {
  it('Fall 5: zwei gleiche eigene Kennungen lassen das Einlesen nicht scheitern', () => {
    const zeilen = ['## Eins {#doppelt}', '', '## Zwei {#doppelt}'];
    expect(ankerIndex(...zeilen)).toEqual(['eins-doppelt', 'zwei-doppelt']);
  });

  it('sieht der Zerleger weniger Überschriften, gilt für alle die bisherige Regel', () => {
    // Nach der Raute steht ein geschütztes Leerzeichen; die Anzeige sieht darin
    // keine Überschrift, die Zeilen-Erkennung des Index schon.
    const zeilen = ['#\u00a0Keine', '', '## Titel {#eigen}'];
    expect(ankerAnzeige(...zeilen)).toEqual(['eigen']);
    expect(ankerIndex(...zeilen)).toEqual(['keine', 'titel-eigen']);
  });

  it('Fall 9, Grenze: von einem mehrzeiligen Absatz zählt nur die letzte Zeile', () => {
    const zeilen = ['Erste Zeile', 'Letzte Zeile', '==='];
    expect(ankerAnzeige(...zeilen)).toEqual(['erste-zeileletzte-zeile']);
    expect(ankerIndex(...zeilen)).toEqual(['letzte-zeile']);
  });
});

describe('Laden des Zerlegers', () => {
  it('Fall 11: ein Dokument ohne Überschrift lädt ihn nicht', () => {
    // Frische Exemplare der Module, danach der alte Bestand.
    const gemerkt = { ...require_.cache };
    const zerleger = require_.resolve('../../src/shared/markdown/markdown.js');
    for (const k of Object.keys(require_.cache)) {
      if (/[\\/]src[\\/](main|shared)[\\/]/.test(k)) delete require_.cache[k];
    }
    try {
      const frisch = require_('../../src/main/index/parse.js');
      expect(frisch.parseContent('C:/b/Leer.md', 'Nur Text\n').headings).toEqual([]);
      expect(require_.cache[zerleger]).toBeUndefined();
      expect(frisch.parseContent('C:/b/Voll.md', '# Titel\n').headings).toEqual(['titel']);
      expect(require_.cache[zerleger]).toBeDefined();
    } finally {
      for (const k of Object.keys(require_.cache)) delete require_.cache[k];
      Object.assign(require_.cache, gemerkt);
    }
  });
});

// --- Stand der Erweiterungen und Ablage -------------------------------------

describe('Stand der Erweiterungen', () => {
  const verteile = createSettingsVerteilung({
    BrowserWindow: { getAllWindows: () => [] },
    getStore: () => null,
    applyMenuToAllWindows: () => {},
    updateAllCaptionColors: () => {},
    timerChecker: { neuLaden: () => {} },
  });

  it('Fall 12: ohne «attributes» zählt die Klammer wie in der Anzeige zum Anker', () => {
    setzeKommentarRegel(['attributes']);
    erwarteGleich(['## Titel {#eigen}'], ['titel-eigen']);
  });

  it('Fall 12: das Umlegen baut genau einmal neu auf, derselbe Stand nicht', async () => {
    const wurzel = bereich({ 'Ziel.md': '## Titel {#eigen}\n' });
    const ziel = path.join(wurzel, 'Ziel.md');
    const anker = () => [...indexes.get(wurzel).anchorsPerFile.get(ziel).headings];
    await warteAufIndex(ziel, wurzel);
    expect(anker()).toEqual(['eigen']);

    const gesetzt = vi.spyOn(indexes, 'set');
    try {
      verteile('extensions.disabled', [], null);
      expect(gesetzt).toHaveBeenCalledTimes(0);
      // Beide Gründe zugleich: anderer Stand und ruhender Datensatz-Bestand.
      verteile('extensions.disabled', ['attributes', 'database'], null);
      expect(gesetzt).toHaveBeenCalledTimes(1);
      await warteAufIndex(ziel, wurzel);
      expect(anker()).toEqual(['titel-eigen']);
      verteile('extensions.disabled', [], null);
      expect(gesetzt).toHaveBeenCalledTimes(2);
      await warteAufIndex(ziel, wurzel);
      expect(anker()).toEqual(['eigen']);
    } finally {
      gesetzt.mockRestore();
    }
  });
});

describe('Nur ankerwirksame Erweiterungen bauen neu auf', () => {
  const verteile = createSettingsVerteilung({
    BrowserWindow: { getAllWindows: () => [] },
    getStore: () => null,
    applyMenuToAllWindows: () => {},
    updateAllCaptionColors: () => {},
    timerChecker: { neuLaden: () => {} },
  });

  // Zahl der neu angelegten Indizes beim Umlegen einer Erweiterung, aus und an.
  async function neuaufbauten(id) {
    const wurzel = bereich({ 'Ziel.md': '## Titel {#eigen}\n' });
    const ziel = path.join(wurzel, 'Ziel.md');
    await warteAufIndex(ziel, wurzel);
    const gesetzt = vi.spyOn(indexes, 'set');
    try {
      verteile('extensions.disabled', [id], null);
      const aus = gesetzt.mock.calls.length;
      await warteAufIndex(ziel, wurzel);
      verteile('extensions.disabled', [], null);
      const an = gesetzt.mock.calls.length - aus;
      await warteAufIndex(ziel, wurzel);
      return { aus, an };
    } finally {
      gesetzt.mockRestore();
    }
  }

  it.each(['formula-library', 'area-links', 'focus-mode'])(
    'das Umlegen der neutralen Erweiterung «%s» baut nicht neu auf',
    async (id) => {
      expect(await neuaufbauten(id)).toEqual({ aus: 0, an: 0 });
    },
  );

  it('das Umlegen von «Private Kommentare» baut nicht neu auf (4T-003046)', async () => {
    expect(await neuaufbauten('comments')).toEqual({ aus: 0, an: 0 });
  });

  it('das Umlegen von «attributes» baut je Richtung genau einmal neu auf', async () => {
    expect(await neuaufbauten('attributes')).toEqual({ aus: 1, an: 1 });
  });

  it('eine unbekannte Kennung steht sicherheitshalber im Schlüssel, eine neutrale nicht', () => {
    setzeKommentarRegel(['tags', 'comments', 'noch-nicht-zugeordnet', 'attributes']);
    expect(regelSchluessel()).toBe('attributes,noch-nicht-zugeordnet,tags');
  });
});

describe('Ablage des Index', () => {
  const inhalt = (mehr) =>
    JSON.stringify({
      schemaVersion: MDDA_CACHE_SCHEMA_VERSION,
      ohneKommentare: true,
      ankerRegel: '',
      linkIndex: {
        files: { 'Ziel.md': { mtimeMs: 1, size: 1, hash: 'x', parsed: { headings: ['alt'] } } },
      },
      ...mehr,
    });
  const geladen = async (mehr, regel) => {
    const wurzel = bereich({ 'ablage.json': inhalt(mehr) });
    return (await loadAreaCache(path.join(wurzel, 'ablage.json'), wurzel, true, regel)).size;
  };

  it('Fall 12: gilt nur beim selben Stand der Erweiterungen', async () => {
    expect(await geladen({}, '')).toBe(1);
    expect(await geladen({}, 'attributes')).toBe(0);
    expect(await geladen({ ankerRegel: 'attributes' }, 'attributes')).toBe(1);
    expect(await geladen({ ankerRegel: 'attributes' }, '')).toBe(0);
  });

  it('Fall 13: eine Ablage der Version 13 wird verworfen', async () => {
    expect(await geladen({ schemaVersion: 13 }, '')).toBe(0);
  });

  it('trägt den Stand der Erweiterungen, nach dem gebaut wurde', async () => {
    setzeKommentarRegel(['attributes']);
    const wurzel = bereich({ 'Ziel.md': '## Titel {#eigen}\n' });
    await warteAufIndex(path.join(wurzel, 'Ziel.md'), wurzel);
    const gemerkt = merkeZwischenspeicher([wurzel]);
    vi.useFakeTimers();
    backlinks.releaseRoot(wurzel, BESITZER);
    vi.advanceTimersByTime(61_000);
    vi.useRealTimers();
    await warteAufZwischenspeicher(gemerkt);
    const ablage = JSON.parse(fs.readFileSync(path.join(wurzel, MDDA_CACHE_FILENAME), 'utf8'));
    expect(ablage.ankerRegel).toBe('attributes');
    expect(ablage.linkIndex.files['Ziel.md'].parsed.headings).toEqual(['titel-eigen']);
  });
});
