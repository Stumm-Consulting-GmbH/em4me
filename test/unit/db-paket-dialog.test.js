// @vitest-environment jsdom
// 4T-002769 (Epic 3E-000269, Story 4S-001241, Entwurf A6, A7, A9, A10): Der
// Dialog des Ausgebens als Paket am Modul der Oberfläche, mit gefälschter
// Brücke und ohne Browser.
//
// Geprüft wird, was der Anwender sieht und was an den Kanal geht: die Wahl mit
// fest enthaltenen Dateien, Daten je Tabelle und weiteren Dokumenten, alle
// Haken in der Vorgabe nicht gesetzt (F2 A, F3 A), die beiden Kurzwahlen, die
// Schema-Version zur Bestätigung (A6), der feste Text der Änderungsbelege
// (A10), die Sperre bei ungespeichertem Steckbrief (A5), der Weg der
// Bestätigung mit «Abbrechen» als Vorgabe (A7), der Bericht (A9) und die Sätze
// zu den übrigen Codes. Mit geladenem deutschen Katalog, damit der Wortlaut
// verglichen wird und ein unbekannter Schlüssel auffiele.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './renderer/api-stub.js';
import DE from '../../src/i18n/de.json';

const anfragen = [];
function antworte(name, antwort) {
  window.api[name] = async (params) => {
    anfragen.push([name, params]);
    return typeof antwort === 'function' ? antwort(params) : antwort;
  };
}

{
  const vorher = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => DE });
  try {
    const i18n = await import('../../src/renderer/i18n.js');
    await i18n.loadTranslations('de');
  } finally {
    globalThis.fetch = vorher;
  }
}

const modul = await import('../../src/renderer/modules/database/paket-export.js');
const {
  zeigePaketDialog,
  datenbankAlsPaketAusgeben,
  meldungText,
  OHNE_BELEGE,
  VOLLE_BELEGE,
  ERSETZTE_BELEGE,
  BELEG_WEGE,
} = modul;
const lebenszyklus = await import('../../src/renderer/modules/extensions/extension-lifecycle.js');

const P = 'database.paketExport.';
const satz = (key, werte = {}) => {
  let text = DE[key];
  expect(text, key).toBeTypeOf('string');
  for (const [platz, wert] of Object.entries(werte))
    text = text.split(`{${platz}}`).join(String(wert));
  return text;
};
const zahl = (key, n, werte = {}) => satz(`${key}.${n === 1 ? 'one' : 'other'}`, { n, ...werte });

function wahlListe(mehr = {}) {
  return {
    ok: true,
    signatur: 'sig-1',
    name: 'Bibliothek',
    schemaVersion: '1.0',
    naechsterStand: 1,
    steckbrief: 'Datenbank.md',
    tabellen: [
      { name: 'Library', pfad: 'Library.md', datensaetze: 2, form: 'tabelle' },
      { name: 'Autoren', pfad: 'Autoren/Autoren.md', datensaetze: 1, form: 'kartei' },
    ],
    masken: ['Library-Maske.md'],
    abfragen: ['Abfragen/Alle.md'],
    weitere: [
      { pfad: 'Notizen.md', art: 'dokument' },
      { pfad: 'Bilder/Logo.png', art: 'bild' },
    ],
    ungespeichert: [],
    steckbriefUngespeichert: false,
    ...mehr,
  };
}

const BERICHT = {
  pfad: 'C:\\Ablage\\Bibliothek-1.em4db',
  datei: 'Bibliothek-1.em4db',
  kennung: '0b7e1f9c-2a6d-4f3b-9c1e-5d8a7b6c4e21',
  stand: 1,
  tabellenMitDaten: 1,
  tabellenOhneDaten: 1,
  datensaetze: 2,
  weitereDokumente: 1,
  bilder: 0,
  aenderungsbelege: 'none',
  zuordnungNichtEnthalten: true,
};

async function auslaufen() {
  for (let i = 0; i < 4; i++) await new Promise((fertig) => setTimeout(fertig, 0));
}

