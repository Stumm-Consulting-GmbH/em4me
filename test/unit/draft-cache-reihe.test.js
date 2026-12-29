// 4T-002954 (Epic 3E-000451, Weg W21): Das Verzeichnis der ungespeicherten
// Entwürfe (`drafts/manifest.json`, src/main/documents/draft-cache.js) ändert
// sich nur noch in der Reihe des Verzeichnisses über den Baustein, mit Vergleich
// vor dem Schreiben und erneutem Versuch am frischen Stand.
//   - Entfernen gegen eine eingeschobene Änderung: kein Eintrag geht verloren
//     (AK2);
//   - dreimal eingeschoben: `collision`, nichts ausgetragen, die Inhalts-Datei
//     steht noch, weil erst nach dem Austragen gelöscht wird (AK3);
//   - Anhängen, Entfernen und Lesen im selben Programm gleichzeitig: kein
//     Eintrag und keine Inhalts-Datei geht verloren (AK1);
//   - Lesen während des Anhängens hält die neue Inhalts-Datei nicht für
//     verwaist, weil es im Platz des Verzeichnisses wartet (Zweitblick R1-3);
//   - das letzte Entfernen räumt den Ordner;
//   - ein Entwurf mit dem Kopf einer Tabelle wird auch bei eingehängtem Schutz
//     der Definition abgelegt (Zweitblick R1-1): Der Schutz wird nicht gefragt.
//
// **Einschub** über einen Spion auf `node:fs/promises.readFile`, gefiltert auf
// das Verzeichnis: Nach dem Lesen schreibt er einen fremden Eintrag samt
// Inhalts-Datei, wie ein Schreiber außerhalb der Reihe.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fsp = require('node:fs/promises');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { createDraftCache } = require('../../src/main/documents/draft-cache.js');

const tmpDirs = [];

