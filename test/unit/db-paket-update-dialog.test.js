// @vitest-environment jsdom
// 4T-002775 (Epic 3E-000269): Die Bedienung der Aktualisierung eines
// eingelesenen Pakets im Dialog des Einlesens und die Marke des Datenschritts in
// der Übersicht, am Modul der Oberfläche, mit gefälschter Brücke und ohne Browser.
//
// Geprüft wird, was der Anwender sieht und was an den Kanal geht: die Vorschau
// mit Einleitung, Stand, Feldern, neuen Tabellen, Meldungen samt Wahl und den
// Masken-Dateien (O2); die Wahl im Feld `wahl` des Anwendens, die neue Vorschau
// nach geändertem Stand und der Bericht mit dem nicht gekommenen Feld und den
// noch ausstehenden Datensätzen (O3); die Sätze der Abweisungen (O4); die Marke
// der Phase `daten` mit ihren beiden Handgriffen (O5); und dass das Einlesen
// unverändert bleibt. Mit geladenem deutschen Katalog, damit der Wortlaut
// verglichen wird und ein unbekannter Schlüssel auffiele.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './renderer/api-stub.js';
import DE from '../../src/i18n/de.json';
import EN from '../../src/i18n/en.json';
import ES from '../../src/i18n/es.json';
import FR from '../../src/i18n/fr.json';
import IT from '../../src/i18n/it.json';

const KATALOGE = { de: DE, en: EN, es: ES, fr: FR, it: IT };
// Das Wort, mit dem der Satz der erneuten Meldung je Sprache zurückschaut.
const FRUEHER_GEMELDET = { de: 'bereits', en: 'already', es: 'ya ', fr: 'déjà', it: 'già' };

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

const { zeigeEinleseDialog, paketEinlesen, einleseHinweise, setzeNachPaketEinlesen, meldungText } =
  await import('../../src/renderer/modules/database/paket-import.js');
const { datumText } = await import('../../src/renderer/modules/database/paket-import-inhalt.js');
const lebenszyklus = await import('../../src/renderer/modules/extensions/extension-lifecycle.js');

const P = 'database.paketImport.';
const PU = 'database.paketUpdate.';
const satz = (key, werte = {}) => {
  let text = DE[key];
  expect(text, key).toBeTypeOf('string');
  for (const [platz, wert] of Object.entries(werte))
    text = text.split(`{${platz}}`).join(String(wert));
  return text;
};
const zahl = (key, n, werte = {}) => satz(`${key}.${n === 1 ? 'one' : 'other'}`, { n, ...werte });

const ERSTELLT = '2026-11-20T09:15:00Z';

// Eine Vorschau der Aktualisierung in der Gestalt des Haupt-Prozesses.
function vorschau(mehr = {}) {
  return {
    signatur: 'sig-1',
    paket: { name: 'Bibliothek', stand: 4 },
    eingelesen: { stand: 3 },
    tabellen: {
      Library: {
        schritte: [
          { n: 4, op: 'addField', field: { name: 'Signatur' } },
          { n: 5, op: 'renameField', from: 'Titel', to: 'Werktitel' },
        ],
        herkunftEntfernen: [],
        meldungen: [],
        bericht: [],
      },
    },
    meldungen: [
      {
        tabelle: 'Library',
        row: 2,
        aspekt: 'type',
        art: 'touched',
        schritt: 6,
        wahlen: ['decline', 'accept'],
        vorgabe: 'decline',
      },
      {
        tabelle: 'Library',
        row: 7,
        aspekt: 'exists',
        art: 'sameName',
        schritt: 4,
        wahlen: ['decline'],
        vorgabe: 'decline',
      },
    ],
    neueTabellen: ['Ausleihe'],
    entfernteTabellen: [],
    fehlendeTabellen: [],
    tabellenAnlage: [{ name: 'Ausleihe', pfad: 'Ausleihe.md', storage: 'table', datensaetze: 3 }],
    angaben: {
      Library: {
        felder: [
          { row: 2, feld: 'Jahr', angaben: [{ angabe: 'label', ausgang: 'updated', wert: 'J' }] },
        ],
        tabelle: [],
      },
    },
    rollen: null,
    paketDateien: [
      {
        pfad: 'Library-Maske.md',
        ausgang: 'choice',
        kopie: 'Library-Maske 2.md',
        meldung: { wahlen: ['takeNew', 'keepMine'], vorgabe: 'takeNew' },
      },
    ],
    standardMasken: [],
    ...mehr,
  };
}

