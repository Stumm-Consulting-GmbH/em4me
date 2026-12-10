// @vitest-environment jsdom
// 4T-003022 (Bündel 3E-000462, Story 4S-001290): Ein hervorgehobener Knopf
// behält unter dem Mauszeiger, mit Fokus und gedrückt seine Farben.
//
// Befund aus der Abnahme: Der Bestätigungs-Knopf des Dialogs «Einstellungen
// importiert» war ohne lesbare Beschriftung. Ursache war die Rangfolge der
// Stil-Regeln: `.btn:hover:not(:disabled)` (Spezifität 0,3,0) setzte den
// Hintergrund des gewöhnlichen Knopfs und schlug `.btn-primary:hover` (0,2,0),
// das nur aufhellte; die helle Schrift blieb auf hellem Grund.
//
// Der Prüffall rechnet die Kaskade an den echten Stil-Dateien nach, in der
// Reihenfolge, in der index.html sie lädt: Je Zustand gewinnt die passende
// Regel mit der höchsten Spezifität, bei Gleichstand die spätere. Den Zustand
// stellt eine Ersatz-Klasse dar, weil jsdom Mauszeiger und Fokus nicht
// nachbildet; die Ersatz-Klasse wiegt wie die Pseudo-Klasse, die sie vertritt.
// Regeln in @-Blöcken (@media, @supports) bleiben außen vor: Die Knopf-Farben
// stehen in keinem, und ein Druck-Block verändert die Bildschirm-Ansicht nicht.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RENDERER = path.resolve(HERE, '..', '..', '..', 'src', 'renderer');
const HTML = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');

