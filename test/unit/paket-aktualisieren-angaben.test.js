// 4T-002774 (Epic 3E-000269, Entwurf E1, E4, E5, E7): Unit-Tests des
// Drei-Wege-Vergleichs der Angaben ohne Schema-Schritt und ihres zeilenweisen
// Schreibers. Je Ebene die vier Ausgänge, die Typ-Wache, die Rollen des
// Steckbriefs und der Halt bei Schreibweisen, die der zeilenweise Weg nicht
// sicher trifft; beim Schreiben das Ergebnis Zeichen für Zeichen.
import { describe, it, expect } from 'vitest';
import {
  FELD_ANGABEN,
  TABELLEN_ANGABEN,
  AUSGAENGE,
  ANGABEN_GRUENDE,
  vergleicheFelder,
  vergleicheTabelle,
  vergleicheRollen,
  loeseAuf,
} from '../../src/main/database/paket-aktualisieren-angaben.js';
import {
  schreibeFeldAngaben,
  schreibeTabellenAngaben,
  schreibeRollen,
} from '../../src/main/database/paket-aktualisieren-angaben-text.js';
import { WAHLEN } from '../../src/main/database/paket-aktualisieren-felder.js';
import { PLAN_CODES } from '../../src/main/database/schema-auftrag-plan.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';

const HALT = PLAN_CODES.definitionNichtZeilenweise;
const daten = (text) => extractFrontmatter(text.replace(/^\uFEFF/, '')).data;

describe('Positiv-Listen', () => {
  it('nennen weder Felder noch Ablage-Form noch Hochwasserstand', () => {
    for (const geschuetzt of ['fields', 'storage', 'lastId', 'name', 'type', 'required'])
      expect([...FELD_ANGABEN, ...TABELLEN_ANGABEN]).not.toContain(geschuetzt);
  });
});

describe('vergleicheFelder', () => {
  const basis = {
    fields: [
      { name: 'Name', type: 'string', label: 'Name' },
      { name: 'Alter', type: 'number', default: 0 },
      { name: 'Ort', label: 'Ort' },
    ],
  };
  const eigen = {
    fields: [
      { name: 'name', type: 'string', label: 'Name', check: 'eigen' },
      { name: 'Alter', type: 'string', default: 0 },
      { name: 'Ort', label: 'Wohnort' },
      { name: 'Neu', label: 'Neu' },
    ],
  };
  const neu = {
    fields: [
      { name: 'Name', type: 'string', label: 'Vorname', check: 'neu' },
      { name: 'Alter', type: 'number', default: 5 },
      { name: 'Ort', label: 'Ort' },
      { name: 'Neu', label: 'Neu gesamt' },
    ],
  };

  it('aktualisiert, Wahl, bleibt und Typ-Wache je Feld; gleiche Angaben fehlen', () => {
    const paare = [
      { row: 1, basis: 'Name', neu: 'Name', local: 'name' },
      { row: 2, basis: 'Alter', neu: 'Alter', local: 'Alter' },
      { row: 3, basis: 'Ort', neu: 'Ort', local: 'Ort' },
    ];
    expect(vergleicheFelder({ basis, eigen, neu, paare })).toEqual([
      {
        row: 1,
        feld: 'name',
        angaben: [
          { angabe: 'label', ausgang: AUSGAENGE.aktualisiert, wert: 'Vorname' },
          { angabe: 'check', ausgang: AUSGAENGE.wahl, wert: 'neu' },
        ],
      },
      {
        row: 2,
        feld: 'Alter',
        angaben: [
          {
            angabe: 'default',
            ausgang: AUSGAENGE.bleibt,
            wert: 5,
            grund: ANGABEN_GRUENDE.typAbweichend,
          },
        ],
      },
      {
        row: 3,
        feld: 'Ort',
        angaben: [{ angabe: 'label', ausgang: AUSGAENGE.bleibt, wert: 'Ort' }],
      },
    ]);
  });

  it('ein Feld, das erst diese Aktualisierung anlegt, wird aktualisiert; ein fehlendes übersprungen', () => {
    const paare = [
      { row: 4, basis: null, neu: 'Neu', local: 'Neu' },
      { row: 5, basis: null, neu: 'Fehlt', local: 'Fehlt' },
    ];
    expect(vergleicheFelder({ basis, eigen, neu, paare })).toEqual([
      {
        row: 4,
        feld: 'Neu',
        angaben: [{ angabe: 'label', ausgang: AUSGAENGE.aktualisiert, wert: 'Neu gesamt' }],
      },
    ]);
  });
});