const geoeffnet = (mehr = {}) => ({
  ok: true,
  art: 'aktualisierung',
  vorgang: 'v-1',
  datei: 'Bibliothek-4.em4db',
  vorschau: vorschau(mehr),
});

async function auslaufen() {
  for (let i = 0; i < 4; i++) await new Promise((fertig) => setTimeout(fertig, 0));
}

const dialog = () => document.querySelector('.db-paket-import-modal');
const q = (sel) => dialog().querySelector(sel);
const texte = (sel) => [...dialog().querySelectorAll(sel)].map((k) => k.textContent);
const hinweisText = () => document.getElementById('statusbar-hint').textContent;
const applies = () =>
  anfragen.filter(([n]) => n === 'databasePaketImportApply').map(([, params]) => params);
const meldungen = () => [...dialog().querySelectorAll('.db-paket-update-notice')];
const wahlenIn = (knoten) =>
  [...knoten.querySelectorAll('.db-paket-update-choice-input')].map((f) => [f.value, f.checked]);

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

describe('Paket aktualisieren: die Vorschau (O1, O2)', () => {
  it('steht im selben Dialog mit eigenem Titel, Einleitung, Stand und Knopf «Aktualisieren»', async () => {
    await oeffne();
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${PU}title`));
    expect(q('.db-paket-update-intro').textContent).toBe(satz(`${PU}intro`));
    expect(texte('.db-paket-update-stand')).toEqual([
      satz(`${PU}packageName`, { name: 'Bibliothek' }),
      satz(`${PU}standPackage`, { stand: 4 }),
      satz(`${PU}standCurrent`, { stand: 3 }),
    ]);
    expect(q('.db-paket-import-ok').textContent).toBe(satz(`${PU}ok`));
  });

  it('nennt neue und umbenannte Felder und die neue Tabelle mit ihren Datensätzen', async () => {
    await oeffne();
    expect(texte('.db-paket-update-fields-list li')).toEqual([
      satz(`${PU}fields.added`, { tabelle: 'Library', feld: 'Signatur' }),
      satz(`${PU}fields.renamed`, { tabelle: 'Library', von: 'Titel', nach: 'Werktitel' }),
    ]);
    expect(texte('.db-paket-update-tables-list li')).toEqual([
      zahl(`${PU}tables.newLine`, 3, { tabelle: 'Ausleihe.md' }),
    ]);
  });

  it('eine Meldung mit zwei Wahlen zeigt beide, vorbelegt ist «nicht übernehmen»', async () => {
    await oeffne();
    const [erste] = meldungen();
    expect(erste.querySelector('.db-paket-update-notice-place').textContent).toBe(
      satz(`${PU}notice.where`, {
        tabelle: 'Library',
        feld: 'Jahr',
        aspekt: DE[`${PU}aspect.type`],
      }),
    );
    expect(erste.querySelector('.db-paket-update-notice-text').textContent).toBe(
      satz(`${PU}notice.kind.touched`),
    );
    expect(wahlenIn(erste)).toEqual([
      ['decline', true],
      ['accept', false],
    ]);
    expect(
      [...erste.querySelectorAll('.db-paket-update-choice-option')].map((k) => k.textContent),
    ).toEqual([satz(`${PU}choice.decline`), satz(`${PU}choice.accept`)]);
    expect(erste.querySelector('.db-paket-update-notice-again')).toBeNull();
  });

  it('bei gleichem Namen steht allein «nicht übernehmen» mit dem Satz zum neuen Feld', async () => {
    await oeffne(
      geoeffnet({
        meldungen: [{ ...vorschau().meldungen[1], wahlen: ['decline', 'accept'] }],
      }),
    );
    const [einzige] = meldungen();
    expect(wahlenIn(einzige)).toEqual([['decline', true]]);
    expect(einzige.querySelector('.db-paket-update-notice-same-name').textContent).toBe(
      satz(`${PU}notice.sameNameHint`),
    );
  });

  it('«bereits früher gemeldet» steht nur mit Kennzeichen', async () => {
    await oeffne(geoeffnet({ meldungen: [{ ...vorschau().meldungen[0], erneutGemeldet: true }] }));
    expect(meldungen()[0].querySelector('.db-paket-update-notice-again').textContent).toBe(
      satz(`${PU}notice.again`),
    );
  });

  it('eine Masken-Datei mit Wahl nennt Ausgang, Kopie und beide Wahlen', async () => {
    await oeffne();
    const datei = dialog().querySelector('.db-paket-update-file');
    expect(datei.querySelector('.db-paket-update-file-text').textContent).toBe(
      satz(`${PU}line`, { ort: 'Library-Maske.md', ausgang: DE[`${PU}file.choice`] }),
    );
    expect(datei.querySelector('.db-paket-update-file-copy').textContent).toBe(
      satz(`${PU}file.copyOther`, { kopie: 'Library-Maske 2.md' }),
    );
    expect(wahlenIn(datei)).toEqual([
      ['takeNew', true],
      ['keepMine', false],
    ]);
    expect(datei.querySelector('.db-paket-update-file-again')).toBeNull();
  });

  // Review-Runde 2: Vorbelegt ist die Vorgabe des Haupt-Prozesses oder eine schon
  // getroffene Wahl, nie bloß die erste angebotene Wahl.
  it('die Vorbelegung folgt Vorgabe und getroffener Wahl, nicht der Reihenfolge', async () => {
    await oeffne(
      geoeffnet({
        meldungen: [{ ...vorschau().meldungen[0], gewaehlt: 'accept' }],
        paketDateien: [
          {
            ...vorschau().paketDateien[0],
            meldung: { wahlen: ['keepMine', 'takeNew'], vorgabe: 'takeNew' },
          },
        ],
      }),
    );
    expect(wahlenIn(meldungen()[0])).toEqual([
      ['decline', false],
      ['accept', true],
    ]);
    expect(wahlenIn(dialog().querySelector('.db-paket-update-file'))).toEqual([
      ['keepMine', false],
      ['takeNew', true],
    ]);
  });

  it('eine ersetzte Datei und eine abweichende Ablage-Form stehen mit ihrem Satz', async () => {
    const tabelle = vorschau().tabellen.Library;
    await oeffne(
      geoeffnet({
        tabellen: {
          Library: {
            ...tabelle,
            bericht: [{ art: 'storageDiffers', empfaenger: 'cards', paket: 'table' }],
          },
        },
        paketDateien: [{ pfad: 'Ausleihen.mddbq', ausgang: 'replaced' }],
      }),
    );
    const datei = dialog().querySelector('.db-paket-update-file');
    expect(datei.querySelector('.db-paket-update-file-text').textContent).toBe(
      satz(`${PU}line`, { ort: 'Ausleihen.mddbq', ausgang: DE[`${PU}file.replaced`] }),
    );
    expect(wahlenIn(datei)).toEqual([]);
    expect(texte('.db-paket-update-entries-list li')).toEqual([
      satz(`${PU}entry.storageDiffers`, {
        tabelle: 'Library',
        empfaenger: DE[`${PU}storage.cards`],
        paket: DE[`${PU}storage.table`],
      }),
    ]);
  });

  it('die Ankündigung der erneuten Meldung steht bei einer Datei nur mit Kennzeichen', async () => {
    await oeffne(
      geoeffnet({ paketDateien: [{ ...vorschau().paketDateien[0], erneutGemeldet: true }] }),
    );
    expect(
      dialog().querySelector('.db-paket-update-file .db-paket-update-file-again').textContent,
    ).toBe(satz(`${PU}file.again`));
  });
});

// --- Anwenden und Bericht ------------------------------------------------------------

describe('Paket aktualisieren: «Aktualisieren» und der Bericht (O3)', () => {
  it('die getroffene Wahl geht im Feld «wahl» an das Anwenden', async () => {
    antworte('databasePaketImportApply', { ok: true, art: 'aktualisierung', bericht: {} });
    await oeffne();
    meldungen()[0].querySelector('input[value="accept"]').click();
    dialog().querySelector('.db-paket-update-file input[value="keepMine"]').click();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(applies()).toEqual([
      {
        vorgang: 'v-1',
        signatur: 'sig-1',
        wahl: [
          { tabelle: 'Library', row: 2, aspekt: 'type', wahl: 'accept' },
          { tabelle: 'Library', row: 7, aspekt: 'exists', wahl: 'decline' },
          { datei: 'Library-Maske.md', wahl: 'keepMine' },
        ],
      },
    ]);
  });

  it('nach geändertem Stand steht die neue Vorschau mit einem Satz darüber, mit ihrer Signatur', async () => {
    let runde = 0;
    antworte('databasePaketImportApply', () => {
      runde += 1;
      return runde === 1
        ? {
            ok: false,
            art: 'aktualisierung',
            code: 'standGeaendert',
            vorschau: vorschau({ signatur: 'sig-2', meldungen: [] }),
          }
        : { ok: true, art: 'aktualisierung', bericht: {} };
    });
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('.db-paket-import-notice').textContent).toBe(satz(`${P}changed`));
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${PU}title`));
    expect(meldungen()).toHaveLength(0);
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(applies().map((a) => a.signatur)).toEqual(['sig-1', 'sig-2']);
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${PU}reportTitle`));
  });

  it('der Bericht nennt Dateien, Schritte, das nicht gekommene Feld und die ausstehenden Datensätze', async () => {
    antworte('databasePaketImportApply', {
      ok: true,
      art: 'aktualisierung',
      bericht: {
        vorgang: 9,
        dateien: ['Library.md', 'Ausleihe.md'],
        angewandt: { Library: { angewandt: [4, 5], herkunft: [] } },
        tabellen: {
          Library: { bericht: [{ art: 'notArrived', feld: 'Signatur', row: 7 }] },
        },
        meldungen: [],
        paketDateien: [],
        daten: { vorgang: 9, grund: 'offen', lagen: [] },
      },
    });
    const { schluss } = await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${PU}reportTitle`));
    expect(q('.db-paket-update-report-files').textContent).toBe(zahl(`${PU}report.files`, 2));
    expect(texte('.db-paket-update-report-steps-list li')).toEqual([
      zahl(`${PU}report.steps`, 2, { tabelle: 'Library' }),
    ]);
    expect(texte('.db-paket-update-entries-list li')).toEqual([
      satz(`${PU}entry.notArrived`, { tabelle: 'Library', feld: 'Signatur' }),
    ]);
    expect(texte('.db-paket-update-entries-list li')[0]).toContain(
      'ist nicht gekommen, weil Ihre Tabelle schon ein Feld dieses Namens hat.',
    );
    expect(q('.db-paket-update-report-data').textContent).toBe(satz(`${PU}report.dataPending`));
    q('.db-paket-import-close').click();
    expect(await schluss).toBe(true);
    expect(nachher).toBe(1);
  });

  it('der Bericht nennt je Meldung und je Datei den Ausgang der getroffenen Wahl', async () => {
    const [typ, gleich] = vorschau().meldungen;
    const [maske] = vorschau().paketDateien;
    antworte('databasePaketImportApply', {
      ok: true,
      art: 'aktualisierung',
      bericht: {
        ...vorschau({
          meldungen: [
            { ...typ, gewaehlt: 'accept' },
            { ...gleich, gewaehlt: 'decline' },
          ],
          paketDateien: [
            { ...maske, meldung: { ...maske.meldung, gewaehlt: 'takeNew' } },
            {
              ...maske,
              pfad: 'Ausleihen.mddbq',
              meldung: { ...maske.meldung, gewaehlt: 'keepMine' },
              erneutGemeldet: true,
            },
          ],
        }),
        dateien: [],
        daten: null,
      },
    });
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(texte('.db-paket-update-notice-outcome')).toEqual([
      satz(`${PU}report.accepted`),
      satz(`${PU}report.declined`),
    ]);
    expect(texte('.db-paket-update-file-text')).toEqual([
      satz(`${PU}line`, { ort: maske.pfad, ausgang: DE[`${PU}report.file.takeNew`] }),
      satz(`${PU}line`, { ort: 'Ausleihen.mddbq', ausgang: DE[`${PU}report.file.keepMine`] }),
    ]);
    expect(texte('.db-paket-update-file-again')).toEqual([satz(`${PU}file.again`)]);
    expect(dialog().querySelectorAll('.db-paket-update-choice')).toHaveLength(0);
  });

  it('der Satz bei «meine Fassung behalten» kündigt die nächste Meldung an und behauptet keine frühere', () => {
    // Derselbe Satz steht beim ersten und bei jedem weiteren Mal; er ist nur
    // richtig, solange er nach vorn zeigt (4T-002774, AK3).
    expect(DE[`${PU}file.again`]).toBe(
      'Ihre Fassung wird bei der nächsten Lieferung erneut gemeldet.',
    );
    // Der frühere Fehler je Sprache: «bereits gemeldet» statt «wird gemeldet».
    for (const [sprache, frueher] of Object.entries(FRUEHER_GEMELDET)) {
      expect(KATALOGE[sprache][`${PU}notice.again`].toLowerCase()).toContain(frueher);
      expect(KATALOGE[sprache][`${PU}file.again`].toLowerCase()).not.toContain(frueher);
    }
  });

  it('ohne ausstehende Datensätze fehlt der Satz dazu', async () => {
    antworte('databasePaketImportApply', {
      ok: true,
      art: 'aktualisierung',
      bericht: { dateien: [], daten: null },
    });
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('.db-paket-update-report-data')).toBeNull();
  });
});

