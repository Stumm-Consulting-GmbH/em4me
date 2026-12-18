// 4T-002773 (Epic 3E-000269, Entwurf E4 bis E8, E11): Lage und Einordnung einer
// Aktualisierung, rein und ohne Dateizugriff.
//
// Grundlage jedes Falls: Fassung 1 des Pakets mit den Feldern a, b und c, wie
// sie das Einlesen beim Empfänger hinterlässt (Zuordnung je Feld `linked`,
// Schritte 1 bis 3 mit Kennung und Nummer des Pakets). Je Fall kommen eigene
// Schritte des Empfängers und neue Schritte einer späteren Fassung hinzu. Je
// Regel von E5 und je Code von E11 ein Fall, je Meldung beide Wahlen, und die
// zweite Aktualisierung mit erneuter Meldung und mit entfallenem Anlass.
import { describe, it, expect } from 'vitest';

import {
  AKTUALISIEREN_CODES as A,
  MELDUNGS_ARTEN as M,
  WAHLEN as W,
  BERICHT_ARTEN as B,
  planeAktualisierung,
} from '../../src/main/database/paket-aktualisieren-plan.js';
import { MIGRATION_CODES } from '../../src/main/database/schema-migration-plan.js';
import { ZEILEN_ZUSTAENDE as Z } from '../../src/main/database/paket-einlesen-herkunft.js';

const KENNUNG = 'P-1';
const kopie = (w) => JSON.parse(JSON.stringify(w));
const klein = (n) => n.toLowerCase();

const ADD = (name, type, after) => ({ op: 'addField', field: { name, type }, after });
const FASSUNG_1 = [ADD('a', 'string', null), ADD('b', 'number', 'a'), ADD('c', 'string', 'b')];

// Ein Schritt auf eine Feld-Liste, wie ihn die Datei danach zeigt.
function wende(felder, s) {
  const neu = felder.map((f) => ({ ...f }));
  const i = (n) => neu.findIndex((f) => klein(f.name) === klein(n));
  if (s.op === 'addField')
    neu.splice(s.after === null ? 0 : i(s.after) + 1, 0, {
      ...s.field,
      ...(s.origin ? { origin: s.origin } : {}),
    });
  if (s.op === 'renameField') neu[i(s.from)].name = s.to;
  if (s.op === 'changeType') neu[i(s.field)].type = s.to;
  if (s.op === 'setRequired') neu[i(s.field)].required = true;
  if (s.op === 'deleteField') neu.splice(i(s.field), 1);
  if (s.op === 'moveField') return s.order.map((n) => neu[i(n)]);
  return neu;
}

const nummeriert = (liste) => liste.map((s, k) => ({ n: k + 1, ...s }));
const behaelter = (schritte) => ({
  fields: schritte.reduce(wende, []),
  schemaSteps: nummeriert(schritte),
});

// Der Bereich nach dem Einlesen der Fassung 1.
function eingelesen() {
  const geliefert = behaelter(FASSUNG_1);
  return {
    merk: {
      storage: 'table',
      definition: geliefert,
      localStep: 3,
      fields: geliefert.fields.map((f, k) => ({
        row: k + 1,
        package: f.name,
        local: f.name,
        state: Z.linked,
        touched: [],
      })),
      orderTouched: false,
      declined: [],
    },
    paketStand: 1,
    schritteBeimEmpfaenger: nummeriert(FASSUNG_1).map((s) => ({
      ...s,
      package: KENNUNG,
      packageStep: s.n,
    })),
    felder: geliefert.fields.map((f) => ({ ...f, origin: 'package' })),
    paketSchritte: [...FASSUNG_1],
  };
}

// Ein eigener Schritt des Empfängers (ohne Angaben des Pakets).
function eigen(bereich, s) {
  bereich.felder = wende(bereich.felder, s);
  bereich.schritteBeimEmpfaenger.push({ n: bereich.schritteBeimEmpfaenger.length + 1, ...s });
}

// Eine Aktualisierung auf die Fassung mit den zusätzlichen Schritten `neu`.
function aktualisiere(bereich, neu, { wahl = [], pruefe, mehr = {} } = {}) {
  const schritte = [...bereich.paketSchritte, ...neu];
  return {
    schritte,
    ergebnis: planeAktualisierung({
      merk: {
        zuordnung: { T: bereich.merk },
        inhalt: { package: { id: KENNUNG } },
        paket: { revision: bereich.paketStand },
      },
      paket: { kennung: KENNUNG, stand: bereich.paketStand + 1 },
      tabellen: { T: { storage: 'table', behaelter: behaelter(schritte) } },
      empfaenger: {
        T: {
          storage: 'table',
          definition: {
            fields: kopie(bereich.felder),
            schemaSteps: kopie(bereich.schritteBeimEmpfaenger),
            schemaStand: bereich.schritteBeimEmpfaenger.length,
          },
        },
      },
      wahl: wahl.map((w) => ({ tabelle: 'T', ...w })),
      pruefe: pruefe ? () => pruefe : undefined,
      ...mehr,
    }),
  };
}

// Übernimmt das Ergebnis in den Bereich, wie es das Anwenden schreiben würde.
function uebernimm(bereich, { schritte, ergebnis }) {
  const t = ergebnis.tabellen.T;
  for (const s of t.schritte) {
    const mitHerkunft = s.op === 'addField' ? { ...s, origin: 'package' } : s;
    bereich.felder = wende(bereich.felder, mitHerkunft);
    bereich.schritteBeimEmpfaenger.push({ n: bereich.schritteBeimEmpfaenger.length + 1, ...s });
  }
  for (const name of t.herkunftEntfernen)
    delete bereich.felder.find((f) => klein(f.name) === klein(name)).origin;
  bereich.merk = { ...bereich.merk, ...kopie(t.zuordnung), definition: behaelter(schritte) };
  bereich.paketStand += 1;
  bereich.paketSchritte = schritte;
}

