// @vitest-environment jsdom
// 4T-002530: «Neue Zeile» einer Listen-Maske mit `allow: [create]` über einer
// Kartei-Tabelle legt eine Karteikarte an, und der Wert des Schlüssel-Feldes
// wird ihr Dateiname (von der Steuerung entschieden am 2026-12-16).
//
// Gemessen wird der ganze Weg ohne Fenster: Gitter und Zeilen-Bearbeitung sind
// echt, und die Kanäle «Neuanlage» und «Auftrag» rufen die echte Schreib-
// Schnittstelle auf einem echten Ordner. Dass die Auskunft der Listen-Maske
// `create` auch über einer Kartei-Tabelle durchreicht, belegt bereits
// `db-liste-kanal.test.js`; hier ist sie deshalb gestellt.
//
// Geprüft wird: Die leere Zeile entsteht ohne Datei und ohne Kennung; das
// Speichern legt die Karteikarte an; vergebener, ungültiger und leerer
// Schlüssel legen nichts an und lassen die Eingaben stehen; «Abbrechen»
// hinterlässt nichts; ohne Schlüssel-Spalte nennt die Meldung den Weg über
// «Neue Karteikarte»; die Tabellen-Form bleibt, wie sie war. Die Fälle der
// Schreib-Schnittstelle allein stehen in `db-kartei-listen-anlage.test.js`.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import de from '../../../src/i18n/de.json';
import {
  makeColumn,
  recordOrigin,
  makeRow,
  makeWishes,
  makeState,
  makeResultSet,
} from '../../../src/shared/query/result-set.js';

const require = createRequire(import.meta.url);
const { erzeugeSchreibSchnittstelle } = require('../../../src/main/database/record-auftrag.js');
const { erzeugeSperrVerwaltung } = require('../../../src/main/database/lock-lifecycle.js');
const { erzeugeAbsichtsProtokoll } = require('../../../src/main/database/intent-log.js');
const { erzeugeWiederanlauf } = require('../../../src/main/database/intent-recovery.js');

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const { zeichneListe, sperreBlaettern } =
  await import('../../../src/renderer/modules/database/listen-maske.js');
const { erzeugeZeilenBearbeitung } =
  await import('../../../src/renderer/modules/database/listen-zeile.js');

let wurzel;
let sperrVerwaltung;

beforeEach(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-liste-kartei-'));
  fs.mkdirSync(path.join(wurzel, 'Autoren'));
});

afterEach(async () => {
  document.body.innerHTML = '';
  await sperrVerwaltung.gibAllesFrei();
  fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const definition = (mitSchluessel) => [
  '  fields:',
  '    - name: name',
  '    - name: ort',
  ...(mitSchluessel ? ['  key: name'] : []),
  '  lastId: 1',
];

function legeTabelle(kartei, mitSchluessel = true) {
  const ordner = path.join(wurzel, 'Autoren');
  const kopf = [
    '---',
    'db-table:',
    ...(kartei ? ['  storage: cards'] : []),
    ...definition(mitSchluessel),
    '---',
  ];
  const block = ['', '```perspective-records', '|- id="r-00001"', '| Ada', '| London', '```'];
  const tabelle = path.join(ordner, 'Autoren.md');
  fs.writeFileSync(tabelle, [...kopf, ...(kartei ? [] : block), ''].join('\n'), 'utf8');
  if (kartei)
    fs.writeFileSync(
      path.join(ordner, 'Ada.md'),
      ['---', 'db-record: r-00001', 'name: Ada', 'ort: London', '---', ''].join('\n'),
      'utf8',
    );
  return tabelle;
}

function schnittstelle() {
  const leseKonfig = async () => undefined;
  sperrVerwaltung = erzeugeSperrVerwaltung({ leseKonfig });
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, leseKonfig });
  return erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      leseKonfig,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
    }),
    erweiterungAktiv: () => true,
    jetzt: () => '2026-12-16T08:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [],
  });
}

const FELDER = [
  { name: 'name', type: 'string' },
  { name: 'ort', type: 'string' },
];