// --- Abweisungen -----------------------------------------------------------------

// Die Codes, die die Aktualisierung, ihre Dateien und die Naht zum Schema-Auftrag
// melden können (O4).
const NEUE_CODES = [
  'aktualisierungFremdesPaket',
  'aktualisierungNichtNeuer',
  'aktualisierungPaketKuerzer',
  'aktualisierungGeschichteAbweichend',
  'aktualisierungOhneZuordnung',
  'aktualisierungSchrittFremd',
  'aktualisierungNeueTabelleOhneDateien',
  'aktualisierungNeueTabelleUngueltig',
  'aktualisierungOhneDatenSchritt',
  'aktualisierungDatenAnderesPaket',
  'aktualisierungDatenTabelleNichtLeer',
  'aktualisierungKopieOhneName',
  'aktualisierungOrdnerFehlgeschlagen',
  'auftragTeilweiseGeschrieben',
  'schemaErweiterungAus',
  'schemaAuftragUngueltig',
  'schemaTabelleUnbekannt',
  'schemaNichtErlaubt',
  'schemaRechteNichtBestimmbar',
  'schemaDateiUngespeichert',
  'schemaDatensatzBelegt',
  'schemaDefinitionBelegt',
  'schemaAuftragHaengt',
  'schemaVorgangNichtGezogen',
  'schemaNachweisNichtBereit',
  'schemaUnerwartet',
  'schemaBereichNichtBereit',
  'schemaZielTabelleUnbekannt',
  'schemaZielTabelleFehlt',
  'schemaSchrittUngueltig',
  'schemaFeldVorhanden',
  'schemaFeldUngueltig',
  'schemaFeldUnbekannt',
  'schemaVerschiebenAmRand',
  'schemaDefinitionNichtZeilenweise',
  'schemaDatensatzOhneKennung',
  'schemaZellenNichtSchreibbar',
  'schemaKarteikarteFuehrtNamen',
  'schemaFeldNameReserviert',
  'schemaSchritteFehlerhaft',
  'schemaFundstelleVeraendert',
  'schemaNameNichtLesbar',
  'schemaPlatzhalterNichtUmschreibbar',
  'schemaWorkflowNichtUmschreibbar',
  'schemaEinzigesFeld',
  'schemaTypUnveraendert',
  'schemaPflichtSchonGesetzt',
  'schemaPflichtWahrheitswert',
  'migrationQuelleUnlesbar',
  'migrationZielUnlesbar',
  'migrationZielVoraus',
  'migrationSchrittAbweichend',
  'migrationVoraussetzung',
  'migrationEintragAbweichend',
];