const tabelle = (lauf) => lauf.ergebnis.tabellen.T;
const zeile = (bereich, row) => bereich.merk.fields.find((z) => z.row === row);
const ohneN = ({ n: _n, ...rest }) => rest;

describe('Aktualisierung: glatte Schritte des Pakets (E5.7, E7, AK2, AK3)', () => {
  it('wendet die neuen Schritte in den Namen des Empfängers mit Kennung und Nummer des Pakets an', () => {
    const b = eingelesen();
    const lauf = aktualisiere(b, [
      ADD('d', 'string', 'c'),
      { op: 'renameField', from: 'b', to: 'bb' },
      { op: 'changeType', field: 'c', from: 'string', to: 'number' },
      { op: 'setRequired', field: 'a' },
    ]);
    expect(lauf.ergebnis.ok).toBe(true);
    const t = tabelle(lauf);
    expect(t.meldungen).toEqual([]);
    expect(t.schritte).toEqual([
      {
        op: 'addField',
        field: { name: 'd', type: 'string' },
        after: 'c',
        package: KENNUNG,
        packageStep: 4,
      },
      { op: 'renameField', from: 'b', to: 'bb', package: KENNUNG, packageStep: 5 },
      {
        op: 'changeType',
        field: 'c',
        from: 'string',
        to: 'number',
        dropped: [],
        package: KENNUNG,
        packageStep: 6,
      },
      { op: 'setRequired', field: 'a', package: KENNUNG, packageStep: 7 },
    ]);
    // Der Feld-Eintrag des Schritts trägt keine Herkunft (E7).
    expect(t.schritte[0].field).not.toHaveProperty('origin');
    expect(t.zuordnung.localStep).toBe(7);
    expect(t.zuordnung.fields.map((z) => [z.row, z.package, z.local, z.state])).toEqual([
      [1, 'a', 'a', Z.linked],
      [2, 'bb', 'bb', Z.linked],
      [3, 'c', 'c', Z.linked],
      [4, 'd', 'd', Z.linked],
    ]);
  });

  it('ein eigenes Feld bleibt stehen, die Aktualisierung hält deswegen nicht an (AK4, E11)', () => {
    const b = eingelesen();
    eigen(b, ADD('x', 'string', 'a'));
    const lauf = aktualisiere(b, [
      { op: 'renameField', from: 'b', to: 'bb' },
      ADD('d', 'string', 'a'),
    ]);
    // migrationZielVoraus und migrationSchrittAbweichend treten nicht auf.
    expect(lauf.ergebnis.ok).toBe(true);
    const t = tabelle(lauf);
    expect(t.meldungen).toEqual([]);
    expect(t.zuordnung.localStep).toBe(6);
    uebernimm(b, lauf);
    expect(b.felder.map((f) => f.name)).toEqual(['a', 'd', 'x', 'bb', 'c']);
    expect(b.felder.find((f) => f.name === 'x').origin).toBeUndefined();
  });

  it('ein neues Feld, dessen Vorgänger beim Empfänger fehlt, steht hinter dem nächsten verbundenen (E5.7)', () => {
    const b = eingelesen();
    eigen(b, { op: 'deleteField', field: 'b' });
    const lauf = aktualisiere(b, [ADD('d', 'string', 'b')]);
    expect(tabelle(lauf).schritte[0]).toMatchObject({ op: 'addField', after: 'a' });
  });

  it('Verschieben trifft die verbundenen Felder, eigene behalten ihren Platz hinter ihrem Vorgänger', () => {
    const b = eingelesen();
    eigen(b, ADD('x', 'string', 'b'));
    const lauf = aktualisiere(b, [{ op: 'moveField', order: ['c', 'b', 'a'] }]);
    expect(tabelle(lauf).schritte).toEqual([
      { op: 'moveField', order: ['c', 'b', 'x', 'a'], package: KENNUNG, packageStep: 4 },
    ]);
  });
});