const dialog = () => document.querySelector('.db-paket-export-modal');
const q = (sel) => dialog().querySelector(sel);
const qa = (sel) => [...dialog().querySelectorAll(sel)];
const exportAufrufe = () => anfragen.filter(([name]) => name === 'databaseExportPaket');
const texte = (sel) => qa(sel).map((k) => k.textContent);

// Öffnet den Dialog zur Wahl-Liste; zurück kommt ein Objekt mit dem Versprechen seines
// Schlusses (ein nacktes Versprechen würde aus der async-Funktion heraus abgewartet).
async function oeffne(wahl = wahlListe()) {
  const offen = zeigePaketDialog(wahl);
  await auslaufen();
  return { schluss: offen };
}

function setze(pfad) {
  const feld = qa('.db-paket-export-table, .db-paket-export-other').find(
    (f) => f.dataset.pfad === pfad,
  );
  feld.click();
}

beforeEach(() => {
  anfragen.length = 0;
  lebenszyklus.resetExtensionStateForTests();
});

afterEach(async () => {
  // Ein offener Dialog wird über Escape geschlossen, damit kein Fall den nächsten sieht.
  for (let i = 0; i < 3 && dialog(); i++) {
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await auslaufen();
  }
  document.querySelectorAll('.db-paket-export-modal').forEach((m) => m.remove());
});

// --- Darstellung der Wahl ----------------------------------------------------

