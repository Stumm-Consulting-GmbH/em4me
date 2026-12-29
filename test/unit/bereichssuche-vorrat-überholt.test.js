// Bereichssuche: Ein neuer Suchlauf überholt einen laufenden Aufbau des
// Such-Vorrats. Gezählt werden die Lesevorgänge je Datei, nicht die Zeit:
// Was ein überholter Aufbau schon gelesen hat, soll niemand noch einmal lesen.
// 4T-003245: Das Einlesen läuft zu Ende, nur die Suche wird überholt.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  konfiguriereBereichsSuche,
  sucheImBereich,
  bereichsTexte,
  gibBereichsVorratFrei,
} from '../../src/main/area/area-search.js';

// Vier Lese-Wellen zu je 16 Dateien.
const DATEIEN = 64;
let wurzel;
let wurzeln;
let zaehler;
let beimLesen;
let spion;

function neueWurzel() {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-vorrat-'));
  for (let i = 0; i < DATEIEN; i++) {
    fs.writeFileSync(path.join(ordner, `d${String(i).padStart(2, '0')}.md`), `Haus ${i}\n`);
  }
  wurzeln.push(ordner);
  return ordner;
}

beforeEach(() => {
  wurzeln = [];
  wurzel = neueWurzel();
  zaehler = new Map();
  beimLesen = null;
  const echt = fs.promises.readFile;
  spion = vi.spyOn(fs.promises, 'readFile').mockImplementation((datei, ...rest) => {
    if (wurzeln.some((w) => String(datei).startsWith(w))) {
      zaehler.set(datei, (zaehler.get(datei) || 0) + 1);
      if (beimLesen) beimLesen();
    }
    return echt.call(fs.promises, datei, ...rest);
  });
});

afterEach(() => {
  spion.mockRestore();
  gibBereichsVorratFrei();
  konfiguriereBereichsSuche({});
  for (const w of wurzeln) fs.rmSync(w, { recursive: true, force: true });
});

const gesamt = () => [...zaehler.values()].reduce((s, n) => s + n, 0);
const gesamtIn = (ordner) =>
  [...zaehler].filter(([datei]) => datei.startsWith(ordner)).reduce((s, [, n]) => s + n, 0);
const suche = (muster, generation) => sucheImBereich(wurzel, { muster, flags: 'gmi', generation });

// Führt die Handlungen beim genannten Lesevorgang aus, gezählt ab jetzt über
// alle Wurzeln: { 10: () => …, 40: () => … }.
function beiLesevorgang(handlungen) {
  let n = 0;
  beimLesen = () => {
    n += 1;
    if (handlungen[n]) handlungen[n]();
  };
}

// Tippt die Muster nacheinander: Der zweite Anschlag fällt in die dritte
// Lese-Welle (40 Lesevorgänge) des Aufbaus, jeder weitere acht Lesevorgänge
// später. Alle bis zu vier Anschläge liegen damit innerhalb der 64 Lesevorgänge
// eines einzigen Aufbaus; ein größerer Abstand träte nur ein, wenn Dateien
// mehrfach gelesen würden.
async function tippe(muster) {
  const laeufe = [suche(muster[0], 1)];
  await new Promise((fertig) => {
    const handlungen = {};
    muster.slice(1).forEach((m, i) => {
      handlungen[40 + i * 8] = () => {
        laeufe.push(suche(m, i + 2));
        if (laeufe.length === muster.length) fertig();
      };
    });
    beiLesevorgang(handlungen);
  });
  return Promise.all(laeufe);
}