// Stil-Dateien in Lade-Reihenfolge; Fremd-Stile, die erst der Bau kopiert,
// fehlen in src/ und tragen keine Knopf-Regeln des Programms.
const DATEIEN = [...HTML.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((rel) => fs.existsSync(path.join(RENDERER, rel)));
const QUELLEN = DATEIEN.map((rel) => fs.readFileSync(path.join(RENDERER, rel), 'utf8'));

// Zerlegt eine Stil-Datei in Regeln der obersten Ebene.
function regeln(css) {
  const ohne = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const aus = [];
  let i = 0;
  while (i < ohne.length) {
    const auf = ohne.indexOf('{', i);
    if (auf < 0) break;
    const kopf = ohne.slice(i, auf).trim();
    let tiefe = 1;
    let j = auf + 1;
    while (j < ohne.length && tiefe > 0) {
      if (ohne[j] === '{') tiefe++;
      else if (ohne[j] === '}') tiefe--;
      j++;
    }
    if (!kopf.startsWith('@')) aus.push({ kopf, rumpf: ohne.slice(auf + 1, j - 1) });
    i = j;
  }
  return aus;
}

function deklarationen(rumpf) {
  const d = [];
  for (const teil of rumpf.split(';')) {
    const k = teil.indexOf(':');
    if (k < 0) continue;
    const name = teil.slice(0, k).trim();
    let wert = teil.slice(k + 1).trim();
    const wichtig = /!important$/.test(wert);
    wert = wert.replace(/\s*!important$/, '');
    d.push({ name, wert, wichtig });
  }
  return d;
}

// Spezifität (a, b, c) eines Selektors; Argumente von :not, :is und :has
// zählen mit, :where zählt nicht.
function spezifitaet(sel) {
  let s = sel.replace(/:where\([^()]*\)/g, ' ');
  s = s.replace(/:(not|is|has)\(/g, ' ').replace(/[()]/g, ' ');
  let a = 0;
  let b = 0;
  let c = 0;
  s = s.replace(/\[[^\]]*\]/g, () => (b++, ' '));
  s = s.replace(/::[\w-]+/g, () => (c++, ' '));
  s = s.replace(/#[\w-]+/g, () => (a++, ' '));
  s = s.replace(/\.[\w-]+/g, () => (b++, ' '));
  s = s.replace(/:[\w-]+/g, () => (b++, ' '));
  c += (s.match(/[a-zA-Z][\w-]*/g) || []).length;
  return a * 10000 + b * 100 + c;
}

// Zustände als Ersatz-Klassen; :focus-visible vor :focus ersetzen.
function mitZustand(sel) {
  return sel
    .replace(/:hover/g, '.zz-hover')
    .replace(/:focus-visible/g, '.zz-fokus')
    .replace(/:focus-within/g, '.zz-nie')
    .replace(/:focus/g, '.zz-fokus')
    .replace(/:active/g, '.zz-gedrueckt');
}

const ALLE = [];
QUELLEN.forEach((css) => {
  for (const r of regeln(css)) {
    for (const sel of r.kopf.split(',').map((x) => x.trim())) {
      ALLE.push({
        sel,
        gewicht: spezifitaet(sel),
        rang: ALLE.length,
        dekl: deklarationen(r.rumpf),
      });
    }
  }
});

// Gewinnender Wert einer Eigenschaft am Element; `background` und
// `background-color` setzen beide die Hintergrund-Farbe.
function wert(el, namen) {
  let bester = null;
  for (const r of ALLE) {
    let passt;
    try {
      passt = el.matches(mitZustand(r.sel));
    } catch {
      continue;
    }
    if (!passt) continue;
    for (const d of r.dekl) {
      if (!namen.includes(d.name)) continue;
      const schluessel = [d.wichtig ? 1 : 0, r.gewicht, r.rang];
      if (!bester || vergleiche(schluessel, bester.schluessel) >= 0)
        bester = { schluessel, wert: d.wert };
    }
  }
  return bester && bester.wert;
}
function vergleiche(x, y) {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
const hintergrund = (el) => wert(el, ['background', 'background-color']);
const schrift = (el) => wert(el, ['color']);

// Das Markup aus index.html, ohne dass ein Skript läuft.
function dokument(stil) {
  const doc = new DOMParser().parseFromString(HTML, 'text/html');
  if (stil === 'dunkel') doc.documentElement.setAttribute('data-theme', 'dark');
  return doc;
}
function imZustand(el, zustand) {
  el.classList.remove('zz-hover', 'zz-fokus', 'zz-gedrueckt');
  if (zustand) for (const z of zustand.split(' ')) el.classList.add(z);
  return el;
}

const STILNAME = { hell: 'heller', dunkel: 'dunkler' };
const ZUSTAENDE = [
  ['in Ruhe', null],
  ['unter dem Mauszeiger', 'zz-hover'],
  ['mit Fokus', 'zz-fokus'],
  ['gedrückt', 'zz-gedrueckt'],
  ['mit Fokus unter dem Mauszeiger', 'zz-hover zz-fokus'],
];
const setze = imZustand;

describe('Hervorgehobene Knöpfe behalten ihre Farben (4T-003022)', () => {
  it('die Stil-Dateien sind gelesen, darunter styles.css', () => {
    expect(DATEIEN).toContain('styles.css');
    expect(ALLE.length).toBeGreaterThan(1000);
  });

  it('jeder Selektor mit einer Knopf-Klasse ist auswertbar', () => {
    const el = dokument('hell').getElementById('btn-setup-import-confirm');
    const fehler = ALLE.filter((r) => /\.btn\b/.test(r.sel)).filter((r) => {
      try {
        el.matches(mitZustand(r.sel));
        return false;
      } catch {
        return true;
      }
    });
    expect(fehler.map((r) => r.sel)).toEqual([]);
  });

  for (const stil of ['hell', 'dunkel']) {
    for (const [name, zustand] of ZUSTAENDE) {
      it(`Bestätigungs-Knopf im Fenster «Einstellungen importiert» ${name}, ${STILNAME[stil]} Stil`, () => {
        const ok = setze(dokument(stil).getElementById('btn-setup-import-confirm'), zustand);
        expect(hintergrund(ok)).toBe('var(--accent)');
        expect(schrift(ok)).toBe('var(--accent-fg)');
      });

      it(`Warn-Knopf «Entfernen» der Lesezeichen-Rückfrage ${name}, ${STILNAME[stil]} Stil`, () => {
        const warn = setze(
          dokument(stil).getElementById('btn-bookmark-confirm-remove-ok'),
          zustand,
        );
        expect(hintergrund(warn)).toBe('var(--linter-warn)');
        expect(schrift(warn)).toBe('var(--bg)');
      });
    }

    it(`gewöhnlicher Knopf bleibt, wie er ist, ${STILNAME[stil]} Stil`, () => {
      const abbrechen = dokument(stil).getElementById('btn-setup-import-cancel');
      expect(hintergrund(setze(abbrechen, null))).toBe('var(--bg-alt)');
      expect(hintergrund(setze(abbrechen, 'zz-hover'))).toBe('var(--hover)');
      expect(schrift(setze(abbrechen, 'zz-hover'))).toBe('var(--fg)');
    });
  }
});
