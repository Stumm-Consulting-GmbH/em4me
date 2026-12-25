// @vitest-environment jsdom
// 4T-002771 (Epic 3E-000269, Entwurf E3, E5, E7): Der Dialog des Einlesens
// eines Pakets und die Hinweise der Übersicht zu liegengebliebenen Marken, am
// Modul der Oberfläche, mit gefälschter Brücke und ohne Browser.
//
// Geprüft wird, was der Anwender sieht und was an den Kanal geht: die Vorschau
// mit jeder Datei, den Datensätzen je Tabelle, den Rollen samt Vorgabe-Rolle
// (AK2, AK13) und den Hinweisen der Prüfung; der Weg über «Einlesen» mit der
// Signatur der Vorschau, die neu gebildete Vorschau nach geändertem Stand, der
// Bericht; die Abweisungen mit Dateien, Datensätzen, Lagen und Rückweg (AK3,
// AK5, AK7); der Einstieg; die Sätze zu den Codes; die Marken mit ihren
// Handgriffen (E5). Mit geladenem deutschen Katalog, damit der Wortlaut
// verglichen wird und ein unbekannter Schlüssel auffiele.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './renderer/api-stub.js';
import DE from '../../src/i18n/de.json';
import { PAKET_EINLESEN_CODES } from '../../src/main/ipc/database-paket-import.js';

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

const {
  zeigeEinleseDialog,
  paketEinlesen,
  paketImportKnopf,
  einleseHinweise,
  setzeNachPaketEinlesen,
  meldungText,
} = await import('../../src/renderer/modules/database/paket-import.js');
const { datumText } = await import('../../src/renderer/modules/database/paket-import-inhalt.js');
const { befundText } =
  await import('../../src/renderer/modules/database/konsistenz-befund-text.js');
const { intlLocale } = await import('../../src/renderer/i18n.js');
const lebenszyklus = await import('../../src/renderer/modules/extensions/extension-lifecycle.js');

const P = 'database.paketImport.';
const satz = (key, werte = {}) => {
  let text = DE[key];
  expect(text, key).toBeTypeOf('string');
  for (const [platz, wert] of Object.entries(werte))
    text = text.split(`{${platz}}`).join(String(wert));
  return text;
};
const zahl = (key, n, werte = {}) => satz(`${key}.${n === 1 ? 'one' : 'other'}`, { n, ...werte });

const ERSTELLT = '2026-11-20T09:15:00Z';

function vorschau(mehr = {}) {
  return {
    paket: {
      name: 'Bibliothek',
      version: '1.0',
      kennung: '0b7e1f9c-2a6d-4f3b-9c1e-5d8a7b6c4e21',
      stand: 3,
      erstellt: ERSTELLT,
      programm: '1.160.0',
    },
    belege: 'anonymized',
    vorgabeRolle: 'Leser',
    rollen: ['Leser', 'Pflege'],
    dateien: [
      { pfad: 'Datenbank.md', art: 'steckbrief' },
      { pfad: 'Library.md', art: 'tabelle' },
      { pfad: 'Autoren/A-1.md', art: 'karteikarte' },
      { pfad: 'Bilder/Logo.png', art: 'bild' },
    ],
    tabellen: [
      { pfad: 'Library.md', form: 'tabelle', datensaetze: 2 },
      { pfad: 'Autoren/Autoren.md', form: 'kartei', datensaetze: 1 },
    ],
    hinweise: [],
    signatur: 'sig-1',
    ...mehr,
  };
}

const GEOEFFNET = Object.freeze({ ok: true, vorgang: 'v-1', datei: 'Bibliothek-3.em4db' });
const geoeffnet = (mehr = {}) => ({ ...GEOEFFNET, vorschau: vorschau(mehr) });

async function auslaufen() {
  for (let i = 0; i < 4; i++) await new Promise((fertig) => setTimeout(fertig, 0));
}

const dialog = () => document.querySelector('.db-paket-import-modal');
const q = (sel) => dialog().querySelector(sel);
const texte = (sel) => [...dialog().querySelectorAll(sel)].map((k) => k.textContent);
const namen = () => anfragen.map(([name]) => name);
const hinweisText = () => document.getElementById('statusbar-hint').textContent;