describe('vergleicheTabelle', () => {
  const eigen = { display: 'Name', form: 'B.md', lastId: 3, storage: 'table' };
  const neu = { display: 'Alter', form: 'A.md', lastId: 9, storage: 'cards' };

  it('aktualisiert und bleibt mit Ausgangs-Stand; Ablage-Form und Hochwasserstand fehlen', () => {
    expect(vergleicheTabelle({ basis: { display: 'Name', form: 'A.md' }, eigen, neu })).toEqual([
      { angabe: 'display', ausgang: AUSGAENGE.aktualisiert, wert: 'Alter' },
      { angabe: 'form', ausgang: AUSGAENGE.bleibt, wert: 'A.md' },
    ]);
  });

  it('ohne Ausgangs-Stand wird jede Abweichung mit Wahl gemeldet', () => {
    expect(vergleicheTabelle({ basis: null, eigen, neu })).toEqual([
      { angabe: 'display', ausgang: AUSGAENGE.wahl, wert: 'Alter' },
      { angabe: 'form', ausgang: AUSGAENGE.wahl, wert: 'A.md' },
    ]);
  });
});

describe('vergleicheRollen', () => {
  const basis = { roles: { leser: { read: ['K'] }, alt: 'all' }, defaultRole: 'leser' };
  const eigen = {
    roles: { leser: { read: ['K'] }, alt: 'all', eigen: 'all' },
    defaultRole: 'leser',
    users: { anna: 'leser' },
  };
  const neu = { roles: { leser: { read: ['K', 'O'] }, neu: 'all' }, defaultRole: 'neu' };

  it('neue und geänderte Rollen aktualisiert, entfernte bleiben, eigene fehlen', () => {
    expect(vergleicheRollen({ basis, eigen, neu })).toEqual({
      rollen: [
        { rolle: 'leser', ausgang: AUSGAENGE.aktualisiert, wert: { read: ['K', 'O'] } },
        { rolle: 'neu', ausgang: AUSGAENGE.aktualisiert, wert: 'all' },
        {
          rolle: 'alt',
          ausgang: AUSGAENGE.bleibt,
          wert: 'all',
          grund: ANGABEN_GRUENDE.vomErstellerEntfernt,
        },
      ],
      vorgabe: { ausgang: AUSGAENGE.aktualisiert, wert: 'neu' },
    });
  });

  it('beidseits geändert gibt Wahl; Namen exakt wie geschrieben', () => {
    const geaendert = { ...eigen, roles: { ...eigen.roles, leser: { read: ['X'] }, Neu: 'all' } };
    const { rollen } = vergleicheRollen({ basis, eigen: geaendert, neu });
    expect(rollen[0]).toEqual({
      rolle: 'leser',
      ausgang: AUSGAENGE.wahl,
      wert: { read: ['K', 'O'] },
    });
    expect(rollen[1]).toEqual({ rolle: 'neu', ausgang: AUSGAENGE.aktualisiert, wert: 'all' });
  });

  it('ohne Ausgangs-Stand (Merk-Datei der Fassung 2) wird jede Abweichung mit Wahl gemeldet', () => {
    const e = vergleicheRollen({ basis: null, eigen, neu });
    expect(e.rollen.map((r) => [r.rolle, r.ausgang])).toEqual([
      ['leser', AUSGAENGE.wahl],
      ['neu', AUSGAENGE.wahl],
    ]);
    expect(e.vorgabe).toEqual({ ausgang: AUSGAENGE.wahl, wert: 'neu' });
  });

  it('gleiche Vorgabe-Rolle gibt keinen Eintrag', () => {
    expect(vergleicheRollen({ basis, eigen, neu: { ...neu, defaultRole: 'leser' } }).vorgabe).toBe(
      null,
    );
  });
});

describe('loeseAuf', () => {
  it('aktualisiert schreibt ohne Meldung, bleibt schreibt nicht', () => {
    expect(loeseAuf({ ausgang: AUSGAENGE.aktualisiert })).toEqual({
      schreiben: true,
      meldung: null,
    });
    expect(loeseAuf({ ausgang: AUSGAENGE.bleibt })).toEqual({ schreiben: false, meldung: null });
  });

  it('Wahl: Vorgabe ist «nicht übernehmen», «übernehmen» schreibt', () => {
    const meldung = (gewaehlt) => ({
      wahlen: [WAHLEN.nicht, WAHLEN.uebernehmen],
      vorgabe: WAHLEN.nicht,
      gewaehlt,
    });
    expect(loeseAuf({ ausgang: AUSGAENGE.wahl })).toEqual({
      schreiben: false,
      meldung: meldung(WAHLEN.nicht),
    });
    expect(loeseAuf({ ausgang: AUSGAENGE.wahl }, WAHLEN.uebernehmen)).toEqual({
      schreiben: true,
      meldung: meldung(WAHLEN.uebernehmen),
    });
  });
});

