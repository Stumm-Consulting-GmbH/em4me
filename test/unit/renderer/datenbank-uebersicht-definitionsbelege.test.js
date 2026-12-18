// @vitest-environment jsdom
// 4T-002400 (Epic 3E-000267, F12 A): Die Liste «Änderungen der Definition» auf
// der Übersichts-Seite der Datenbank — was die Seite aus einer gegebenen
// Antwort des Kanals `database:definitionsBelege` macht.
//
// **Warum eine eigene Prüfdatei** neben `datenbank-uebersicht-seite.test.js`:
// Jene steht an ihrem Zeilen-Budget für Prüfdateien; der Aufbau der Seite ist
// hier aus ihr übernommen (Bestands-Markup, Kanal-Doppel, Lebenszyklus). Die
// Erhebung prüft `test/unit/db-definitions-beleg.test.js` am echten Kanal.
//
// **Der deutsche Katalog wird geladen**, weil Art und Umfang als Sätze in der
// Sprache des Anwenders stehen sollen.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import enDict from '../../../src/i18n/en.json';
import frDict from '../../../src/i18n/fr.json';
import esDict from '../../../src/i18n/es.json';
import itDict from '../../../src/i18n/it.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

// Bestands-Markup, so weit die System-Seiten es anfassen (Muster
// datenbank-uebersicht-seite.test.js).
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

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const seite = await import('../../../src/renderer/modules/database/datenbank-uebersicht-seite.js');
const systemPages = await import('../../../src/renderer/modules/app/system-pages.js');
const helfer = await import('../../../src/renderer/modules/database/datenbank-bereich.js');

// Seiten-Lebenszyklus wie beim echten Öffnen.
async function baue() {
  const def = systemPages.systemPageById(seite.DATENBANK_UEBERSICHT_PAGE_ID);
  def.onOpen();
  const container = document.createElement('div');
  document.body.appendChild(container);
  def.mount(container);
  for (let i = 0; i < 5; i++) await Promise.resolve();
  return container;
}

function auskunft(ueberschreibungen = {}) {
  return {
    status: 'ready',
    istDatenbankBereich: true,
    steckbrief: { name: 'Bibliothek' },
    tabellen: [],
    hints: [],
    ...ueberschreibungen,
  };
}

beforeEach(() => {
  helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
  antwort = auskunft();
});