afterEach(async () => {
  vi.restoreAllMocks();
  try {
    await vi.waitFor(() => expect(reihe._tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  } finally {
    reihe._ruecksetzenFuerPruefungen();
  }
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function ablage() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-entwuerfe-reihe-'));
  tmpDirs.push(dir);
  const cache = createDraftCache({ getUserDataDir: () => dir });
  const ordner = path.join(dir, 'drafts');
  const verzeichnis = path.join(ordner, 'manifest.json');
  const eintraege = () => JSON.parse(fs.readFileSync(verzeichnis, 'utf8'));
  const inhalt = (id) => path.join(ordner, `${id}.md`);
  return { cache, ordner, verzeichnis, eintraege, inhalt };
}

// Schreibt nach jedem Lesen des Verzeichnisses (höchstens `wie oft`-mal) einen
// fremden Eintrag samt Inhalts-Datei.
function schiebeEin(a, wieOft) {
  const spur = { einschuebe: 0, ids: [] };
  const original = fsp.readFile;
  vi.spyOn(fsp, 'readFile').mockImplementation(async (p, ...rest) => {
    const alt = await original.call(fsp, p, ...rest);
    if (
      typeof p === 'string' &&
      path.resolve(p) === path.resolve(a.verzeichnis) &&
      spur.einschuebe < wieOft
    ) {
      spur.einschuebe += 1;
      const id = `fremd-${spur.einschuebe}`;
      spur.ids.push(id);
      fs.writeFileSync(a.inhalt(id), `Fremder Entwurf ${spur.einschuebe}`, 'utf8');
      const liste = a.eintraege();
      liste.push({ id, area: null, workspaceId: null, appKey: null, order: 99, tabSettings: {} });
      fs.writeFileSync(a.verzeichnis, JSON.stringify(liste, null, 2), 'utf8');
    }
    return alt;
  });
  return spur;
}

describe('Verzeichnis der Entwürfe über den Baustein (4T-002954, W21)', () => {
  it('Entfernen gegen eine eingeschobene Änderung: der fremde Eintrag bleibt (AK2)', async () => {
    const a = ablage();
    await a.cache.appendDrafts([{ content: 'Erster' }, { content: 'Zweiter' }], null, null, null);
    const [erster, zweiter] = a.eintraege().map((e) => e.id);
    const spur = schiebeEin(a, 1);
    await a.cache.removeDraftsByIds([erster]);
    expect(spur.einschuebe).toBe(1);
    expect(a.eintraege().map((e) => e.id)).toEqual([zweiter, 'fremd-1']);
    expect(fs.existsSync(a.inhalt(erster))).toBe(false);
    expect(fs.existsSync(a.inhalt('fremd-1'))).toBe(true);
  });

  it('dreimal eingeschoben: `collision`, nichts ausgetragen, die Inhalts-Datei steht (AK3)', async () => {
    const a = ablage();
    await a.cache.appendDrafts([{ content: 'Erster' }], null, null, null);
    const [erster] = a.eintraege().map((e) => e.id);
    const spur = schiebeEin(a, 3);
    await expect(a.cache.removeDraftsByIds([erster])).rejects.toMatchObject({
      code: 'collision',
    });
    expect(spur.einschuebe).toBe(3);
    expect(a.eintraege().map((e) => e.id)).toEqual([erster, 'fremd-1', 'fremd-2', 'fremd-3']);
    expect(fs.existsSync(a.inhalt(erster))).toBe(true);
  });

  it('4T-003456: ein beschädigtes Verzeichnis ohne UTF-8 sperrt das Sichern nicht', async () => {
    const a = ablage();
    fs.mkdirSync(a.ordner, { recursive: true });
    fs.writeFileSync(a.verzeichnis, Buffer.from([0x5b, 0xff, 0x00, 0xe4]));
    await a.cache.appendDrafts([{ content: 'Neu' }], null, null, null);
    expect((await a.cache.readAllDrafts()).map((d) => d.content)).toEqual(['Neu']);
  });

  it('Umhängen am frischen Stand: der eingeschobene Eintrag bleibt', async () => {
    const a = ablage();
    await a.cache.appendDrafts([{ content: 'Im Arbeitsbereich' }], null, 'ws-1', null);
    schiebeEin(a, 1);
    await a.cache.retagDraftsToGlobal('ws-1');
    const liste = a.eintraege();
    expect(liste.map((e) => e.id)).toContain('fremd-1');
    expect(liste.every((e) => e.workspaceId === null)).toBe(true);
  });

  it('Anhängen, Entfernen und Lesen gleichzeitig: nichts geht verloren (AK1)', async () => {
    const a = ablage();
    await a.cache.appendDrafts([{ content: 'Alt' }], null, null, null);
    const [alt] = a.eintraege().map((e) => e.id);
    const [, , gelesen] = await Promise.all([
      a.cache.appendDrafts([{ content: 'Neu' }], null, null, null),
      a.cache.removeDraftsByIds([alt]),
      a.cache.readAllDrafts(),
    ]);
    expect(gelesen.length).toBeGreaterThanOrEqual(1);
    const danach = await a.cache.readAllDrafts();
    expect(danach.map((d) => d.content)).toEqual(['Neu']);
  });

  it('ein Entwurf mit dem Kopf einer Tabelle wird trotz eingehängtem Schutz abgelegt (R1-1)', async () => {
    const a = ablage();
    const gefragt = [];
    reihe.setzeDefinitionsPruefung(async (frage) => {
      gefragt.push(frage.pfad);
      return { abgewiesen: true, code: 'defineRechteNichtBestimmbar', art: 'tabelle' };
    });
    const kopf = '---\ndb-table: {}\n---\n\n| a |\n|---|\n| 1 |\n';
    await a.cache.appendDrafts([{ content: kopf }], null, null, null);
    const [id] = a.eintraege().map((e) => e.id);
    expect(fs.readFileSync(a.inhalt(id), 'utf8')).toBe(kopf);
    expect(gefragt).toEqual([]);
  });

  it('Lesen während des Anhängens löscht die neue Inhalts-Datei nicht (Plan-Punkt 4, R1-3)', async () => {
    const a = ablage();
    await a.cache.appendDrafts([{ content: 'Alt' }], null, null, null);
    const original = fsp.readFile;
    // Das Lesen hängt auf der obersten Ebene am Auslöser, damit es nicht im
    // Ablauf-Zusammenhang des Anhängens läuft; sonst hielte der Baustein es
    // für einen Wiedereintritt.
    let ausloesen;
    const ausgeloest = new Promise((r) => {
      ausloesen = r;
    });
    const lesen = ausgeloest.then(() => a.cache.readAllDrafts());
    let einmal = false;
    vi.spyOn(fsp, 'readFile').mockImplementation(async (p, ...rest) => {
      if (!einmal && typeof p === 'string' && path.resolve(p) === path.resolve(a.verzeichnis)) {
        // Das Anhängen hat die Inhalts-Datei geschrieben und liest jetzt das
        // Verzeichnis. Ein Lesen außerhalb des Platzes liefe hier durch und
        // hielte die neue Datei für verwaist; im Platz wartet es. Die Wartezeit
        // gibt nur der fehlerhaften Fassung Gelegenheit, keine Aussage hängt an ihr.
        einmal = true;
        ausloesen();
        await Promise.race([lesen, new Promise((r) => setTimeout(r, 100))]);
      }
      return original.call(fsp, p, ...rest);
    });
    await a.cache.appendDrafts([{ content: 'Neu' }], null, null, null);
    await lesen;
    vi.restoreAllMocks();
    const danach = await a.cache.readAllDrafts();
    expect(danach.map((d) => d.content).sort()).toEqual(['Alt', 'Neu']);
  });

  it('das letzte Entfernen räumt den Ordner', async () => {
    const a = ablage();
    await a.cache.appendDrafts([{ content: 'Einziger' }], null, null, null);
    const ids = a.eintraege().map((e) => e.id);
    await a.cache.removeDraftsByIds(ids);
    expect(fs.existsSync(a.ordner)).toBe(false);
  });
});

// 4T-003140 (Story 4S-000024 AK2): Scheitert das Entfernen, bleibt der Entwurf
// liegen und kommt beim nächsten Start zurück. Gelingt danach das Sichern beim
// Beenden, trägt es die vorgemerkten Einträge im selben Schreibvorgang aus;
// sonst stünde der wiederhergestellte Entwurf neben seinem frisch gesicherten
// Doppel, und der nächste Start zeigte ihn zweimal.
describe('Vormerkung nach gescheitertem Entfernen (4T-003140)', () => {
  it('das nächste Anhängen trägt den vorgemerkten Eintrag aus: kein Doppel', async () => {
    const a = ablage();
    await a.cache.appendDrafts([{ content: 'Erster' }], null, null, null);
    const [erster] = a.eintraege().map((e) => e.id);
    schiebeEin(a, 3);
    await expect(a.cache.removeDraftsByIds([erster])).rejects.toMatchObject({
      code: 'collision',
    });
    vi.restoreAllMocks();
    await a.cache.appendDrafts([{ content: 'Erster' }], null, null, null);
    const ids = a.eintraege().map((e) => e.id);
    expect(ids).not.toContain(erster);
    expect(ids.filter((id) => !id.startsWith('fremd-'))).toHaveLength(1);
    expect(fs.existsSync(a.inhalt(erster))).toBe(false);
    const inhalte = (await a.cache.readAllDrafts()).map((d) => d.content);
    expect(inhalte.filter((c) => c === 'Erster')).toHaveLength(1);
  });

  // Zweitblick Runde 1, Befund 1: Kommt beim Sichern kein Entwurf mit Inhalt an,
  // etwa weil der Anwender den wiederhergestellten Entwurf gespeichert oder
  // geschlossen hat, trägt das Sichern die Vormerkung trotzdem aus.
  it('auch ein Sichern ohne Entwurf mit Inhalt trägt den vorgemerkten Eintrag aus', async () => {
    const a = ablage();
    await a.cache.appendDrafts([{ content: 'Erster' }], null, null, null);
    const [erster] = a.eintraege().map((e) => e.id);
    schiebeEin(a, 3);
    await expect(a.cache.removeDraftsByIds([erster])).rejects.toMatchObject({
      code: 'collision',
    });
    vi.restoreAllMocks();
    await a.cache.appendDrafts([{ content: '  \n' }], null, null, null);
    expect(a.eintraege().map((e) => e.id)).not.toContain(erster);
    expect(fs.existsSync(a.inhalt(erster))).toBe(false);
    expect((await a.cache.readAllDrafts()).map((d) => d.id)).not.toContain(erster);
  });

  // Seit 4T-003140 schickt das Beenden das Sichern auch ohne Entwurf. Ohne
  // Vormerkung greift es dabei auf keine Datei zu; die Vormerkung liegt im
  // Speicher und braucht kein Lesen.
  it('ohne Vormerkung legt ein Sichern ohne Entwurf mit Inhalt nichts an und greift auf keine Datei zu', async () => {
    const a = ablage();
    const zugriffe = ['readFile', 'writeFile', 'mkdir', 'rm', 'rename', 'open', 'stat'].map(
      (name) => vi.spyOn(fsp, name),
    );
    await a.cache.appendDrafts([], null, null, null);
    await a.cache.appendDrafts([{ content: '  \n' }], null, null, null);
    for (const spion of zugriffe) expect(spion).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    expect(fs.existsSync(a.ordner)).toBe(false);
  });

  // Festschreibung des Bestandsverhaltens (Zweitblick Runde 1, Befund 3): Der
  // Fall war schon am Stand vor 4T-003140 grün und belegt die Änderung nicht; er
  // hält fest, dass die Vormerkung allein nichts austrägt.
  it('Festschreibung: ohne erneutes Sichern bleibt der Eintrag für den nächsten Start liegen', async () => {
    const a = ablage();
    await a.cache.appendDrafts([{ content: 'Erster' }], null, null, null);
    const [erster] = a.eintraege().map((e) => e.id);
    schiebeEin(a, 3);
    await expect(a.cache.removeDraftsByIds([erster])).rejects.toMatchObject({
      code: 'collision',
    });
    vi.restoreAllMocks();
    expect((await a.cache.readAllDrafts()).map((d) => d.id)).toContain(erster);
  });
});
