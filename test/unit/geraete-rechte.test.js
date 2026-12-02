// 4T-002890 (Epic 3E-000454): Unit-Tests der Regel für Berechtigungs-Anfragen
// der Fenster (src/main/app/geraete-rechte.js) samt Wächter an der
// Verdrahtung in src/main/main.js.
//
// Geprüft wird die freigegebene Entscheidung P1: gewährt allein
// `clipboard-sanitized-write`, und nur aus dem obersten Rahmen eines
// eingetragenen Fensters mit eigener Seite und eigener Herkunft (`file:`);
// alles andere abgewiesen, auch unbekannte Arten. Die Sitzung ist eine
// Attrappe, die die vier Haken aufnimmt; Electron startet nicht.
//
// Der Wächter (Auflage 5 der Plan-Freigabe, AK4) liest den Quelltext: Die
// Regel steht im Rückruf von `whenReady` vor dem Start-Ablauf, der das erste
// Fenster baut, und in src/main entsteht keine zweite Sitzung ohne Regel.
// Gelesen wird beim Einsammeln des Moduls, nicht im Rumpf eines Prüffalls.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GEWAEHRTE_ARTEN,
  entscheide,
  istEigeneHerkunft,
  setzeGeraeteRechte,
} from '../../src/main/app/geraete-rechte.js';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const SRC_MAIN = path.join(HIER, '..', '..', 'src', 'main');
const MAIN_QUELLE = fs.readFileSync(path.join(SRC_MAIN, 'main.js'), 'utf8');

// Alle JavaScript-Dateien unter src/main mit ihrem Inhalt.
function sammleQuellen(ordner) {
  const ergebnis = [];
  for (const eintrag of fs.readdirSync(ordner, { withFileTypes: true })) {
    const voll = path.join(ordner, eintrag.name);
    if (eintrag.isDirectory()) ergebnis.push(...sammleQuellen(voll));
    else if (eintrag.name.endsWith('.js')) {
      ergebnis.push({ datei: path.relative(SRC_MAIN, voll), text: fs.readFileSync(voll, 'utf8') });
    }
  }
  return ergebnis;
}
const MAIN_QUELLEN = sammleQuellen(SRC_MAIN);

// Eigene Seite, wie das Programm sie mit loadFile lädt.
const EIGENE_SEITE = 'file:///C:/Programme/EM4me/resources/app.asar/src/renderer/index.html';

// Alle Arten der Dokumentation der Plattform (electron.d.ts, Electron 33.4.11,
// Anfrage- und Prüf-Regel) und die gemessene undokumentierte Art.
const DOKUMENTIERTE_ARTEN = [
  'clipboard-read',
  'clipboard-sanitized-write',
  'display-capture',
  'fullscreen',
  'geolocation',
  'idle-detection',
  'media',
  'mediaKeySystem',
  'midi',
  'midiSysex',
  'notifications',
  'pointerLock',
  'keyboardLock',
  'openExternal',
  'speaker-selection',
  'storage-access',
  'top-level-storage-access',
  'window-management',
  'unknown',
  'fileSystem',
  'hid',
  'serial',
  'usb',
  'deprecated-sync-clipboard-read',
];
const UNDOKUMENTIERTE_ARTEN = ['background-sync', 'camera', 'microphone', 'erfundene-art'];

// Attrappe einer Sitzung, die die vier Haken festhält.
function baueSitzung() {
  const haken = {};
  return {
    haken,
    setPermissionRequestHandler: (fn) => (haken.anfrage = fn),
    setPermissionCheckHandler: (fn) => (haken.pruefung = fn),
    setDevicePermissionHandler: (fn) => (haken.geraet = fn),
    setDisplayMediaRequestHandler: (fn) => (haken.bildschirm = fn),
  };
}