describe('Paket ausgeben: die Wahl (Schritte 1, 2 und 5)', () => {
  it('nennt die Dateien der Datenbank als fest enthalten, ohne Haken', async () => {
    await oeffne();
    expect(texte('.db-paket-export-fixed-list li')).toEqual([
      'Datenbank.md',
      'Library.md',
      'Autoren/Autoren.md',
      'Library-Maske.md',
      'Abfragen/Alle.md',
    ]);
    expect(qa('.db-paket-export-fixed input')).toHaveLength(0);
    expect(q('.db-paket-export-name').textContent).toBe(
      satz(`${P}databaseLabel`, { name: 'Bibliothek' }),
    );
  });

  it('zeigt je Tabelle die Zahl der Datensätze und je weitere Datei einen Haken, keiner gesetzt', async () => {
    await oeffne();
    const tabellen = qa('.db-paket-export-table');
    expect(tabellen.map((f) => f.dataset.pfad)).toEqual(['Library.md', 'Autoren/Autoren.md']);
    expect(tabellen.every((f) => f.type === 'checkbox' && f.checked === false)).toBe(true);
    expect(tabellen.map((f) => f.closest('label').textContent)).toEqual([
      zahl(`${P}tableLine`, 2, { tabelle: 'Library' }),
      zahl(`${P}tableLine`, 1, { tabelle: 'Autoren' }),
    ]);
    const weitere = qa('.db-paket-export-other');
    expect(weitere.map((f) => f.dataset.pfad)).toEqual(['Notizen.md', 'Bilder/Logo.png']);
    expect(weitere.every((f) => f.checked === false)).toBe(true);
    expect(weitere.map((f) => f.closest('label').textContent)).toEqual([
      'Notizen.md',
      satz(`${P}imageLine`, { pfad: 'Bilder/Logo.png' }),
    ]);
  });

  it('ohne weitere Dateien steht der Satz dazu und kein Haken', async () => {
    await oeffne(wahlListe({ weitere: [] }));
    expect(qa('.db-paket-export-other')).toHaveLength(0);
    expect(q('.db-paket-export-others-empty').textContent).toBe(DE[`${P}othersEmpty`]);
  });

  it('zeigt die Schema-Version zur Bestätigung ohne Eingabefeld und sagt, wo sie zu ändern ist', async () => {
    await oeffne();
    expect(q('.db-paket-export-version').textContent).toBe(
      satz(`${P}versionLabel`, { version: '1.0' }),
    );
    expect(q('.db-paket-export-version-hint').textContent).toBe(DE[`${P}versionHint`]);
    expect(qa('input[type="text"], textarea')).toHaveLength(0);
  });

  it('ohne Schema-Version steht der Hinweis, dass keine gesetzt ist', async () => {
    await oeffne(wahlListe({ schemaVersion: '' }));
    expect(q('.db-paket-export-version').textContent).toBe(DE[`${P}versionNone`]);
  });

  it('nennt den nächsten Stand; ohne Kennung den Satz zum ersten Ausgeben, mit Kennung den anderen', async () => {
    await oeffne();
    expect(q('.db-paket-export-revision').textContent).toBe(
      satz(`${P}revisionLabel`, { stand: 1 }),
    );
    expect(q('.db-paket-export-revision-hint').textContent).toBe(DE[`${P}firstExport`]);
    dialog().remove();
    await oeffne(wahlListe({ kennung: BERICHT.kennung, naechsterStand: 4 }));
    expect(q('.db-paket-export-revision').textContent).toBe(
      satz(`${P}revisionLabel`, { stand: 4 }),
    );
    expect(q('.db-paket-export-revision-hint').textContent).toBe(DE[`${P}revisionHint`]);
  });

  // 4T-002770 (B5, AK5): drei Wege der Änderungsbelege statt des festen Texts.
  const wege = () => qa('.db-paket-export-change-record');
  const weg = (wert) => wege().find((f) => f.value === wert);
  const belegHinweis = () => q('.db-paket-export-change-records-hint');

  it('bietet drei Wege der Änderungsbelege an, «ohne» ist die Vorgabe und die übrigen gesperrt', async () => {
    await oeffne();
    const gruppe = q('.db-paket-export-change-records');
    expect(gruppe.getAttribute('role')).toBe('radiogroup');
    expect(document.getElementById(gruppe.getAttribute('aria-labelledby')).textContent).toBe(
      'Änderungsbelege',
    );
    expect(wege().map((f) => [f.value, f.type, f.checked, f.disabled])).toEqual([
      ['none', 'radio', true, false],
      ['full', 'radio', false, true],
      ['anonymized', 'radio', false, true],
    ]);
    expect(texte('.db-paket-export-change-records label')).toEqual([
      'ohne Änderungsbelege',
      'mit Änderungsbelegen',
      'mit Änderungsbelegen und ersetzten Namen',
    ]);
    expect(belegHinweis().textContent).toBe(DE[`${P}changeRecordsNeedsData`]);
    expect(q('.db-paket-export-users').textContent).toBe(DE[`${P}usersHint`]);
    expect([OHNE_BELEGE, VOLLE_BELEGE, ERSETZTE_BELEGE]).toEqual(['none', 'full', 'anonymized']);
    expect(BELEG_WEGE.map((w) => [w.wert, w.mitDaten])).toEqual([
      ['none', false],
      ['full', true],
      ['anonymized', true],
    ]);
    expect(Object.isFrozen(BELEG_WEGE)).toBe(true);
  });

  it('gibt die Wege mit dem ersten Haken frei und nennt je Weg seinen Hinweis', async () => {
    await oeffne();
    setze('Library.md');
    expect(wege().map((f) => f.disabled)).toEqual([false, false, false]);
    expect(belegHinweis().hidden).toBe(true);
    weg('full').click();
    expect(belegHinweis().textContent).toBe(DE[`${P}changeRecordsFullHint`]);
    weg('anonymized').click();
    expect(weg('anonymized').checked).toBe(true);
    expect(belegHinweis().textContent).toBe(DE[`${P}changeRecordsAnonymizedHint`]);
    // Die Hinweise nennen kein Kürzel der Platzhalter.
    for (const key of ['changeRecordsFullHint', 'changeRecordsAnonymizedHint'])
      expect(DE[`${P}${key}`]).not.toMatch(/user-|host-/);
  });

  it('springt auf «ohne», wenn der letzte Haken fällt, auch über «Keine»', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'abgebrochen' });
    await oeffne();
    setze('Library.md');
    setze('Autoren/Autoren.md');
    weg('anonymized').click();
    setze('Library.md');
    expect(weg('anonymized').checked).toBe(true);
    setze('Autoren/Autoren.md');
    expect(weg('none').checked).toBe(true);
    expect(weg('anonymized').disabled).toBe(true);
    q('.db-paket-export-all').click();
    weg('full').click();
    q('.db-paket-export-none').click();
    expect(weg('none').checked).toBe(true);
    // Mit neuem Haken bleibt «ohne» gewählt, bis ein anderer Weg gewählt wird.
    setze('Library.md');
    expect(weg('none').checked).toBe(true);
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(exportAufrufe()[0][1].aenderungsbelege).toBe('none');
  });

  it('gibt den gewählten Weg an den Kanal', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'abgebrochen' });
    await oeffne();
    setze('Autoren/Autoren.md');
    weg('anonymized').click();
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(exportAufrufe()[0][1]).toMatchObject({
      tabellenMitDaten: ['Autoren/Autoren.md'],
      aenderungsbelege: 'anonymized',
    });
  });

  it('ist ein benannter Dialog mit benannten Gruppen; der Fokus steht auf dem ersten Haken', async () => {
    await oeffne();
    const inhalt = q('[role="dialog"]');
    expect(inhalt.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(inhalt.getAttribute('aria-labelledby')).textContent).toBe(
      DE[`${P}title`],
    );
    const gruppen = qa('[role="group"]');
    expect(gruppen).toHaveLength(3);
    for (const g of gruppen)
      expect(document.getElementById(g.getAttribute('aria-labelledby'))).not.toBeNull();
    expect(document.activeElement).toBe(qa('.db-paket-export-table')[0]);
  });
});