describe('Aktualisierung: schon erfüllt und berührt (E5.1, E5.4, AK5, AK10)', () => {
  it('schon erfüllt: dieselbe Umbenennung auf beiden Seiten, ohne Meldung; der Aspekt verlässt touched', () => {
    const b = eingelesen();
    eigen(b, { op: 'renameField', from: 'b', to: 'bb' });
    const lauf = aktualisiere(b, [{ op: 'renameField', from: 'b', to: 'bb' }]);
    const t = tabelle(lauf);
    expect(t.meldungen).toEqual([]);
    expect(t.schritte).toEqual([]);
    expect(t.zuordnung.fields[1]).toMatchObject({ package: 'bb', local: 'bb', touched: [] });
  });

  it('Namen in anderer Groß- und Kleinschreibung: nicht erfüllt, sondern eine Meldung mit beiden Wahlen', () => {
    const b = eingelesen();
    eigen(b, { op: 'renameField', from: 'b', to: 'BB' });
    const ohne = aktualisiere(b, [{ op: 'renameField', from: 'b', to: 'bb' }]);
    expect(tabelle(ohne).meldungen).toEqual([
      expect.objectContaining({
        row: 2,
        feld: 'BB',
        aspekt: 'name',
        art: M.beruehrt,
        wahlen: [W.nicht, W.uebernehmen],
        vorgabe: W.nicht,
      }),
    ]);
    // Zum ersten Mal gemeldet: ohne Kennzeichen «bereits früher gemeldet».
    expect(tabelle(ohne).meldungen[0]).not.toHaveProperty('erneutGemeldet');
    const mit = aktualisiere(b, [{ op: 'renameField', from: 'b', to: 'bb' }], {
      wahl: [{ row: 2, aspekt: 'name', wahl: W.uebernehmen }],
    });
    expect(tabelle(mit).schritte).toEqual([
      { op: 'renameField', from: 'BB', to: 'bb', package: KENNUNG, packageStep: 4 },
    ]);
  });

  it('berührt: eine eigene Umbenennung bleibt bei «nicht übernehmen», «übernehmen» trifft das Feld unter seinem neuen Namen', () => {
    const b = eingelesen();
    eigen(b, { op: 'renameField', from: 'b', to: 'mein' });
    const neu = [{ op: 'renameField', from: 'b', to: 'bx' }];
    const ohne = aktualisiere(b, neu);
    const t = tabelle(ohne);
    expect(t.schritte).toEqual([]);
    expect(t.meldungen).toHaveLength(1);
    expect(t.zuordnung.fields[1]).toMatchObject({
      package: 'bx',
      local: 'mein',
      touched: ['name'],
    });
    expect(t.zuordnung.declined).toEqual([{ row: 2, aspect: 'name', kind: M.beruehrt, step: 4 }]);
    const mit = aktualisiere(b, neu, { wahl: [{ row: 2, aspekt: 'name', wahl: W.uebernehmen }] });
    expect(tabelle(mit).schritte).toEqual([
      { op: 'renameField', from: 'mein', to: 'bx', package: KENNUNG, packageStep: 4 },
    ]);
    expect(tabelle(mit).zuordnung.fields[1]).toMatchObject({ local: 'bx', touched: [] });
    expect(tabelle(mit).zuordnung.declined).toEqual([]);
  });

  it('jeder Schritt an einer berührten Zeile wird zur Meldung, auch eines anderen Aspekts', () => {
    const b = eingelesen();
    eigen(b, { op: 'renameField', from: 'c', to: 'mein' });
    const lauf = aktualisiere(b, [{ op: 'setRequired', field: 'c' }]);
    expect(tabelle(lauf).meldungen).toEqual([
      expect.objectContaining({ row: 3, aspekt: 'required' }),
    ]);
    expect(tabelle(lauf).schritte).toEqual([]);
  });

  it('mehrere Schritte desselben Aspekts in einer Aktualisierung ergeben eine Meldung mit dem letzten Stand', () => {
    const b = eingelesen();
    eigen(b, { op: 'renameField', from: 'b', to: 'mein' });
    const neu = [
      { op: 'renameField', from: 'b', to: 'b1' },
      { op: 'renameField', from: 'b1', to: 'b2' },
    ];
    const lauf = aktualisiere(b, neu, { wahl: [{ row: 2, aspekt: 'name', wahl: W.uebernehmen }] });
    expect(tabelle(lauf).meldungen).toHaveLength(1);
    expect(tabelle(lauf).schritte).toEqual([
      { op: 'renameField', from: 'mein', to: 'b2', package: KENNUNG, packageStep: 5 },
    ]);
  });

  it('Typ-Wechsel mit «übernehmen» an einem vom Empfänger im Typ geänderten Feld geht vom Typ des Empfängers aus', () => {
    const b = eingelesen();
    eigen(b, { op: 'changeType', field: 'c', from: 'string', to: 'number' });
    const lauf = aktualisiere(b, [{ op: 'changeType', field: 'c', from: 'string', to: 'date' }], {
      wahl: [{ row: 3, aspekt: 'type', wahl: W.uebernehmen }],
    });
    expect(tabelle(lauf).schritte).toEqual([
      {
        op: 'changeType',
        field: 'c',
        from: 'number',
        to: 'date',
        dropped: [],
        package: KENNUNG,
        packageStep: 4,
      },
    ]);
  });

  it('eine selbst geänderte Reihenfolge wird beim Verschieben zur Meldung; «übernehmen» setzt die des Pakets', () => {
    const b = eingelesen();
    eigen(b, { op: 'moveField', order: ['b', 'a', 'c'] });
    const neu = [{ op: 'moveField', order: ['c', 'a', 'b'] }];
    expect(tabelle(aktualisiere(b, neu)).meldungen).toEqual([
      expect.objectContaining({ row: null, aspekt: 'order', wahlen: [W.nicht, W.uebernehmen] }),
    ]);
    const mit = aktualisiere(b, neu, {
      wahl: [{ row: null, aspekt: 'order', wahl: W.uebernehmen }],
    });
    expect(tabelle(mit).schritte).toEqual([
      { op: 'moveField', order: ['c', 'a', 'b'], package: KENNUNG, packageStep: 4 },
    ]);
    expect(tabelle(mit).zuordnung.orderTouched).toBe(false);
  });
});

