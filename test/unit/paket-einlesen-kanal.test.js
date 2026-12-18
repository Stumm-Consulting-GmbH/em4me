// 4T-002771 (Epic 3E-000269, Entwurf E3, E5, E7): die sechs Kanäle des
// Einlesens eines Pakets und die Marken in der Übersicht, am echten Handler und
// am echten Einlesen in einem temporären Bereich, mit einer Attrappe des
// Öffnen-Dialogs.
//
// **Gemessen wird an den Dateien des Bereichs** und an der Antwort an das
// Fenster: Sie trägt nie einen absoluten Pfad, weder der Paket-Datei noch des
// Bereichs. Der Aufbau des Bereichs samt Einlesen steht in
// `paket-einlesen-aufbau.js`, den auch die Prüfdatei des Ablaufs nutzt.
//
// Abgedeckt: Tor der Erweiterung und Form der Eingabe, Pflicht-Naht, Abbrechen
// im Dialog, Vorschau ohne Schreiben, Abweisung mit Dateinamen, Anwenden samt
// Bericht, veraltete Signatur, Vorgang je Fenster und Bereich, doppeltes
// Anwenden, Schließen, Freigabe beim Schließen des Fensters, Höchstzahl je
// Fenster, Pfade der Lagen relativ, die drei Handgriffe und die Marken im
// Kanal der Übersicht.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  registerDatabasePaketImportIpc,
  PAKET_EINLESEN_CODES as C,
  VORGAENGE_JE_FENSTER,
} from '../../src/main/ipc/database-paket-import.js';
import { registerDatabaseIpc } from '../../src/main/ipc/database.js';
import { PHASEN } from '../../src/main/database/paket-einlesen-marke.js';
import {
  raeumeEinlesenAuf,
  ANDERE,
  steckbrief,
  paket,
  aufbau,
  datei,
  text,
  da,
  bestand,
  kennungen,
  lege,
} from './paket-einlesen-aufbau.js';

afterEach(() => raeumeEinlesenAuf());

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KANAELE = [
  'database:paketImportOpen',
  'database:paketImportApply',
  'database:paketImportClose',
  'database:paketImportRueckweg',
  'database:paketImportFortsetzen',
  'database:paketImportVerwerfen',
];

// Der Temp-Ordner, wie er in einer Antwort als JSON stünde.
const TEMP_IM_JSON = JSON.stringify(os.tmpdir()).slice(1, -1);

function ohneAbsolutenPfad(antwort) {
  expect(JSON.stringify(antwort)).not.toContain(TEMP_IM_JSON);
}

// 4T-002775: Attrappen der Aktualisierung und ihres Datenschritts; jeder Aufruf
// wäre ein Fehler, denn hier geht es allein um das Einlesen.
const nie = (name) => async () => {
  throw new Error(`${name} darf beim Einlesen nicht gerufen werden`);
};
const AKTUALISIERUNG_UNBERUEHRT = Object.freeze({ vorschau: nie('vorschau'), wende: nie('wende') });
const DATEN_UNBERUEHRT = Object.freeze({
  trageDatenNach: nie('trageDatenNach'),
  verwirfDaten: nie('verwirfDaten'),
});

/**
 * Registriert die Kanäle gegen einen Bereich mit echtem Einlesen.
 *
 * @param {object} a Ergebnis von `aufbau`.
 * @param {object} [p]
 * @param {boolean|null} [p.aktiv] Tor der Erweiterung; null lässt es weg.
 * @param {object} [p.einlesen] Ein anderes Einlesen (anderer Prozess).
 */