// --- Haken und Kurzwahlen ----------------------------------------------------

describe('Paket ausgeben: Haken und Kurzwahlen (F2 A, F3 A)', () => {
  it('ohne Wahl gehen keine Daten und keine weiteren Dateien an den Kanal', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'abgebrochen' });
    await oeffne();
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(exportAufrufe()).toEqual([
      [
        'databaseExportPaket',
        {
          tabellenMitDaten: [],
          weitere: [],
          aenderungsbelege: OHNE_BELEGE,
          signatur: 'sig-1',
          bestaetigt: false,
        },
      ],
    ]);
    expect(OHNE_BELEGE).toBe('none');
  });

  it('einzelne Haken gehen genau so an den Kanal', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'abgebrochen' });
    await oeffne();
    setze('Library.md');
    setze('Bilder/Logo.png');
    q('.db-paket-export-ok').click();
    await auslaufen();
    const [, params] = exportAufrufe()[0];
    expect(params.tabellenMitDaten).toEqual(['Library.md']);
    expect(params.weitere).toEqual(['Bilder/Logo.png']);
  });

  it('«Alle» setzt jede Tabelle, «Keine» keine; die weiteren Dateien bleiben unberührt', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'abgebrochen' });
    await oeffne();
    expect(q('.db-paket-export-all').textContent).toBe(DE[`${P}all`]);
    expect(q('.db-paket-export-none').textContent).toBe(DE[`${P}none`]);
    q('.db-paket-export-all').click();
    expect(qa('.db-paket-export-table').every((f) => f.checked)).toBe(true);
    expect(qa('.db-paket-export-other').some((f) => f.checked)).toBe(false);
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(exportAufrufe()[0][1].tabellenMitDaten).toEqual(['Library.md', 'Autoren/Autoren.md']);
    q('.db-paket-export-none').click();
    expect(qa('.db-paket-export-table').some((f) => f.checked)).toBe(false);
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(exportAufrufe()[1][1].tabellenMitDaten).toEqual([]);
  });
});

// --- Ungespeicherte Dateien ----------------------------------------------------