// Öffnet den Dialog; zurück kommt ein Objekt mit dem Versprechen seines Schlusses.
async function oeffne(antwort = geoeffnet()) {
  const schluss = zeigeEinleseDialog(antwort);
  await auslaufen();
  return { schluss };
}

let nachher = 0;

beforeEach(() => {
  anfragen.length = 0;
  nachher = 0;
  lebenszyklus.resetExtensionStateForTests();
  setzeNachPaketEinlesen(() => {
    nachher += 1;
  });
  antworte('databasePaketImportClose', { ok: true });
  document.getElementById('statusbar-hint').textContent = '';
});

afterEach(async () => {
  for (let i = 0; i < 3 && dialog(); i++) {
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await auslaufen();
  }
  document
    .querySelectorAll('.db-paket-import-modal, .db-overview-import-marks')
    .forEach((m) => m.remove());
  setzeNachPaketEinlesen(null);
});

// --- Die Vorschau ----------------------------------------------------------------

describe('Paket einlesen: die Vorschau (E3, AK2)', () => {
  it('nennt die Paket-Datei, die Angaben des Pakets und die Änderungsbelege', async () => {
    await oeffne();
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${P}title`));
    expect(q('.db-paket-import-file').textContent).toBe(
      satz(`${P}fileLabel`, { datei: 'Bibliothek-3.em4db' }),
    );
    expect(texte('.db-paket-import-package-line')).toEqual([
      satz(`${P}packageName`, { name: 'Bibliothek' }),
      satz(`${P}packageVersion`, { version: '1.0' }),
      satz(`${P}packageRevision`, { stand: 3 }),
      satz(`${P}packageCreated`, { zeitpunkt: datumText(ERSTELLT) }),
    ]);
    expect(q('.db-paket-import-change-records').textContent).toBe(
      satz(`${P}changeRecordsLine`, { wert: DE['database.paketExport.changeRecordsAnonymized'] }),
    );
  });

  it('nennt jede Datei mit ihrer Art und die Datensätze je Tabelle in Einzahl und Mehrzahl', async () => {
    await oeffne();
    expect(texte('.db-paket-import-file-list li')).toEqual([
      satz(`${P}fileLine`, { pfad: 'Datenbank.md', art: DE[`${P}art.steckbrief`] }),
      satz(`${P}fileLine`, { pfad: 'Library.md', art: DE[`${P}art.tabelle`] }),
      satz(`${P}fileLine`, { pfad: 'Autoren/A-1.md', art: DE[`${P}art.karteikarte`] }),
      satz(`${P}fileLine`, { pfad: 'Bilder/Logo.png', art: DE[`${P}art.bild`] }),
    ]);
    expect(texte('.db-paket-import-table-list li')).toEqual([
      zahl(`${P}tableLine`, 2, { tabelle: 'Library.md' }),
      zahl(`${P}tableLine`, 1, { tabelle: 'Autoren/Autoren.md' }),
    ]);
  });

  it('jede Art einer Datei hat ihren Text', () => {
    for (const art of ['steckbrief', 'tabelle', 'karteikarte', 'maske', 'abfrage', 'dokument'])
      expect(DE[`${P}art.${art}`], art).toBeTypeOf('string');
    for (const art of ['bild', 'beleg']) expect(DE[`${P}art.${art}`], art).toBeTypeOf('string');
  });

  it('nennt Rollen und Vorgabe-Rolle ausdrücklich, dazu die fehlende Zuordnung (AK13)', async () => {
    await oeffne();
    expect(q('.db-paket-import-roles-line').textContent).toBe(
      satz(`${P}rolesLine`, { rollen: 'Leser, Pflege' }),
    );
    expect(q('.db-paket-import-default-role').textContent).toBe(
      satz(`${P}defaultRole`, { rolle: 'Leser' }),
    );
    expect(q('.db-paket-import-users').textContent).toBe(satz(`${P}usersHint`));
  });

  it('ohne Vorgabe-Rolle sagt sie, wer dann alles darf; ohne Rollen steht ein Satz allein', async () => {
    await oeffne(geoeffnet({ vorgabeRolle: null }));
    expect(q('.db-paket-import-default-role').textContent).toBe(satz(`${P}defaultRoleNone`));
    dialog().remove();
    await oeffne(geoeffnet({ rollen: [], vorgabeRolle: null }));
    expect(q('.db-paket-import-roles-none').textContent).toBe(satz(`${P}rolesNone`));
    expect(q('.db-paket-import-default-role')).toBeNull();
  });

  it('Hinweise der Prüfung stehen mit Ort und Datensatz und hindern nicht', async () => {
    const befunde = [
      { code: 'konsistenzMaskeFeldUnbekannt', datei: 'Library-Maske.md', id: null },
      { code: 'konsistenzAbfrageFeldUnbekannt', datei: 'Abfragen.md', id: '7' },
    ];
    await oeffne(geoeffnet({ hinweise: befunde }));
    const grund = (b) => befundText(b, { sprache: intlLocale() });
    expect(q('.db-paket-import-hints-intro').textContent).toBe(satz(`${P}hintsIntro`));
    expect(texte('.db-paket-import-hint-list li')).toEqual([
      satz(`${P}findingLine`, { ort: 'Library-Maske.md', grund: grund(befunde[0]) }),
      satz(`${P}findingRecordLine`, {
        ort: 'Abfragen.md',
        datensatz: '7',
        grund: grund(befunde[1]),
      }),
    ]);
    expect(q('.db-paket-import-ok').disabled).toBe(false);
  });

  it('Angaben am Datensatz-Marker stehen als Hinweis mit Tabelle, Kennung und Angaben und hindern nicht', async () => {
    const hinweise = [
      { code: 'angabenAmMarker', tabelle: 'Library.md', id: 'r-00002', angaben: 'farbe="rot"' },
    ];
    await oeffne(geoeffnet({ hinweise }));
    expect(q('.db-paket-import-hints-intro').textContent).toBe(satz(`${P}hintsIntro`));
    expect(texte('.db-paket-import-hint-list li')).toEqual([
      satz(`${P}findingRecordLine`, {
        ort: 'Library.md',
        datensatz: 'r-00002',
        grund: satz(`${P}hint.angabenAmMarker`, { angaben: 'farbe="rot"' }),
      }),
    ]);
    expect(texte('.db-paket-import-hint-list li')[0]).toContain('farbe="rot"');
    expect(q('.db-paket-import-ok').disabled).toBe(false);
  });

  it('ohne Hinweise fehlt die Gruppe', async () => {
    await oeffne();
    expect(q('.db-paket-import-hints')).toBeNull();
  });
});

// --- Einlesen, Abbrechen, Bericht --------------------------------------------------

describe('Paket einlesen: «Einlesen» und «Abbrechen»', () => {
  it('«Abbrechen» schließt, gibt den Vorgang frei und schreibt nichts', async () => {
    antworte('databasePaketImportApply', { ok: true, bericht: {} });
    const { schluss } = await oeffne();
    q('.db-paket-import-cancel').click();
    expect(await schluss).toBe(false);
    expect(dialog()).toBeNull();
    expect(anfragen).toEqual([['databasePaketImportClose', { vorgang: 'v-1' }]]);
    expect(nachher).toBe(0);
  });

  it('«Einlesen» sendet Vorgang und Signatur und zeigt während der Arbeit den Lauf-Satz', async () => {
    let fertig;
    antworte('databasePaketImportApply', () => new Promise((r) => (fertig = r)));
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(anfragen).toEqual([['databasePaketImportApply', { vorgang: 'v-1', signatur: 'sig-1' }]]);
    expect(q('.db-paket-import-busy').hidden).toBe(false);
    expect(q('.db-paket-import-ok').disabled).toBe(true);
    // Escape während der Arbeit schließt nicht.
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dialog()).not.toBeNull();
    fertig({ ok: true, bericht: { vorgang: 5, dateien: [], tabellen: [] } });
    await auslaufen();
    expect(q('.db-paket-import-busy').hidden).toBe(true);
  });

  it('der Bericht nennt die angelegten Dateien, die Datensätze und die Rollen', async () => {
    antworte('databasePaketImportApply', {
      ok: true,
      bericht: {
        vorgang: 5,
        dateien: ['Datenbank.md', 'Library.md'],
        tabellen: [{ pfad: 'Library.md', form: 'tabelle', datensaetze: 1 }],
        rollenGesetzt: true,
      },
    });
    const { schluss } = await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${P}reportTitle`));
    expect(q('.db-paket-import-report-files').textContent).toBe(zahl(`${P}report.files`, 2));
    expect(texte('.db-paket-import-report-file-list li')).toEqual(['Datenbank.md', 'Library.md']);
    expect(texte('.db-paket-import-report-table-list li')).toEqual([
      zahl(`${P}tableLine`, 1, { tabelle: 'Library.md' }),
    ]);
    expect(q('.db-paket-import-report-roles').textContent).toBe(satz(`${P}report.roles`));
    q('.db-paket-import-close').click();
    expect(await schluss).toBe(true);
    expect(namen()).toEqual(['databasePaketImportApply', 'databasePaketImportClose']);
    expect(nachher).toBe(1);
  });

  it('nach geändertem Stand steht die neue Vorschau mit einem Satz darüber, mit ihrer Signatur', async () => {
    let runde = 0;
    antworte('databasePaketImportApply', () => {
      runde += 1;
      return runde === 1
        ? { ok: false, code: 'standGeaendert', vorschau: vorschau({ signatur: 'sig-2' }) }
        : { ok: true, bericht: { dateien: [], tabellen: [] } };
    });
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('.db-paket-import-notice').textContent).toBe(satz(`${P}changed`));
    expect(q('.db-paket-import-ok')).not.toBeNull();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(anfragen.filter(([n]) => n === 'databasePaketImportApply').map(([, p]) => p)).toEqual([
      { vorgang: 'v-1', signatur: 'sig-1' },
      { vorgang: 'v-1', signatur: 'sig-2' },
    ]);
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${P}reportTitle`));
  });

  it('Escape schließt die Vorschau wie «Abbrechen»', async () => {
    const { schluss } = await oeffne();
    dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(await schluss).toBe(false);
    expect(namen()).toEqual(['databasePaketImportClose']);
  });
});

// --- Abweisungen -----------------------------------------------------------------

describe('Paket einlesen: Abweisungen (AK3, AK5, AK7)', () => {
  it('ein Namens-Zusammenstoß beim Öffnen nennt jede Datei und sagt, dass nichts geschrieben ist', async () => {
    antworte('databasePaketImportOpen', {
      ok: false,
      code: 'nameVorhanden',
      datei: 'Bibliothek-3.em4db',
      faelle: [
        { pfad: 'Library.md', vorhanden: ['Library.md'] },
        { pfad: 'Notizen.md', vorhanden: [] },
      ],
    });
    void paketEinlesen();
    await auslaufen();
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${P}rejectedTitle`));
    expect(q('.db-paket-import-rejected-text').textContent).toBe(satz(`${P}error.nameVorhanden`));
    expect(texte('.db-paket-import-rejected-list li')).toEqual([
      satz(`${P}caseLine`, { pfad: 'Library.md', vorhanden: 'Library.md' }),
      'Notizen.md',
    ]);
    expect(q('.db-paket-import-nothing').textContent).toBe(satz(`${P}nothingWritten`));
    // Ohne Vorgang gibt es nichts freizugeben.
    q('.db-paket-import-close').click();
    await auslaufen();
    expect(namen()).toEqual(['databasePaketImportOpen']);
  });

  it('regelwidrige Datensätze stehen mit Datei und Datensatz', async () => {
    const befund = { code: 'konsistenzVerweisZielFehlt', datei: 'Library.md', id: '2' };
    await oeffne({
      ok: false,
      code: 'datenRegelwidrig',
      datei: 'Bibliothek-3.em4db',
      befunde: [befund],
    });
    expect(texte('.db-paket-import-rejected-list li')).toEqual([
      satz(`${P}findingRecordLine`, {
        ort: 'Library.md',
        datensatz: '2',
        grund: befundText(befund, { sprache: intlLocale() }),
      }),
    ]);
  });

  it('abgewiesene Daten nennen ihre Lagen und den vollständigen Rückweg statt «nichts geschrieben»', async () => {
    antworte('databasePaketImportApply', {
      ok: false,
      code: 'datenAbgewiesen',
      lagen: [{ code: 'auftragLeer', datei: 'Library.md' }],
      rueckweg: { ok: true, entfernt: ['Library.md'] },
    });
    const { schluss } = await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('.db-paket-import-rejected-text').textContent).toBe(satz(`${P}error.datenAbgewiesen`));
    expect(texte('.db-paket-import-rejected-list li')).toEqual([
      satz(`${P}findingLine`, { ort: 'Library.md', grund: DE['database.auftrag.auftragLeer'] }),
    ]);
    expect(q('.db-paket-import-rollback').textContent).toBe(satz(`${P}rollbackDone`));
    expect(q('.db-paket-import-nothing')).toBeNull();
    q('.db-paket-import-close').click();
    expect(await schluss).toBe(false);
    expect(nachher).toBe(0);
  });

  it('ein Wert im reservierten Feld nennt beim Einlesen das Feld und den Grund (4T-002668)', async () => {
    antworte('databasePaketImportApply', {
      ok: false,
      code: 'datenAbgewiesen',
      lagen: [{ code: 'auftragFeldReserviert', datei: 'Library.md', feld: 'db-record' }],
      rueckweg: { ok: true, entfernt: ['Library.md'] },
    });
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(texte('.db-paket-import-rejected-list li')).toEqual([
      satz(`${P}findingLine`, {
        ort: 'Library.md',
        grund: satz('database.auftrag.auftragFeldReserviert', { feld: 'db-record' }),
      }),
    ]);
  });

  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 111): Ohne
  // die Kennung standen zwei Lagen gleichen Grunds als zwei gleiche Zeilen da.
  it('zwei Lagen gleichen Grunds nennen je ihren Datensatz', async () => {
    const lage = { code: 'auftragFeldReserviert', datei: 'Library.md', feld: 'db-record' };
    antworte('databasePaketImportApply', {
      ok: false,
      code: 'datenAbgewiesen',
      lagen: [
        { ...lage, id: 'r-00001' },
        { ...lage, id: 'r-00002' },
      ],
      rueckweg: { ok: true, entfernt: ['Library.md'] },
    });
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    const grund = satz('database.auftrag.auftragFeldReserviert', { feld: 'db-record' });
    expect(texte('.db-paket-import-rejected-list li')).toEqual([
      satz(`${P}findingRecordLine`, { ort: 'Library.md', datensatz: 'r-00001', grund }),
      satz(`${P}findingRecordLine`, { ort: 'Library.md', datensatz: 'r-00002', grund }),
    ]);
  });

  it('Werte im reservierten Feld: der Satz nennt Tabelle, Feld und Abhilfe (Antwort 111)', async () => {
    const befund = {
      code: 'konsistenzFeldReserviert',
      tabelle: 'Loans',
      pfad: 'Loans.md',
      datei: 'Loans.md',
      feld: 'db-record',
      anzahl: 2,
    };
    await oeffne({ ok: false, code: 'datenRegelwidrig', befunde: [befund] });
    expect(texte('.db-paket-import-rejected-list li')).toEqual([
      'Die Tabelle «Loans» enthält Werte im Feld «db-record». Dieser Name ist für die Kennung der Datensätze reserviert. Bitte den Ersteller des Pakets, das Feld umzubenennen. Es wurde nichts geändert.',
    ]);
  });

  it('eine ausgelassene Teil-Datei steht mit ihrem Namen in der Abweisung (Antwort 122)', async () => {
    const befund = {
      code: 'konsistenzTeilAusgelassen',
      tabelle: 'Library',
      pfad: 'Library.md',
      datei: 'Library•part-00002.md',
      wert: 'Library•part-00002.md',
      grund: 'anderePosition',
    };
    await oeffne({ ok: false, code: 'datenRegelwidrig', befunde: [befund] });
    const grund = satz('database.konsistenz.konsistenzTeilAusgelassen', { wert: befund.wert });
    expect(texte('.db-paket-import-rejected-list li')).toEqual([
      satz(`${P}findingLine`, { ort: befund.datei, grund }),
    ]);
  });

  it('ein unvollständiger Rückweg nennt, was blieb; ohne Angabe sagt er, dass es offen ist', async () => {
    antworte('databasePaketImportApply', {
      ok: false,
      code: 'strukturFehlgeschlagen',
      lagen: [],
      rueckweg: { ok: false, code: 'rueckwegUnvollstaendig', verblieben: [{ pfad: 'Library.md' }] },
    });
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('.db-paket-import-rollback').textContent).toBe(
      satz(`${P}rollbackPartial`, { dateien: 'Library.md' }),
    );
    dialog().remove();
    antworte('databasePaketImportApply', {
      ok: false,
      code: 'strukturFehlgeschlagen',
      rueckweg: { ok: false, verblieben: [] },
    });
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('.db-paket-import-rollback').textContent).toBe(satz(`${P}rollbackUnknown`));
  });

  it('nicht gesetzte Rollen gelten als eingelesen: die Übersicht frischt sich auf', async () => {
    antworte('databasePaketImportApply', { ok: false, code: 'rollenNichtGesetzt' });
    const { schluss } = await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('.db-paket-import-rejected-text').textContent).toBe(
      satz(`${P}error.rollenNichtGesetzt`),
    );
    expect(q('.db-paket-import-nothing')).toBeNull();
    q('.db-paket-import-close').click();
    expect(await schluss).toBe(true);
    expect(nachher).toBe(1);
  });
});