const TABELLE = [
  '---',
  'db-table:',
  '  display: Name',
  '  changeLog: true',
  '  views:',
  '    - Alle.md',
  '  # Die Felder',
  '  fields:',
  '    - name: Name',
  '      type: string',
  '      label: Name  # Anzeige',
  '      # Ende Name',
  '    - name: Alter',
  '      type: number',
  '      default: 0',
  '  lastId: 2',
  '---',
  '',
  'Text',
  '',
].join('\n');
const ersetze = (text, alt, neu) => {
  expect(text).toContain(alt);
  return text.replace(alt, neu);
};

describe('schreibeFeldAngaben', () => {
  it('ersetzt eine Angabe, Kommentar-Zeilen dahinter bleiben', () => {
    const e = schreibeFeldAngaben(TABELLE, 'name', [{ angabe: 'label', wert: 'Vorname' }]);
    expect(e).toEqual({
      ok: true,
      text: ersetze(TABELLE, '      label: Name  # Anzeige\n', '      label: Vorname\n'),
    });
  });

  it('fügt am Ende des Eintrags ein und entfernt', () => {
    const e = schreibeFeldAngaben(TABELLE, 'Alter', [
      { angabe: 'default', wert: undefined },
      { angabe: 'values', wert: ['a', 'b'] },
    ]);
    expect(e.ok).toBe(true);
    expect(e.text).toBe(
      ersetze(TABELLE, '      default: 0\n', '      values:\n        - a\n        - b\n'),
    );
    expect(daten(e.text)['db-table'].fields[1]).toEqual({
      name: 'Alter',
      type: 'number',
      values: ['a', 'b'],
    });
  });

  it('behält den Wagenrücklauf', () => {
    const crlf = TABELLE.replace(/\n/g, '\r\n');
    const e = schreibeFeldAngaben(crlf, 'Name', [{ angabe: 'check', wert: 'gesetzt' }]);
    expect(e.text).toBe(
      ersetze(crlf, '      # Ende Name\r\n', '      check: gesetzt\r\n      # Ende Name\r\n'),
    );
  });

  it('hält bei geschützter Angabe, unbekanntem Feld, Fluss-Eintrag und Angabe auf der Strich-Zeile', () => {
    expect(schreibeFeldAngaben(TABELLE, 'Name', [{ angabe: 'type', wert: 'number' }])).toEqual({
      ok: false,
      code: HALT,
      feld: 'Name',
    });
    expect(schreibeFeldAngaben(TABELLE, 'Fehlt', [{ angabe: 'label', wert: 'x' }]).code).toBe(HALT);
    const fluss = ersetze(
      TABELLE,
      '    - name: Alter\n      type: number\n      default: 0\n',
      '    - { name: Alter, default: 0 }\n',
    );
    expect(schreibeFeldAngaben(fluss, 'Alter', [{ angabe: 'default', wert: 1 }]).code).toBe(HALT);
    const strich = ersetze(
      TABELLE,
      '    - name: Alter\n      type: number\n',
      '    - default: 0\n      name: Alter\n      type: number\n',
    ).replace('      default: 0\n  lastId', '  lastId');
    expect(schreibeFeldAngaben(strich, 'Alter', [{ angabe: 'default', wert: 1 }]).code).toBe(HALT);
  });

  it('ohne Änderung bleibt der Text unverändert', () => {
    expect(schreibeFeldAngaben(TABELLE, 'Name', [])).toEqual({ ok: true, text: TABELLE });
  });
});