describe('Paket ausgeben: ungespeicherte Dateien (A5, Schritt 0 Punkt 7)', () => {
  it('ein ungespeicherter Steckbrief steht als Hinweis da und sperrt «Ausgeben…»', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'abgebrochen' });
    await oeffne(wahlListe({ ungespeichert: ['Datenbank.md'], steckbriefUngespeichert: true }));
    expect(q('.db-paket-export-unsaved-profile').textContent).toBe(DE[`${P}unsavedProfile`]);
    expect(q('.db-paket-export-ok').disabled).toBe(true);
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(exportAufrufe()).toHaveLength(0);
    // Die Liste der übrigen ungespeicherten Dateien nennt den Steckbrief nicht noch einmal.
    expect(q('.db-paket-export-unsaved')).toBeNull();
  });

  it('Gegenprobe: eine andere ungespeicherte Datei warnt, «Ausgeben…» bleibt frei', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'abgebrochen' });
    await oeffne(wahlListe({ ungespeichert: ['Library.md', 'Notizen.md'] }));
    expect(q('.db-paket-export-unsaved').textContent).toBe(
      satz(`${P}unsaved`, { dateien: 'Library.md, Notizen.md' }),
    );
    expect(q('.db-paket-export-unsaved-profile')).toBeNull();
    expect(q('.db-paket-export-ok').disabled).toBe(false);
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(exportAufrufe()).toHaveLength(1);
  });
});

// --- Bestätigung nach der Prüfung --------------------------------------------

const PRUEFUNG = {
  regelwidrig: 2,
  befundeGesamt: 13,
  tabellen: [
    {
      name: 'Library',
      pfad: 'Library.md',
      mitDaten: true,
      datensaetze: 2,
      regelwidrig: 2,
      befundeGesamt: 12,
      befunde: [
        { code: 'unbekannterCodeDesTests', id: 'r-00001', anzeige: 'Faust', tabelle: 'Library' },
        { code: 'nochEinCode', id: 'r-00002', tabelle: 'Library' },
      ],
    },
    {
      name: 'Autoren',
      pfad: 'Autoren/Autoren.md',
      mitDaten: false,
      datensaetze: 0,
      regelwidrig: 0,
      befundeGesamt: 0,
      befunde: [],
    },
  ],
  uebrige: { befundeGesamt: 1, befunde: [{ code: 'ohneTabelle' }] },
};

describe('Paket ausgeben: Bestätigung nach Befunden der Prüfung (A7)', () => {
  async function bisZurBestaetigung() {
    let zweiter = { ok: false, code: 'abgebrochen' };
    antworte('databaseExportPaket', (params) =>
      params.bestaetigt ? zweiter : { ok: false, code: 'bestaetigungNoetig', pruefung: PRUEFUNG },
    );
    const { schluss: offen } = await oeffne();
    setze('Library.md');
    q('.db-paket-export-ok').click();
    await auslaufen();
    return { offen, setzeZweiten: (a) => (zweiter = a) };
  }

  it('zeigt den Satz, je Tabelle die Zahl regelwidriger Datensätze und die ersten Befunde', async () => {
    await bisZurBestaetigung();
    const intro = q('.db-paket-export-check-intro');
    expect(intro.textContent).toBe(DE[`${P}checkIntro`]);
    expect(intro.getAttribute('role')).toBe('alert');
    expect(texte('.db-paket-export-check-line')).toEqual([
      zahl(`${P}checkTable`, 2, { tabelle: 'Library' }),
      zahl(`${P}checkOther`, 1),
    ]);
    // Ohne Satz im Katalog steht der Code; mit Datensatz davor Anzeige und Kennung.
    expect(texte('.db-paket-export-check-table .db-paket-export-check-findings li')).toEqual([
      satz(`${P}checkFindingLine`, {
        datensatz: 'Faust (r-00001)',
        grund: 'unbekannterCodeDesTests',
      }),
      satz(`${P}checkFindingLine`, { datensatz: 'r-00002', grund: 'nochEinCode' }),
    ]);
    expect(q('.db-paket-export-check-table .db-paket-export-check-more').textContent).toBe(
      zahl(`${P}checkMore`, 10),
    );
    // Eine Tabelle ohne Befund erscheint nicht.
    expect(dialog().textContent).not.toContain('Autoren:');
  });

  it('«Abbrechen» ist die Vorgabe und führt ohne zweiten Aufruf zurück in die Wahl, die Haken bleiben', async () => {
    await bisZurBestaetigung();
    const abbrechen = q('.db-paket-export-check-cancel');
    expect(abbrechen.textContent).toBe(DE['dialog.cancel']);
    expect(abbrechen.className).toContain('btn-primary');
    expect(q('.db-paket-export-confirm').className).not.toContain('btn-primary');
    expect(document.activeElement).toBe(abbrechen);
    abbrechen.click();
    await auslaufen();
    expect(q('.db-paket-export-check-intro')).toBeNull();
    expect(qa('.db-paket-export-table').map((f) => f.checked)).toEqual([true, false]);
    expect(exportAufrufe()).toHaveLength(1);
  });

  it('Escape in der Bestätigung führt ebenso zurück in die Wahl, der Dialog bleibt', async () => {
    await bisZurBestaetigung();
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await auslaufen();
    expect(dialog()).not.toBeNull();
    expect(q('.db-paket-export-ok')).not.toBeNull();
    expect(exportAufrufe()).toHaveLength(1);
  });

  it('«Trotzdem ausgeben…» ruft ein zweites Mal mit Bestätigung und derselben Wahl', async () => {
    const lage = await bisZurBestaetigung();
    lage.setzeZweiten({ ok: true, bericht: BERICHT });
    expect(q('.db-paket-export-confirm').textContent).toBe(DE[`${P}checkConfirm`]);
    q('.db-paket-export-confirm').click();
    await auslaufen();
    const [erster, zweiter] = exportAufrufe().map(([, p]) => p);
    expect(erster.bestaetigt).toBe(false);
    expect(zweiter).toEqual({ ...erster, bestaetigt: true });
    expect(q('.db-paket-export-report')).not.toBeNull();
  });
});