describe('Aktualisierung: Zeilen, die nicht übersetzt werden (E5.2, E5.3, E5.5, AK5, AK11)', () => {
  it('ein vom Empfänger gelöschtes Feld: Meldung «gelöscht», allein «nicht übernehmen»', () => {
    const b = eingelesen();
    eigen(b, { op: 'deleteField', field: 'b' });
    const t = tabelle(aktualisiere(b, [{ op: 'setRequired', field: 'b' }]));
    expect(t.meldungen).toEqual([
      expect.objectContaining({ row: 2, art: M.geloescht, wahlen: [W.nicht] }),
    ]);
    expect(t.zuordnung.fields[1]).toMatchObject({ state: Z.deletedByRecipient, local: null });
  });

  it('ohne Schritt verändert: fehlende Herkunft oder anderer Typ, Meldung allein «nicht übernehmen»', () => {
    const b = eingelesen();
    delete b.felder[2].origin;
    b.felder[0].type = 'number';
    const t = tabelle(
      aktualisiere(b, [
        { op: 'setRequired', field: 'c' },
        { op: 'setRequired', field: 'a' },
      ]),
    );
    expect(t.meldungen.map((m) => [m.row, m.art, m.wahlen])).toEqual([
      [3, M.ohneSchritt, [W.nicht]],
      [1, M.ohneSchritt, [W.nicht]],
    ]);
    expect(t.schritte).toEqual([]);
  });

  it('ein Tausch zweier Felder ohne Schritt: mit verschiedenem Typ erkannt, mit gleichem Typ die benannte Grenze', () => {
    const verschieden = eingelesen();
    verschieden.felder[0].name = 'b';
    verschieden.felder[1].name = 'a';
    const t = tabelle(aktualisiere(verschieden, [{ op: 'setRequired', field: 'a' }]));
    expect(t.meldungen).toEqual([expect.objectContaining({ row: 1, art: M.ohneSchritt })]);
    // Gleicher Typ (a und c sind Text): nicht erkennbar; der Schritt trifft das
    // getauschte Feld, ein Wert geht dabei nicht verloren.
    const gleich = eingelesen();
    gleich.felder[0].name = 'c';
    gleich.felder[2].name = 'a';
    expect(tabelle(aktualisiere(gleich, [{ op: 'setRequired', field: 'a' }])).schritte).toEqual([
      { op: 'setRequired', field: 'a', package: KENNUNG, packageStep: 4 },
    ]);
  });

  it('gleicher Name beim Hinzufügen: allein «nicht übernehmen», der Bericht sagt, dass das Feld nicht gekommen ist', () => {
    const b = eingelesen();
    eigen(b, ADD('d', 'string', 'c'));
    const t = tabelle(
      aktualisiere(b, [ADD('d', 'number', 'c')], {
        wahl: [{ row: 4, aspekt: 'exists', wahl: W.uebernehmen }],
      }),
    );
    expect(t.meldungen).toEqual([
      expect.objectContaining({ row: 4, aspekt: 'exists', art: M.gleicherName, wahlen: [W.nicht] }),
    ]);
    expect(t.schritte).toEqual([]);
    expect(t.bericht).toContainEqual({ art: B.nichtGekommen, feld: 'd', row: 4 });
    expect(t.zuordnung.fields[3]).toMatchObject({
      row: 4,
      package: 'd',
      local: null,
      state: Z.notArrived,
    });
  });

  it('gleicher Name beim Umbenennen: allein «nicht übernehmen», der Name gilt als berührt', () => {
    const b = eingelesen();
    eigen(b, ADD('bb', 'string', 'c'));
    const t = tabelle(aktualisiere(b, [{ op: 'renameField', from: 'b', to: 'bb' }]));
    expect(t.meldungen).toEqual([
      expect.objectContaining({ row: 2, art: M.gleicherName, wahlen: [W.nicht] }),
    ]);
    expect(t.zuordnung.fields[1]).toMatchObject({ package: 'bb', local: 'b', touched: ['name'] });
  });
});

describe('Aktualisierung: Löschen des Pakets (E5.6, AK6)', () => {
  it('das Feld bleibt mit seinen Daten, die Herkunft entfällt, die Zeile entfällt, auch wenn es berührt ist', () => {
    const b = eingelesen();
    eigen(b, { op: 'renameField', from: 'b', to: 'mein' });
    const t = tabelle(aktualisiere(b, [{ op: 'deleteField', field: 'b' }]));
    expect(t.meldungen).toEqual([]);
    expect(t.schritte).toEqual([]);
    expect(t.herkunftEntfernen).toEqual(['mein']);
    expect(t.bericht).toContainEqual({ art: B.vomErstellerEntfernt, feld: 'mein', row: 2 });
    expect(t.zuordnung.fields.map((z) => z.row)).toEqual([1, 3]);
  });

  it('bei einem nicht gekommenen Feld entfällt die Zeile samt Ablehnung, ohne Meldung', () => {
    const b = eingelesen();
    eigen(b, ADD('d', 'string', 'c'));
    uebernimm(b, aktualisiere(b, [ADD('d', 'number', 'c')]));
    const t = tabelle(aktualisiere(b, [{ op: 'deleteField', field: 'd' }]));
    expect(t.meldungen).toEqual([]);
    expect(t.herkunftEntfernen).toEqual([]);
    expect(t.zuordnung.declined).toEqual([]);
    expect(t.zuordnung.fields.map((z) => z.row)).toEqual([1, 2, 3]);
  });

  it('bei einer ohne Schritt veränderten Zeile bleibt die Herkunft, die Zeile entfällt, der Bericht nennt es', () => {
    const b = eingelesen();
    b.felder[1].type = 'string';
    const t = tabelle(aktualisiere(b, [{ op: 'deleteField', field: 'b' }]));
    expect(t.herkunftEntfernen).toEqual([]);
    expect(t.bericht).toContainEqual({ art: B.vomErstellerEntfernt, feld: 'b', row: 2 });
    expect(t.zuordnung.fields.map((z) => z.row)).toEqual([1, 3]);
  });
});