// Fenster-Attrappen: Das Hauptfenster und das Publikums-Fenster sind
// eingetragen, das Fenster der Folien-Bilder ebenso, ein fremdes nicht.
const HAUPT = { id: 1 };
const PUBLIKUM = { id: 2 };
const FOLIEN = { id: 3 };
const FREMD = { id: 4 };
const ARTEN_DER_FENSTER = new Map([
  [1, 'main'],
  [2, 'audience'],
  [3, 'slideImages'],
]);
const kindOf = (wc) => (wc ? ARTEN_DER_FENSTER.get(wc.id) || null : null);
// Die eigene Seite tragen allein Hauptfenster und Publikums-Fenster, und nur
// unter genau dieser Adresse (Attrappe von `senderCheck.isOwnPage`).
const istEigeneSeite = (wc, adresse) =>
  !!wc && (wc.id === 1 || wc.id === 2) && adresse === EIGENE_SEITE;

function baueRegel() {
  const sitzung = baueSitzung();
  const warn = vi.fn();
  const regel = setzeGeraeteRechte(sitzung, { kindOf, istEigeneSeite, warn });
  return { haken: sitzung.haken, warn, regel };
}

// Ruft die Anfrage-Regel und liefert die Antwort des Rückrufs.
function frage(haken, webContents, art, details) {
  let antwort;
  haken.anfrage(webContents, art, (v) => (antwort = v), details);
  return antwort;
}

describe('Entscheidung P1: die reine Entscheidungs-Funktion', () => {
  it('gewährt allein das Schreiben in die Zwischenablage aus eigener Seite', () => {
    expect(GEWAEHRTE_ARTEN).toEqual(['clipboard-sanitized-write']);
    for (const fensterArt of ['main', 'audience']) {
      expect(
        entscheide({
          art: 'clipboard-sanitized-write',
          fensterArt,
          hauptRahmen: true,
          adresse: EIGENE_SEITE,
          eigeneSeite: true,
        }),
      ).toBe(true);
    }
  });

  it('weist jede dokumentierte und jede unbekannte andere Art ab (fail closed)', () => {
    for (const art of [...DOKUMENTIERTE_ARTEN, ...UNDOKUMENTIERTE_ARTEN]) {
      if (art === 'clipboard-sanitized-write') continue;
      expect(
        entscheide({
          art,
          fensterArt: 'main',
          hauptRahmen: true,
          adresse: EIGENE_SEITE,
          eigeneSeite: true,
        }),
        art,
      ).toBe(false);
    }
  });

  it('weist die gewährte Art aus Unter-Rahmen, fremdem Fenster oder fremder Herkunft ab', () => {
    const gut = {
      art: 'clipboard-sanitized-write',
      fensterArt: 'main',
      hauptRahmen: true,
      adresse: EIGENE_SEITE,
      eigeneSeite: true,
    };
    expect(entscheide(gut)).toBe(true);
    // Review Runde 1, Nr. 3: Eine andere Seite unter `file:` ist nicht die eigene.
    expect(entscheide({ ...gut, eigeneSeite: false })).toBe(false);
    expect(entscheide({ ...gut, eigeneSeite: undefined })).toBe(false);
    expect(entscheide({ ...gut, eigeneSeite: 'ja' })).toBe(false);
    expect(entscheide({ ...gut, hauptRahmen: false })).toBe(false);
    expect(entscheide({ ...gut, hauptRahmen: undefined })).toBe(false);
    expect(entscheide({ ...gut, fensterArt: 'slideImages' })).toBe(false);
    expect(entscheide({ ...gut, fensterArt: null })).toBe(false);
    expect(entscheide({ ...gut, adresse: 'https://example.org/' })).toBe(false);
    expect(entscheide({ ...gut, adresse: 'about:srcdoc' })).toBe(false);
    expect(entscheide({ ...gut, adresse: 'em4me-folie://bild/1/1' })).toBe(false);
    expect(entscheide({ ...gut, adresse: 'null' })).toBe(false);
    expect(entscheide({ ...gut, adresse: undefined })).toBe(false);
    expect(entscheide(undefined)).toBe(false);
  });

  it('erkennt die eigene Herkunft allein an file:', () => {
    expect(istEigeneHerkunft(EIGENE_SEITE)).toBe(true);
    expect(istEigeneHerkunft('file://')).toBe(true);
    expect(istEigeneHerkunft('http://localhost/')).toBe(false);
    expect(istEigeneHerkunft('data:text/html,x')).toBe(false);
    expect(istEigeneHerkunft('kein Adresse')).toBe(false);
    expect(istEigeneHerkunft(42)).toBe(false);
  });
});

