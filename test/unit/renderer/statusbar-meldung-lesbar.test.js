// @vitest-environment jsdom
// 4T-002935 (Fehler 2 der Abnahme vom 2026-11-28): Wächter, dass jede Meldung
// der Statusleiste ganz lesbar ist.
//
// **Anlass.** Die Meldung schwebt über der Statusleiste und war seit 4T-000904
// einzeilig: Was nicht in eine Zeile passte, schnitt die Anzeige mit «…» ab.
// Die Meldung zum Verweis-Ziel außerhalb des Dokument-Ordners nennt einen
// Ausweg und brach im schmalen Fenster mitten im Satz ab; am Bestand traf das
// rund dreißig Meldungen. Eine Meldung mit Ausweg wurde gegen eine Anzeige
// geschrieben, die abschneidet, und kein Prüffall maß die Länge.
//
// **Was geprüft wird.**
// 1. Die Stil-Regel: lange Meldungen brechen um, die Höhe ist auf wenige
//    Zeilen begrenzt, kurze bleiben so breit wie ihr Text (einzeilig).
// 2. Die Länge jeder Meldung gegen die Anzeige: Die Zeilen-Zahl kommt aus der
//    Stil-Regel (einzeilig, solange sie nicht umbricht), die Breite aus der
//    kleinsten Fensterbreite. Geprüft wird jeder Schlüssel, den der Quelltext
//    wörtlich an `showStatusbarHint` gibt, in allen fünf Sprachen, dazu jeder
//    mit dem festen Anfang eines dort zusammengesetzten Schlüssels; Platzhalter
//    zählen mit 20 Zeichen. Meldungen mit frei zusammengesetztem Text (Option
//    `text`) erfasst der Wächter nicht; für sie bleibt der Hinweistext.
// 3. Das Verhalten: Ist eine Meldung trotz Umbruch gekürzt, steht sie
//    vollständig im Hinweistext beim Überfahren, und sie bleibt stehen,
//    solange der Zeiger auf ihr liegt.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './api-stub.js';

const { showStatusbarHint, zeigeBegleitdateiHinweis } =
  await import('../../../src/renderer/modules/views/views.js');

const { loadTranslations } = await import('../../../src/renderer/i18n.js');

const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SPRACHEN = ['de', 'en', 'fr', 'es', 'it'];

// Kleinste Fensterbreite des Hauptfensters (src/main/window-manager.js, minWidth).
const KLEINSTE_FENSTERBREITE = 600;
// Vorsichtige Schätzung der mittleren Zeichenbreite bei 12 px Schriftgröße der
// Oberflächen-Schrift; sie liegt eher über dem Mittel, damit der Wächter früh
// anschlägt.
const ZEICHENBREITE_PX = 7;

function regelKoerper(css, selektor) {
  const re = new RegExp(`(^|\\n)${selektor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`);
  const m = css.match(re);
  if (!m) throw new Error(`Regel ${selektor} nicht gefunden`);
  return m[2];
}
const css = fs.readFileSync(path.join(wurzel, 'src/renderer/styles.css'), 'utf8');
const hinweisRegel = regelKoerper(css, '.statusbar-hint');
const wert = (eigenschaft) => {
  const m = hinweisRegel.match(new RegExp(`(?:^|[;\\s])${eigenschaft}:\\s*([^;]+);`));
  return m ? m[1].trim() : null;
};

function zeilenDerAnzeige() {
  if (wert('white-space') === 'nowrap') return 1;
  const n = Number(wert('-webkit-line-clamp'));
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function textbreitePx() {
  // max-width: calc(100% - Rand) abzüglich Innenabstand und Rahmen links und rechts.
  const rand = Number((wert('max-width') || '').match(/100% - (\d+)px/)?.[1] ?? 0);
  const innen = Number((wert('padding') || '0 0').split(/\s+/)[1]?.replace('px', '') ?? 0);
  return KLEINSTE_FENSTERBREITE - rand - 2 * innen - 2;
}

function lauf(d) {
  return fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? lauf(path.join(d, e.name)) : [path.join(d, e.name)]));
}

function meldungsSchluessel() {
  const keys = new Set();
  for (const f of lauf(path.join(wurzel, 'src/renderer'))) {
    if (!f.endsWith('.js') || f.endsWith('.bundle.js')) continue;
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/showStatusbarHint\(\s*'([^']+)'/g)) keys.add(m[1]);
    for (const m of text.matchAll(/showStatusbarHint\(\s*`([^`$]+)\$\{/g)) {
      for (const key of Object.keys(TAFELN.de)) if (key.startsWith(m[1])) keys.add(key);
    }
  }
  return keys;
}

