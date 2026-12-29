// 4T-003458 (Epic 3E-000500): Letzte Eingaben der Seitenleiste vor dem
// Schließen des Fensters (letzte-eingaben.js): anstoßen, warten, nachfragen.
// Die Felder selbst prüfen notiz-speichern-fehlschlag.test.js und
// block-eigenschaften-speichern-fehlschlag.test.js, den Schließ-Weg
// reiter-schliessen-nachbar.test.js.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

let modul;
let frage;

// Ein Auftrag, den der Prüffall beantwortet.
function auftrag() {
  let erfuelle;
  let verwirf;
  const lauf = new Promise((ja, nein) => {
    erfuelle = ja;
    verwirf = nein;
  });
  return { lauf, erfuelle, verwirf };
}

// Stand eines Versprechens nach allem, was ohne Uhr noch geschieht.
async function stand(versprechen) {
  let wert = 'wartet';
  versprechen.then((w) => (wert = w));
  await vi.advanceTimersByTimeAsync(0);
  return wert;
}

const NOTIZ = { schluessel: 'notiz a', titelKey: 'notes.title', pfad: 'C:/a.md' };
const BLOCK = { schluessel: 'block a', titelKey: 'blockProps.title', pfad: 'C:/a.md' };
const gefragt = (eingabe, grundKey = 'save.writeOther') => ({
  titelKey: eingabe.titelKey,
  pfad: eingabe.pfad,
  grundKey,
});
const FEHLER = { ok: false, code: 'busy' };

// Meldet ein Feld an, das bei jedem Anstoß die nächste Antwort liefert und
// nach der letzten nichts mehr zu schreiben hat.
function feld(eingabe, ...antworten) {
  const schreibe = vi.fn(async () => antworten.shift());
  modul.meldeLetzteEingabenAn(() => {
    if (antworten.length > 0) modul.verfolgeSchreiben(schreibe, eingabe);
  });
  return schreibe;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  modul = await import('../../../src/renderer/modules/app/letzte-eingaben.js');
  frage = vi.fn(async () => 'cancel');
});
afterEach(() => vi.useRealTimers());