describe('Paket aktualisieren: Abweisungen (O4)', () => {
  it('ein nicht neuerer Stand zeigt beim Öffnen seinen Satz im Dialog der Aktualisierung', async () => {
    antworte('databasePaketImportOpen', {
      ok: false,
      art: 'aktualisierung',
      code: 'aktualisierungNichtNeuer',
      datei: 'Bibliothek-3.em4db',
    });
    void paketEinlesen();
    await auslaufen();
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${PU}rejectedTitle`));
    expect(q('.db-paket-import-rejected-text').textContent).toBe(
      'Dieses Paket ist nicht neuer als der eingelesene Stand; ein älterer oder gleicher Stand wird nicht eingelesen.',
    );
  });

  it('fehlende Erlaubnis beim Anwenden nennt die Erlaubnis für die Definition aller Tabellen', async () => {
    antworte('databasePaketImportApply', {
      ok: false,
      art: 'aktualisierung',
      code: 'schemaNichtErlaubt',
    });
    await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${PU}rejectedTitle`));
    expect(q('.db-paket-import-rejected-text').textContent).toBe(
      satz(`${P}error.schemaNichtErlaubt`),
    );
    expect(q('.db-paket-import-rejected-text').textContent).toContain(
      'die Definition aller Tabellen zu ändern',
    );
    expect(q('.db-paket-import-nothing').textContent).toBe(satz(`${P}nothingWritten`));
  });

  it('eine teilweise geschriebene Aktualisierung sagt nicht «nichts geschrieben» und frischt auf', async () => {
    antworte('databasePaketImportApply', {
      ok: false,
      art: 'aktualisierung',
      code: 'auftragTeilweiseGeschrieben',
    });
    const { schluss } = await oeffne();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(q('.db-paket-import-nothing')).toBeNull();
    q('.db-paket-import-close').click();
    expect(await schluss).toBe(true);
    expect(nachher).toBe(1);
  });

  it('jeder neue Code hat einen ganzen Satz ohne Platzhalter und ohne ASCII-Anführungszeichen', () => {
    const allgemein = satz(`${P}error.unavailable`);
    for (const code of NEUE_CODES) {
      const text = DE[`${P}error.${code}`];
      expect(text, code).toBeTypeOf('string');
      expect(text, code).not.toContain('"');
      expect(text, code).not.toMatch(/\{[a-zA-Z]+\}/);
      expect(meldungText({ code, datei: 'Bibliothek-4.em4db' }), code).not.toBe(allgemein);
    }
  });
});

