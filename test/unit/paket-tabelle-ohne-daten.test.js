// 4T-002769 (Epic 3E-000269, Entwurf A3): Unit-Tests der Kopf-Datei ohne
// Daten. Je Fall das erwartete Ergebnis Zeichen für Zeichen, dazu zwei
// Zusagen über jedes Ergebnis: Es liest sich als «kein Datensatz-Rumpf», und
// die Definition ist tief gleich, nur ohne `lastId`. Dazu die Fehler-Codes und
// die fail-closed-Selbst-Prüfung.
import { describe, it, expect } from 'vitest';
import {
  FEHLER_CODES,
  kopfDateiOhneDaten,
} from '../../src/shared/database/paket-tabelle-ohne-daten.js';
import { datensatzRumpf } from '../../src/shared/database/record-segment.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';

const KOPF = '---\ndb-table:\n  fields:\n    - name: Name\n  lastId: 3\n---\n';
const KOPF_OHNE = '---\ndb-table:\n  fields:\n    - name: Name\n---\n';
const BLOCK = '```perspective-records\n|- id="r-00001"\n| Anna\n|- id="r-00003"\n| Carla\n```\n';

function definitionOhneLastId(text) {
  const daten = extractFrontmatter(text.replace(/^\uFEFF/, '')).data;
  const tabelle = { ...daten['db-table'] };
  delete tabelle.lastId;
  return tabelle;
}

// Die zwei Zusagen, die jedes Ergebnis erfüllen muss.
function pruefeZusagen(vorher, ergebnis) {
  expect(ergebnis.ok).toBe(true);
  expect(datensatzRumpf(ergebnis.text.replace(/^\uFEFF/, ''))).toBeNull();
  const nachher = extractFrontmatter(ergebnis.text.replace(/^\uFEFF/, '')).data;
  expect(nachher['db-table']).toEqual(definitionOhneLastId(vorher));
  expect(nachher['db-table'].lastId).toBeUndefined();
}

describe('kopfDateiOhneDaten: Datensatz-Block', () => {
  it('Block am Ende: Datei endet wie vorher mit Zeilenumbruch', () => {
    const vorher = `${KOPF}\n# Kunden\n\n${BLOCK}`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\n# Kunden\n`);
    expect(e.entfernt).toEqual({ block: true, teilZeile: false, lastId: true });
  });

  it('Block am Ende ohne abschließenden Zeilenumbruch', () => {
    const vorher = `${KOPF}\n# Kunden\n\n${BLOCK.slice(0, -1)}`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\n# Kunden`);
  });

  it('Block am Ende mit Leerzeilen dahinter: keine zusätzlichen Leerzeilen', () => {
    const vorher = `${KOPF}\n# Kunden\n\n${BLOCK}\n\n`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\n# Kunden\n`);
  });

  it('Block in der Mitte mit Text danach: eine der zwei Leerzeilen an der Naht fällt', () => {
    const vorher = `${KOPF}\nVorher\n\n${BLOCK}\nNachher\n`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\nVorher\n\nNachher\n`);
  });

  it('Block in der Mitte ohne Leerzeilen an der Naht', () => {
    const vorher = `${KOPF}Vorher\n${BLOCK}Nachher\n`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}Vorher\nNachher\n`);
  });

  it('ohne Block: allein lastId fällt', () => {
    const vorher = `${KOPF}\n# Kunden\n`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\n# Kunden\n`);
    expect(e.entfernt).toEqual({ block: false, teilZeile: false, lastId: true });
  });

  it('Block ohne schließende Zaun-Zeile reicht bis zum Ende der Datei', () => {
    const vorher = `${KOPF}\n# Kunden\n\n\`\`\`perspective-records\n|- id="r-00001"\n| Anna\n`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\n# Kunden\n`);
  });

  it('gewachsene Zaun-Zeile mit innerer kürzerer Zeile', () => {
    const block =
      '````perspective-records\n|- id="r-00001"\n| ```\n```\n|- id="r-00002"\n| B\n````\n';
    const vorher = `${KOPF}\nText\n\n${block}\nDanach\n`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\nText\n\nDanach\n`);
  });

  it('ein fremder Code-Block vor dem Datensatz-Block bleibt stehen', () => {
    const fremd = '```js\nconst a = "```perspective-records";\n```\n';
    const vorher = `${KOPF}\n${fremd}\n${BLOCK}`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\n${fremd}`);
  });
});

describe('kopfDateiOhneDaten: Zeichen am Rand', () => {
  it('CRLF bleibt erhalten', () => {
    const vorher = `${KOPF}\nVorher\n\n${BLOCK}\nNachher\n`.replace(/\n/g, '\r\n');
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\nVorher\n\nNachher\n`.replace(/\n/g, '\r\n'));
  });

  it('CRLF mit Block am Ende ohne abschließenden Zeilenumbruch', () => {
    const vorher = `${KOPF}\n# Kunden\n\n${BLOCK.slice(0, -1)}`.replace(/\n/g, '\r\n');
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\n# Kunden`.replace(/\n/g, '\r\n'));
  });

  it('ein führendes BOM bleibt erhalten', () => {
    const vorher = `\uFEFF${KOPF}\n# Kunden\n\n${BLOCK}`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`\uFEFF${KOPF_OHNE}\n# Kunden\n`);
  });
});