function sprachTafel(code) {
  const tafel = {};
  const ordner = path.join(wurzel, 'src/i18n/fragments', code);
  for (const f of fs.readdirSync(ordner)) {
    Object.assign(tafel, JSON.parse(fs.readFileSync(path.join(ordner, f), 'utf8')));
  }
  return tafel;
}
// Im Modulkopf gelesen, damit das Zeitlimit der Prüffälle die Lesung nicht bemisst.
const TAFELN = Object.fromEntries(SPRACHEN.map((code) => [code, sprachTafel(code)]));

describe('Statusleisten-Meldung: Stil-Regel', () => {
  it('bricht lange Meldungen um, statt sie in einer Zeile abzuschneiden', () => {
    expect(wert('white-space')).not.toBe('nowrap');
  });

  it('begrenzt die Höhe auf zwei bis vier Zeilen', () => {
    const n = Number(wert('-webkit-line-clamp'));
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(4);
    expect(wert('overflow')).toBe('hidden');
  });

  it('hält kurze Meldungen so breit wie ihren Text, also einzeilig', () => {
    // Ohne diese Angabe schrumpft die schwebende Fläche auf die halbe Breite
    // der Leiste (Bezugs-Punkt in der Mitte) und bricht schon kurze Sätze um.
    expect(wert('width')).toBe('max-content');
    expect(wert('max-width')).toMatch(/^calc\(100% - \d+px\)$/);
  });

  it('nimmt den Zeiger nur an, wenn die Meldung gekürzt ist', () => {
    expect(wert('pointer-events')).toBe('none');
    expect(regelKoerper(css, '.statusbar-hint.visible.gekuerzt')).toMatch(
      /pointer-events:\s*auto;/,
    );
  });
});

describe('Statusleisten-Meldung: Länge gegen die Anzeige', () => {
  const zeilen = zeilenDerAnzeige();
  const zeichenJeZeile = Math.floor(textbreitePx() / ZEICHENBREITE_PX);
  const keys = meldungsSchluessel();

  it('findet die Meldungen im Quelltext', () => {
    expect(keys.size).toBeGreaterThan(50);
    expect(keys.has('outgoing.outsideDocumentFolder')).toBe(true);
    for (const grund of ['defekt', 'gesperrt', 'sonstig']) {
      expect(keys.has(`history.defectHint.${grund}`)).toBe(true);
      expect(keys.has(`statusbar.backupFailed.${grund}`)).toBe(true);
    }
  });

  for (const code of SPRACHEN) {
    it(`jede Meldung passt bei kleinster Fensterbreite in die Anzeige (${code})`, () => {
      const tafel = TAFELN[code];
      const zuLang = [];
      for (const key of keys) {
        const text = tafel[key];
        if (text == null) continue;
        const laenge = text.replace(/\{[^}]+\}/g, 'x'.repeat(20)).length;
        if (laenge > zeilen * zeichenJeZeile) zuLang.push(`${key} (${laenge} Zeichen)`);
      }
      expect(zuLang, `${zeilen} Zeile(n) zu je ${zeichenJeZeile} Zeichen`).toEqual([]);
    });
  }
});

describe('Statusleisten-Meldung: Hinweistext und Zeiger', () => {
  const el = document.getElementById('statusbar-hint');
  const setzeMasse = (scroll, client) => {
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => scroll });
    Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => client });
  };

  afterEach(() => {
    vi.useRealTimers();
    el.dispatchEvent(new window.MouseEvent('mouseleave'));
  });

  it('gekürzte Meldung steht vollständig im Hinweistext', () => {
    setzeMasse(80, 52);
    showStatusbarHint('', { text: 'Ein sehr langer Satz mit Ausweg am Ende', duration: 50 });
    expect(el.getAttribute('title')).toBe('Ein sehr langer Satz mit Ausweg am Ende');
    expect(el.classList.contains('gekuerzt')).toBe(true);
  });

  it('ungekürzte Meldung trägt keinen Hinweistext', () => {
    setzeMasse(22, 22);
    showStatusbarHint('', { text: 'Gespeichert', duration: 50 });
    expect(el.hasAttribute('title')).toBe(false);
    expect(el.classList.contains('gekuerzt')).toBe(false);
  });

  it('bleibt stehen, solange der Zeiger auf der gekürzten Meldung liegt', () => {
    vi.useFakeTimers();
    setzeMasse(80, 52);
    showStatusbarHint('', { text: 'Lang', duration: 1000 });
    el.dispatchEvent(new window.MouseEvent('mouseenter'));
    vi.advanceTimersByTime(5000);
    expect(el.classList.contains('visible')).toBe(true);
    el.dispatchEvent(new window.MouseEvent('mouseleave'));
    vi.advanceTimersByTime(1000);
    expect(el.classList.contains('visible')).toBe(false);
  });
});

