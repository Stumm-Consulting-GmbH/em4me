// 4T-002869 (Epic 3E-000451, Story 4S-001262): Verlust-Fall V2, das Speichern
// mit Teilungs-Frage. Beim ersten Speichern eines Dokuments über der
// Dokument-Schwelle von 1 MB (`DOKUMENT_SCHWELLE` in
// src/shared/document-split-punkte.js) fragt der Kanal `file:save`
// (src/main/ipc/files.js, Weg W1) den Anwender, ob geteilt werden soll. Den
// Stand der Platte vergleicht er davor; was während der offenen Frage in die
// Datei geschrieben wird, etwa von einem Workflow, überschreibt das Speichern
// danach ohne Rückfrage (Konzept
// Projektmanagement/Dokumentation/Konzepte/Schreib-Reihenfolge-je-Datei.md,
// Kapitel 3, Zeile «Speichern und Vereinen», und Kapitel 4, Weg W1).
//
// **Seit 4T-002875 eine gewöhnliche Prüfung.** Bis dahin stand die Aussage über
// den Verlust unter `it.fails`, weil der Verlust eintrat. Seither stellt der
// Kanal die Teilungs-Frage vor dem Eintritt in die Schreib-Reihe, liest im
// Platz neu und meldet den Konflikt; die Aussage besteht, und `.fails` ist
// entfernt.
//
// **Auflage der Steuerung:** Eine Prüfung unter `.fails` ist auch grün, wenn sie
// aus einem fremden Grund scheitert. Deshalb hält ein gewöhnlicher, grüner Fall
// die Vorbereitung fest: Die Datei steht über der Schwelle, das Speichern und
// der Einschub laufen ohne Fehler durch, und der Einschub hat während der
// Teilungs-Frage stattgefunden.
//
// **Einschub.** Der nachgebaute `dialog.showMessageBox` schreibt beim ersten
// Aufruf die fremde Änderung unmittelbar auf die Platte und antwortet danach
// «teilen». Das stellt einen fremden Schreiber nach, den allein der Vergleich
// vor dem Schreiben bemerkt; er wartet nie in einer Reihe. Erwartet wird der
// Stand der Platte vor der Frage, und es läuft der echte Konflikt-Vergleich
// (src/main/documents/save-guard.js). So belegt die Prüfung, dass der Vergleich
// vor der Frage den Verlust nicht verhindert.
//
// **Aussage.** Die fremde Änderung steht danach in der Datei. Meldet das
// Speichern stattdessen den Konflikt, schreibt es nicht, und die fremde
// Änderung steht ebenso in der Datei; die eine Aussage deckt damit beide
// zulässigen Ausgänge. Stillschweigend verloren ist sie nie.
//
// Alles über `require`, damit die Prüfung dieselben Modul-Instanzen trifft wie
// der Kanal (Vorbild test/unit/document-parts-ausbruch.test.js).
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const { readStateForSave } = require('../../src/main/documents/document-parts-io.js');
const { DOKUMENT_SCHWELLE } = require('../../src/shared/document-split.js');

const tmpDirs = [];
afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');

const FREMD = 'Fremder Absatz, geschrieben während der Teilungs-Frage.';
const EIGEN = 'Ein Satz des Anwenders am Ende.';

// Ein Dokument über der Dokument-Schwelle mit Überschriften der obersten zwei
// Ebenen, an denen sich schneiden lässt. Nur ASCII im Füll-Text, damit Zeichen
// und Byte gleich zählen.
function grossesDokument() {
  const absatz = `${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(40)}\n`;
  const teile = ['# Großes Dokument\n\n'];
  let i = 0;
  while (teile.join('').length < DOKUMENT_SCHWELLE * 1.2) {
    i += 1;
    teile.push(`## Abschnitt ${i}\n\n`);
    for (let k = 0; k < 10; k++) teile.push(absatz, '\n');
  }
  return teile.join('');
}