describe('Aktualisierung: Planung der Art und entfallende Angaben (E5.8, E6)', () => {
  it('weist die Planung ab, wird der Schritt zur Meldung «nicht anwendbar» mit dem Grund', () => {
    const b = eingelesen();
    const grund = { code: 'schemaTypUnzulaessig' };
    const pruefe = (s) => (s.op === 'changeType' ? { ok: false, grund } : { ok: true });
    const t = tabelle(
      aktualisiere(b, [{ op: 'changeType', field: 'c', from: 'string', to: 'bool' }], { pruefe }),
    );
    expect(t.meldungen).toEqual([
      expect.objectContaining({
        row: 3,
        aspekt: 'type',
        art: M.nichtAnwendbar,
        grund,
        wahlen: [W.nicht],
      }),
    ]);
    expect(t.schritte).toEqual([]);
  });

  it('ließe der Typ-Wechsel beim Empfänger mehr Angaben entfallen als beim Paket, allein «nicht übernehmen»', () => {
    const b = eingelesen();
    const pruefe = (s) =>
      s.op === 'changeType' ? { ok: true, entfallen: ['values'] } : { ok: true };
    const t = tabelle(
      aktualisiere(b, [{ op: 'changeType', field: 'c', from: 'string', to: 'number' }], { pruefe }),
    );
    expect(t.meldungen).toEqual([
      expect.objectContaining({
        art: M.angabenEntfielen,
        entfallen: ['values'],
        wahlen: [W.nicht],
      }),
    ]);
    // Entfällt nur, was auch das Paket entfallen ließ, ist der Schritt glatt und
    // nennt im Ziel das tatsächlich Entfallene (E7).
    const glatt = tabelle(
      aktualisiere(
        b,
        [{ op: 'changeType', field: 'c', from: 'string', to: 'number', dropped: ['values'] }],
        { pruefe },
      ),
    );
    expect(glatt.schritte[0]).toMatchObject({ op: 'changeType', dropped: ['values'] });
  });
});

describe('Aktualisierung: zweite Aktualisierung (E8, AK12)', () => {
  it('Kette A→B beim Paket, A→C beim Empfänger, nicht übernommen, danach B→D: eine Meldung mit Ziel D', () => {
    const b = eingelesen();
    eigen(b, { op: 'renameField', from: 'b', to: 'C' });
    uebernimm(b, aktualisiere(b, [{ op: 'renameField', from: 'b', to: 'B' }]));
    const lauf = aktualisiere(b, [{ op: 'renameField', from: 'B', to: 'D' }], {
      wahl: [{ row: 2, aspekt: 'name', wahl: W.uebernehmen }],
    });
    expect(tabelle(lauf).meldungen).toHaveLength(1);
    expect(tabelle(lauf).schritte).toEqual([
      { op: 'renameField', from: 'C', to: 'D', package: KENNUNG, packageStep: 5 },
    ]);
  });

  it('eine nicht übernommene Änderung wird erneut gemeldet, auch ohne neuen Schritt an ihrem Feld', () => {
    const b = eingelesen();
    eigen(b, { op: 'changeType', field: 'c', from: 'string', to: 'number' });
    uebernimm(b, aktualisiere(b, [{ op: 'changeType', field: 'c', from: 'string', to: 'date' }]));
    expect(zeile(b, 3).touched).toEqual(['type']);
    const t = tabelle(aktualisiere(b, [{ op: 'setRequired', field: 'a' }]));
    expect(t.meldungen).toEqual([
      expect.objectContaining({
        row: 3,
        aspekt: 'type',
        schritt: 4,
        wahlen: [W.nicht, W.uebernehmen],
        erneutGemeldet: true,
      }),
    ]);
    // Kein Fehlschluss auf «ohne Schritt verändert»: der Typ ist berührt.
    expect(t.zuordnung.fields[2].state).toBe(Z.linked);
  });

  it('eine eigene Umbenennung, die erst die zweite Aktualisierung an ihrem Feld trifft, bleibt berührt', () => {
    const b = eingelesen();
    eigen(b, { op: 'renameField', from: 'b', to: 'mein' });
    uebernimm(b, aktualisiere(b, [{ op: 'setRequired', field: 'a' }]));
    expect(zeile(b, 2).touched).toEqual(['name']);
    const t = tabelle(aktualisiere(b, [{ op: 'renameField', from: 'b', to: 'bx' }]));
    expect(t.schritte).toEqual([]);
    expect(t.meldungen).toEqual([expect.objectContaining({ row: 2, aspekt: 'name' })]);
  });

  it('der Anlass entfällt, wenn der Empfänger selbst den Stand des Pakets herstellt', () => {
    const b = eingelesen();
    eigen(b, { op: 'renameField', from: 'b', to: 'mein' });
    uebernimm(b, aktualisiere(b, [{ op: 'renameField', from: 'b', to: 'bx' }]));
    eigen(b, { op: 'renameField', from: 'mein', to: 'bx' });
    const t = tabelle(aktualisiere(b, [{ op: 'setRequired', field: 'a' }]));
    expect(t.meldungen).toEqual([]);
    expect(t.zuordnung.declined).toEqual([]);
    expect(t.zuordnung.fields[1]).toMatchObject({ local: 'bx', touched: [] });
  });

  it('ein nicht gekommenes Feld mit späterem Umbenennen und Typ-Wechsel des Pakets: eine Meldung, «übernehmen» bringt den jetzigen Stand', () => {
    const b = eingelesen();
    eigen(b, ADD('d', 'string', 'c'));
    uebernimm(b, aktualisiere(b, [{ ...ADD('d', 'number', 'c'), fillDefault: true }]));
    const neu = [
      { op: 'renameField', from: 'd', to: 'e' },
      { op: 'changeType', field: 'e', from: 'number', to: 'string' },
    ];
    const ohne = tabelle(aktualisiere(b, neu));
    expect(ohne.meldungen).toEqual([
      expect.objectContaining({
        row: 4,
        aspekt: 'exists',
        schritt: 4,
        wahlen: [W.nicht, W.uebernehmen],
      }),
    ]);
    expect(ohne.bericht).toContainEqual({ art: B.nichtGekommen, feld: 'e', row: 4 });
    const mit = tabelle(
      aktualisiere(b, neu, { wahl: [{ row: 4, aspekt: 'exists', wahl: W.uebernehmen }] }),
    );
    expect(mit.schritte).toEqual([
      {
        op: 'addField',
        field: { name: 'e', type: 'string' },
        after: 'c',
        fillDefault: true,
        package: KENNUNG,
        packageStep: 4,
      },
    ]);
    expect(mit.zuordnung.fields[3]).toMatchObject({ package: 'e', local: 'e', state: Z.linked });
    expect(mit.zuordnung.declined).toEqual([]);
  });

  it('ein Umbenennen des Pakets in derselben Aktualisierung wie die erneute Meldung eines nicht gekommenen Feldes', () => {
    const b = eingelesen();
    eigen(b, ADD('d', 'string', 'c'));
    uebernimm(b, aktualisiere(b, [ADD('d', 'number', 'c')]));
    const t = tabelle(aktualisiere(b, [{ op: 'renameField', from: 'a', to: 'aa' }]));
    expect(t.schritte.map(ohneN)).toEqual([
      { op: 'renameField', from: 'a', to: 'aa', package: KENNUNG, packageStep: 5 },
    ]);
    expect(t.meldungen).toEqual([
      expect.objectContaining({ row: 4, aspekt: 'exists', wahlen: [W.nicht] }),
    ]);
  });
});

