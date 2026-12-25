// 4T-003181 (Epic 3E-000492, Story 4S-000846): «Speichern unter» eines
// geteilten Dokuments. Der Reiter hält den zusammengesetzten Text samt der
// Zuordnungs-Zeile der Kopf-Datei; schreibt `file:saveAs` ihn unverändert an ein
// anderes Ziel, führt diese Zeile weiter auf das Original.
//
// Die Kanäle `file:read`, `file:save` und `file:saveAs` (src/main/ipc/files.js)
// laufen echt, samt Baustein und Teile-Schreiber; nachgebaut sind Dialoge,
// Fenster und Historie (Vorbild speichern-über-den-baustein.test.js). Geteilt
// wird über den Kanal selbst, damit die Teile aussehen wie beim Anwender.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { DOKUMENT_SCHWELLE } = require('../../src/shared/document-split.js');
const { readPartLine } = require('../../src/shared/document-parts.js');
const { convertMarkdownPortable } = require('../../src/shared/markdown/markdown.js');

const tmpDirs = [];
afterEach(() => {
  reihe._ruecksetzenFuerPruefungen();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function ordner() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-unter-'));
  tmpDirs.push(d);
  return d;
}

const lies = (p) => fs.readFileSync(p, 'utf8');
const zaehle = (text, stelle) => text.split(stelle).length - 1;

// Alle Dateien eines Ordners, deren Name mit `stamm` beginnt, als Text.
function dateienVon(d, stamm) {
  const namen = fs.readdirSync(d).filter((n) => n.startsWith(stamm));
  return Object.fromEntries(namen.sort().map((n) => [n, lies(path.join(d, n))]));
}

// Welche Dateien weichen ab? Namen statt ganzer Texte, sonst stünden Megabytes
// in der Fehlermeldung.
function abweichend(vorher, nachher) {
  const namen = new Set([...Object.keys(vorher), ...Object.keys(nachher)]);
  return [...namen].filter((n) => vorher[n] !== nachher[n]).sort();
}

// Ein Text, der mindestens drei Dateien ergibt; jeder Abschnitt trägt seine
// Nummer und den Namen des Dokuments.
function grosserText(name) {
  const absatz = `${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(40)}\n\n`;
  const teile = [`# ${name}\n\n`];
  let laenge = 0;
  for (let i = 1; laenge < DOKUMENT_SCHWELLE * 2.5; i += 1) {
    const abschnitt = `## ${name} Abschnitt ${i}.\n\n${absatz.repeat(10)}`;
    teile.push(abschnitt);
    laenge += abschnitt.length;
  }
  return `${teile.join('')}Ende ${name}\n`;
}

// Die Kanäle. `ziele` sind die Antworten des Speichern-Dialogs der Reihe nach;
// danach bricht der Anwender ab, damit ein erneut geöffneter Dialog endet.
function kanaele(ziele = []) {
  const handlers = new Map();
  const offen = [...ziele];
  const meldungen = [];
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: {
      showMessageBox: async (_w, optionen) => {
        meldungen.push(optionen);
        return { response: 0 };
      },
      showSaveDialog: async () =>
        offen.length > 0 ? { canceled: false, filePath: offen.shift() } : { canceled: true },
    },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_w, k) => k,
    isMddPath: (p) => /\.mdd[ab]?$/i.test(p),
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    recordMddOnSave: async () => ({ ok: true }),
    saveGuard,
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
  });
  const ev = { sender: { id: 1 } };
  return {
    lade: (p) => handlers.get('file:read')(ev, p),
    speichere: (p, text, opts) => handlers.get('file:save')(ev, p, text, opts),
    speichereUnter: (vorschlag, text) => handlers.get('file:saveAs')(ev, vorschlag, text),
    meldungen,
  };
}

// Legt ein geteiltes Dokument an und öffnet es wie der Anwender.
async function geteiltesDokument(d, name) {
  const kopf = path.join(d, `${name}.md`);
  const text = grosserText(name);
  fs.writeFileSync(kopf, text, 'utf8');
  const k = kanaele();
  expect(await k.speichere(kopf, text)).toMatchObject({ ok: true, geteilt: true });
  const dateien = dateienVon(d, name);
  expect(Object.keys(dateien).length).toBeGreaterThanOrEqual(3);
  const geladen = await k.lade(kopf);
  expect(geladen).toMatchObject({ ok: true, path: kopf });
  expect(geladen.nurLesen).toBeUndefined();
  return { kopf, name, dateien, text: geladen.content, teil: (n) => teilPfad(d, name, n) };
}

const teilPfad = (d, name, n) => path.join(d, `${name}•part-0000${n}.md`);