// Der echte Kanal `file:save` mit nachgebautem Dialog, der die Naht ist.
function kanal(dateiPfad, fremderText) {
  const handlers = new Map();
  const spur = { fragen: [], eingeschoben: false, standNachEinschub: null };
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: {
      showMessageBox: async (_owner, optionen) => {
        spur.fragen.push(optionen && optionen.title);
        // Nur beim ersten Durchlauf der Naht: Ein erneuter Durchlauf schöbe
        // sonst ein zweites Mal ein.
        if (!spur.eingeschoben) {
          spur.eingeschoben = true;
          fs.writeFileSync(dateiPfad, fremderText, 'utf8');
          spur.standNachEinschub = lies(dateiPfad);
        }
        return { response: 0 }; // «teilen»
      },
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
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => ({ ok: true }),
    saveGuard,
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
  });
  const ev = { sender: { id: 1 } };
  return {
    spur,
    speichere: (p, text, opts) => handlers.get('file:save')(ev, p, text, opts),
  };
}

// Führt den Fall einmal vor und liefert, was beide Prüfungen brauchen.
async function fuehreV2Vor() {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-v2-teilung-'));
  tmpDirs.push(ordner);
  const datei = path.join(ordner, 'Bericht.md');
  const platte = grossesDokument();
  fs.writeFileSync(datei, platte, 'utf8');
  const stehtVorher = fs.existsSync(datei) && fs.statSync(datei).size > DOKUMENT_SCHWELLE;
  const bisherGeteilt = (await readStateForSave(datei)).geteilt;

  // Die fremde Änderung mitten im Dokument, im zweiten Abschnitt.
  const fremderText = platte.replace('## Abschnitt 2\n\n', `## Abschnitt 2\n\n${FREMD}\n\n`);
  // Der Puffer des Anwenders: der Stand vor der Frage plus sein Satz am Ende.
  const puffer = `${platte}${EIGEN}\n`;

  const k = kanal(datei, fremderText);
  const beginn = Date.now();
  const ergebnis = await k.speichere(datei, puffer, { expected: platte });
  const dauerMs = Date.now() - beginn;
  const danach = await readStateForSave(datei);
  return { datei, stehtVorher, bisherGeteilt, spur: k.spur, ergebnis, dauerMs, danach };
}

describe('Verlust-Fall V2: Speichern mit Teilungs-Frage (4T-002869, AK1)', () => {
  it('Vorbereitung: Datei steht ungeteilt über der Schwelle, Speichern und Einschub laufen ohne Fehler', async () => {
    const v = await fuehreV2Vor();

    expect(v.stehtVorher).toBe(true);
    expect(v.bisherGeteilt).toBe(false);
    // Die Teilungs-Frage kam genau einmal, und in ihr lag der Einschub.
    expect(v.spur.fragen).toEqual(['split.announceTitle']);
    expect(v.spur.eingeschoben).toBe(true);
    expect(v.spur.standNachEinschub).toContain(FREMD);
    // Das Speichern läuft ohne Fehler durch; seit 4T-002875 meldet es den
    // Konflikt.
    expect(v.ergebnis.error).toBeUndefined();
    expect(v.ergebnis.ok === true || v.ergebnis.reason === 'conflict').toBe(true);
    expect(v.danach.ok).toBe(true);
    // Laufzeit des 1-MB-Falls, gemessen beim ersten Lauf (Plan, Punkt 3).
    expect(v.dauerMs).toBeLessThan(10000);
  });

  // 4T-002875: `.fails` entfernt (Kopf-Kommentar).
  it('die während der Teilungs-Frage geschriebene Änderung ist nach dem Speichern noch in der Datei', async () => {
    const v = await fuehreV2Vor();

    expect(v.ergebnis).toMatchObject({ ok: false, reason: 'conflict' });
    expect(v.danach.ok).toBe(true);
    expect(v.danach.text).toContain(FREMD);
  });
});