describe('Die vier Haken an der Sitzung (AK1, AK2 der Story)', () => {
  it('setzt alle vier Haken und verlangt die Auskunft über die Fenster-Art', () => {
    const { haken } = baueRegel();
    expect(Object.keys(haken).sort()).toEqual(['anfrage', 'bildschirm', 'geraet', 'pruefung']);
    expect(() => setzeGeraeteRechte(baueSitzung(), {})).toThrow(TypeError);
    expect(() => setzeGeraeteRechte(baueSitzung(), { kindOf })).toThrow(TypeError);
    expect(() => setzeGeraeteRechte({}, { kindOf, istEigeneSeite })).toThrow(TypeError);
  });

  it('Anfrage: Kopieren aus dem Hauptfenster gewährt, Kamera und Mikrofon abgewiesen', () => {
    const { haken } = baueRegel();
    const eigen = { isMainFrame: true, requestingUrl: EIGENE_SEITE };
    expect(frage(haken, HAUPT, 'clipboard-sanitized-write', eigen)).toBe(true);
    expect(frage(haken, PUBLIKUM, 'clipboard-sanitized-write', eigen)).toBe(true);
    expect(frage(haken, HAUPT, 'media', { ...eigen, mediaTypes: ['video', 'audio'] })).toBe(false);
    expect(frage(haken, HAUPT, 'notifications', eigen)).toBe(false);
    expect(frage(haken, HAUPT, 'geolocation', eigen)).toBe(false);
    expect(frage(haken, HAUPT, 'clipboard-read', eigen)).toBe(false);
    expect(frage(haken, HAUPT, 'openExternal', eigen)).toBe(false);
  });

  it('Anfrage: dieselbe Art aus Unter-Rahmen, Folien- oder fremdem Fenster abgewiesen', () => {
    const { haken } = baueRegel();
    const art = 'clipboard-sanitized-write';
    expect(frage(haken, HAUPT, art, { isMainFrame: false, requestingUrl: 'about:srcdoc' })).toBe(
      false,
    );
    expect(frage(haken, FOLIEN, art, { isMainFrame: true, requestingUrl: EIGENE_SEITE })).toBe(
      false,
    );
    expect(frage(haken, FREMD, art, { isMainFrame: true, requestingUrl: EIGENE_SEITE })).toBe(
      false,
    );
    expect(
      frage(haken, HAUPT, art, { isMainFrame: true, requestingUrl: 'https://example.org/' }),
    ).toBe(false);
    expect(frage(haken, HAUPT, art, undefined)).toBe(false);
    // Review Runde 1, Nr. 3: eine andere Datei-Seite im obersten Rahmen.
    const andere = EIGENE_SEITE.replace(/index\.html$/, 'andere.html');
    expect(andere).not.toBe(EIGENE_SEITE);
    expect(frage(haken, HAUPT, art, { isMainFrame: true, requestingUrl: andere })).toBe(false);
    expect(frage(haken, HAUPT, art, { isMainFrame: true, requestingUrl: 'file:///' })).toBe(false);
  });

  it('eine Auskunft über die eigene Seite, die wirft, weist ab', () => {
    const sitzung = baueSitzung();
    const werfend = () => {
      throw new Error('kaputt');
    };
    setzeGeraeteRechte(sitzung, { kindOf, istEigeneSeite: werfend, warn: vi.fn() });
    const art = 'clipboard-sanitized-write';
    const eigen = { isMainFrame: true, requestingUrl: EIGENE_SEITE };
    expect(frage(sitzung.haken, HAUPT, art, eigen)).toBe(false);
    expect(sitzung.haken.pruefung(HAUPT, art, 'file:///', eigen)).toBe(false);
  });

  it('Prüfung: gleiche Entscheidung, auch ohne webContents und für unbekannte Arten', () => {
    const { haken } = baueRegel();
    const eigen = { isMainFrame: true, requestingUrl: EIGENE_SEITE };
    expect(haken.pruefung(HAUPT, 'clipboard-sanitized-write', 'file:///', eigen)).toBe(true);
    // Ohne Adresse in den Einzelheiten gilt die Herkunft; sie ist nie die eigene
    // Seite (Review Runde 1, Nr. 3). Nach der Dokumentation der Plattform fehlt
    // die Adresse nur bei fremden Unter-Rahmen.
    expect(
      haken.pruefung(HAUPT, 'clipboard-sanitized-write', 'file:///', { isMainFrame: true }),
    ).toBe(false);
    expect(haken.pruefung(null, 'clipboard-sanitized-write', 'file:///', eigen)).toBe(false);
    expect(
      haken.pruefung(HAUPT, 'clipboard-sanitized-write', 'https://example.org', {
        isMainFrame: false,
        embeddingOrigin: 'file:///',
      }),
    ).toBe(false);
    for (const art of ['background-sync', 'hid', 'serial', 'usb', 'media', 'notifications']) {
      expect(haken.pruefung(HAUPT, art, 'file:///', eigen), art).toBe(false);
    }
  });

  it('Geräte-Rechte für HID, seriell und USB: nie', () => {
    const { haken } = baueRegel();
    for (const deviceType of ['hid', 'serial', 'usb']) {
      expect(haken.geraet({ deviceType, origin: 'file:///', device: {} })).toBe(false);
    }
    expect(haken.geraet(undefined)).toBe(false);
  });

  it('Bildschirm-Aufnahme: ein leerer Strom-Satz, kein Video und kein Ton', () => {
    const { haken } = baueRegel();
    const callback = vi.fn();
    haken.bildschirm({ frame: null, securityOrigin: 'file:///', videoRequested: true }, callback);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback.mock.calls[0][0]).toEqual({});
  });
});