describe('«Speichern unter» eines geteilten Dokuments (4T-003181)', () => {
  describe('AK1: neuer Name im selben Ordner', () => {
    it('die Kopie öffnet als eigenes, vollständiges Dokument ohne Zuordnung zum Original', async () => {
      const d = ordner();
      const gross = await geteiltesDokument(d, 'Gross');
      const ziel = path.join(d, 'Kopie.md');
      const k = kanaele([ziel]);

      expect(await k.speichereUnter(gross.kopf, gross.text)).toMatchObject({ ok: true });

      expect(readPartLine(lies(ziel))).toBe(null);
      const kopie = await k.lade(ziel);
      expect(path.basename(kopie.path)).toBe('Kopie.md');
      expect(zaehle(kopie.content, 'Ende Gross')).toBe(1);
      expect(abweichend(gross.dateien, dateienVon(d, 'Gross'))).toEqual([]);
    });

    it('eine spätere Änderung der Kopie lässt alle Dateien des Originals unverändert', async () => {
      const d = ordner();
      const gross = await geteiltesDokument(d, 'Gross');
      const ziel = path.join(d, 'Kopie.md');
      const k = kanaele([ziel]);
      expect(await k.speichereUnter(gross.kopf, gross.text)).toMatchObject({ ok: true });

      const stand = (await k.lade(ziel)).content;
      const r = await k.speichere(ziel, `${stand}Nur in der Kopie\n`, { expected: stand });

      expect(r).toMatchObject({ ok: true });
      expect(abweichend(gross.dateien, dateienVon(d, 'Gross'))).toEqual([]);
      expect(zaehle((await k.lade(ziel)).content, 'Nur in der Kopie')).toBe(1);
    });
  });

  // In der Aufgabe gilt ein Ziel in einem anderen Ordner als fehlerfrei. Das
  // stimmt nur, solange dort keine Datei mit dem Namen des Originals liegt.
  describe('AK8: Ziel in einem anderen Ordner', () => {
    it('die Kopie öffnet dort vollständig (Gegenprobe)', async () => {
      const gross = await geteiltesDokument(ordner(), 'Gross');
      const ziel = path.join(ordner(), 'Kopie.md');
      const k = kanaele([ziel]);
      expect(await k.speichereUnter(gross.kopf, gross.text)).toMatchObject({ ok: true });
      const kopie = await k.lade(ziel);
      expect(path.basename(kopie.path)).toBe('Kopie.md');
      expect(zaehle(kopie.content, 'Ende Gross')).toBe(1);
    });

    it('die Kopie bleibt eigenständig, wenn dort eine Datei mit dem Namen des Originals liegt', async () => {
      const gross = await geteiltesDokument(ordner(), 'Gross');
      const anderer = ordner();
      const fremd = path.join(anderer, 'Gross.md');
      fs.writeFileSync(fremd, '# Andere Notiz\n', 'utf8');
      const ziel = path.join(anderer, 'Kopie.md');
      const k = kanaele([ziel]);
      expect(await k.speichereUnter(gross.kopf, gross.text)).toMatchObject({ ok: true });

      const kopie = await k.lade(ziel);

      expect(path.basename(kopie.path)).toBe('Kopie.md');
      expect(zaehle(kopie.content, 'Ende Gross')).toBe(1);
      expect(lies(fremd)).toBe('# Andere Notiz\n');
    });
  });

  describe('AK2: Ziel ist das Dokument selbst', () => {
    it.each([
      ['die Kopf-Datei', (g) => g.kopf],
      ['ein Folgeteil', (g) => g.teil(2)],
    ])('%s: der Text steht nach dem erneuten Öffnen genau einmal darin', async (_n, wahl) => {
      const d = ordner();
      const gross = await geteiltesDokument(d, 'Gross');
      const k = kanaele([wahl(gross)]);
      const neu = `${gross.text}Nachtrag\n`;

      await k.speichereUnter(gross.kopf, neu);

      const wieder = await k.lade(gross.kopf);
      expect(zaehle(wieder.content, 'Ende Gross')).toBe(1);
      expect(zaehle(wieder.content, 'Nachtrag')).toBe(1);
      expect(wieder.content.length).toBe(neu.length);
    });
  });

  describe('AK3: fehlender Teil, Ziel ist das Dokument selbst', () => {
    it('es wird nichts geschrieben und der fehlende Teil benannt', async () => {
      const d = ordner();
      const gross = await geteiltesDokument(d, 'Gross');
      fs.rmSync(gross.teil(2));
      const k = kanaele([gross.kopf]);
      const geladen = await k.lade(gross.kopf);
      expect(geladen).toMatchObject({ ok: true, nurLesen: 'partsMissing', fehlend: [2] });
      const vorher = dateienVon(d, 'Gross');

      const r = await k.speichereUnter(gross.kopf, geladen.content);

      expect(abweichend(vorher, dateienVon(d, 'Gross'))).toEqual([]);
      expect(r).toMatchObject({ ok: false, reason: 'partsMissing', fehlend: [2] });
    });
  });

  describe('AK4: der Teil verschwindet erst nach dem vollständigen Öffnen', () => {
    it('nach dem abgewiesenen Speichern sichert ein neuer Name den ganzen Text als eigenes Dokument', async () => {
      const d = ordner();
      const gross = await geteiltesDokument(d, 'Gross');
      fs.rmSync(gross.teil(2));
      const ziel = path.join(d, 'Gerettet.md');
      const k = kanaele([ziel]);
      const puffer = `${gross.text}Nachtrag\n`;
      expect(await k.speichere(gross.kopf, puffer, { expected: gross.text })).toMatchObject({
        ok: false,
        reason: 'partsMissing',
      });

      expect(await k.speichereUnter(gross.kopf, puffer)).toMatchObject({ ok: true });

      const gerettet = await k.lade(ziel);
      expect(path.basename(gerettet.path)).toBe('Gerettet.md');
      expect(gerettet.nurLesen).toBeUndefined();
      expect(zaehle(gerettet.content, '## Gross Abschnitt ')).toBe(
        zaehle(gross.text, '## Gross Abschnitt '),
      );
      expect(zaehle(gerettet.content, 'Nachtrag')).toBe(1);
    });
  });

  describe('AK5: Ziel gehört zu einem anderen geteilten Dokument', () => {
    it.each([
      ['dessen Kopf-Datei', (g) => g.kopf],
      ['dessen Folgeteil', (g) => g.teil(2)],
    ])('%s wird abgewiesen, dessen Dateien bleiben unverändert', async (_n, wahl) => {
      const d = ordner();
      const gross = await geteiltesDokument(d, 'Gross');
      const anderes = await geteiltesDokument(d, 'Zweites');
      const k = kanaele([wahl(anderes)]);

      const r = await k.speichereUnter(gross.kopf, gross.text);

      expect(abweichend(anderes.dateien, dateienVon(d, 'Zweites'))).toEqual([]);
      expect(r.ok).toBe(false);
    });
  });

  describe('AK6: ungeteiltes Dokument', () => {
    it('der Text steht unverändert am neuen Ort, das Original bleibt', async () => {
      const d = ordner();
      const quelle = path.join(d, 'Notiz.md');
      const text = '---\ntags: [a]\n---\n\n# Notiz\n\nText.\n';
      fs.writeFileSync(quelle, text, 'utf8');
      const ziel = path.join(d, 'Kopie.md');
      const k = kanaele([ziel]);

      expect(await k.speichereUnter(quelle, `${text}Mehr.\n`)).toMatchObject({
        ok: true,
        path: ziel,
      });

      expect(lies(ziel)).toBe(`${text}Mehr.\n`);
      expect(lies(quelle)).toBe(text);
    });
  });

  // Der Weg der Ausgabe: Text des Reiters, Umwandlung, `file:saveAs` mit dem
  // Vorschlag «Gross-portable.md» im selben Ordner (save-export.js). Die Schritte
  // dazwischen ersetzen nur Blöcke, die hier nicht vorkommen.
  describe('AK9: Ausgabe als portables Markdown', () => {
    async function ausgabe() {
      const d = ordner();
      const gross = await geteiltesDokument(d, 'Gross');
      const ziel = path.join(d, 'Gross-portable.md');
      const k = kanaele([ziel]);
      const portabel = convertMarkdownPortable(gross.text, true, 'de');
      expect(await k.speichereUnter(ziel, portabel)).toMatchObject({ ok: true, path: ziel });
      // Nur die Dateien des Originals; die Ausgabe beginnt mit demselben Namen.
      // Ausgenommen ist genau die Ausgabe: ihre Haupt-Datei und ihre eigenen
      // Folgeteile, denn über der Schwelle wird sie beim Speichern nach der
      // gewöhnlichen Regel geteilt. Jede andere Datei bleibt im Vergleich.
      const teilDerAusgabe = /^Gross-portable•part-\d+\.md$/;
      const original = () => {
        const alle = dateienVon(d, 'Gross');
        for (const n of Object.keys(alle)) {
          if (n === 'Gross-portable.md' || teilDerAusgabe.test(n)) delete alle[n];
        }
        return alle;
      };
      // Die Zuordnungs-Zeilen der Folgeteile der Ausgabe, je Datei.
      const teileDerAusgabe = () =>
        Object.entries(dateienVon(d, 'Gross-portable'))
          .filter(([n]) => teilDerAusgabe.test(n))
          .map(([, text]) => readPartLine(text));
      return { gross, ziel, k, original, teileDerAusgabe };
    }

    it('die Ausgabe ist ein eigenständiges Dokument ohne Zuordnung zum Original', async () => {
      const { gross, ziel, k, original } = await ausgabe();

      expect(readPartLine(lies(ziel))).toBe(null);
      const geladen = await k.lade(ziel);
      expect(path.basename(geladen.path)).toBe('Gross-portable.md');
      expect(zaehle(geladen.content, 'Ende Gross')).toBe(1);
      expect(abweichend(gross.dateien, original())).toEqual([]);
    });

    it('eine spätere Änderung an ihr lässt das Original byte-gleich', async () => {
      const { gross, ziel, k, original, teileDerAusgabe } = await ausgabe();

      const stand = (await k.lade(ziel)).content;
      const r = await k.speichere(ziel, `${stand}Nur in der Ausgabe\n`, { expected: stand });

      expect(r).toMatchObject({ ok: true });
      expect(abweichend(gross.dateien, original())).toEqual([]);
      // Die Folgeteile der Ausgabe gehören zur Ausgabe, keiner zum Original.
      const zeilen = teileDerAusgabe();
      expect(zeilen.length).toBeGreaterThan(0);
      for (const zeile of zeilen) expect(zeile).toMatchObject({ base: 'Gross-portable' });
    });

    // Zweitblick, Runde 1, Befund H4: Die zweite Ausgabe trifft eine Ausgabe,
    // die inzwischen selbst geteilt ist. Der Vorschlag des Dialogs ist dann
    // eine Datei dieses Dokuments; geschrieben wird in seine Dateien, nie in
    // die des Originals.
    it('erneute Ausgabe auf die schon geteilte Ausgabe lässt das Original byte-gleich', async () => {
      const { gross, ziel, k, original, teileDerAusgabe } = await ausgabe();
      const stand = (await k.lade(ziel)).content;
      expect(
        await k.speichere(ziel, `${stand}Nur in der Ausgabe\n`, { expected: stand }),
      ).toMatchObject({ ok: true });
      expect(teileDerAusgabe().length).toBeGreaterThan(0);

      const k2 = kanaele([ziel]);
      const portabel = convertMarkdownPortable(gross.text, true, 'de');
      const r = await k2.speichereUnter(ziel, portabel);

      expect(r).toMatchObject({ ok: true });
      expect(abweichend(gross.dateien, original())).toEqual([]);
      expect(readPartLine(lies(ziel))).toMatchObject({ base: 'Gross-portable', index: 1 });
      const zeilen = teileDerAusgabe();
      expect(zeilen.length).toBeGreaterThan(0);
      for (const zeile of zeilen) expect(zeile).toMatchObject({ base: 'Gross-portable' });
      const geladen = await k2.lade(ziel);
      expect(path.basename(geladen.path)).toBe('Gross-portable.md');
      expect(zaehle(geladen.content, 'Ende Gross')).toBe(1);
      expect(zaehle(geladen.content, 'Nur in der Ausgabe')).toBe(0);
    });
  });

  describe('AK10: ungeteiltes Dokument auf eine Datei eines geteilten', () => {
    it.each([
      ['dessen Kopf-Datei', (g) => g.kopf],
      ['dessen Folgeteil', (g) => g.teil(2)],
    ])('%s wird abgewiesen, dessen Dateien bleiben byte-gleich', async (_n, wahl) => {
      const d = ordner();
      const quelle = path.join(d, 'Notiz.md');
      fs.writeFileSync(quelle, '# Notiz\n', 'utf8');
      const anderes = await geteiltesDokument(d, 'Zweites');
      const k = kanaele([wahl(anderes)]);

      const r = await k.speichereUnter(quelle, '# Notiz\n');

      expect(abweichend(anderes.dateien, dateienVon(d, 'Zweites'))).toEqual([]);
      expect(r.ok).toBe(false);
    });

    // Offen bleibt, ob die Meldung als Dialog oder als Kennung der Antwort
    // kommt; gleich sein muss sie in beiden Lagen, und es muss eine geben.
    it('die Meldung ist dieselbe wie bei einem geteilten Dokument', async () => {
      const d = ordner();
      const gross = await geteiltesDokument(d, 'Gross');
      const anderes = await geteiltesDokument(d, 'Zweites');
      const versuche = async (text) => {
        const k = kanaele([anderes.kopf]);
        const antwort = await k.speichereUnter(path.join(d, 'Notiz.md'), text);
        return { antwort, meldungen: k.meldungen };
      };

      const ungeteilt = await versuche('# Notiz\n');
      const geteilt = await versuche(gross.text);

      expect(ungeteilt.antwort.ok).toBe(false);
      expect(ungeteilt.meldungen.length > 0 || !!ungeteilt.antwort.reason).toBe(true);
      expect(ungeteilt).toEqual(geteilt);
    });
  });
});