// 4T-002400 (Epic 3E-000267, F12 A): Die Liste «Änderungen der Definition» je
// Tabelle — auf Anforderung gelesen, jüngster Beleg zuerst, mit Zeitpunkt in der
// Zeitzone des Anwenders, Benutzer, Art, Feld und Umfang.
describe('Übersichts-Seite der Datenbank: Änderungen der Definition (4T-002400)', () => {
  let liste = null;
  const anfragen = [];
  window.api.databaseDefinitionsBelege = async (params) => {
    anfragen.push(params);
    return liste;
  };

  async function oeffneListe(container) {
    container.querySelector('.db-overview-definition-log').click();
    for (let i = 0; i < 5; i++) await Promise.resolve();
  }

  function zeilen(container) {
    return [...container.querySelectorAll('.db-definition-log-row')].map((zeile) =>
      [...zeile.children].map((zelle) => zelle.textContent),
    );
  }

  it('zeigt je Tabelle den Knopf und liest erst auf Anforderung', async () => {
    antwort = auskunft({
      tabellen: [
        { name: 'Library', path: '/db/Library.md', felder: 2, hints: [] },
        { name: 'Authors', path: '/db/Authors/Authors.md', felder: 1, hints: [], storage: 'cards' },
      ],
    });
    liste = { status: 'ready', belege: [] };
    anfragen.length = 0;
    const container = await baue();
    const knoepfe = container.querySelectorAll('.db-overview-definition-log');
    expect([...knoepfe].map((k) => k.textContent)).toEqual([
      'Änderungen der Definition',
      'Änderungen der Definition',
    ]);
    expect(anfragen).toEqual([]);
    expect(container.querySelector('.db-definition-log')).toBeNull();
    knoepfe[1].click();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(anfragen).toEqual([{ tabelle: '/db/Authors/Authors.md' }]);
    const abschnitt = container.querySelector('.db-definition-log');
    expect(abschnitt.querySelector('.db-definition-log-subject').textContent).toBe(
      'Änderungen der Definition der Tabelle «Authors»',
    );
    expect(abschnitt.querySelector('.db-definition-log-none')).not.toBeNull();
  });

  it('listet die Belege in der gelieferten Reihenfolge mit Art, Feld und Umfang', async () => {
    antwort = auskunft({
      tabellen: [{ name: 'Library', path: '/db/Library.md', felder: 2, hints: [] }],
    });
    liste = {
      status: 'ready',
      belege: [
        {
          zeitpunkt: '2026-11-04T10:15:00Z',
          benutzer: 'anna',
          eintraege: [{ name: 'pages', art: 'entfernt', angabe: false }],
          datensaetze: 24,
          schritt: 3,
          werte: 20,
        },
        {
          zeitpunkt: '2026-11-04T09:00:00Z',
          benutzer: 'bert',
          eintraege: [{ name: 'pages', art: 'geaendert', angabe: false }],
          datensaetze: null,
          schritt: null,
          werte: 0,
        },
        {
          zeitpunkt: '2026-11-03T08:00:00Z',
          benutzer: 'carla',
          eintraege: [
            { name: 'year', art: 'hinzugefuegt', angabe: false },
            { name: 'key', art: 'geaendert', angabe: true },
          ],
          datensaetze: 0,
          schritt: null,
          werte: 0,
        },
        // 4T-002536 (F7 A): ein Typ-Wechsel nennt beide Typen und die ungültigen Werte.
        {
          zeitpunkt: '2026-11-02T08:00:00Z',
          benutzer: 'dora',
          eintraege: [{ name: 'acquired', art: 'geaendert', angabe: false }],
          datensaetze: null,
          schritt: null,
          werte: 0,
          typAlt: 'string',
          typNeu: 'number',
          ungueltig: 2,
        },
        // 4T-002537 (F8 B): eine Löschung nennt das gelöschte Feld, nicht die Felder,
        // die dabei ihre Stelle wechseln, und die Zahl der entfernten Werte.
        {
          zeitpunkt: '2026-11-01T08:00:00Z',
          benutzer: 'emil',
          eintraege: [
            { name: 'onLoan', art: 'entfernt', angabe: false },
            { name: 'note', art: 'geaendert', angabe: false },
            { name: 'key', art: 'entfernt', angabe: true },
          ],
          datensaetze: 3,
          schritt: null,
          werte: 2,
          entfernt: 2,
        },
      ],
    };
    const container = await baue();
    await oeffneListe(container);
    const kopf = [...container.querySelectorAll('.db-definition-log-table th')].map(
      (e) => e.textContent,
    );
    expect(kopf).toEqual(['Zeitpunkt', 'Benutzer', 'Art', 'Feld', 'Umfang']);
    const z = zeilen(container);
    expect(z.map((zeile) => zeile.slice(1))).toEqual([
      ['anna', 'Feld entfernt', 'pages', '24 Datensätze, 20 Werte bewahrt, Schema-Schritt 3'],
      ['bert', 'Feld geändert', 'pages', 'Nur die Definition'],
      ['carla', 'Mehrere Änderungen', 'year, key', 'Nur die Definition'],
      [
        'dora',
        'Feld geändert',
        'acquired',
        'Nur die Definition, Typ string zu number, 2 Werte im neuen Typ ungültig',
      ],
      ['emil', 'Feld gelöscht', 'onLoan', '3 Datensätze, 2 Werte entfernt und bewahrt'],
    ]);
    // Der Zeitpunkt steht in der Zeitzone des Anwenders, nicht als UTC-Text.
    expect(z[0][0]).not.toContain('T10:15:00Z');
    expect(z[0][0]).toBe(
      new Date('2026-11-04T10:15:00Z').toLocaleString('de', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  });

  // Nacharbeit vom 2026-11-05 (4T-002534): Mit der Angabe der Änderung am Beleg
  // nennen Hinzufügen, Verschieben und Umbenennen ihre Art und allein ihr Feld,
  // nicht die Felder, die dabei ihre Stelle wechseln; Typ-Wechsel und Löschen
  // bleiben, wie sie sind.
  it('zeigt Hinzufügen, Verschieben und Umbenennen mit ihrer Art und allein dem betroffenen Feld', async () => {
    antwort = auskunft({
      tabellen: [{ name: 'Library', path: '/db/Library.md', felder: 2, hints: [] }],
    });
    const beleg = (aenderung, eintraege, mehr = {}) => ({
      zeitpunkt: '2026-11-05T10:00:00Z',
      benutzer: 'anna',
      eintraege,
      datensaetze: null,
      schritt: null,
      werte: 0,
      aenderung,
      ...mehr,
    });
    const geaendert = (name) => ({ name, art: 'geaendert', angabe: false });
    liste = {
      status: 'ready',
      belege: [
        beleg({ art: 'addField', feld: 'isbn13', neuerName: null }, [
          geaendert('title'),
          { name: 'isbn13', art: 'hinzugefuegt', angabe: false },
          geaendert('pages'),
        ]),
        beleg({ art: 'moveField', feld: 'pages', neuerName: null }, [
          geaendert('title'),
          geaendert('pages'),
        ]),
        beleg({ art: 'renameField', feld: 'pages', neuerName: 'Pages' }, [geaendert('Pages')]),
        beleg({ art: 'changeType', feld: 'acquired', neuerName: null }, [geaendert('acquired')], {
          typAlt: 'string',
          typNeu: 'date',
          ungueltig: 0,
        }),
        beleg(
          { art: 'deleteField', feld: 'onLoan', neuerName: null },
          [{ name: 'onLoan', art: 'entfernt', angabe: false }, geaendert('note')],
          { entfernt: 1, datensaetze: 2 },
        ),
        // 4T-002538 (F9 A): Pflicht-Angabe gesetzt, mit der Zahl regelwidriger Datensätze.
        beleg({ art: 'setRequired', feld: 'loanNote', neuerName: null }, [geaendert('loanNote')], {
          regelwidrig: 2,
        }),
        beleg({ art: 'setRequired', feld: 'title', neuerName: null }, [geaendert('title')], {
          regelwidrig: 0,
        }),
        // N4 (4T-002539): Umsortieren aus dem Text, ohne einzelnes Feld; genannt sind
        // die Felder mit geänderter Stelle, keine Angabe des Behälters.
        beleg({ art: 'moveField', feld: null, neuerName: null }, [
          geaendert('author'),
          geaendert('pages'),
          { name: 'display', art: 'geaendert', angabe: true },
        ]),
        // N4: Löschen aus dem Text mit Schritt, ohne entfernte Werte; daneben eine Angabe.
        beleg(
          { art: 'deleteField', feld: 'isbn', neuerName: null },
          [
            { name: 'isbn', art: 'entfernt', angabe: false },
            { name: 'display', art: 'geaendert', angabe: true },
          ],
          { schritt: 3 },
        ),
      ],
    };
    const container = await baue();
    await oeffneListe(container);
    expect(zeilen(container).map((zeile) => zeile.slice(2, 4))).toEqual([
      ['Feld hinzugefügt', 'isbn13'],
      ['Feld verschoben', 'pages'],
      ['Feld umbenannt', 'pages → Pages'],
      ['Feld geändert', 'acquired'],
      ['Feld gelöscht', 'onLoan'],
      ['Pflicht-Angabe gesetzt', 'loanNote'],
      ['Pflicht-Angabe gesetzt', 'title'],
      ['Reihenfolge geändert', 'author, pages'],
      ['Feld gelöscht', 'isbn'],
    ]);
    expect(
      zeilen(container)
        .map((zeile) => zeile[4])
        .slice(-4, -2),
    ).toEqual([
      'Nur die Definition, 2 Datensätze regelwidrig',
      'Nur die Definition, 0 Datensätze regelwidrig',
    ]);
  });

  it('meldet eine nicht lesbare Antwort und verwirft die Liste beim Neu-Öffnen', async () => {
    antwort = auskunft({
      tabellen: [{ name: 'Library', path: '/db/Library.md', felder: 2, hints: [] }],
    });
    liste = { status: 'unavailable', belege: [] };
    let container = await baue();
    await oeffneListe(container);
    expect(container.querySelector('.db-definition-log-failed')).not.toBeNull();
    container = await baue();
    expect(container.querySelector('.db-definition-log')).toBeNull();
  });

  it('führt die neuen Texte in allen fünf Sprachen', () => {
    for (const dict of [de, enDict, frDict, esDict, itDict]) {
      for (const key of [
        'database.overview.section.definitionLog',
        'database.definitionLog.action',
        'database.definitionLog.kind.several',
        'database.definitionLog.scope.records.one',
        'database.definitionLog.scope.records.other',
        'database.definitionLog.scope.type',
        'database.definitionLog.scope.invalid.other',
        'database.definitionLog.kind.deleted',
        'database.definitionLog.scope.removed.one',
        'database.definitionLog.saveFailed',
        'database.definitionLog.kind.moved',
        'database.definitionLog.kind.renamed',
        'database.definitionLog.field.renamed',
        'database.definitionLog.kind.required',
        'database.definitionLog.kind.reordered',
        'database.definitionLog.scope.nonCompliant.one',
        'database.definitionLog.scope.nonCompliant.other',
      ])
        expect(typeof dict[key] === 'string' && dict[key] !== '', key).toBe(true);
    }
  });
});

// 4T-002540 (Epic 3E-000267, F12 A; Story AK2): Schema-Version im Steckbrief und
// Schema-Stand je Tabelle. Die Schema-Version ist Text des Autors und wird so
// gezeigt, wie sie dasteht; der Schema-Stand ist die höchste Nummer der
// Schema-Schritte, ohne Schritte 0 und bei einer fehlerhaften Liste ein Wort.
describe('Übersichts-Seite der Datenbank: Schema-Version und Schema-Stand (4T-002540)', () => {
  function steckbriefZeilen(container) {
    return [...container.querySelectorAll('.db-overview-row')].map((z) => [
      z.querySelector('.db-overview-row-label').textContent,
      z.querySelector('.db-overview-row-value').textContent,
    ]);
  }

  it('zeigt die Schema-Version des Steckbriefs als Text des Autors', async () => {
    antwort = auskunft({
      steckbrief: { name: 'Bibliothek', description: 'Bücher', schemaVersion: '1.0' },
    });
    const container = await baue();
    expect(steckbriefZeilen(container)).toEqual([
      ['Name', 'Bibliothek'],
      ['Beschreibung', 'Bücher'],
      ['Schema-Version', '1.0'],
    ]);
  });

  it('nennt den Ersatz-Text ohne Schema-Version', async () => {
    const container = await baue();
    expect(steckbriefZeilen(container)[2]).toEqual(['Schema-Version', 'nicht angegeben']);
  });

  it('zeigt je Tabelle den Schema-Stand: 0 ohne Schritte, die Zahl, «nicht lesbar»', async () => {
    antwort = auskunft({
      tabellen: [
        { name: 'Ohne', felder: 1, hints: [] },
        { name: 'Mit', felder: 2, hints: [], schemaStand: 3 },
        { name: 'Defekt', felder: 2, hints: [], schemaStand: null },
      ],
    });
    const container = await baue();
    const zellen = [...container.querySelectorAll('.db-overview-table-schema')];
    expect(zellen.map((e) => e.textContent)).toEqual(['0', '3', 'nicht lesbar']);
    expect(zellen[2].classList.contains('db-overview-table-schema-unknown')).toBe(true);
    expect(zellen[1].classList.contains('db-overview-table-schema-unknown')).toBe(false);
  });
});