// --- Einstieg --------------------------------------------------------------------

describe('Paket einlesen: der Einstieg', () => {
  it('abgebrochener Öffnen-Dialog: kein Dialog, keine Meldung', async () => {
    antworte('databasePaketImportOpen', { ok: false, canceled: true });
    expect(await paketEinlesen()).toBe(false);
    expect(dialog()).toBeNull();
    expect(hinweisText()).toBe('');
  });

  it('eine Abweisung ohne Datei meldet sich in der Statuszeile, ohne Dialog', async () => {
    antworte('databasePaketImportOpen', { ok: false, code: 'indexNichtBereit' });
    expect(await paketEinlesen()).toBe(false);
    expect(dialog()).toBeNull();
    expect(hinweisText()).toBe(satz(`${P}error.indexNichtBereit`));
  });

  it('eine geworfene Ausnahme der Brücke gilt als «nicht verfügbar»', async () => {
    window.api.databasePaketImportOpen = async () => {
      throw new Error('weg');
    };
    expect(await paketEinlesen()).toBe(false);
    expect(hinweisText()).toBe(satz(`${P}error.unavailable`));
  });

  it('der Handgriff im Kopf der Übersicht ruft denselben Ablauf', async () => {
    antworte('databasePaketImportOpen', geoeffnet());
    const knopf = paketImportKnopf();
    expect(knopf.textContent).toBe(satz(`${P}action`));
    knopf.click();
    await auslaufen();
    expect(namen()).toEqual(['databasePaketImportOpen']);
    expect(dialog()).not.toBeNull();
  });

  it('abgeschaltet fragt der Ablauf nichts an', async () => {
    antworte('databasePaketImportOpen', geoeffnet());
    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    expect(await paketEinlesen()).toBe(false);
    expect(anfragen).toEqual([]);
    expect(dialog()).toBeNull();
  });
});

