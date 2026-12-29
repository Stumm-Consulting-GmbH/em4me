// @vitest-environment jsdom
// Live-Ansicht: Ein Inhaltsverzeichnis braucht die Überschriften des ganzen
// Dokuments, und die Blöcke werden bei jedem Tastendruck neu aufgebaut. Alle
// Verzeichnisse teilen sich dabei einen Durchgang durch das Dokument.
// Gezählt wird statt gestoppt, weil eine Zeitgrenze unter Last schwankt.
//
// Die Rechenzeit selbst misst der letzte Fall, der nur mit gesetzter
// Umgebungs-Variable EM4ME_MESSUNG=1 läuft und seine Werte ausgibt.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { Table as LezerTable } from '@lezer/markdown';
import { zustandMitVollemBaum } from './syntax-baum-helfer.js';

const zaehler = vi.hoisted(() => ({ ueberschriften: 0, definitionen: 0 }));
vi.mock('../../../src/renderer/modules/editor/ueberschriften.js', async (original) => {
  const echt = await original();
  return {
    ...echt,
    ueberschriftenAusBaum: (...args) => {
      zaehler.ueberschriften += 1;
      return echt.ueberschriftenAusBaum(...args);
    },
    verweisDefinitionenAusBaum: (...args) => {
      zaehler.definitionen += 1;
      return echt.verweisDefinitionenAusBaum(...args);
    },
  };
});

const { liveBlockWidgetsField } =
  await import('../../../src/renderer/modules/live/live-block-field.js');
const { tocWidgetKontext } = await import('../../../src/renderer/modules/live/live-toc.js');
const { mermaidHash } = await import('../../../src/renderer/modules/render-mermaid.js');

const ZAUN = '```toc\n```\n\n';

// Dokument mit einer Überschrift je zehn Zeilen und den genannten Blöcken vorn.
function dokument(zeilen, bloecke) {
  const teile = [];
  for (let n = 0; n < zeilen; n += 10) {
    teile.push(`## Abschnitt ${n}`, '');
    for (let k = 0; k < 4; k++) teile.push(`Absatz ${n + k} mit *Betonung* und [Ziel](a.md).`, '');
  }
  return `# Titel\n\n${ZAUN.repeat(bloecke)}${teile.join('\n')}\n`;
}

function zustand(zeilen, bloecke) {
  const doc = dokument(zeilen, bloecke);
  return zustandMitVollemBaum(
    EditorState.create({
      doc,
      selection: { anchor: doc.length },
      extensions: [markdown({ extensions: [LezerTable] }), liveBlockWidgetsField],
    }),
  );
}

// Ein Tastendruck in einem Absatz in der Mitte, ohne Änderung einer Überschrift.
function tippe(state) {
  let zeile = state.doc.lineAt(state.doc.length >> 1);
  while (!zeile.text.startsWith('Absatz')) zeile = state.doc.line(zeile.number + 1);
  const pos = zeile.to;
  const tr = state.update({ changes: { from: pos, insert: 'x' }, selection: { anchor: pos + 1 } });
  tr.state.field(liveBlockWidgetsField);
  return tr.state;
}

function verzeichnisWidgets(state) {
  const liste = [];
  state.field(liveBlockWidgetsField).deco.between(0, state.doc.length, (von, bis, deko) => {
    if (String(deko.spec.widget.cacheKey).startsWith('toc:')) liste.push(deko.spec.widget);
  });
  return liste;
}

const verzeichnisSchluessel = (state) => verzeichnisWidgets(state).map((w) => w.cacheKey);

describe('Inhaltsverzeichnis in der Live-Ansicht: Durchgänge je Tastendruck', () => {
  beforeEach(() => {
    zaehler.ueberschriften = 0;
    zaehler.definitionen = 0;
  });

  it('drei Blöcke teilen sich einen Durchgang', () => {
    const vorher = zustand(300, 3);
    zaehler.ueberschriften = 0;
    zaehler.definitionen = 0;
    const nachher = tippe(vorher);
    expect(verzeichnisSchluessel(nachher)).toHaveLength(3);
    expect(zaehler).toEqual({ ueberschriften: 1, definitionen: 1 });
  });

  it('Gegenprobe: ohne Block kein Durchgang, mit einem Block genau einer', () => {
    const ohne = zustand(300, 0);
    const mit = zustand(300, 1);
    zaehler.ueberschriften = 0;
    tippe(ohne);
    expect(zaehler.ueberschriften).toBe(0);
    tippe(mit);
    expect(zaehler.ueberschriften).toBe(1);
  });

  it('Gegenprobe: Der Schlüssel bleibt gleich, das Verzeichnis wird nicht neu gezeichnet', () => {
    const vorher = zustand(300, 3);
    // Verglichen wird am vollständigen Syntax-Baum: Unter Last reicht das Zeit-
    // budget des Zerlegers nach der Änderung nicht, und dem Verzeichnis fehlen
    // bis zum Nachlauf die hinteren Überschriften.
    const nachher = zustandMitVollemBaum(tippe(vorher));
    expect(verzeichnisSchluessel(nachher)).toEqual(verzeichnisSchluessel(vorher));
  });

  it('jeder Block trägt den vollen Kontext seines Stands, auch nach einer geänderten Überschrift', () => {
    const vorher = zustand(300, 3);
    const pos = vorher.doc.line(1).to;
    const nachher = zustandMitVollemBaum(
      vorher.update({ changes: { from: pos, insert: ' neu' } }).state,
    );
    for (const state of [vorher, nachher]) {
      const { quelle, schluessel } = tocWidgetKontext(state, mermaidHash);
      const widgets = verzeichnisWidgets(state);
      expect(widgets.map((w) => w.tocQuelle)).toEqual([quelle, quelle, quelle]);
      for (const w of widgets) expect(w.cacheKey.startsWith(`toc:${schluessel}:`)).toBe(true);
    }
    expect(verzeichnisWidgets(nachher)[2].tocQuelle).toContain('# Titel neu');
    expect(verzeichnisSchluessel(nachher)).not.toEqual(verzeichnisSchluessel(vorher));
  });

  it.runIf(process.env.EM4ME_MESSUNG === '1')(
    'Messung der Rechenzeit',
    () => {
      const mitte = (werte) => werte.sort((a, b) => a - b)[werte.length >> 1];
      const oben = (werte) => werte[Math.floor(werte.length * 0.95)];
      const zeilen = [];
      for (const umfang of [1000, 5000, 20000]) {
        for (const bloecke of [0, 1, 3]) {
          let state = zustand(umfang, bloecke);
          for (let i = 0; i < 15; i++) state = tippe(state);
          const ganz = [];
          const kontext = [];
          for (let i = 0; i < 60; i++) {
            let t0 = performance.now();
            state = tippe(state);
            ganz.push(performance.now() - t0);
            t0 = performance.now();
            tocWidgetKontext(state, mermaidHash);
            kontext.push(performance.now() - t0);
          }
          zeilen.push(
            `${state.doc.lines} Zeilen, ${bloecke} Blöcke: Tastendruck Median ` +
              `${mitte(ganz).toFixed(2)} ms, P95 ${oben(ganz).toFixed(2)} ms; ` +
              `ein Verzeichnis-Kontext Median ${mitte(kontext).toFixed(2)} ms`,
          );
        }
      }
      console.warn(zeilen.join('\n'));
    },
    120000,
  );
});