// 4T-003504 (AK7): Der Hinweis auf eine Begleitdatei, die nicht mehr
// geschrieben wird, kommt während des Speicherns an; «Gespeichert» folgt sofort
// danach im selben Feld und verdeckte ihn.
describe('Ein Hinweis mit «halten» bleibt seine Dauer stehen', () => {
  const feld = () => document.getElementById('statusbar-hint');
  const sichtbar = () => feld().classList.contains('visible');
  const zeige = (text, opts) => showStatusbarHint(null, { text, ...opts });

  // Der Zustand der Meldung lebt im Modul; eine kurze Fehler-Meldung räumt ihn.
  const raeume = () => {
    vi.useFakeTimers();
    for (const mass of ['scrollHeight', 'clientHeight']) delete feld()[mass];
    zeige('', { duration: 1, error: true });
    vi.advanceTimersByTime(1);
  };
  beforeEach(raeume);
  afterEach(() => {
    raeume();
    vi.useRealTimers();
  });

  it('Eine gewöhnliche Meldung wartet und erscheint danach', () => {
    vi.useFakeTimers();
    zeige('ausgesetzt', { duration: 5000, error: true, halten: true });
    zeige('erste', { duration: 1000 });
    zeige('Gespeichert', { duration: 1000 });
    expect(feld().textContent).toBe('ausgesetzt');
    vi.advanceTimersByTime(4999);
    expect(feld().textContent).toBe('ausgesetzt');
    expect(sichtbar()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(feld().textContent).toBe('Gespeichert');
    expect(feld().classList.contains('error')).toBe(false);
    expect(sichtbar()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(sichtbar()).toBe(false);
  });

  it('Eine Fehler-Meldung ersetzt ihn sofort, danach wartet nichts mehr', () => {
    vi.useFakeTimers();
    zeige('ausgesetzt', { duration: 5000, error: true, halten: true });
    zeige('Gespeichert', { duration: 1000 });
    zeige('anderer Fehler', { duration: 2000, error: true });
    expect(feld().textContent).toBe('anderer Fehler');
    zeige('normal', { duration: 1000 });
    expect(feld().textContent).toBe('normal');
    vi.advanceTimersByTime(1000);
    expect(sichtbar()).toBe(false);
  });

  it('Ohne «halten» ersetzt jede Meldung die vorige wie bisher', () => {
    vi.useFakeTimers();
    zeige('Fehler', { duration: 5000, error: true });
    zeige('normal', { duration: 1000 });
    expect(feld().textContent).toBe('normal');
    vi.advanceTimersByTime(1000);
    expect(sichtbar()).toBe(false);
  });

  it('Wer vor Ablauf ersetzt wird, erfährt es einmal; nach Ablauf nicht mehr', () => {
    const verdraengt = vi.fn();
    zeige('Ausweg', { duration: 12000, error: true, verdraengt });
    vi.advanceTimersByTime(3000);
    zeige('Gespeichert', { duration: 1000 });
    expect(verdraengt).toHaveBeenCalledTimes(1);
    zeige('Ausweg', { duration: 12000, error: true, verdraengt });
    vi.advanceTimersByTime(12000);
    zeige('Gespeichert', { duration: 1000 });
    expect(verdraengt).toHaveBeenCalledTimes(1);
  });
});

// 4T-003504: Die Stelle, die den Grund in den Text übersetzt.
describe('Hinweis «Begleitdatei wird nicht mehr geschrieben»', () => {
  const feld = () => document.getElementById('statusbar-hint');
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  for (const code of SPRACHEN) {
    it.each([
      ['defekt', 'defekt'],
      ['gesperrt', 'gesperrt'],
      ['sonstig', 'sonstig'],
      ['unbekannt', 'sonstig'],
      [undefined, 'sonstig'],
    ])(`Grund «%s» zeigt den Satz «%s» und bleibt stehen (${code})`, async (grund, satz) => {
      vi.useFakeTimers();
      vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => TAFELN[code] }));
      await loadTranslations(code);
      zeigeBegleitdateiHinweis({ path: 'C:\\Doku.md', grund });
      const erwartet = TAFELN[code][`history.defectHint.${satz}`];
      expect(erwartet).toBeTruthy();
      showStatusbarHint('statusbar.saved');
      vi.advanceTimersByTime(4999);
      expect(feld().textContent).toBe(erwartet);
      expect(feld().classList.contains('error')).toBe(true);
      vi.advanceTimersByTime(1);
      expect(feld().textContent).toBe(TAFELN[code]['statusbar.saved']);
      vi.advanceTimersByTime(1000);
    });
  }

  it('Die Meldung des Hauptprozesses führt zu genau diesem Hinweis', () => {
    const quelle = fs.readFileSync(path.join(wurzel, 'src/renderer/modules/app-init.js'), 'utf8');
    expect(quelle).toMatch(/api\.onMddDefect\(\((\w+)\) => \{\s*zeigeBegleitdateiHinweis\(\1\);/);
  });
});