describe('Protokoll der Abweisungen (Auflage 4)', () => {
  it('meldet je Art höchstens einmal, mit Weg und Fenster-Art, ohne Adresse', () => {
    const { haken, warn, regel } = baueRegel();
    const geheim = 'file:///C:/Users/geheim/Dokument.md';
    for (let i = 0; i < 5; i += 1) {
      haken.pruefung(HAUPT, 'background-sync', 'file:///', {
        isMainFrame: true,
        requestingUrl: geheim,
      });
    }
    frage(haken, HAUPT, 'media', { isMainFrame: true, requestingUrl: geheim });
    frage(haken, HAUPT, 'media', { isMainFrame: true, requestingUrl: geheim });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(regel.gemeldet()).toEqual(['background-sync', 'media']);
    const zeilen = warn.mock.calls.map((aufruf) => aufruf.join(' '));
    expect(zeilen[0]).toContain('background-sync');
    expect(zeilen[0]).toContain('Weg Prüfung');
    expect(zeilen[0]).toContain('Fenster-Art main');
    expect(zeilen[1]).toContain('Weg Anfrage');
    for (const zeile of zeilen) {
      expect(zeile).not.toContain('geheim');
      expect(zeile).not.toContain('file:');
    }
  });

  it('eine gewährte Anfrage schreibt nichts', () => {
    const { haken, warn } = baueRegel();
    frage(haken, HAUPT, 'clipboard-sanitized-write', {
      isMainFrame: true,
      requestingUrl: EIGENE_SEITE,
    });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('Wächter an der Verdrahtung (Auflage 5, AK4)', () => {
  it('main.js setzt die Regel an der Standard-Sitzung vor dem Start-Ablauf', () => {
    const aufrufRegel = MAIN_QUELLE.indexOf('setzeGeraeteRechte(session.defaultSession, {');
    const aufrufStart = MAIN_QUELLE.search(/\bstarteApp\(\)/);
    expect(aufrufRegel).toBeGreaterThan(-1);
    expect(aufrufStart).toBeGreaterThan(-1);
    // Beide Auskünfte kommen aus der Absender-Prüfung (Review Runde 1, Nr. 3).
    const aufrufText = MAIN_QUELLE.slice(aufrufRegel, MAIN_QUELLE.indexOf('});', aufrufRegel));
    expect(aufrufText).toContain('kindOf: senderCheck.kindOf');
    expect(aufrufText).toContain('istEigeneSeite: senderCheck.isOwnPage');
    // Der Start-Ablauf läuft nie mehr unmittelbar als Rückruf von whenReady.
    expect(MAIN_QUELLE).not.toMatch(/\.then\(\s*starteApp\s*\)/);
    // Regel und Start stehen im selben whenReady-Rückruf, die Regel zuerst.
    const rueckruf = MAIN_QUELLE.lastIndexOf('app.whenReady()', aufrufStart);
    expect(rueckruf).toBeGreaterThan(-1);
    expect(aufrufRegel).toBeGreaterThan(rueckruf);
    expect(aufrufRegel).toBeLessThan(aufrufStart);
    // Zwischen Rückruf-Beginn und Regel entsteht kein Fenster.
    const davor = MAIN_QUELLE.slice(rueckruf, aufrufRegel);
    expect(davor).not.toMatch(/new\s+BrowserWindow|createWindow\s*\(|starteApp/);
  });

  it('starteApp wird genau einmal aufgerufen, in diesem Rückruf', () => {
    expect(MAIN_QUELLE.match(/\bstarteApp\(\)/g)).toHaveLength(1);
  });

  it('in src/main entsteht keine zweite Sitzung ohne die Regel', () => {
    expect(MAIN_QUELLEN.length).toBeGreaterThan(50);
    expect(MAIN_QUELLEN.some((q) => q.datei === 'main.js')).toBe(true);
    // Eigene Sitzungen entstehen über eine Partition im Fenster, über die
    // Sitzungs-Fabriken oder über eine Sitzung in den Fenster-Optionen.
    // Review Runde 1, Nr. 1: Jede Stelle zählt, in jeder Datei, auch in
    // main.js; dazu die Kurzform `{ session }` und `{ partition }` in den
    // Fenster-Optionen. Das Weiterreichen des Moduls `session` als Abhängigkeit
    // zählt nicht. Eine neue Sitzung verlangt eine bewusste Änderung dieses
    // Wächters samt Regel.
    const muster =
      /\bpartition\s*:|\bfromPartition\s*\(|\bfromPath\s*\(|\bsession\s*:\s*[^,}\s]|webPreferences\s*:\s*\{[^}]*\b(session|partition)\b/;
    const treffer = MAIN_QUELLEN.filter((q) => muster.test(q.text)).map((q) => q.datei);
    expect(treffer).toEqual([]);
    // Gegenprobe: Das Muster erkennt jede Form.
    for (const form of [
      "session.fromPartition('persist:x')",
      "session.fromPath('/tmp/x')",
      "webPreferences: { partition: 'x' }",
      'webPreferences: { session: eigene }',
      'webPreferences: { session }',
      'webPreferences: { preload, partition }',
    ]) {
      expect(muster.test(form), form).toBe(true);
    }
    for (const form of [
      'const { app, session, dialog } = deps;',
      '{\n  shell,\n  session,\n  nativeTheme,\n}',
    ]) {
      expect(muster.test(form), form).toBe(false);
    }
  });
});