// --- Sätze zu den Codes ------------------------------------------------------------

describe('Paket einlesen: Sätze zu den Codes', () => {
  it('setzt Pfad, Steckbrief, Anzahl und Name ein, ohne Muster-Auswertung', () => {
    expect(meldungText({ code: 'pfadUnzulaessig', pfad: 'A$&B' })).toBe(
      satz(`${P}error.pfadUnzulaessig`, { pfad: 'A$&B' }),
    );
    expect(meldungText({ code: 'andereDatenbank', steckbrief: 'Andere.md' })).toBe(
      satz(`${P}error.andereDatenbank`, { steckbrief: 'Andere.md' }),
    );
    expect(meldungText({ code: 'steckbriefFehlt', anzahl: 2 })).toBe(
      satz(`${P}error.steckbriefFehlt`, { anzahl: 2 }),
    );
  });

  it('ein unbekannter Code und ein Satz mit fehlender Angabe ergeben den allgemeinen Satz', () => {
    const allgemein = satz(`${P}error.unavailable`);
    expect(meldungText({ code: 'gibtEsNicht' })).toBe(allgemein);
    expect(meldungText({ code: 'pfadUnzulaessig', pfad: '' })).toBe(allgemein);
    expect(meldungText(null)).toBe(allgemein);
  });

  it('jeder Code des Kanals hat seinen Satz, ohne ASCII-Anführungszeichen', () => {
    // 3E-000269 (Review): Die Codes stammen aus dem Kanal selbst statt aus einer
    // Hand-Liste, damit ein neuer Code ohne Satz hier auffällt.
    const codes = Object.values(PAKET_EINLESEN_CODES);
    expect(codes).toContain('unavailable');
    for (const code of codes) {
      expect(DE[`${P}error.${code}`], code).toBeTypeOf('string');
      expect(DE[`${P}error.${code}`]).not.toContain('"');
    }
  });
});