// --- Die Marke des Datenschritts -----------------------------------------------------

const MARKE = Object.freeze({
  vorgang: 21,
  phase: 'daten',
  paket: { name: 'Bibliothek', kennung: 'k-1', stand: 4 },
  zeitpunkt: ERSTELLT,
  tabellen: [{ name: 'Ausleihe', pfad: 'Ausleihe.md', datensaetze: 3 }],
  laeuft: false,
  unlesbar: false,
});

function zeigeMarken(marken) {
  const rahmen = einleseHinweise({ einlesen: marken });
  document.body.appendChild(rahmen);
  return rahmen;
}

describe('Paket aktualisieren: die Marke der Phase «daten» (O5)', () => {
  it('nennt Tabellen, Paket und Zeitpunkt und bietet Nachtragen und Entfernen', () => {
    const rahmen = zeigeMarken([MARKE]);
    expect(rahmen.querySelector('.db-overview-import-mark-text').textContent).toBe(
      satz(`${PU}mark.data`, {
        tabellen: 'Ausleihe',
        name: 'Bibliothek',
        zeitpunkt: datumText(ERSTELLT),
      }),
    );
    expect([...rahmen.querySelectorAll('button')].map((k) => k.textContent)).toEqual([
      satz(`${PU}mark.fillData`),
      satz(`${P}mark.dismiss`),
    ]);
  });

  it('beide Handgriffe senden die Marke mit «art: daten» an ihren Kanal', async () => {
    const faelle = [
      ['.db-overview-import-mark-data', 'databasePaketImportFortsetzen', `${PU}mark.done.data`],
      ['.db-overview-import-mark-dismiss', 'databasePaketImportVerwerfen', `${P}mark.done.dismiss`],
    ];
    for (const [klasse, kanal, fertig] of faelle) {
      anfragen.length = 0;
      nachher = 0;
      antworte(kanal, { ok: true });
      const rahmen = zeigeMarken([MARKE]);
      rahmen.querySelector(klasse).click();
      await auslaufen();
      expect(anfragen).toEqual([[kanal, { marke: 21, art: 'daten' }]]);
      expect(hinweisText()).toBe(satz(fertig));
      expect(nachher).toBe(1);
      rahmen.remove();
    }
  });

  it('ein abgebrochener Dialog des Nachtragens ist kein Fehler: keine Meldung, kein Auffrischen', async () => {
    antworte('databasePaketImportFortsetzen', { ok: false, canceled: true });
    const rahmen = zeigeMarken([MARKE]);
    rahmen.querySelector('.db-overview-import-mark-data').click();
    await auslaufen();
    expect(hinweisText()).toBe('');
    expect(nachher).toBe(0);
  });
});