function aufbau(tabelle, { spalten = ['name', 'ort'], neuanlage = null } = {}) {
  const s = schnittstelle();
  const spalte = (source) => makeColumn({ name: source, label: source, source });
  const menge = makeResultSet({
    scope: 'records',
    type: 'table',
    columns: spalten.map(spalte),
    rows: [
      makeRow(
        spalten.map((s) => ({ name: 'Ada', ort: 'London' })[s]),
        {
          ...recordOrigin('Autoren', 'r-00001'),
          path: tabelle,
          display: 'Ada',
        },
      ),
    ],
    wishes: makeWishes(),
    state: makeState('ready', { area: { root: wurzel, fileCount: 2 } }),
  });
  const liste = {
    istListe: true,
    angaben: { editable: true, form: null, allow: ['create'] },
    tabelle: { path: tabelle, name: 'Autoren' },
    maske: null,
    spalten: spalten.map((feld, index) => ({ index, feld })),
    nichtAenderbar: [],
    hinweise: [],
  };
  const hinweise = [];
  const antworten = [];
  let geschrieben = 0;
  const merke = async (versprechen) => {
    const antwort = await versprechen;
    antworten.push(antwort);
    return antwort;
  };
  const zeile = erzeugeZeilenBearbeitung({
    sperre: async () => ({ status: 'ready', gehalten: true, stand: 's' }),
    datensatz: async () => ({
      status: 'ready',
      kennung: null,
      fields: FELDER,
      editable: null,
      zellen: FELDER.map((f) => ({ name: f.name, text: '', value: null, error: null })),
      erwartet: {},
    }),
    datensaetze: async () => ({ status: 'ready', datensaetze: [] }),
    neuanlage: (p) => merke(neuanlage ? neuanlage(p) : s.eroeffneNeuanlage(wurzel, p.tabelle)),
    auftrag: (p) => merke(s.fuehreAuftragAus(wurzel, p.auftrag)),
    t: i18n.t,
    hat: (key) => Object.prototype.hasOwnProperty.call(de, key),
    sprache: () => 'de',
    zeitpunkt: (iso) => iso,
    hinweis: (key, mehr) => hinweise.push(mehr && mehr.text ? mehr.text : de[key]),
    beiGeschrieben: () => void (geschrieben += 1),
    blaetternSperren: (aktiv) => sperreBlaettern(container, aktiv),
  });
  const container = zeichneListe(menge, liste, i18n.t, 0, zeile);
  document.body.appendChild(container);
  return {
    s,
    antworten,
    hinweise,
    geschrieben: () => geschrieben,
    knopf: () => container.querySelector('.db-list-new'),
    neu: () => container.querySelector('tbody tr.db-list-row-new'),
  };
}

const PFAD_IN_AUFTRAG = 'Autoren/Autoren.md';
const ordnerBild = () =>
  Object.fromEntries(
    fs
      .readdirSync(path.join(wurzel, 'Autoren'))
      .map((n) => [n, fs.readFileSync(path.join(wurzel, 'Autoren', n), 'utf8')]),
  );

const eingabe = (tr, feld) =>
  tr.querySelector(`.db-form-field[data-field="${feld}"] .db-form-input`);