// Jede Art offener Ablehnung an einem Feld, gekreuzt mit jeder Änderung des
// Empfängers ohne Schema-Schritt. Die Aktualisierung läuft immer durch. Erkennt
// der Abgleich die Änderung, kommt das Abgelehnte nicht wieder; erkennt er sie
// nicht, bleibt das Feld verbunden und das Abgelehnte kommt erneut.
describe('Aktualisierung: abgelehnt und danach ohne Schritt geändert (E4.3, E8, AK12)', () => {
  const TYP = { op: 'changeType', field: 'b', from: 'number', to: 'date', dropped: [] };
  const EIGENER_TYP = { op: 'changeType', field: 'b', from: 'number', to: 'string' };
  const weistAb = (s) =>
    s.op === 'changeType' ? { ok: false, grund: { code: 'x' } } : { ok: true };
  const entfiele = (s) =>
    s.op === 'changeType' ? { ok: true, entfallen: ['values'] } : { ok: true };
  // Aspekt und Art der Ablehnung, der eigene Schritt davor, der Schritt des
  // Pakets und der Name des Feldes danach beim Paket und beim Empfänger.
  const ABGELEHNT = [
    ['type', M.beruehrt, EIGENER_TYP, TYP],
    ['type', M.nichtAnwendbar, null, TYP, { pruefe: weistAb }],
    ['type', M.angabenEntfielen, null, TYP, { pruefe: entfiele }],
    [
      'name',
      M.beruehrt,
      { op: 'setRequired', field: 'b' },
      { op: 'renameField', from: 'b', to: 'bx' },
      { paket: 'bx' },
    ],
    [
      'name',
      M.gleicherName,
      ADD('bx', 'string', 'c'),
      { op: 'renameField', from: 'b', to: 'bx' },
      { paket: 'bx' },
    ],
    [
      'required',
      M.beruehrt,
      { op: 'renameField', from: 'b', to: 'mein' },
      { op: 'setRequired', field: 'b' },
      { lokal: 'mein' },
    ],
    // Hier hat der Empfänger den Typ selbst mit Schritt geändert.
    [
      'name',
      M.beruehrt,
      EIGENER_TYP,
      { op: 'renameField', from: 'b', to: 'bx' },
      { paket: 'bx', typEigen: true },
    ],
    ['required', M.beruehrt, EIGENER_TYP, { op: 'setRequired', field: 'b' }, { typEigen: true }],
  ];
  const OHNE_SCHRITT = [
    ['entfernt', (b, n) => (b.felder = b.felder.filter((f) => f.name !== n))],
    ['umbenannt', (b, n) => (b.felder.find((f) => f.name === n).name = 'vonHand')],
    ['Typ geändert', (b, n) => (b.felder.find((f) => f.name === n).type = 'boolean')],
    ['Herkunft entfernt', (b, n) => delete b.felder.find((f) => f.name === n).origin],
    [
      'Pflicht-Angabe geändert',
      (b, n) => {
        const f = b.felder.find((x) => x.name === n);
        if (f.required) delete f.required;
        else f.required = true;
      },
    ],
  ];
  // Die Grenze der Erkennung: Der Typ darf abweichen, sobald er als berührt
  // geführt ist, also abgelehnt oder vom Empfänger selbst mit Schritt geändert
  // wurde; ein weiterer Wechsel von Hand ist davon nicht zu unterscheiden. Die
  // Pflicht-Angabe vergleicht der Abgleich nicht.
  const unerkannt = ([aspekt, , wie, abgelehnt]) =>
    wie === 'Pflicht-Angabe geändert' ||
    (wie === 'Typ geändert' && (aspekt === 'type' || (abgelehnt[4] || {}).typEigen === true));
  // Von Hand hergestellt, was abgelehnt war: Der Anlass ist entfallen.
  const erfuellt = ([aspekt, , wie]) => aspekt === 'required' && wie === 'Pflicht-Angabe geändert';
  const faelle = ABGELEHNT.flatMap((a) =>
    OHNE_SCHRITT.map((o) => [...a.slice(0, 2), o[0], a, o[1]]),
  );
  const erkannt = faelle.filter((f) => !unerkannt(f));
  const grenze = faelle.filter((f) => unerkannt(f) && !erfuellt(f));

  function abgelehntUndGeaendert([aspekt, art, eigener, schritt, angaben = {}], aendere) {
    const b = eingelesen();
    if (eigener) eigen(b, eigener);
    const erste = aktualisiere(b, [schritt], { pruefe: angaben.pruefe });
    expect(tabelle(erste).meldungen).toEqual([expect.objectContaining({ row: 2, aspekt, art })]);
    uebernimm(b, erste);
    expect(b.merk.declined).toEqual([expect.objectContaining({ row: 2, aspect: aspekt })]);
    aendere(b, angaben.lokal || 'b');
    return b;
  }

  it.each(erkannt)(
    '%s (%s), danach %s: durchgelaufen, keine zweite Meldung derselben Änderung',
    (_a, _b, _c, abgelehnt, aendere) => {
      const b = abgelehntUndGeaendert(abgelehnt, aendere);
      const zweite = aktualisiere(b, [{ op: 'setRequired', field: 'a' }]);
      expect(zweite.ergebnis.ok).toBe(true);
      const t = tabelle(zweite);
      expect(t.meldungen).toEqual([]);
      expect(t.schritte).toEqual([expect.objectContaining({ op: 'setRequired', field: 'a' })]);
      expect(t.zuordnung.declined).toEqual([]);
      expect(t.zuordnung.fields[1].state).toBe(Z.changedWithoutStep);
      uebernimm(b, zweite);
      // Die nächste Änderung des Erstellers an diesem Feld meldet, genau einmal.
      const paketName = (abgelehnt[4] || {}).paket || 'b';
      const dritte = aktualisiere(b, [
        { op: 'changeType', field: paketName, from: 'number', to: 'file' },
      ]);
      expect(tabelle(dritte).meldungen).toEqual([
        expect.objectContaining({ row: 2, art: M.ohneSchritt, wahlen: [W.nicht] }),
      ]);
      uebernimm(b, dritte);
      const vierte = aktualisiere(b, [{ op: 'setRequired', field: 'c' }]);
      expect(tabelle(vierte).meldungen).toEqual([]);
    },
  );

  it.each(grenze)(
    '%s (%s), danach %s: durchgelaufen, das Abgelehnte kommt erneut',
    (aspekt, _b, _c, abgelehnt, aendere) => {
      const b = abgelehntUndGeaendert(abgelehnt, aendere);
      const t = tabelle(aktualisiere(b, [{ op: 'setRequired', field: 'a' }]));
      expect(t.meldungen).toEqual([
        expect.objectContaining({ row: 2, aspekt, erneutGemeldet: true }),
      ]);
      expect(t.zuordnung.fields[1].state).toBe(Z.linked);
    },
  );

  it.each(faelle.filter(erfuellt))(
    '%s (%s), danach %s auf den Stand des Pakets: keine Meldung mehr',
    (_a, _b, _c, abgelehnt, aendere) => {
      const b = abgelehntUndGeaendert(abgelehnt, aendere);
      const t = tabelle(aktualisiere(b, [{ op: 'setRequired', field: 'a' }]));
      expect(t.meldungen).toEqual([]);
      expect(t.zuordnung.declined).toEqual([]);
      expect(t.zuordnung.fields[1].state).toBe(Z.linked);
    },
  );

  it('eine abgelehnte Reihenfolge überlebt jede Änderung ohne Schritt und wird wie zugesagt erneut gemeldet', () => {
    for (const [, aendere] of OHNE_SCHRITT) {
      const b = eingelesen();
      eigen(b, { op: 'moveField', order: ['c', 'a', 'b'] });
      const erste = aktualisiere(b, [{ op: 'moveField', order: ['b', 'a', 'c'] }]);
      uebernimm(b, erste);
      expect(b.merk.declined).toEqual([expect.objectContaining({ row: null, aspect: 'order' })]);
      aendere(b, 'b');
      for (const wahl of [[], [{ row: null, aspekt: 'order', wahl: W.uebernehmen }]]) {
        const lauf = aktualisiere(b, [{ op: 'setRequired', field: 'a' }], { wahl });
        expect(lauf.ergebnis.ok).toBe(true);
        expect(tabelle(lauf).meldungen).toEqual([
          expect.objectContaining({ row: null, aspekt: 'order', erneutGemeldet: true }),
        ]);
      }
    }
  });

  it('ein nicht gekommenes Feld überlebt jede Änderung ohne Schritt am gleichnamigen eigenen und bleibt eine Meldung', () => {
    for (const [, aendere] of OHNE_SCHRITT) {
      const b = eingelesen();
      eigen(b, ADD('d', 'string', 'c'));
      uebernimm(b, aktualisiere(b, [ADD('d', 'number', 'c')]));
      expect(b.merk.declined).toEqual([expect.objectContaining({ row: 4, aspect: 'exists' })]);
      aendere(b, 'd');
      for (const wahl of [[], [{ row: 4, aspekt: 'exists', wahl: W.uebernehmen }]]) {
        const lauf = aktualisiere(b, [{ op: 'setRequired', field: 'a' }], { wahl });
        expect(lauf.ergebnis.ok).toBe(true);
        expect(tabelle(lauf).meldungen).toEqual([
          expect.objectContaining({ row: 4, aspekt: 'exists' }),
        ]);
      }
    }
  });
});