// --- Das Einlesen bleibt -------------------------------------------------------------

describe('Paket aktualisieren: das Einlesen bleibt unverändert', () => {
  it('eine Antwort ohne «art» gilt als Einlesen: Titel, Knopf und Auftrag wie bisher', async () => {
    antworte('databasePaketImportApply', { ok: true, bericht: { dateien: [], tabellen: [] } });
    await oeffne({
      ok: true,
      vorgang: 'v-1',
      datei: 'Bibliothek-3.em4db',
      vorschau: {
        paket: { name: 'Bibliothek', stand: 3 },
        rollen: [],
        vorgabeRolle: null,
        dateien: [{ pfad: 'Library.md', art: 'tabelle' }],
        tabellen: [{ pfad: 'Library.md', form: 'tabelle', datensaetze: 1 }],
        hinweise: [],
        signatur: 'sig-1',
      },
    });
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${P}title`));
    expect(q('.db-paket-import-ok').textContent).toBe(satz(`${P}ok`));
    expect(dialog().querySelector('.db-paket-update-preview')).toBeNull();
    q('.db-paket-import-ok').click();
    await auslaufen();
    expect(applies()).toEqual([{ vorgang: 'v-1', signatur: 'sig-1' }]);
    expect(q('#db-paket-import-title').textContent).toBe(satz(`${P}reportTitle`));
  });
});