function tippe(element, wert) {
  element.value = wert;
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

// «Neue Zeile» wählen und warten, bis die Zeile bearbeitbar ist.
async function oeffneNeu(a) {
  a.knopf().click();
  await vi.waitFor(() => expect(a.neu()?.querySelector('.db-list-save')).toBeTruthy());
  return a.neu();
}

// Werte eintragen, «Speichern» wählen und auf die Antwort der Schnittstelle warten.
async function speichere(a, werte) {
  const tr = await oeffneNeu(a);
  for (const [feld, wert] of Object.entries(werte)) tippe(eingabe(tr, feld), wert);
  tr.querySelector('.db-list-save').click();
  await vi.waitFor(() => expect(a.antworten).toHaveLength(2));
  await vi.waitFor(() => expect(a.neu()?.classList.contains('db-list-row-busy')).not.toBe(true));
  return tr;
}

const karte = (name) => path.join(wurzel, 'Autoren', `${name}.md`);

describe('Listen-Maske mit `create` über einer Kartei-Tabelle (4T-002530)', () => {
  it('«Neue Zeile» zeigt eine leere Zeile; bis zum Speichern entsteht weder Datei noch Kennung', async () => {
    const a = aufbau(legeTabelle(true));
    const vorher = ordnerBild();
    const tr = await oeffneNeu(a);
    expect(a.hinweise).toEqual([]);
    expect(eingabe(tr, 'name').value).toBe('');
    expect(eingabe(tr, 'ort').value).toBe('');
    // Das Eröffnen bleibt eine Abweisung ohne Kennung; sie nennt das Schlüssel-Feld.
    expect(a.antworten.map((x) => [x.code, x.lagen[0].schluessel])).toEqual([
      ['auftragKarteiTabelle', 'name'],
    ]);
    expect(ordnerBild()).toEqual(vorher);
  });

  it('«Speichern» legt die Karteikarte an: Der Schlüssel ist der Dateiname, die übrigen Werte stehen im Dateikopf', async () => {
    const a = aufbau(legeTabelle(true));
    const vorher = ordnerBild();
    await speichere(a, { name: 'Grace', ort: 'New York' });
    expect(a.antworten[1].ok).toBe(true);
    await vi.waitFor(() => expect(a.neu()).toBeNull());
    const text = fs.readFileSync(karte('Grace'), 'utf8');
    expect(text).toContain('db-record: r-00002');
    expect(text).toContain('name: Grace');
    expect(text).toContain('ort: New York');
    // Die vorhandene Karteikarte ist unberührt, und die Liste befüllt neu.
    expect(ordnerBild()['Ada.md']).toBe(vorher['Ada.md']);
    expect(a.hinweise).toEqual([de['database.form.saved']]);
    expect(a.geschrieben()).toBe(1);
    expect(a.knopf().disabled).toBe(false);
  });

  it('ein vergebener Name legt nichts an und überschreibt nichts; die Eingaben bleiben stehen, die Meldung nennt den Namen', async () => {
    const a = aufbau(legeTabelle(true));
    const vorher = ordnerBild();
    const tr = await speichere(a, { name: 'Ada', ort: 'Paris' });
    expect(a.antworten[1].code).toBe('auftragKarteiDateiVorhanden');
    expect(ordnerBild()).toEqual(vorher);
    expect(tr.isConnected).toBe(true);
    expect(eingabe(tr, 'name').value).toBe('Ada');
    expect(eingabe(tr, 'ort').value).toBe('Paris');
    expect(tr.querySelector('.db-form-errors').textContent).toContain('«Ada»');
    expect(a.geschrieben()).toBe(0);
  });

  it.each(['a/b', 'Frage?', '..\\Fremd', ' Grace'])(
    'der Schlüssel «%s» taugt nicht als Dateiname: nichts entsteht, die Eingaben bleiben, die Meldung sagt, was nicht erlaubt ist',
    async (name) => {
      const a = aufbau(legeTabelle(true));
      const vorher = ordnerBild();
      const tr = await speichere(a, { name, ort: 'Paris' });
      expect(a.antworten[1].code).toBe('auftragKarteiNameUngueltig');
      expect(ordnerBild()).toEqual(vorher);
      // Auch außerhalb des Ordners der Tabelle liegt nichts Neues (Sperr-Ordner ausgenommen).
      expect(fs.readdirSync(wurzel).filter((n) => !n.startsWith('.'))).toEqual(['Autoren']);
      expect(eingabe(tr, 'name').value).toBe(name);
      expect(eingabe(tr, 'ort').value).toBe('Paris');
      expect(tr.querySelector('.db-form-errors').textContent).toContain('Dateiname');
    },
  );

  it('ein leerer Schlüssel sendet keinen Auftrag; die Meldung steht an seiner Zelle, die übrige Eingabe bleibt', async () => {
    const a = aufbau(legeTabelle(true));
    const vorher = ordnerBild();
    const tr = await oeffneNeu(a);
    tippe(eingabe(tr, 'ort'), 'Paris');
    tr.querySelector('.db-list-save').click();
    await vi.waitFor(() =>
      expect(
        tr.querySelector('.db-form-field[data-field="name"] .db-form-message').textContent,
      ).toBe(de['database.card.nameEmpty']),
    );
    expect(a.antworten).toHaveLength(1);
    expect(eingabe(tr, 'ort').value).toBe('Paris');
    expect(ordnerBild()).toEqual(vorher);
    // Danach lässt sich der Schlüssel nachtragen und speichern.
    tippe(eingabe(tr, 'name'), 'Grace');
    tr.querySelector('.db-list-save').click();
    await vi.waitFor(() => expect(a.antworten).toHaveLength(2));
    expect(a.antworten[1].ok).toBe(true);
    expect(fs.readFileSync(karte('Grace'), 'utf8')).toContain('ort: Paris');
  });

  it('«Abbrechen» hinterlässt nichts: keine Zeile, keine Datei, keine verbrauchte Kennung', async () => {
    const a = aufbau(legeTabelle(true));
    const vorher = ordnerBild();
    const tr = await oeffneNeu(a);
    tippe(eingabe(tr, 'name'), 'Grace');
    tr.querySelector('.db-list-cancel').click();
    expect(a.neu()).toBeNull();
    expect(a.antworten).toHaveLength(1);
    expect(ordnerBild()).toEqual(vorher);
    expect(a.knopf().disabled).toBe(false);
  });

  it.each([
    ['das Schlüssel-Feld keine Spalte der Liste ist', true, ['ort']],
    ['die Tabelle keinen Schlüssel hat', false, ['name', 'ort']],
  ])(
    'wenn %s, bleibt keine Zeile, und die Meldung nennt «Neue Karteikarte»',
    async (_f, mitSchluessel, spalten) => {
      const a = aufbau(legeTabelle(true, mitSchluessel), { spalten });
      const vorher = ordnerBild();
      a.knopf().click();
      await vi.waitFor(() => expect(a.hinweise.length).toBeGreaterThan(0));
      expect(a.hinweise[0]).toContain(de['database.card.new']);
      expect(a.hinweise[0]).toContain('«Autoren»');
      expect(a.neu()).toBeNull();
      expect(a.knopf().disabled).toBe(false);
      expect(ordnerBild()).toEqual(vorher);
    },
  );

  it('eine Rolle ohne Anlegen bleibt abgewiesen wie bisher: keine Zeile, der allgemeine Satz', async () => {
    const abweisung = {
      ok: false,
      code: 'auftragNichtErlaubt',
      lagen: [{ code: 'auftragNichtErlaubt' }],
    };
    const a = aufbau(legeTabelle(true), { neuanlage: async () => abweisung });
    const vorher = ordnerBild();
    a.knopf().click();
    await vi.waitFor(() => expect(a.hinweise.length).toBeGreaterThan(0));
    expect(a.hinweise).toEqual([de['database.form.newFailed']]);
    expect(a.neu()).toBeNull();
    expect(ordnerBild()).toEqual(vorher);
  });

  it('Gegenprobe: Auch der Auftrag einer gespeicherten Zeile ohne Karteikarte schreibt nichts', async () => {
    const a = aufbau(legeTabelle(true));
    const vorher = ordnerBild();
    const ergebnis = await a.s.fuehreAuftragAus(wurzel, {
      anweisungen: [
        { tabelle: PFAD_IN_AUFTRAG, art: 'create', id: 'r-00002', werte: { name: 'Grace' } },
      ],
    });
    expect(ergebnis.code).toBe('auftragKarteiNameFehlt');
    expect(ordnerBild()).toEqual(vorher);
  });

  it('Gegenprobe: Über einer Tabellen-Datei legt «Neue Zeile» den Datensatz an wie bisher, mit gezogener Kennung und ohne Karteikarte', async () => {
    const tabelle = legeTabelle(false);
    const a = aufbau(tabelle);
    await speichere(a, { name: 'Grace' });
    expect(a.antworten.map((x) => x.ok)).toEqual([true, true]);
    expect(a.antworten[0].kennung).toBe('r-00002');
    expect(fs.readFileSync(tabelle, 'utf8')).toContain('| Grace');
    expect(fs.readdirSync(path.join(wurzel, 'Autoren')).filter((n) => /^Grace/.test(n))).toEqual(
      [],
    );
  });
});