// --- Bericht -------------------------------------------------------------------

describe('Paket ausgeben: der Bericht (A9)', () => {
  it('nennt beim Weg mit ersetzten Namen die Variante und die Zahl der Platzhalter (4T-002770)', async () => {
    antworte('databaseExportPaket', {
      ok: true,
      bericht: {
        ...BERICHT,
        aenderungsbelege: 'anonymized',
        ersetztePersonen: 2,
        ersetzteRechner: 1,
      },
    });
    await oeffne();
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(texte('.db-paket-export-report li').slice(7)).toEqual([
      'Änderungsbelege: mit Änderungsbelegen und ersetzten Namen',
      '2 Personen durch Platzhalter ersetzt',
      '1 Rechner durch einen Platzhalter ersetzt',
      DE[`${P}report.users`],
    ]);
    expect(zahl(`${P}report.replacedPeople`, 1)).toBe('1 Person durch einen Platzhalter ersetzt');
    expect(zahl(`${P}report.replacedHosts`, 3)).toBe('3 Rechner durch Platzhalter ersetzt');
  });

  it('nennt beim Weg mit unveränderten Änderungsbelegen keine Zahl (4T-002770)', async () => {
    antworte('databaseExportPaket', {
      ok: true,
      bericht: { ...BERICHT, aenderungsbelege: 'full' },
    });
    await oeffne();
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(texte('.db-paket-export-report li').slice(7)).toEqual([
      'Änderungsbelege: mit Änderungsbelegen',
      DE[`${P}report.users`],
    ]);
  });

  it('nennt Pfad, Stand, Tabellen, Datensätze, weitere Dateien, Änderungsbelege und die Zuordnung', async () => {
    antworte('databaseExportPaket', { ok: true, bericht: BERICHT });
    const { schluss: offen } = await oeffne();
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(dialog().querySelector('h2').textContent).toBe(DE[`${P}reportTitle`]);
    expect(texte('.db-paket-export-report li')).toEqual([
      satz(`${P}report.file`, { pfad: BERICHT.pfad }),
      satz(`${P}report.revision`, { stand: 1 }),
      zahl(`${P}report.tablesWith`, 1),
      zahl(`${P}report.tablesWithout`, 1),
      zahl(`${P}report.records`, 2),
      zahl(`${P}report.documents`, 1),
      zahl(`${P}report.images`, 0),
      'Änderungsbelege: ohne Änderungsbelege',
      DE[`${P}report.users`],
    ]);
    const zu = q('.db-paket-export-close');
    expect(document.activeElement).toBe(zu);
    zu.click();
    expect(await offen).toBe(true);
    expect(dialog()).toBeNull();
  });
});