describe('Aktualisierung: Halt und Abweisung (E4.1, E4.2, E11, AK8)', () => {
  const lauf = (b, neu, optionen) => aktualisiere(b, neu, optionen).ergebnis;

  it('Kennung, Stand und Zuordnung der Merk-Datei', () => {
    const b = eingelesen();
    const ohneZuordnung = planeAktualisierung({
      merk: { zuordnung: null },
      paket: { kennung: KENNUNG, stand: 2 },
    });
    expect(ohneZuordnung).toMatchObject({ ok: false, code: A.ohneZuordnung });
    expect(lauf(b, [], { mehr: { paket: { kennung: 'P-2', stand: 2 } } })).toMatchObject({
      code: A.fremdesPaket,
    });
    expect(lauf(b, [], { mehr: { paket: { kennung: KENNUNG, stand: 1 } } })).toMatchObject({
      code: A.nichtNeuer,
    });
  });

  it('ein kürzeres Paket und eine umgeschriebene Geschichte halten (statt migrationZielVoraus und migrationSchrittAbweichend)', () => {
    const kurz = eingelesen();
    kurz.paketSchritte = FASSUNG_1.slice(0, 2);
    expect(lauf(kurz, [])).toMatchObject({ ok: false, code: A.paketKuerzer, tabelle: 'T' });
    const anders = eingelesen();
    anders.paketSchritte = [FASSUNG_1[0], ADD('b', 'string', 'a'), FASSUNG_1[2]];
    expect(lauf(anders, [])).toMatchObject({ ok: false, code: A.geschichteAbweichend, schritt: 2 });
  });

  it('ein Schritt mit Angaben eines Pakets seit dem letzten Lauf hält mit aktualisierungSchrittFremd', () => {
    const b = eingelesen();
    b.schritteBeimEmpfaenger.push({
      n: 4,
      op: 'setRequired',
      field: 'a',
      package: 'P-9',
      packageStep: 1,
    });
    expect(lauf(b, [])).toMatchObject({ ok: false, code: A.schrittFremd, schritt: 4 });
  });

  it('migrationQuelleUnlesbar, migrationZielUnlesbar und migrationEintragAbweichend halten', () => {
    const b = eingelesen();
    expect(lauf(b, [{ op: 'renameField', from: 'b' }])).toMatchObject({
      code: MIGRATION_CODES.quelleUnlesbar,
    });
    const ziel = aktualisiere(b, [], {}).ergebnis;
    expect(ziel.ok).toBe(true);
    const unlesbar = planeAktualisierung({
      merk: {
        zuordnung: { T: b.merk },
        inhalt: { package: { id: KENNUNG } },
        paket: { revision: 1 },
      },
      paket: { kennung: KENNUNG, stand: 2 },
      tabellen: { T: { storage: 'table', behaelter: behaelter(FASSUNG_1) } },
      empfaenger: { T: { storage: 'table', definition: { fields: b.felder, schemaStand: null } } },
    });
    expect(unlesbar).toMatchObject({ ok: false, code: MIGRATION_CODES.zielUnlesbar });
    const pruefe = () => ({ halt: true, code: MIGRATION_CODES.eintragAbweichend });
    expect(lauf(b, [{ op: 'setRequired', field: 'a' }], { pruefe })).toMatchObject({
      ok: false,
      code: MIGRATION_CODES.eintragAbweichend,
      schritt: 4,
    });
  });
});

describe('Aktualisierung: Tabellen und Ablage-Form (E10, AK7)', () => {
  it('nennt neue, entfernte und beim Empfänger fehlende Tabellen und eine abweichende Ablage-Form', () => {
    const b = eingelesen();
    const ergebnis = aktualisiere(b, [], {
      mehr: {
        tabellen: {
          T: { storage: 'cards', behaelter: behaelter(FASSUNG_1) },
          Neu: { storage: 'table', behaelter: behaelter(FASSUNG_1) },
        },
      },
    }).ergebnis;
    expect(ergebnis.neueTabellen).toEqual(['Neu']);
    expect(ergebnis.entfernteTabellen).toEqual([]);
    expect(ergebnis.tabellen.T.bericht).toContainEqual({
      art: B.ablageAbweichend,
      empfaenger: 'table',
      paket: 'cards',
    });
    const ohneTabelle = aktualisiere(b, [], { mehr: { tabellen: {} } }).ergebnis;
    expect(ohneTabelle.entfernteTabellen).toEqual(['T']);
    const fehlt = aktualisiere(b, [], { mehr: { empfaenger: {} } }).ergebnis;
    expect(fehlt.fehlendeTabellen).toEqual(['T']);
  });
});