describe('schreibeTabellenAngaben', () => {
  it('ersetzt, entfernt und fügt hinter der letzten Angabe ein; der Kommentar bleibt', () => {
    const e = schreibeTabellenAngaben(TABELLE, [
      { angabe: 'views', wert: ['Alle.md', 'Offen.md'] },
      { angabe: 'changeLog', wert: undefined },
      { angabe: 'form', wert: 'Standard.md' },
    ]);
    let erwartet = ersetze(TABELLE, '  changeLog: true\n', '');
    erwartet = ersetze(erwartet, '    - Alle.md\n', '    - Alle.md\n    - Offen.md\n');
    erwartet = ersetze(erwartet, '  lastId: 2\n', '  lastId: 2\n  form: Standard.md\n');
    expect(e).toEqual({ ok: true, text: erwartet });
  });

  // Allein die Selbstprüfung fängt diesen Fall: Der ersetzte Block trägt einen
  // Anker, auf den eine andere Angabe verweist; zeilenweise ersetzt, wäre der
  // Verweis danach leer (Rot-Probe im Lösungs-Kapitel von 4T-002774).
  it('hält über die Selbstprüfung, wenn ein ersetzter Block einen Anker trägt', () => {
    const anker = ersetze(
      TABELLE,
      '  views:\n    - Alle.md\n',
      '  views: &v\n    - Alle.md\n  checks: *v\n',
    );
    expect(daten(anker)['db-table'].checks).toEqual(['Alle.md']);
    expect(schreibeTabellenAngaben(anker, [{ angabe: 'views', wert: ['Offen.md'] }])).toEqual({
      ok: false,
      code: HALT,
    });
  });

  it('trägt Schlüssel in Anführungszeichen', () => {
    const zitiert = ersetze(TABELLE, '  display: Name\n', '  "display": Name\n');
    const e = schreibeTabellenAngaben(zitiert, [{ angabe: 'display', wert: 'Alter' }]);
    expect(e.text).toBe(ersetze(zitiert, '  "display": Name\n', '  display: Alter\n'));
  });

  it('hält bei geschützter Angabe und Fluss-Schreibweise des Behälters', () => {
    expect(schreibeTabellenAngaben(TABELLE, [{ angabe: 'lastId', wert: 9 }])).toEqual({
      ok: false,
      code: HALT,
    });
    expect(schreibeTabellenAngaben(TABELLE, [{ angabe: 'storage', wert: 'cards' }]).code).toBe(
      HALT,
    );
    const fluss = '---\ndb-table: { display: Name, fields: [] }\n---\n';
    expect(schreibeTabellenAngaben(fluss, [{ angabe: 'display', wert: 'x' }]).code).toBe(HALT);
  });
});

const STECKBRIEF = [
  '---',
  'db-database:',
  '  name: Kunden',
  '  roles:',
  '    leser:',
  '      read: [Kunden]',
  '    # eigene Rollen',
  '  defaultRole: leser',
  '  users:',
  '    anna: leser',
  '---',
  '',
].join('\n');

describe('schreibeRollen', () => {
  it('fügt eine Rolle ein, ändert eine und setzt die Vorgabe-Rolle; users bleibt', () => {
    const e = schreibeRollen(STECKBRIEF, {
      rollen: [
        { rolle: 'leser', wert: { read: ['Kunden', 'Orte'] } },
        { rolle: 'pflege', wert: 'all' },
      ],
      vorgabe: { wert: 'pflege' },
    });
    let erwartet = ersetze(
      STECKBRIEF,
      '    leser:\n      read: [Kunden]\n',
      '    leser:\n      read:\n        - Kunden\n        - Orte\n',
    );
    erwartet = ersetze(erwartet, '    # eigene Rollen\n', '    pflege: all\n    # eigene Rollen\n');
    erwartet = ersetze(erwartet, '  defaultRole: leser\n', '  defaultRole: pflege\n');
    expect(e).toEqual({ ok: true, text: erwartet });
    expect(daten(e.text)['db-database'].users).toEqual({ anna: 'leser' });
  });

  it('entfernt die Vorgabe-Rolle und behält das Byte-Order-Zeichen', () => {
    const e = schreibeRollen(`\uFEFF${STECKBRIEF}`, { vorgabe: { wert: undefined } });
    expect(e.text).toBe(`\uFEFF${ersetze(STECKBRIEF, '  defaultRole: leser\n', '')}`);
  });

  it('legt roles an, wenn der Steckbrief keine trägt', () => {
    const ohne = '---\ndb-database:\n  name: Kunden\n  users:\n    anna: leser\n---\n';
    const e = schreibeRollen(ohne, { rollen: [{ rolle: 'pflege', wert: 'all' }] });
    expect(e.text).toBe(
      '---\ndb-database:\n  name: Kunden\n  users:\n    anna: leser\n  roles:\n    pflege: all\n---\n',
    );
  });

  it('hält bei roles in Fluss-Schreibweise und bei einer Rolle ohne Wert', () => {
    const fluss = ersetze(
      STECKBRIEF,
      '  roles:\n    leser:\n      read: [Kunden]\n    # eigene Rollen\n',
      '  roles: { leser: all }\n',
    );
    expect(schreibeRollen(fluss, { rollen: [{ rolle: 'pflege', wert: 'all' }] })).toEqual({
      ok: false,
      code: HALT,
    });
    expect(schreibeRollen(STECKBRIEF, { rollen: [{ rolle: 'x', wert: undefined }] }).code).toBe(
      HALT,
    );
  });
});