// --- Übrige Antworten des Kanals -----------------------------------------------

describe('Paket ausgeben: übrige Antworten des Kanals', () => {
  it('abgebrochen im Speichern-Dialog: still zurück in die Wahl, ohne Satz, Haken bleiben', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'abgebrochen' });
    await oeffne();
    setze('Notizen.md');
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(q('.db-paket-export-error').hidden).toBe(true);
    expect(qa('.db-paket-export-other').map((f) => f.checked)).toEqual([true, false]);
    expect(q('.db-paket-export-ok').disabled).toBe(false);
  });

  it('standGeaendert: die Wahl wird neu geladen, mit Satz; Haken bleiben nur für noch angebotene Dateien', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'standGeaendert' });
    antworte(
      'databasePaketWahl',
      wahlListe({ signatur: 'sig-2', weitere: [{ pfad: 'Bilder/Logo.png', art: 'bild' }] }),
    );
    await oeffne();
    setze('Library.md');
    setze('Notizen.md');
    setze('Bilder/Logo.png');
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(anfragen.map(([name]) => name)).toEqual(['databaseExportPaket', 'databasePaketWahl']);
    expect(q('.db-paket-export-changed').textContent).toBe(DE[`${P}changed`]);
    q('.db-paket-export-ok').click();
    await auslaufen();
    const [, params] = exportAufrufe()[1];
    expect(params).toMatchObject({
      signatur: 'sig-2',
      tabellenMitDaten: ['Library.md'],
      weitere: ['Bilder/Logo.png'],
    });
  });

  it('ein Code ohne eigenen Weg steht als Satz im Dialog; die Wahl bleibt', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'grenzen', grund: 'zuVieleDateien' });
    await oeffne();
    q('.db-paket-export-ok').click();
    await auslaufen();
    const fehler = q('.db-paket-export-error');
    expect(fehler.hidden).toBe(false);
    expect(fehler.getAttribute('role')).toBe('alert');
    expect(fehler.textContent).toBe(DE[`${P}error.grenzen`]);
    expect(q('.db-paket-export-ok').disabled).toBe(false);
  });

  it('schreibenFehlgeschlagen: neu geladen, der Satz nennt den vergebenen Stand', async () => {
    antworte('databaseExportPaket', { ok: false, code: 'schreibenFehlgeschlagen', stand: 3 });
    antworte('databasePaketWahl', wahlListe({ signatur: 'sig-3', naechsterStand: 4 }));
    await oeffne(wahlListe({ naechsterStand: 3 }));
    q('.db-paket-export-ok').click();
    await auslaufen();
    expect(q('.db-paket-export-revision').textContent).toBe(
      satz(`${P}revisionLabel`, { stand: 4 }),
    );
    expect(q('.db-paket-export-error').textContent).toBe(
      satz(`${P}error.schreibenFehlgeschlagen`, { stand: 3 }),
    );
  });

  it('Escape in der Wahl schließt ohne Aufruf und löst mit false auf', async () => {
    const { schluss: offen } = await oeffne();
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(await offen).toBe(false);
    expect(dialog()).toBeNull();
    expect(anfragen).toEqual([]);
  });
});

// --- Sätze zu den Codes --------------------------------------------------------

