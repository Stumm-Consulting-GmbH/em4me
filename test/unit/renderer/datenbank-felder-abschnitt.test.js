// @vitest-environment jsdom
// 4T-002534 (Epic 3E-000267, F1 A, F3 B, F4 A): Der Abschnitt «Felder» auf der
// Übersichts-Seite der Datenbank — Felder in ihrer Reihenfolge mit Typ, die
// Handgriffe «Feld hinzufügen», «Nach oben» und «Nach unten», je mit Vorschau
// und Bestätigung, das Angebot des Vorgabewerts, die Meldung einer Abweisung
// und die Kommandos samt Aus-Zustand. 4T-002535 (F5 A, O13): dazu der Handgriff
// «Umbenennen» mit der Liste der Fundstellen und der möglichen Fundstellen.
// 4T-002536 (F7 A, S8): dazu «Typ ändern» mit der Zahl ungültiger Werte, der
// Ziel-Tabelle eines Datensatz-Verweises und den entfallenden Angaben.
// 4T-002537 (F8 B, S5): dazu «Löschen» mit der Zahl gefüllter Werte, dem Wegfall
// von Schlüssel und Anzeige-Form, den Verweis-Spalten und den Verwendungen.
// 4T-002538 (F1 A, F9 A): dazu «Pflicht-Angabe setzen» mit der Zahl der Datensätze,
// die dadurch regelwidrig werden, dem Null-Fall und den eigenen Abweisungen.
//
// **Aufbau der Seite wie in `datenbank-uebersicht-definitionsbelege.test.js`**
// (Bestands-Markup, Kanal-Doppel, Lebenszyklus); den Kanal selbst prüft
// `test/unit/db-schema-auftrag.test.js` am echten Auftrag.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { COMMANDS } from '../../../src/shared/commands/commands.js';
import { disabledCommandIdSet } from '../../../src/shared/extensions/extensions-core.js';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