function kanal(a, { aktiv = true, einlesen = a.einlesen } = {}) {
  const kanaele = new Map();
  const zustand = { quelle: null, abbrechen: false, wurzel: a.wurzel };
  const dialog = {
    showOpenDialog: vi.fn(async () =>
      zustand.abbrechen || !zustand.quelle
        ? { canceled: true, filePaths: [] }
        : { canceled: false, filePaths: [zustand.quelle] },
    ),
  };
  const backlinks = { ensureIndexForDemand: vi.fn() };
  registerDatabasePaketImportIpc((k, fn) => kanaele.set(k, fn), {
    dialog,
    senderWindow: () => ({ id: 'fenster' }),
    areaRootForEvent: () => zustand.wurzel,
    backlinks,
    paketEinlesen: einlesen,
    // 4T-002775: Pflicht-Nähte der Aktualisierung; hier nie gerufen.
    paketAktualisierung: AKTUALISIERUNG_UNBERUEHRT,
    paketDaten: DATEN_UNBERUEHRT,
    ...(aktiv === null ? {} : { datenbankAktiv: () => aktiv }),
    tForWindow: (_fenster, key) => key,
  });
  // Je Fenster ein Absender, der sein Schließen meldet.
  const absender = new Map();
  const senderFuer = (id) => {
    if (!absender.has(id)) {
      const beimSchliessen = [];
      absender.set(id, {
        id,
        once: (name, fn) => name === 'destroyed' && beimSchliessen.push(fn),
        schliesse: () => beimSchliessen.forEach((fn) => fn()),
      });
    }
    return absender.get(id);
  };
  const rufe = (k, params, fenster = 1) => kanaele.get(k)({ sender: senderFuer(fenster) }, params);
  return { kanaele, zustand, dialog, backlinks, rufe, senderFuer };
}

// Datei wählen und die Vorschau holen.
async function oeffne(k, paketPfad, fenster = 1) {
  k.zustand.quelle = paketPfad;
  return k.rufe('database:paketImportOpen', {}, fenster);
}

describe('Kanäle des Einlesens: Tor, Form und Pflicht-Naht (4T-002771)', () => {
  it('registriert genau die sechs Kanäle; ohne Einlesen bricht die Registrierung laut', async () => {
    const a = await aufbau();
    expect([...kanal(a).kanaele.keys()].sort()).toEqual([...KANAELE].sort());
    expect(() => registerDatabasePaketImportIpc(() => {}, { paketEinlesen: null })).toThrow(
      TypeError,
    );
  });

  it.each([false, null])(
    'bei geschlossenem oder fehlendem Tor (%s) weist jeder Kanal ab, ohne Dialog und ohne zu schreiben',
    async (aktiv) => {
      const a = await aufbau();
      const k = kanal(a, { aktiv });
      k.zustand.quelle = await paket();
      const vorher = bestand(a.wurzel);
      for (const name of KANAELE)
        expect(await k.rufe(name, { vorgang: 'x', signatur: 's', marke: 1 })).toEqual({
          ok: false,
          code: C.unavailable,
        });
      expect(k.dialog.showOpenDialog).not.toHaveBeenCalled();
      expect(bestand(a.wurzel)).toEqual(vorher);
    },
  );

  it('falsche Formen werden abgewiesen, ohne das Einlesen zu fragen', async () => {
    const a = await aufbau();
    const k = kanal(a);
    expect(await k.rufe('database:paketImportOpen', 'x')).toMatchObject({ code: C.unavailable });
    expect(await k.rufe('database:paketImportApply', { vorgang: 'x' })).toMatchObject({
      code: C.unavailable,
    });
    expect(await k.rufe('database:paketImportClose', null)).toMatchObject({
      code: C.unavailable,
    });
    for (const marke of ['1', 0, -3, 1.5, null])
      expect(await k.rufe('database:paketImportRueckweg', { marke })).toMatchObject({
        code: C.unavailable,
      });
    k.zustand.wurzel = null;
    expect(await k.rufe('database:paketImportOpen', {})).toMatchObject({ code: C.unavailable });
    expect(k.dialog.showOpenDialog).not.toHaveBeenCalled();
  });
});