// --- Marken in der Übersicht -------------------------------------------------------

const MARKE = Object.freeze({
  vorgang: 12,
  phase: 'struktur',
  paket: { name: 'Bibliothek' },
  zeitpunkt: ERSTELLT,
  laeuft: false,
  unlesbar: false,
});

function zeigeMarken(marken) {
  const rahmen = einleseHinweise({ einlesen: marken });
  document.body.appendChild(rahmen);
  return rahmen;
}

describe('Paket einlesen: Marken in der Übersicht (E5, AK7)', () => {
  it('ohne Marke entsteht nichts', () => {
    expect(einleseHinweise(null)).toBeNull();
    expect(einleseHinweise({ einlesen: [] })).toBeNull();
    expect(einleseHinweise({})).toBeNull();
  });

  it('Phase «struktur» bietet Zurücknehmen und Entfernen, Phase «rollen» das Setzen der Rollen', () => {
    const rahmen = zeigeMarken([MARKE, { ...MARKE, vorgang: 13, phase: 'rollen' }]);
    const zeilen = [...rahmen.querySelectorAll('.db-overview-import-mark')];
    const werte = { name: 'Bibliothek', zeitpunkt: datumText(ERSTELLT) };
    expect(zeilen[0].querySelector('.db-overview-import-mark-text').textContent).toBe(
      satz(`${P}mark.structure`, werte),
    );
    expect([...zeilen[0].querySelectorAll('button')].map((k) => k.textContent)).toEqual([
      satz(`${P}mark.rollback`),
      satz(`${P}mark.dismiss`),
    ]);
    expect(zeilen[1].querySelector('.db-overview-import-mark-text').textContent).toBe(
      satz(`${P}mark.roles`, werte),
    );
    expect([...zeilen[1].querySelectorAll('button')].map((k) => k.textContent)).toEqual([
      satz(`${P}mark.setRoles`),
      satz(`${P}mark.dismiss`),
    ]);
  });

  it('eine laufende und eine unlesbare Marke stehen ohne Handgriff; ohne Name steht ein Strich', () => {
    const rahmen = zeigeMarken([
      { ...MARKE, laeuft: true },
      { vorgang: 14, phase: null, paket: null, zeitpunkt: null, laeuft: false, unlesbar: true },
    ]);
    const zeilen = [...rahmen.querySelectorAll('.db-overview-import-mark')];
    expect(zeilen[0].textContent).toBe(
      satz(`${P}mark.running`, { name: 'Bibliothek', zeitpunkt: datumText(ERSTELLT) }),
    );
    expect(zeilen[1].textContent).toBe(satz(`${P}mark.unreadable`));
    expect(rahmen.querySelectorAll('button')).toHaveLength(0);
  });

  it('jeder Handgriff sendet die Marke an seinen Kanal und meldet sich in der Statuszeile', async () => {
    const faelle = [
      ['.db-overview-import-mark-rollback', 'databasePaketImportRueckweg', 'rollback', MARKE],
      [
        '.db-overview-import-mark-roles',
        'databasePaketImportFortsetzen',
        'roles',
        { ...MARKE, phase: 'rollen' },
      ],
      ['.db-overview-import-mark-dismiss', 'databasePaketImportVerwerfen', 'dismiss', MARKE],
    ];
    for (const [klasse, kanal, art, marke] of faelle) {
      anfragen.length = 0;
      nachher = 0;
      antworte(kanal, { ok: true });
      const rahmen = zeigeMarken([marke]);
      rahmen.querySelector(klasse).click();
      await auslaufen();
      expect(anfragen).toEqual([[kanal, { marke: 12 }]]);
      expect(hinweisText()).toBe(satz(`${P}mark.done.${art}`));
      expect(nachher).toBe(1);
      rahmen.remove();
    }
  });

  it('ein abgewiesener Handgriff meldet den Satz seines Codes und frischt nichts auf', async () => {
    antworte('databasePaketImportRueckweg', { ok: false, code: 'rueckwegUnvollstaendig' });
    const rahmen = zeigeMarken([MARKE]);
    const knopf = rahmen.querySelector('.db-overview-import-mark-rollback');
    knopf.click();
    expect(knopf.disabled).toBe(true);
    await auslaufen();
    expect(hinweisText()).toBe(satz(`${P}error.rueckwegUnvollstaendig`));
    expect(nachher).toBe(0);
    expect(knopf.disabled).toBe(false);
  });
});