for (const paneIdx of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
    <div class="tabbar"></div>
    <div class="content view-split">
      <section class="pane pane-source"><div class="pane-source-editor"></div></section>
      <section class="pane pane-rendered"><article class="markdown-body"></article></section>
      <section class="pane pane-system"></section>
      <section class="pane pane-mindmap"></section>
    </div>
  `;
}

let antwort = null;
window.api.databaseOverview = async () => antwort;
window.api.onBacklinksInvalidated = () => {};
window.api.getAreaDatabaseConfig = async () => ({ hasArea: true, overviewOnOpen: false });

const FELDER = [
  { name: 'title', type: 'string' },
  { name: 'author', type: 'string' },
  { name: 'pages', type: 'number' },
];
let felder = FELDER;
window.api.databaseTable = vi.fn(async () => ({
  gefunden: true,
  istTabelle: true,
  fields: felder,
}));
let vorschau = null;
let ausfuehrung = null;
window.api.databaseSchemaVorschau = vi.fn(async () => vorschau);
window.api.databaseSchemaAusfuehren = vi.fn(async () => ausfuehrung);

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const seite = await import('../../../src/renderer/modules/database/datenbank-uebersicht-seite.js');
const systemPages = await import('../../../src/renderer/modules/app/system-pages.js');
const helfer = await import('../../../src/renderer/modules/database/datenbank-bereich.js');

async function warte() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

async function baue() {
  const def = systemPages.systemPageById(seite.DATENBANK_UEBERSICHT_PAGE_ID);
  def.onOpen();
  const container = document.createElement('div');
  document.body.appendChild(container);
  def.mount(container);
  await warte();
  return container;
}

async function oeffneFelder() {
  antwort = {
    status: 'ready',
    istDatenbankBereich: true,
    steckbrief: { name: 'Bibliothek' },
    tabellen: [{ name: 'Library', path: '/db/Library.md', felder: 3, hints: [] }],
    hints: [],
  };
  const container = await baue();
  container.querySelector('.db-overview-fields').click();
  await warte();
  return container;
}

const zeilen = (c) =>
  [...c.querySelectorAll('.db-fields-row')].map((z) => [
    z.querySelector('.db-fields-name').textContent,
    z.querySelector('.db-fields-type').textContent,
  ]);

beforeEach(() => {
  helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
  felder = FELDER;
  vorschau = null;
  ausfuehrung = null;
  window.api.databaseTable.mockClear();
  window.api.databaseSchemaVorschau.mockClear();
  window.api.databaseSchemaAusfuehren.mockClear();
});

describe('Übersichts-Seite: Abschnitt «Felder» (4T-002534, AK2, AK4)', () => {
  it('liest erst auf Anforderung und zeigt die Felder in ihrer Reihenfolge mit Typ', async () => {
    antwort = {
      status: 'ready',
      istDatenbankBereich: true,
      steckbrief: { name: 'Bibliothek' },
      tabellen: [{ name: 'Library', path: '/db/Library.md', felder: 3, hints: [] }],
      hints: [],
    };
    const container = await baue();
    expect(container.querySelector('.db-fields')).toBeNull();
    expect(window.api.databaseTable).not.toHaveBeenCalled();
    container.querySelector('.db-overview-fields').click();
    await warte();
    expect(window.api.databaseTable).toHaveBeenCalledWith({
      filePath: '/db/Library.md',
      tabelle: '/db/Library.md',
    });
    expect(container.querySelector('.db-fields-subject').textContent).toBe(
      'Felder der Tabelle «Library»',
    );
    expect(zeilen(container)).toEqual([
      ['title', 'string'],
      ['author', 'string'],
      ['pages', 'number'],
    ]);
    const hoch = container.querySelectorAll('.db-fields-up');
    const runter = container.querySelectorAll('.db-fields-down');
    expect(hoch[0].disabled).toBe(true);
    expect(runter[2].disabled).toBe(true);
  });

  it('AK4 zeigt beim Verschieben zuerst die Vorschau und führt erst nach Bestätigung aus', async () => {
    const container = await oeffneFelder();
    vorschau = {
      ok: true,
      datensaetze: 24,
      dateien: ['Library.md'],
      vorgabeAngebot: false,
      neuRegelwidrig: 0,
    };
    container.querySelectorAll('.db-fields-up')[2].click();
    await warte();
    expect(window.api.databaseSchemaVorschau).toHaveBeenCalledWith({
      tabelle: '/db/Library.md',
      schritt: { art: 'moveField', name: 'pages', richtung: 'up' },
      vorgabeUebernehmen: false,
    });
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
    expect(container.querySelector('.db-fields-preview-records').textContent).toBe(
      'Betroffen sind 24 Datensätze.',
    );
    expect(container.querySelector('.db-fields-preview-files').textContent).toBe(
      'Geschrieben werden: Library.md',
    );
    ausfuehrung = { ok: true, geschriebeneDatensaetze: 24 };
    felder = [FELDER[0], FELDER[2], FELDER[1]];
    container.querySelector('.db-fields-confirm').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).toHaveBeenCalledWith({
      tabelle: '/db/Library.md',
      schritt: { art: 'moveField', name: 'pages', richtung: 'up' },
      vorgabeUebernehmen: false,
    });
    expect(container.querySelector('.db-fields-message').textContent).toBe(
      'Die Definition ist geändert; 24 Datensätze sind angepasst.',
    );
    expect(zeilen(container).map((z) => z[0])).toEqual(['title', 'pages', 'author']);
  });

  it('AK5 ändert beim Abbrechen nichts', async () => {
    const container = await oeffneFelder();
    vorschau = { ok: true, datensaetze: 2, dateien: ['Library.md'] };
    container.querySelectorAll('.db-fields-down')[0].click();
    await warte();
    container.querySelector('.db-fields-cancel').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
    expect(container.querySelector('.db-fields-preview')).toBeNull();
  });

  it('AK2, AK3 legt ein Feld an der gewählten Stelle an und bietet den Vorgabewert an', async () => {
    const container = await oeffneFelder();
    container.querySelector('.db-fields-add-open').click();
    await warte();
    const setze = (sel, wert, ereignis = 'input') => {
      const feld = container.querySelector(sel);
      feld.value = wert;
      feld.dispatchEvent(new Event(ereignis));
    };
    setze('.db-fields-add-name', 'isbn');
    setze('.db-fields-add-position', '2', 'change');
    setze('.db-fields-add-default', 'offen');
    expect(
      [...container.querySelectorAll('.db-fields-add-position option')].map((o) => o.textContent),
    ).toEqual(['Am Anfang', 'Nach «title»', 'Nach «author»', 'Nach «pages»']);
    vorschau = {
      ok: true,
      kartei: true,
      datensaetze: 3,
      dateien: ['Authors.md'],
      vorgabeAngebot: true,
    };
    container.querySelector('.db-fields-add-preview').click();
    await warte();
    expect(window.api.databaseSchemaVorschau).toHaveBeenLastCalledWith({
      tabelle: '/db/Library.md',
      schritt: { art: 'addField', name: 'isbn', typ: 'string', stelle: 2, vorgabe: 'offen' },
      vorgabeUebernehmen: false,
    });
    expect(container.querySelector('.db-fields-preview-cards')).not.toBeNull();
    const angebot = container.querySelector('.db-fields-preview-default');
    expect(angebot.textContent).toBe('Vorgabewert in die 3 vorhandenen Datensätze übernehmen');
    const box = angebot.querySelector('input');
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await warte();
    expect(window.api.databaseSchemaVorschau).toHaveBeenLastCalledWith(
      expect.objectContaining({ vorgabeUebernehmen: true }),
    );
    ausfuehrung = { ok: true, geschriebeneDatensaetze: 3 };
    container.querySelector('.db-fields-confirm').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).toHaveBeenCalledWith(
      expect.objectContaining({ vorgabeUebernehmen: true }),
    );
  });

  it('AK5 nennt bei einer Abweisung die ungespeicherte Datei und den Halter einer Sperre', async () => {
    const container = await oeffneFelder();
    vorschau = { ok: false, code: 'schemaDateiUngespeichert', dateien: ['Library.md'] };
    container.querySelectorAll('.db-fields-down')[0].click();
    await warte();
    expect(container.querySelector('.db-fields-error').textContent).toBe(
      'Nicht ausgeführt: Library.md hat ungespeicherte Änderungen. Bitte zuerst speichern.',
    );
    vorschau = {
      ok: false,
      code: 'schemaDatensatzBelegt',
      konflikt: { benutzer: 'bert', rechner: 'PC-B', zeitpunkt: '2026-11-04T10:00:00Z' },
    };
    container.querySelectorAll('.db-fields-down')[0].click();
    await warte();
    expect(container.querySelector('.db-fields-error').textContent).toBe(
      'Nicht ausgeführt: bert bearbeitet auf PC-B seit 2026-11-04T10:00:00Z einen Datensatz dieser Tabelle.',
    );
    vorschau = { ok: false, code: 'gibtEsNicht' };
    container.querySelectorAll('.db-fields-down')[0].click();
    await warte();
    expect(container.querySelector('.db-fields-error').textContent).toBe(
      'Die Änderung wurde nicht ausgeführt.',
    );
  });
});

describe('Abschnitt «Felder»: Umbenennen (4T-002535, AK5, F5 A, O13)', () => {
  it('zeigt je Feld den Handgriff, fragt nach dem neuen Namen und listet in der Vorschau jede Fundstelle', async () => {
    const container = await oeffneFelder();
    expect(container.querySelectorAll('.db-fields-rename')).toHaveLength(3);
    container.querySelectorAll('.db-fields-rename')[2].click();
    await warte();
    expect(container.querySelector('.db-fields-rename-field').value).toBe('pages');
    const name = container.querySelector('.db-fields-rename-name');
    name.value = ' pageCount ';
    name.dispatchEvent(new Event('input'));
    vorschau = {
      ok: true,
      kartei: false,
      datensaetze: 24,
      dateien: ['Library.md', 'Library Form.md', 'Long Books.md'],
      fundstellen: [
        { datei: 'Library.md', art: 'definition', zeile: null, text: null, angabe: 'key' },
        { datei: 'Library Form.md', art: 'maske', zeile: 6, text: '{{field:pages}}' },
        { datei: 'Long Books.md', art: 'abfrage', zeile: 7, text: 'SORT pages DESC' },
      ],
      moeglicheFundstellen: [
        { datei: 'Autoren.md', art: 'dateiAbfrage', zeile: 4, text: 'LIST FROM "Authors"' },
      ],
      unlesbar: ['Kaputt.md'],
    };
    container.querySelector('.db-fields-rename-preview').click();
    await warte();
    expect(window.api.databaseSchemaVorschau).toHaveBeenLastCalledWith({
      tabelle: '/db/Library.md',
      schritt: { art: 'renameField', name: 'pages', neuerName: 'pageCount' },
      vorgabeUebernehmen: false,
    });
    const orte = [
      ...container.querySelectorAll(
        '.db-fields-places-list:not(.db-fields-possible-list) .db-fields-place',
      ),
    ];
    expect(orte.map((z) => z.textContent)).toEqual([
      'Library.mdDefinitionkey',
      'Library Form.mdMaskeZeile 6{{field:pages}}',
      'Long Books.mdAbfrage-DateiZeile 7SORT pages DESC',
    ]);
    expect(container.querySelector('.db-fields-possible-title').textContent).toBe(
      'Mögliche Fundstellen',
    );
    expect(container.querySelectorAll('.db-fields-possible-list .db-fields-place')).toHaveLength(1);
    expect(container.querySelector('.db-fields-unreadable').textContent).toBe(
      'Nicht lesbar und deshalb nicht geprüft: Kaputt.md',
    );
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
    ausfuehrung = { ok: true, dateien: ['Library.md', 'Library Form.md', 'Long Books.md'] };
    felder = [FELDER[0], FELDER[1], { name: 'pageCount', type: 'number' }];
    container.querySelector('.db-fields-confirm').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).toHaveBeenCalledWith(
      expect.objectContaining({
        schritt: { art: 'renameField', name: 'pages', neuerName: 'pageCount' },
      }),
    );
    expect(container.querySelector('.db-fields-message').textContent).toBe(
      'Das Feld heißt jetzt «pageCount»; 3 Dateien sind geschrieben.',
    );
    expect(zeilen(container).map((z) => z[0])).toEqual(['title', 'author', 'pageCount']);
  });

  it('nennt in der Kartei-Form die Zahl der Karteikarten und meldet einen schon geführten Namen', async () => {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-rename')[0].click();
    await warte();
    vorschau = { ok: true, kartei: true, karteikarten: 3, datensaetze: 3, fundstellen: [] };
    container.querySelector('.db-fields-rename-preview').click();
    await warte();
    expect(container.querySelector('.db-fields-preview-cards').textContent).toBe(
      'In 3 Karteikarten wird die Zeile mit dem alten Namen umgeschrieben; Werte und Freitext bleiben unverändert.',
    );
    // Nacharbeit 4T-002537: ohne Stelle kein «Diese 0 Stellen …», allein der Satz «Keine …».
    expect(container.querySelector('.db-fields-places-title')).toBeNull();
    expect(container.querySelector('.db-fields-places .db-overview-note').textContent).toBe(
      'Keine Maske, Abfrage oder Angabe der Definition nennt das Feld.',
    );
    container.querySelector('.db-fields-cancel').click();
    await warte();
    vorschau = { ok: false, code: 'schemaFeldVorhanden', feld: 'Author' };
    container.querySelector('.db-fields-rename-preview').click();
    await warte();
    expect(container.querySelector('.db-fields-error').textContent).toBe(
      'Die Tabelle führt bereits ein Feld «Author».',
    );
  });

  // Nacharbeit vom 2026-11-05 (4T-002537): Bei der Zahl 1 steht die Einzahl.
  it('nennt eine einzelne Karteikarte, Stelle und einen einzelnen Datensatz in der Einzahl', async () => {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-rename')[0].click();
    await warte();
    vorschau = {
      ok: true,
      kartei: true,
      karteikarten: 1,
      datensaetze: 1,
      fundstellen: [{ datei: 'Authors List.md', art: 'listenmaske', zeile: 12, text: 'x' }],
    };
    container.querySelector('.db-fields-rename-preview').click();
    await warte();
    expect(container.querySelector('.db-fields-preview-records').textContent).toBe(
      'Betroffen ist 1 Datensatz.',
    );
    expect(container.querySelector('.db-fields-preview-cards').textContent).toBe(
      'In 1 Karteikarte wird die Zeile mit dem alten Namen umgeschrieben; Werte und Freitext bleiben unverändert.',
    );
    expect(container.querySelector('.db-fields-places-title').textContent).toBe(
      'Diese Stelle nennt das Feld und wird mit umbenannt:',
    );
  });
});

describe('Abschnitt «Felder»: Typ ändern (4T-002536, AK1 bis AK4, F7 A)', () => {
  const waehle = (c, sel, wert) => {
    const feld = c.querySelector(sel);
    feld.value = wert;
    feld.dispatchEvent(new Event(feld.tagName === 'SELECT' ? 'change' : 'input'));
  };

  it('zeigt die Zahl ungültiger Werte und die entfallenden Angaben und führt erst nach Bestätigung aus', async () => {
    const container = await oeffneFelder();
    expect(container.querySelectorAll('.db-fields-change-type')).toHaveLength(3);
    container.querySelectorAll('.db-fields-change-type')[2].click();
    await warte();
    expect(container.querySelector('.db-fields-type-field').value).toBe('pages');
    expect(container.querySelector('.db-fields-type-new').value).toBe('number');
    expect(container.querySelector('.db-fields-type-target')).toBeNull();
    waehle(container, '.db-fields-type-new', 'date');
    await warte();
    vorschau = {
      ok: true,
      datensaetze: 24,
      dateien: ['Library.md'],
      typWechsel: {
        feld: 'pages',
        alt: 'number',
        neu: 'date',
        ziel: null,
        entfallen: ['options.min'],
        ungueltig: 24,
        nichtAufloesbar: 0,
        verweisBeginnt: false,
        verweisEndet: false,
      },
    };
    container.querySelector('.db-fields-type-preview-open').click();
    await warte();
    expect(window.api.databaseSchemaVorschau).toHaveBeenLastCalledWith({
      tabelle: '/db/Library.md',
      schritt: { art: 'changeType', name: 'pages', typ: 'date' },
      vorgabeUebernehmen: false,
    });
    expect(container.querySelector('.db-fields-type-summary').textContent).toBe(
      '«pages»: Der Typ number wird zu date. Kein Wert wird umgeschrieben.',
    );
    expect(container.querySelector('.db-fields-type-invalid').textContent).toBe(
      '24 gefüllte Werte sind im neuen Typ ungültig. Sie bleiben unverändert stehen, werden beim Lesen markiert und zählen in abgeleiteten Ergebnissen nicht mit.',
    );
    expect(container.querySelector('.db-fields-type-dropped').textContent).toBe(
      'Diese Angaben passen nicht zum neuen Typ und entfallen: options.min',
    );
    expect(container.querySelector('.db-fields-type-unresolved')).toBeNull();
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
    ausfuehrung = { ok: true, dateien: ['Library.md'], ungueltig: 24 };
    felder = [FELDER[0], FELDER[1], { name: 'pages', type: 'date' }];
    container.querySelector('.db-fields-confirm').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).toHaveBeenCalledWith(
      expect.objectContaining({ schritt: { art: 'changeType', name: 'pages', typ: 'date' } }),
    );
    expect(container.querySelector('.db-fields-message').textContent).toBe(
      'Das Feld «pages» hat jetzt den Typ date; kein Wert wurde umgeschrieben.',
    );
    expect(zeilen(container)[2]).toEqual(['pages', 'date']);
  });

  it('fragt beim Datensatz-Verweis nach der Ziel-Tabelle, nennt die nicht auflösbaren Werte und ändert beim Abbrechen nichts', async () => {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-change-type')[1].click();
    await warte();
    waehle(container, '.db-fields-type-new', 'record');
    await warte();
    waehle(container, '.db-fields-type-target', ' Authors ');
    vorschau = {
      ok: true,
      datensaetze: 3,
      dateien: ['Library.md'],
      typWechsel: {
        feld: 'author',
        alt: 'string',
        neu: 'record',
        ziel: 'Authors',
        entfallen: [],
        ungueltig: 1,
        nichtAufloesbar: 1,
        verweisBeginnt: true,
        verweisEndet: false,
      },
    };
    container.querySelector('.db-fields-type-preview-open').click();
    await warte();
    expect(window.api.databaseSchemaVorschau).toHaveBeenLastCalledWith({
      tabelle: '/db/Library.md',
      schritt: { art: 'changeType', name: 'author', typ: 'record', zielTabelle: 'Authors' },
      vorgabeUebernehmen: false,
    });
    expect(container.querySelector('.db-fields-type-unresolved').textContent).toBe(
      '1 Wert trifft keinen Datensatz der Tabelle «Authors».',
    );
    expect(container.querySelector('.db-fields-type-reference').textContent).toBe(
      'Für das Feld beginnen Verweis-Prüfung und Lösch-Schutz.',
    );
    expect(container.querySelector('.db-fields-type-dropped')).toBeNull();
    container.querySelector('.db-fields-cancel').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
    expect(container.querySelector('.db-fields-preview')).toBeNull();
    vorschau = { ok: false, code: 'schemaZielTabelleUnbekannt', feld: 'Verlage' };
    container.querySelector('.db-fields-type-preview-open').click();
    await warte();
    expect(container.querySelector('.db-fields-error').textContent).toBe(
      'Nicht ausgeführt: Die Ziel-Tabelle «Verlage» ist im Bereich nicht zu finden.',
    );
  });

  it('sagt beim Wechsel weg vom Datensatz-Verweis, dass Verweis-Prüfung und Lösch-Schutz enden', async () => {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-change-type')[1].click();
    await warte();
    vorschau = {
      ok: true,
      datensaetze: 3,
      dateien: ['Library.md'],
      typWechsel: {
        feld: 'author',
        alt: 'record',
        neu: 'string',
        ziel: null,
        entfallen: ['options.table'],
        ungueltig: 0,
        verweisEndet: true,
      },
    };
    container.querySelector('.db-fields-type-preview-open').click();
    await warte();
    expect(container.querySelector('.db-fields-type-invalid').textContent).toBe(
      'Alle gefüllten Werte sind im neuen Typ gültig.',
    );
    expect(container.querySelector('.db-fields-type-reference').textContent).toBe(
      'Für das Feld enden Verweis-Prüfung und Lösch-Schutz.',
    );
  });
});

describe('Abschnitt «Felder»: Löschen (4T-002537, AK1 bis AK4, F8 B, S5)', () => {
  it('zeigt die Zahl gefüllter Werte und jede Verwendung und führt erst nach Bestätigung aus', async () => {
    const container = await oeffneFelder();
    expect(container.querySelectorAll('.db-fields-delete')).toHaveLength(3);
    container.querySelectorAll('.db-fields-delete')[2].click();
    await warte();
    expect(container.querySelector('.db-fields-delete-field').value).toBe('pages');
    vorschau = {
      ok: true,
      datensaetze: 3,
      dateien: ['Library.md'],
      loeschen: {
        feld: 'pages',
        werte: 2,
        schluessel: false,
        anzeige: false,
        entfallen: ['checks.1'],
      },
      fundstellen: [
        { datei: 'Library.md', art: 'definition', zeile: null, angabe: 'checks' },
        {
          datei: 'Library Form.md',
          art: 'maske',
          zeile: 6,
          text: '{{field:pages}}',
          platzhalter: 'field',
        },
      ],
      moeglicheFundstellen: [],
      unlesbar: [],
    };
    container.querySelector('.db-fields-delete-preview-open').click();
    await warte();
    expect(window.api.databaseSchemaVorschau).toHaveBeenLastCalledWith({
      tabelle: '/db/Library.md',
      schritt: { art: 'deleteField', name: 'pages' },
      vorgabeUebernehmen: false,
    });
    expect(container.querySelector('.db-fields-delete-summary').textContent).toBe(
      '«pages» wird gelöscht.',
    );
    expect(container.querySelector('.db-fields-delete-values').textContent).toBe(
      '2 gefüllte Werte werden entfernt und im Beleg der Definition bewahrt.',
    );
    expect(container.querySelector('.db-fields-delete-dropped').textContent).toBe(
      'Diese Angaben der Definition nennen das Feld und entfallen: checks.1',
    );
    expect(container.querySelector('.db-fields-delete-key')).toBeNull();
    const stellen = [...container.querySelectorAll('.db-fields-place')].map((z) => z.textContent);
    expect(stellen).toEqual(['Library Form.mdMaskeZeile 6{{field:pages}}']);
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
    ausfuehrung = { ok: true, dateien: ['Library.md'], entfernt: 2 };
    felder = [FELDER[0], FELDER[1]];
    container.querySelector('.db-fields-confirm').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).toHaveBeenCalledWith(
      expect.objectContaining({ schritt: { art: 'deleteField', name: 'pages' } }),
    );
    expect(container.querySelector('.db-fields-message').textContent).toBe(
      'Das Feld «pages» ist gelöscht; 2 Werte sind im Beleg der Definition bewahrt.',
    );
    expect(zeilen(container)).toEqual([
      ['title', 'string'],
      ['author', 'string'],
    ]);
  });

  it('nennt beim Schlüssel-Feld den Wegfall und die Verweis-Spalten und ändert beim Abbrechen nichts', async () => {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-delete')[0].click();
    await warte();
    vorschau = {
      ok: true,
      datensaetze: 3,
      dateien: ['Library.md'],
      loeschen: {
        feld: 'title',
        werte: 3,
        schluessel: true,
        anzeige: true,
        entfallen: ['key', 'display'],
      },
      fundstellen: [{ datei: 'Readings.md', art: 'verweisSpalte', zeile: null, feld: 'book' }],
      moeglicheFundstellen: [],
      unlesbar: [],
    };
    container.querySelector('.db-fields-delete-preview-open').click();
    await warte();
    expect(container.querySelector('.db-fields-delete-key').textContent).toBe(
      'Der fachliche Schlüssel der Tabelle entfällt; damit enden die Schlüssel-Prüfung und die Auflösung von Verweisen über den Schlüssel-Wert.',
    );
    expect(container.querySelector('.db-fields-delete-display').textContent).toBe(
      'Die Anzeige-Form der Tabelle entfällt.',
    );
    expect(container.querySelector('.db-fields-delete-dropped')).toBeNull();
    expect(container.querySelector('.db-fields-delete-references').textContent).toBe(
      'Readings.mdVerweis-Spaltebook',
    );
    container.querySelector('.db-fields-cancel').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
    expect(container.querySelector('.db-fields-preview')).toBeNull();
    expect(zeilen(container)).toHaveLength(3);
  });

  it('nennt in der Kartei-Form die Karteikarten, ein Feld ohne Werte und meldet das einzige Feld', async () => {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-delete')[1].click();
    await warte();
    vorschau = {
      ok: true,
      kartei: true,
      karteikarten: 4,
      datensaetze: 5,
      dateien: ['Authors/Authors.md'],
      loeschen: { feld: 'author', werte: 0, schluessel: false, anzeige: false, entfallen: [] },
      fundstellen: [],
      moeglicheFundstellen: [],
      unlesbar: [],
    };
    container.querySelector('.db-fields-delete-preview-open').click();
    await warte();
    expect(container.querySelector('.db-fields-delete-values').textContent).toBe(
      'Das Feld trägt keinen gefüllten Wert.',
    );
    expect(
      container.querySelector('.db-fields-delete-preview .db-fields-preview-cards').textContent,
    ).toBe(
      'In 4 Karteikarten wird allein die Angabe des Feldes entfernt; Freitext und übrige Angaben bleiben unverändert.',
    );
    container.querySelector('.db-fields-cancel').click();
    await warte();
    vorschau = { ok: false, code: 'schemaEinzigesFeld', feld: 'author' };
    container.querySelector('.db-fields-delete-preview-open').click();
    await warte();
    expect(container.querySelector('.db-fields-error').textContent).toBe(
      'Nicht ausgeführt: «author» ist das einzige Feld der Tabelle.',
    );
  });
});

describe('Abschnitt «Felder»: Pflicht-Angabe setzen (4T-002538, AK1, AK3, F9 A)', () => {
  it('nennt vor der Wirkung die Zahl der regelwidrig werdenden Datensätze und führt erst nach Bestätigung aus', async () => {
    const container = await oeffneFelder();
    expect(container.querySelectorAll('.db-fields-required')).toHaveLength(3);
    container.querySelectorAll('.db-fields-required')[1].click();
    await warte();
    expect(container.querySelector('.db-fields-required-field').value).toBe('author');
    vorschau = {
      ok: true,
      datensaetze: 3,
      dateien: ['Library.md'],
      neuRegelwidrig: 2,
      pflicht: { feld: 'author' },
    };
    container.querySelector('.db-fields-required-preview-open').click();
    await warte();
    expect(window.api.databaseSchemaVorschau).toHaveBeenLastCalledWith({
      tabelle: '/db/Library.md',
      schritt: { art: 'setRequired', name: 'author' },
      vorgabeUebernehmen: false,
    });
    expect(container.querySelector('.db-fields-required-summary').textContent).toBe(
      '«author» wird Pflicht-Angabe. Geschrieben wird allein die Definition; kein Datensatz wird geändert.',
    );
    expect(container.querySelector('.db-fields-required-affected').textContent).toBe(
      '2 vorhandene Datensätze werden dadurch regelwidrig.',
    );
    expect(container.querySelector('.db-fields-required-none')).toBeNull();
    // Die allgemeine Zeile der übrigen Arten steht nicht doppelt da.
    expect(container.querySelector('.db-fields-preview-invalid')).toBeNull();
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
    ausfuehrung = { ok: true, dateien: ['Library.md'], regelwidrig: 1 };
    container.querySelector('.db-fields-confirm').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).toHaveBeenCalledWith(
      expect.objectContaining({ schritt: { art: 'setRequired', name: 'author' } }),
    );
    expect(container.querySelector('.db-fields-message').textContent).toBe(
      'Das Feld «author» ist jetzt Pflicht-Angabe; 1 Datensatz ist dadurch regelwidrig.',
    );
  });

  it('sagt, wenn kein Datensatz betroffen ist, und ändert beim Abbrechen nichts', async () => {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-required')[0].click();
    await warte();
    vorschau = {
      ok: true,
      datensaetze: 3,
      dateien: ['Library.md'],
      neuRegelwidrig: 0,
      pflicht: { feld: 'title' },
    };
    container.querySelector('.db-fields-required-preview-open').click();
    await warte();
    expect(container.querySelector('.db-fields-required-affected')).toBeNull();
    expect(container.querySelector('.db-fields-required-none').textContent).toBe(
      'Kein vorhandener Datensatz wird dadurch regelwidrig.',
    );
    container.querySelector('.db-fields-cancel').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
    expect(container.querySelector('.db-fields-preview')).toBeNull();
    expect(zeilen(container)).toHaveLength(3);
  });

  it('meldet ein Feld, das schon Pflicht ist, und einen Wahrheitswert mit eigenem Text', async () => {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-required')[2].click();
    await warte();
    vorschau = { ok: false, code: 'schemaPflichtSchonGesetzt', feld: 'pages' };
    container.querySelector('.db-fields-required-preview-open').click();
    await warte();
    expect(container.querySelector('.db-fields-error').textContent).toBe(
      'Das Feld «pages» ist bereits Pflicht-Angabe. Aufheben lässt sich die Pflicht-Angabe hier nicht.',
    );
    vorschau = { ok: false, code: 'schemaPflichtWahrheitswert', feld: 'pages' };
    container.querySelector('.db-fields-required-preview-open').click();
    await warte();
    expect(container.querySelector('.db-fields-error').textContent).toBe(
      'Das Feld «pages» ist ein Wahrheitswert. Ein leerer Wert gilt dort als «nein», eine Pflicht-Angabe hätte keine Wirkung.',
    );
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
  });
});

describe('Kommandos des Abschnitts «Felder» (4T-002534, F1 A, Aus-Zustand)', () => {
  const IDS = [
    'database.addField',
    'database.moveFieldUp',
    'database.moveFieldDown',
    'database.renameField',
    'database.changeFieldType',
    'database.deleteField',
    'database.setFieldRequired',
  ];
  it('stehen in der Registry, mit Texten, und entfallen im Aus-Zustand der Erweiterung', () => {
    for (const id of IDS) {
      const eintrag = COMMANDS.find((c) => c.id === id);
      expect(eintrag, id).toBeDefined();
      expect(de[eintrag.labelKey], id).toBeTruthy();
      expect(de[eintrag.descKey], id).toBeTruthy();
      expect(disabledCommandIdSet(['database']).has(id)).toBe(true);
      expect(disabledCommandIdSet([]).has(id)).toBe(false);
    }
  });
});