describe('kopfDateiOhneDaten: Angabe lastId und Teil-Zeile', () => {
  it('ohne lastId: der Dateikopf bleibt Zeichen für Zeichen', () => {
    const vorher = `${KOPF_OHNE}\n# Kunden\n\n${BLOCK}`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(`${KOPF_OHNE}\n# Kunden\n`);
    expect(e.entfernt.lastId).toBe(false);
  });

  it('lastId tiefer eingerückt in einem Feld bleibt stehen', () => {
    const kopf =
      '---\n# Kommentar\ndb-table:\n  fields:\n    - name: Name\n      lastId: 9\n  lastId: 3  # Stand\n---\n';
    const vorher = `${kopf}\n${BLOCK}`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(
      '---\n# Kommentar\ndb-table:\n  fields:\n    - name: Name\n      lastId: 9\n---\n',
    );
  });

  it('Fluss-Schreibweise des Behälters mit lastId wird abgewiesen', () => {
    const vorher = '---\ndb-table: { fields: [{ name: Name }], lastId: 3 }\n---\n';
    expect(kopfDateiOhneDaten(vorher)).toMatchObject({ ok: false, code: 'behaelterInline' });
  });

  it('Fluss-Schreibweise des Behälters ohne lastId: nur der Block fällt', () => {
    const vorher = `---\ndb-table: { fields: [{ name: Name }] }\n---\n\n${BLOCK}`;
    const e = kopfDateiOhneDaten(vorher);
    expect(e.ok).toBe(true);
    expect(e.text).toBe('---\ndb-table: { fields: [{ name: Name }] }\n---\n');
  });

  it('mit Teil-Zeile: sie fällt, alles andere im Dateikopf bleibt Zeichen für Zeichen', () => {
    const kopf =
      '---\ntitle:   "Kunden"  # k\ndb-table:\n  fields: [a, b]   # fluss\n  lastId: 3\ndoc-part: v1|1|Kunden\nx:  \'y\'\n---\n';
    const vorher = `${kopf}\n${BLOCK.slice(0, -4)}`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(
      '---\ntitle:   "Kunden"  # k\ndb-table:\n  fields: [a, b]   # fluss\nx:  \'y\'\n---\n',
    );
    expect(e.entfernt).toEqual({ block: true, teilZeile: true, lastId: true });
    expect(extractFrontmatter(e.text).data['doc-part']).toBeUndefined();
  });

  it('Kartei-Form: Tabellen-Datei ohne Block, allein lastId fällt', () => {
    const kopf =
      '---\ndb-table:\n  storage: cards\n  fields:\n    - name: Name\n  lastId: 12\n---\n';
    const vorher = `${kopf}\nDie Karteikarten liegen im Ordner.\n`;
    const e = kopfDateiOhneDaten(vorher);
    pruefeZusagen(vorher, e);
    expect(e.text).toBe(
      '---\ndb-table:\n  storage: cards\n  fields:\n    - name: Name\n---\n\nDie Karteikarten liegen im Ordner.\n',
    );
  });

  it('ohne lastId und ohne Block bleibt der Text unverändert', () => {
    const vorher = `${KOPF_OHNE}\nText\n`;
    const e = kopfDateiOhneDaten(vorher);
    expect(e).toEqual({
      ok: true,
      text: vorher,
      entfernt: { block: false, teilZeile: false, lastId: false },
    });
  });
});

describe('kopfDateiOhneDaten: Fehler', () => {
  it('der Fehler-Katalog ist geschlossen', () => {
    expect(FEHLER_CODES).toEqual([
      'kopfUnlesbar',
      'keineTabelle',
      'behaelterZeile',
      'behaelterInline',
      'selbstpruefung',
    ]);
  });

  it('keine Tabellen-Datei', () => {
    expect(kopfDateiOhneDaten('# Nur Text\n')).toMatchObject({ ok: false, code: 'keineTabelle' });
    expect(kopfDateiOhneDaten('---\ntitle: x\n---\n')).toMatchObject({
      ok: false,
      code: 'keineTabelle',
    });
    expect(kopfDateiOhneDaten(null)).toMatchObject({ ok: false, code: 'keineTabelle' });
  });

  it('unlesbarer Dateikopf', () => {
    expect(kopfDateiOhneDaten('---\ndb-table:\n\tlastId: 3\n---\n')).toMatchObject({
      ok: false,
      code: 'kopfUnlesbar',
    });
  });

  it('lastId in Anführungszeichen wird nicht gefunden: Selbst-Prüfung weist ab', () => {
    const vorher = '---\ndb-table:\n  fields: []\n  "lastId": 3\n---\n';
    expect(kopfDateiOhneDaten(vorher)).toMatchObject({ ok: false, code: 'selbstpruefung' });
  });

  it('ein zweiter Datensatz-Block bleibt nie unbemerkt: Selbst-Prüfung weist ab', () => {
    const vorher = `${KOPF}\n${BLOCK}\n${BLOCK}`;
    expect(kopfDateiOhneDaten(vorher)).toMatchObject({ ok: false, code: 'selbstpruefung' });
  });

  it('wirft nie', () => {
    for (const eingang of [undefined, 0, {}, [], '---', '---\n---\n'])
      expect(() => kopfDateiOhneDaten(eingang)).not.toThrow();
  });
});