describe('Letzte Eingaben vor dem Schließen: warten (4T-003458)', () => {
  it('ohne Eingabe wartet und fragt nichts', async () => {
    expect(await stand(modul.sichereLetzteEingaben(frage))).toBe(true);
    expect(frage).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stößt jedes Feld an und wartet auf seine Antwort', async () => {
    const a = auftrag();
    const b = auftrag();
    let offen = true;
    modul.meldeLetzteEingabenAn(() => offen && modul.verfolgeSchreiben(() => a.lauf, NOTIZ));
    modul.meldeLetzteEingabenAn(() => offen && modul.verfolgeSchreiben(() => b.lauf, BLOCK));
    const fertig = modul.sichereLetzteEingaben(frage);
    offen = false;
    a.erfuelle({ ok: true });
    expect(await stand(fertig)).toBe('wartet');
    b.erfuelle({ ok: true });
    expect(await stand(fertig)).toBe(true);
    expect(frage).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('wartet auch auf ein Schreiben, das schon vorher lief', async () => {
    const a = auftrag();
    modul.verfolgeSchreiben(() => a.lauf, NOTIZ);
    const fertig = modul.sichereLetzteEingaben(frage);
    expect(await stand(fertig)).toBe('wartet');
    a.erfuelle({ ok: true });
    expect(await stand(fertig)).toBe(true);
  });

  it('schreibt auch, was während des Wartens getippt wird', async () => {
    const schreibe = feld(NOTIZ, { ok: true }, { ok: true });
    expect(await stand(modul.sichereLetzteEingaben(frage))).toBe(true);
    expect(schreibe).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['gelingt', { ok: true }],
    ['scheitert', FEHLER],
  ])(
    'der überholte Auftrag %s während des Wartens: es zählt nur der neuere',
    async (_t, antwort) => {
      const alt = auftrag();
      const neu = auftrag();
      modul.verfolgeSchreiben(() => alt.lauf, NOTIZ);
      const fertig = modul.sichereLetzteEingaben(frage);
      modul.verfolgeSchreiben(() => neu.lauf, NOTIZ);
      alt.erfuelle(antwort);
      expect(await stand(fertig)).toBe('wartet');
      expect(frage).not.toHaveBeenCalled();
      neu.erfuelle({ ok: true });
      expect(await stand(fertig)).toBe(true);
      expect(frage).not.toHaveBeenCalled();
    },
  );

  it('der neuere Auftrag scheitert, nachdem er den gewarteten überholt hat: Rückfrage', async () => {
    const alt = auftrag();
    const neu = auftrag();
    modul.verfolgeSchreiben(() => alt.lauf, NOTIZ);
    const fertig = modul.sichereLetzteEingaben(frage);
    modul.verfolgeSchreiben(() => neu.lauf, NOTIZ);
    alt.erfuelle({ ok: true });
    neu.erfuelle(FEHLER);
    expect(await stand(fertig)).toBe(false);
    expect(frage.mock.calls).toEqual([[[gefragt(NOTIZ, 'save.writeBusyFile')]]]);
  });

  it('läuft der neuere Auftrag bei Fristablauf noch, nennt die Rückfrage nicht den Grund des alten', async () => {
    const alt = auftrag();
    modul.verfolgeSchreiben(() => alt.lauf, NOTIZ);
    modul.verfolgeSchreiben(() => auftrag().lauf, BLOCK);
    const fertig = modul.sichereLetzteEingaben(frage);
    modul.verfolgeSchreiben(() => auftrag().lauf, NOTIZ);
    alt.erfuelle(FEHLER);
    expect(await stand(fertig)).toBe('wartet');
    vi.advanceTimersByTime(modul.SICHERUNGS_FRIST_MS);
    expect(await stand(fertig)).toBe(false);
    expect(frage.mock.calls).toEqual([
      [[gefragt(NOTIZ, 'save.writeOther'), gefragt(BLOCK, 'save.writeOther')]],
    ]);
  });

  it('ein Feld, dessen Anstoß wirft, hält das nächste nicht auf', async () => {
    const melde = vi.spyOn(console, 'error').mockImplementation(() => {});
    const zweites = vi.fn();
    modul.meldeLetzteEingabenAn(() => {
      throw new Error('defekt');
    });
    modul.meldeLetzteEingabenAn(zweites);
    expect(await stand(modul.sichereLetzteEingaben(frage))).toBe(true);
    expect(zweites).toHaveBeenCalledTimes(1);
    expect(melde).toHaveBeenCalledTimes(1);
    melde.mockRestore();
  });

  it('ein Auftrag ohne Eingabe wird abgewartet, aber nicht nachgefragt', async () => {
    const a = auftrag();
    modul.verfolgeSchreiben(() => a.lauf);
    const fertig = modul.sichereLetzteEingaben(frage);
    expect(await stand(fertig)).toBe('wartet');
    a.erfuelle(FEHLER);
    expect(await stand(fertig)).toBe(true);
    expect(frage).not.toHaveBeenCalled();
  });
});

describe('Letzte Eingaben vor dem Schließen: Rückfrage (4T-003458)', () => {
  it.each([
    ['abgelehnt', () => Promise.resolve(FEHLER), 'save.writeBusyFile'],
    ['geworfen', () => Promise.reject(new Error('weg')), 'save.writeOther'],
  ])('ein Schreiben scheitert (%s): das Fenster fragt nach', async (_t, schreibe, grund) => {
    modul.verfolgeSchreiben(schreibe, NOTIZ).catch(() => {});
    expect(await stand(modul.sichereLetzteEingaben(frage))).toBe(false);
    expect(frage.mock.calls).toEqual([[[gefragt(NOTIZ, grund)]]]);
  });

  it('ein Schreiben ohne Antwort führt nach der Frist zur Rückfrage', async () => {
    modul.verfolgeSchreiben(() => auftrag().lauf, NOTIZ);
    const fertig = modul.sichereLetzteEingaben(frage);
    await vi.advanceTimersByTimeAsync(modul.SICHERUNGS_FRIST_MS - 1);
    expect(frage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await stand(fertig)).toBe(false);
    expect(frage.mock.calls).toEqual([[[gefragt(NOTIZ)]]]);
  });

  it('eine Rückfrage nennt alle betroffenen Eingaben', async () => {
    feld(NOTIZ, FEHLER);
    feld(BLOCK, FEHLER);
    await stand(modul.sichereLetzteEingaben(frage));
    expect(frage.mock.calls).toEqual([
      [[gefragt(NOTIZ, 'save.writeBusyFile'), gefragt(BLOCK, 'save.writeBusyFile')]],
    ]);
  });

  it('«Speichern» schreibt denselben Text erneut und fragt, bis es gelingt', async () => {
    const antworten = [FEHLER, FEHLER, { ok: true }];
    const schreibe = vi.fn(async () => antworten.shift());
    modul.verfolgeSchreiben(schreibe, NOTIZ);
    frage.mockResolvedValue('save');
    expect(await stand(modul.sichereLetzteEingaben(frage))).toBe(true);
    expect(frage).toHaveBeenCalledTimes(2);
    expect(schreibe).toHaveBeenCalledTimes(3);
  });

  it('«Verwerfen» schließt, auch wenn das Feld es noch einmal versucht', async () => {
    feld(NOTIZ, FEHLER, FEHLER, FEHLER);
    frage.mockResolvedValue('discard');
    expect(await stand(modul.sichereLetzteEingaben(frage))).toBe(true);
    expect(frage).toHaveBeenCalledTimes(1);
  });

  it('«Verwerfen» wartet nicht noch einmal auf ein hängendes Schreiben', async () => {
    modul.verfolgeSchreiben(() => auftrag().lauf, NOTIZ);
    frage.mockResolvedValue('discard');
    const fertig = modul.sichereLetzteEingaben(frage);
    await vi.advanceTimersByTimeAsync(modul.SICHERUNGS_FRIST_MS);
    expect(await stand(fertig)).toBe(true);
  });

  it('nach «Abbrechen» fragt das nächste Schließen wieder', async () => {
    modul.verfolgeSchreiben(async () => FEHLER, NOTIZ);
    expect(await stand(modul.sichereLetzteEingaben(frage))).toBe(false);
    expect(await stand(modul.sichereLetzteEingaben(frage))).toBe(false);
    expect(frage).toHaveBeenCalledTimes(2);
  });

  it('nach «Abbrechen» erledigt ein späteres gelungenes Schreiben die Rückfrage', async () => {
    modul.verfolgeSchreiben(async () => FEHLER, NOTIZ);
    await stand(modul.sichereLetzteEingaben(frage));
    modul.verfolgeSchreiben(async () => ({ ok: true }), NOTIZ);
    expect(await stand(modul.sichereLetzteEingaben(frage))).toBe(true);
    expect(frage).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['kurz vor dem Schließen', 0, 1],
    ['lange vor dem Schließen', 1, 0],
  ])('ein Fehlschlag %s', async (_t, zusatz, fragen) => {
    modul.verfolgeSchreiben(async () => FEHLER, NOTIZ);
    await vi.advanceTimersByTimeAsync(modul.RUECKBLICK_MS + zusatz);
    await stand(modul.sichereLetzteEingaben(frage));
    expect(frage).toHaveBeenCalledTimes(fragen);
  });

  it('ein Fehlschlag während der Rückfragen zu Dokumenten zählt mit', async () => {
    const beginn = Date.now();
    modul.verfolgeSchreiben(async () => FEHLER, NOTIZ);
    await vi.advanceTimersByTimeAsync(60000);
    expect(await stand(modul.sichereLetzteEingaben(frage, beginn))).toBe(false);
    expect(frage).toHaveBeenCalledTimes(1);
  });

  it('nur der jüngste Auftrag eines Feldes zählt', async () => {
    const alt = auftrag();
    modul.verfolgeSchreiben(() => alt.lauf, NOTIZ);
    modul.verfolgeSchreiben(async () => ({ ok: true }), NOTIZ);
    const fertig = modul.sichereLetzteEingaben(frage);
    alt.erfuelle(FEHLER);
    expect(await stand(fertig)).toBe(true);
    expect(frage).not.toHaveBeenCalled();
  });
});