describe('Öffnen: Datei-Wahl und Vorschau (E3)', () => {
  it('Abbrechen im Dialog schreibt nichts; der Dialog bietet Paket-Dateien an', async () => {
    const a = await aufbau();
    const k = kanal(a);
    const vorher = bestand(a.wurzel);
    k.zustand.abbrechen = true;
    expect(await k.rufe('database:paketImportOpen')).toEqual({ ok: false, canceled: true });
    const [, optionen] = k.dialog.showOpenDialog.mock.calls[0];
    expect(optionen).toMatchObject({
      title: 'database.paketImport.title',
      properties: ['openFile'],
    });
    expect(optionen.filters[0]).toEqual({
      name: 'database.paketExport.filterPaket',
      extensions: ['em4db'],
    });
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('liefert Vorgang, Dateinamen und Vorschau mit relativen Pfaden; geschrieben ist nichts', async () => {
    const a = await aufbau();
    const k = kanal(a);
    const vorher = bestand(a.wurzel);
    const antwort = await oeffne(k, await paket());
    // 4T-002775: Die Antwort nennt die Art des Dialogs.
    expect(antwort).toMatchObject({ ok: true, art: 'einlesen', datei: 'Library.em4db' });
    expect(antwort.vorgang).toMatch(UUID_V4);
    expect(antwort.vorschau.dateien.map((x) => x.pfad)).toContain('Personen/Ada.md');
    expect(antwort.vorschau.paket).toMatchObject({ name: 'Library', stand: 3 });
    expect(typeof antwort.vorschau.signatur).toBe('string');
    ohneAbsolutenPfad(antwort);
    expect(k.backlinks.ensureIndexForDemand).toHaveBeenCalledWith(null, '1:database', a.wurzel);
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('eine Abweisung der Vorschau trägt den Dateinamen und relative Pfade, aber keinen Vorgang', async () => {
    const a = await aufbau({
      vorher: (w) => lege(w, 'Alt/Steckbrief.md', steckbrief({ kennung: ANDERE })),
    });
    const antwort = await oeffne(kanal(a), await paket());
    expect(antwort).toEqual({
      ok: false,
      code: C.andereDatenbank,
      art: 'einlesen',
      steckbrief: 'Alt/Steckbrief.md',
      datei: 'Library.em4db',
    });
  });

  it('wechselt das Fenster während des Dialogs den Bereich, wird nicht geplant', async () => {
    const a = await aufbau();
    const k = kanal(a);
    k.zustand.quelle = await paket();
    k.dialog.showOpenDialog.mockImplementationOnce(async () => {
      k.zustand.wurzel = path.join(a.wurzel, 'anderswo');
      return { canceled: false, filePaths: [k.zustand.quelle] };
    });
    expect(await k.rufe('database:paketImportOpen', {})).toEqual({
      ok: false,
      code: C.unavailable,
    });
  });
});

describe('Anwenden und Schließen (E1, E7)', () => {
  it('liest ein und berichtet mit relativen Pfaden; ein zweites Anwenden gibt es nicht', async () => {
    const a = await aufbau();
    const k = kanal(a);
    const offen = await oeffne(k, await paket());
    const antwort = await k.rufe('database:paketImportApply', {
      vorgang: offen.vorgang,
      signatur: offen.vorschau.signatur,
    });
    expect(antwort.ok, JSON.stringify(antwort)).toBe(true);
    expect(antwort.bericht).toMatchObject({ rollenGesetzt: true });
    expect(antwort.bericht.dateien).toContain('Library Database.md');
    expect(antwort.bericht).not.toHaveProperty('ok');
    ohneAbsolutenPfad(antwort);
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001']);
    expect(text(a.wurzel, 'Library Database.md')).toBe(steckbrief());
    expect(
      await k.rufe('database:paketImportApply', {
        vorgang: offen.vorgang,
        signatur: offen.vorschau.signatur,
      }),
    ).toEqual({ ok: false, code: C.vorgangUnbekannt });
  });

  it('eine veraltete Signatur weist mit neuer Vorschau ab; mit ihr gelingt das Anwenden', async () => {
    const a = await aufbau();
    const k = kanal(a);
    const offen = await oeffne(k, await paket());
    lege(a.wurzel, 'Eigenes/Neu.md', '# Neu\n');
    await a.index.fuelle(a.wurzel);
    const vorher = bestand(a.wurzel);
    const alt = await k.rufe('database:paketImportApply', {
      vorgang: offen.vorgang,
      signatur: 'veraltet',
    });
    expect(alt).toMatchObject({ ok: false, code: C.standGeaendert });
    expect(bestand(a.wurzel)).toEqual(vorher);
    ohneAbsolutenPfad(alt);
    const neu = await k.rufe('database:paketImportApply', {
      vorgang: offen.vorgang,
      signatur: alt.vorschau.signatur,
    });
    expect(neu.ok, JSON.stringify(neu)).toBe(true);
  });

  it('ein fremdes Fenster, ein anderer Bereich und eine unbekannte Kennung erreichen den Vorgang nicht', async () => {
    const a = await aufbau();
    const k = kanal(a);
    const offen = await oeffne(k, await paket());
    const params = { vorgang: offen.vorgang, signatur: offen.vorschau.signatur };
    expect(await k.rufe('database:paketImportApply', params, 2)).toEqual({
      ok: false,
      code: C.vorgangUnbekannt,
    });
    expect(await k.rufe('database:paketImportClose', { vorgang: offen.vorgang }, 2)).toEqual({
      ok: false,
      code: C.vorgangUnbekannt,
    });
    k.zustand.wurzel = path.join(a.wurzel, 'anderswo');
    expect(await k.rufe('database:paketImportApply', params)).toEqual({
      ok: false,
      code: C.vorgangUnbekannt,
    });
    k.zustand.wurzel = a.wurzel;
    expect(
      await k.rufe('database:paketImportApply', { ...params, vorgang: 'gibt-es-nicht' }),
    ).toEqual({ ok: false, code: C.vorgangUnbekannt });
    expect(da(a.wurzel, 'Library.md')).toBe(false);
  });

  it('ein zweiter Klick während des ersten Anwendens schreibt nicht', async () => {
    const a = await aufbau();
    const k = kanal(a);
    const offen = await oeffne(k, await paket());
    const params = { vorgang: offen.vorgang, signatur: offen.vorschau.signatur };
    const [erster, zweiter] = await Promise.all([
      k.rufe('database:paketImportApply', params),
      k.rufe('database:paketImportApply', params),
    ]);
    expect(erster.ok, JSON.stringify(erster)).toBe(true);
    expect(zweiter).toEqual({ ok: false, code: C.einlesenLaeuft });
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001']);
  });

  it('Schließen gibt den Vorgang frei; das Schließen des Fensters ebenso', async () => {
    const a = await aufbau();
    const k = kanal(a);
    const paketPfad = await paket();
    const erster = await oeffne(k, paketPfad);
    expect(await k.rufe('database:paketImportClose', { vorgang: erster.vorgang })).toEqual({
      ok: true,
    });
    expect(await k.rufe('database:paketImportClose', { vorgang: erster.vorgang })).toEqual({
      ok: false,
      code: C.vorgangUnbekannt,
    });
    const zweiter = await oeffne(k, paketPfad, 3);
    k.senderFuer(3).schliesse();
    expect(
      await k.rufe(
        'database:paketImportApply',
        { vorgang: zweiter.vorgang, signatur: zweiter.vorschau.signatur },
        3,
      ),
    ).toEqual({ ok: false, code: C.vorgangUnbekannt });
    expect(da(a.wurzel, 'Library.md')).toBe(false);
  });

  it(`je Fenster höchstens ${VORGAENGE_JE_FENSTER} offene Vorgänge; der älteste weicht`, async () => {
    const a = await aufbau();
    const k = kanal(a);
    const paketPfad = await paket();
    const offen = [];
    for (let i = 0; i <= VORGAENGE_JE_FENSTER; i += 1) offen.push(await oeffne(k, paketPfad));
    expect(await k.rufe('database:paketImportClose', { vorgang: offen[0].vorgang })).toEqual({
      ok: false,
      code: C.vorgangUnbekannt,
    });
    for (const o of offen.slice(1))
      expect(await k.rufe('database:paketImportClose', { vorgang: o.vorgang })).toEqual({
        ok: true,
      });
  });

  it('die Lagen eines abgewiesenen zweiten Schritts tragen relative Pfade', async () => {
    const a = await aufbau({
      schnittstelle: (_echt, wurzel) => ({
        fuehreAuftragAus: async () => ({
          ok: false,
          code: 'abgewiesen',
          lagen: [{ grund: 'test', datei: datei(wurzel, 'Personen/Ada.md'), position: 3 }],
        }),
      }),
    });
    const k = kanal(a);
    const offen = await oeffne(k, await paket());
    const antwort = await k.rufe('database:paketImportApply', {
      vorgang: offen.vorgang,
      signatur: offen.vorschau.signatur,
    });
    expect(antwort).toMatchObject({
      ok: false,
      code: C.datenAbgewiesen,
      lagen: [{ grund: 'test', datei: 'Personen/Ada.md', position: 3 }],
      rueckweg: { ok: true },
    });
    ohneAbsolutenPfad(antwort);
    expect(da(a.wurzel, 'Library.md')).toBe(false);
  });
});

// Die Übersicht am echten Kanal des Datenbank-Moduls, mit derselben Sicht wie
// das Einlesen und demselben Einlesen.
function uebersicht(a, { aktiv = true, einlesen = a.einlesen } = {}) {
  const kanaele = new Map();
  registerDatabaseIpc((k, fn) => kanaele.set(k, fn), {
    areaRootForEvent: () => a.wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => ({
        status: 'ready',
        meta: { wurzel: a.wurzel },
        sicht: a.index.tabellenSicht(a.wurzel).sicht,
      }),
      bufferTextFor: () => null,
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    schreibSchnittstelle: { fuehreAuftragAus: vi.fn(), eroeffneNeuanlage: vi.fn() },
    datenbankAktiv: () => aktiv,
    paketEinlesen: einlesen,
  });
  return () => kanaele.get('database:overview')({ sender: { id: 1 } }, {});
}

describe('Handgriffe und Übersicht zu einer liegengebliebenen Marke (E5, E6)', () => {
  it('Phase rollen: die Übersicht nennt die Marke, «Rollen des Pakets setzen» schließt ab', async () => {
    let scheitern = true;
    const a = await aufbau({
      klammer: (echt) => async (auftrag) => {
        const vorbereitet = await auftrag.vorbereiten();
        const ersetzt = vorbereitet.plan.dateien.some(
          (x) => x.tabelle === 'Library Database.md' && x.anlegen !== true,
        );
        if (ersetzt && scheitern) return { ok: false, code: 'test', lagen: [] };
        return echt.fuehreAuftragDurch({ ...auftrag, vorbereiten: async () => vorbereitet });
      },
    });
    const k = kanal(a);
    const offen = await oeffne(k, await paket());
    const antwort = await k.rufe('database:paketImportApply', {
      vorgang: offen.vorgang,
      signatur: offen.vorschau.signatur,
    });
    expect(antwort).toMatchObject({ ok: false, code: C.rollenNichtGesetzt });
    // Die Datensätze stehen; ein zweites Anwenden desselben Vorgangs gibt es nicht.
    expect(
      await k.rufe('database:paketImportApply', {
        vorgang: offen.vorgang,
        signatur: offen.vorschau.signatur,
      }),
    ).toEqual({ ok: false, code: C.vorgangUnbekannt });

    const ueberblick = await uebersicht(a)();
    expect(ueberblick.einlesen).toHaveLength(1);
    const [marke] = ueberblick.einlesen;
    expect(marke).toMatchObject({
      phase: PHASEN.rollen,
      laeuft: false,
      unlesbar: false,
      paket: { name: 'Library', stand: 3 },
    });
    ohneAbsolutenPfad(ueberblick.einlesen);
    // Bei geschlossenem Tor trägt die Übersicht keine Marke.
    expect(await uebersicht(a, { aktiv: false })()).not.toHaveProperty('einlesen');

    expect(await k.rufe('database:paketImportRueckweg', { marke: marke.vorgang })).toMatchObject({
      ok: false,
      code: C.markeUnbekannt,
    });
    scheitern = false;
    expect(await k.rufe('database:paketImportFortsetzen', { marke: marke.vorgang })).toEqual({
      ok: true,
    });
    expect(text(a.wurzel, 'Library Database.md')).toBe(steckbrief());
    expect(await uebersicht(a)()).not.toHaveProperty('einlesen');
  });

  it('Phase struktur aus einem anderen Prozess: «Einlesen zurücknehmen» entfernt alles Angelegte', async () => {
    let freigeben;
    let angekommen;
    const da2 = new Promise((fertig) => {
      angekommen = fertig;
    });
    const a = await aufbau({
      schnittstelle: () => ({
        fuehreAuftragAus: () => {
          angekommen();
          return new Promise((fertig) => {
            freigeben = fertig;
          });
        },
      }),
    });
    const hier = kanal(a);
    const offen = await oeffne(hier, await paket());
    const lauf = hier.rufe('database:paketImportApply', {
      vorgang: offen.vorgang,
      signatur: offen.vorschau.signatur,
    });
    await da2;
    // Im eigenen Prozess läuft das Einlesen noch: Die Übersicht sagt es, der
    // Handgriff steht nicht.
    const [eigen] = (await uebersicht(a)()).einlesen;
    expect(eigen).toMatchObject({ phase: PHASEN.struktur, laeuft: true });
    expect(await hier.rufe('database:paketImportRueckweg', { marke: eigen.vorgang })).toEqual({
      ok: false,
      code: C.einlesenLaeuft,
    });

    const anderer = a.anderer();
    const dort = kanal(a, { einlesen: anderer });
    const [fremd] = (await uebersicht(a, { einlesen: anderer })()).einlesen;
    expect(fremd).toMatchObject({ phase: PHASEN.struktur, laeuft: false });
    const zurueck = await dort.rufe('database:paketImportRueckweg', { marke: fremd.vorgang });
    expect(zurueck.ok, JSON.stringify(zurueck)).toBe(true);
    ohneAbsolutenPfad(zurueck);
    expect(da(a.wurzel, 'Library.md')).toBe(false);
    expect(da(a.wurzel, 'Personen')).toBe(false);
    expect(await uebersicht(a, { einlesen: anderer })()).not.toHaveProperty('einlesen');
    freigeben({ ok: false, code: 'abgebrochen', lagen: [] });
    expect(await lauf).toMatchObject({ ok: false, code: C.datenAbgewiesen });
  });

  it('«Hinweis entfernen» nimmt allein die Marke; ein zweites Mal ist sie unbekannt', async () => {
    const a = await aufbau({
      schnittstelle: (_echt, wurzel) => ({
        fuehreAuftragAus: async () => {
          fs.appendFileSync(datei(wurzel, 'Library Form.md'), 'x\n');
          return { ok: false, code: 'abgewiesen', lagen: [] };
        },
      }),
    });
    const k = kanal(a);
    const offen = await oeffne(k, await paket());
    const antwort = await k.rufe('database:paketImportApply', {
      vorgang: offen.vorgang,
      signatur: offen.vorschau.signatur,
    });
    expect(antwort).toMatchObject({
      code: C.datenAbgewiesen,
      rueckweg: { ok: false, code: C.rueckwegUnvollstaendig },
    });
    expect(antwort.rueckweg.verblieben.map((x) => x.pfad)).toEqual(['Library Form.md']);
    const [marke] = (await uebersicht(a)()).einlesen;
    expect(await k.rufe('database:paketImportVerwerfen', { marke: marke.vorgang })).toEqual({
      ok: true,
    });
    expect(da(a.wurzel, 'Library Form.md')).toBe(true);
    expect(await k.rufe('database:paketImportVerwerfen', { marke: marke.vorgang })).toEqual({
      ok: false,
      code: C.markeUnbekannt,
    });
  });
});