describe('Paket ausgeben: Sätze zu den Codes', () => {
  it('jeder Code des Kanals außer den Wegen der Oberfläche hat einen eigenen Satz', () => {
    for (const code of [
      'unavailable',
      'keineDatenbank',
      'lesenFehlgeschlagen',
      'steckbriefUngespeichert',
      'wahlUnbekannt',
      'grenzen',
      'kennungNichtSchreibbar',
      'belegeOhneDaten',
    ])
      expect(meldungText({ code }), code).toBe(DE[`${P}error.${code}`]);
    expect(meldungText({ code: 'mehrereSteckbriefe', pfade: ['a.md', 'b/c.md'] })).toBe(
      satz(`${P}error.mehrereSteckbriefe`, { dateien: 'a.md, b/c.md' }),
    );
    // 4T-002770: die Abweisungen des Wegs mit ersetzten Namen, je mit Pfad.
    for (const code of ['belegBeschaedigt', 'nameAusserhalbDerZellen', 'belegSelbstpruefung']) {
      const pfad = 'Personen/Ada.mddl';
      expect(meldungText({ code, pfad }), code).toBe(satz(`${P}error.${code}`, { pfad }));
      expect(meldungText({ code, pfad })).toContain(`«${pfad}»`);
    }
    expect(meldungText({ code: 'zusammenstellenAbgewiesen', pfad: 'Library.md' })).toBe(
      satz(`${P}error.zusammenstellenAbgewiesen`, { pfad: 'Library.md' }),
    );
  });

  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117).
  it('eine Datei, die nur dem Namen nach zu einer Tabelle gehört, steht im Satz', () => {
    const datei = 'Library•part-00002.md';
    const text = meldungText({ code: 'teilPasstNicht', pfad: `A/${datei}`, datei });
    expect(text).toBe(satz(`${P}error.teilPasstNicht`, { datei }));
    expect(text).toContain(`«${datei}»`);
  });

  it('ein Behälter in einer Zeile bekommt seinen eigenen Satz (A4)', () => {
    expect(
      meldungText({
        code: 'zusammenstellenAbgewiesen',
        grund: 'behaelterInline',
        pfad: 'Datenbank.md',
      }),
    ).toBe(satz(`${P}error.zusammenstellenInline`, { pfad: 'Datenbank.md' }));
    expect(
      meldungText({ code: 'zusammenstellenAbgewiesen', grund: 'keinUtf8', pfad: 'Maske.md' }),
    ).toBe(satz(`${P}error.zusammenstellenKeinUtf8`, { pfad: 'Maske.md' }));
  });

  it('unbekannter Code, fehlende Angabe und fehlende Antwort ergeben den allgemeinen Satz', () => {
    const allgemein = DE[`${P}error.unavailable`];
    expect(meldungText({ code: 'gibtEsNicht' })).toBe(allgemein);
    expect(meldungText({ code: 'zusammenstellenAbgewiesen' })).toBe(allgemein);
    expect(meldungText({ code: 'schreibenFehlgeschlagen' })).toBe(allgemein);
    expect(meldungText(null)).toBe(allgemein);
  });

  it('ein Pfad mit $& steht im Satz, wie er ist', () => {
    const pfad = "Liste $& $' $1.md";
    expect(meldungText({ code: 'zusammenstellenAbgewiesen', pfad })).toContain(`«${pfad}»`);
  });
});

// --- Einstieg ------------------------------------------------------------------

describe('Paket ausgeben: der Einstieg', () => {
  it('eine Abweisung der Wahl-Liste meldet sich in der Statuszeile, ohne Dialog', async () => {
    antworte('databasePaketWahl', { ok: false, code: 'keineDatenbank' });
    expect(await datenbankAlsPaketAusgeben()).toBe(false);
    expect(dialog()).toBeNull();
    expect(document.getElementById('statusbar-hint').textContent).toBe(
      DE[`${P}error.keineDatenbank`],
    );
  });

  it('eine geworfene Ausnahme der Brücke gilt als «nicht verfügbar»', async () => {
    window.api.databasePaketWahl = async () => {
      throw new Error('weg');
    };
    expect(await datenbankAlsPaketAusgeben()).toBe(false);
    expect(document.getElementById('statusbar-hint').textContent).toBe(DE[`${P}error.unavailable`]);
  });

  it('eine bereite Wahl-Liste öffnet den Dialog', async () => {
    antworte('databasePaketWahl', wahlListe());
    void datenbankAlsPaketAusgeben();
    await auslaufen();
    expect(dialog()).not.toBeNull();
    expect(anfragen.map(([name]) => name)).toEqual(['databasePaketWahl']);
  });
});