describe('Lesevorgänge beim Aufbau des Such-Vorrats', () => {
  it('Gegenprobe: ein Suchlauf liest jede Datei genau einmal', async () => {
    const erg = await suche('haus', 1);
    expect(erg.treffer).toHaveLength(DATEIEN);
    expect(gesamt()).toBe(DATEIEN);
  });

  it('Gegenprobe: nach fertigem Vorrat liest ein weiterer Anschlag nichts', async () => {
    await suche('h', 1);
    await suche('ha', 2);
    expect(gesamt()).toBe(DATEIEN);
  });

  it('weitere Anschläge während des Lesens lesen keine Datei ein zweites Mal', async () => {
    const erg = await tippe(['h', 'ha', 'hau', 'haus']);
    expect(erg.map((e) => e.vorratModus)).toEqual([
      'ueberholt',
      'ueberholt',
      'ueberholt',
      'vorrat',
    ]);
    expect(erg.at(-1).treffer).toHaveLength(DATEIEN);
    expect({ lesevorgaenge: gesamt(), meisteJeDatei: Math.max(...zaehler.values()) }).toEqual({
      lesevorgaenge: DATEIEN,
      meisteJeDatei: 1,
    });
  });
});

describe('Gemeinsamer Aufbau des Such-Vorrats, Randfälle (4T-003245)', () => {
  it.each([
    ['der Wurzel', () => gibBereichsVorratFrei(wurzel)],
    ['aller Wurzeln', () => gibBereichsVorratFrei()],
  ])('Freigabe %s mitten im Aufbau, danach sofort eine neue Suche', async (_name, gibFrei) => {
    let neu;
    let nochEiner;
    beiLesevorgang({
      // Dritte Lese-Welle des ersten Aufbaus. Die neue Suche trägt dieselbe
      // Lauf-Nummer wie die alte, wie es ein zweites Fenster kann; die
      // Generation allein könnte die beiden Aufbauten nicht trennen.
      40: () => {
        gibFrei();
        neu = suche('haus', 1);
      },
      // Der freigegebene Aufbau endet mit dieser Welle (48), das Weitertippen
      // trifft schon auf den neuen und teilt ihn.
      80: () => {
        nochEiner = suche('haus', 2);
      },
    });
    const alt = await suche('h', 1);
    expect(alt.vorratModus).toBe('ueberholt');
    expect((await neu).vorratModus).toBe('ueberholt');
    const erg = await nochEiner;
    expect(erg.vorratModus).toBe('vorrat');
    expect(erg.treffer).toHaveLength(DATEIEN);
    expect(gesamt()).toBe(48 + DATEIEN);
    // Der neue Vorrat steht: Der alte Aufbau hat ihn weder ersetzt noch entfernt.
    await suche('haus', 3);
    expect(gesamt()).toBe(48 + DATEIEN);
  });

  it('ein freigegebener Aufbau trägt keinen Vorrat ein', async () => {
    // Das Fenster schließt seine Suche. Seit 4T-003276 nennt es sich dabei; eine
    // Freigabe ohne Absender («Ersetzen im Bereich») ließe den Lauf neu aufsetzen.
    beiLesevorgang({ 40: () => gibBereichsVorratFrei(wurzel, 7) });
    const lauf = sucheImBereich(wurzel, {
      muster: 'haus',
      flags: 'gmi',
      generation: 1,
      absender: 7,
    });
    expect((await lauf).vorratModus).toBe('ueberholt');
    expect(gesamt()).toBe(48);
    expect((await suche('haus', 2)).treffer).toHaveLength(DATEIEN);
    expect(gesamt()).toBe(48 + DATEIEN);
  });

  it('ein Fehler im Aufbau erreicht alle Wartenden, der nächste Lauf baut neu', async () => {
    const unbehandelt = [];
    const merke = (grund) => unbehandelt.push(grund);
    process.on('unhandledRejection', merke);
    try {
      let zweiter;
      // Ein Lesefehler einer einzelnen Datei wird im Aufbau abgefangen; der
      // geworfene Fehler steht für das, was ihn wirklich scheitern lässt.
      beiLesevorgang({
        10: () => {
          zweiter = suche('haus', 2).catch((err) => err);
        },
        20: () => {
          throw new Error('Platte weg');
        },
      });
      const erster = await suche('h', 1).catch((err) => err);
      expect(erster).toBeInstanceOf(Error);
      expect(erster.message).toBe('Platte weg');
      expect(await zweiter).toBe(erster);

      beimLesen = null;
      zaehler.clear();
      const erg = await suche('haus', 3);
      expect(erg.vorratModus).toBe('vorrat');
      expect(erg.treffer).toHaveLength(DATEIEN);
      expect(gesamt()).toBe(DATEIEN);
      await new Promise((fertig) => setImmediate(fertig));
      expect(unbehandelt).toEqual([]);
    } finally {
      process.off('unhandledRejection', merke);
    }
  });

  it('bereichsTexte während eines laufenden Aufbaus liest nicht selbst', async () => {
    let texte;
    beiLesevorgang({
      40: () => {
        texte = bereichsTexte(wurzel);
      },
    });
    const erg = await suche('haus', 1);
    expect(erg.vorratModus).toBe('vorrat');
    expect(erg.treffer).toHaveLength(DATEIEN);
    const { modus, eintraege } = await texte;
    expect(modus).toBe('vorrat');
    expect(eintraege).toHaveLength(DATEIEN);
    expect(gesamt()).toBe(DATEIEN);
  });

  it('eine Suche während des Aufbaus für bereichsTexte bricht diesen nicht ab', async () => {
    let lauf;
    beiLesevorgang({
      40: () => {
        lauf = suche('haus', 1);
      },
    });
    const { modus, eintraege } = await bereichsTexte(wurzel);
    expect(modus).toBe('vorrat');
    expect(eintraege).toHaveLength(DATEIEN);
    expect((await lauf).treffer).toHaveLength(DATEIEN);
    expect(gesamt()).toBe(DATEIEN);
  });

  it('zwei Wurzeln gleichzeitig: jede baut ihren Vorrat, die Freigabe trifft nur eine', async () => {
    const zweite = neueWurzel();
    fs.writeFileSync(path.join(zweite, 'nur-hier.md'), 'Haus am See\n');
    // Zwei Fenster, je Bereich eines (4T-003276).
    const inErster = (muster, generation) =>
      sucheImBereich(wurzel, { muster, flags: 'gmi', generation, absender: 7 });
    const inZweiter = (muster, generation) =>
      sucheImBereich(zweite, { muster, flags: 'gmi', generation, absender: 8 });
    let weiter;
    beiLesevorgang({
      40: () => {
        gibBereichsVorratFrei(wurzel, 7);
        weiter = inZweiter('haus', 2);
      },
    });
    const [a, b] = await Promise.all([inErster('haus', 1), inZweiter('h', 1)]);
    expect(a.vorratModus).toBe('ueberholt');
    expect(b.vorratModus).toBe('ueberholt');
    const erg = await weiter;
    expect(erg.treffer).toHaveLength(DATEIEN + 1);
    expect(gesamtIn(zweite)).toBe(DATEIEN + 1);
    expect((await suche('haus', 2)).treffer).toHaveLength(DATEIEN);
  });

  it('Modus «direkt»: Weitertippen teilt den Aufbau, nur der letzte Lauf liest danach', async () => {
    // Der Deckel reißt in der dritten Lese-Welle, der Aufbau endet nach 48 Dateien.
    konfiguriereBereichsSuche({ maxVorratBytes: 300 });
    const laeufe = [];
    beiLesevorgang({
      10: () => laeufe.push(suche('ha', 2)),
      20: () => laeufe.push(suche('haus', 3)),
    });
    laeufe.unshift(suche('h', 1));
    await laeufe[0];
    const erg = await Promise.all(laeufe);
    expect(erg.map((e) => e.vorratModus)).toEqual(['ueberholt', 'ueberholt', 'direkt']);
    expect(erg.at(-1).treffer).toHaveLength(DATEIEN);
    expect(gesamt()).toBe(48 + DATEIEN);
  });

  it('ein überholter Lauf liest keine Datei oberhalb der Einzelgrenze mehr', async () => {
    const riese = path.join(wurzel, 'riese.md');
    fs.writeFileSync(riese, 'Haus\n' + 'x\n'.repeat(5.5 * 1024 * 1024));
    const erg = await tippe(['h', 'ha', 'haus']);
    expect(erg.at(-1).treffer).toHaveLength(DATEIEN + 1);
    expect(zaehler.get(riese)).toBe(1);
    expect(gesamt()).toBe(DATEIEN + 1);
  });
});
