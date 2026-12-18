// 4T-002770 (Epic 3E-000269, Entwurf B4, B7; AK3, AK8): Platzhalter statt der
// Namen von Personen und Rechnern in einer Beleg-Datei.
//
// Die Beleg-Dateien entstehen mit dem Schreib-Format der Anwendung
// (`baueBeleg`, `anfuegeText`), damit die Prüffälle dieselbe Gestalt sehen wie
// eine echte Datei; Hand-Texte stehen nur dort, wo eine Datei von Hand
// geändert oder beschädigt ist. Gemessen wird am Text: Außerhalb der beiden
// letzten Zellen bleibt jede Zeile Zeichen für Zeichen.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
  KUERZEL_PERSON,
  KUERZEL_RECHNER,
  PLATZHALTER_CODES,
  platzhalter,
  erstelleZuordnung,
  vergibPlatzhalter,
  ersetzeNamen,
  pruefeErsetzung,
} from '../../src/shared/database/beleg-platzhalter.js';
import {
  ART_CREATE,
  ART_UPDATE,
  ART_DELETE,
  ART_DEFINITION,
  ART_EXTERNAL,
  ART_MERGED,
  ART_ANCHOR,
  BELEG_ARTEN,
  baueBeleg,
  anfuegeText,
  leseBelege,
  pruefeVerkettung,
} from '../../src/shared/database/change-record.js';

const AT = '2026-11-22T09:00:00Z';

// Ein Beleg in der Form, in der die Anwendung ihn anfügt.
function beleg(art, benutzer, rechner, mehr = {}) {
  return anfuegeText(
    baueBeleg({
      art,
      id: art === ART_DEFINITION ? null : 'r-00001',
      zeitpunkt: AT,
      vorgang: art === ART_EXTERNAL || art === ART_MERGED ? null : 7,
      felder: [{ name: 'titel', alt: 'A', neu: 'B' }],
      herkunft: { benutzer, rechner },
      ...mehr,
    }),
  );
}

// Je eine Datei aus Belegen.
const datei = (...teile) => teile.join('');

// Die Zeilen, in denen sich zwei Texte unterscheiden, als Paare.
function abweichungen(vorher, nachher) {
  const a = vorher.split('\n');
  const b = nachher.split('\n');
  expect(b).toHaveLength(a.length);
  return a.map((zeile, i) => [zeile, b[i]]).filter(([x, y]) => x !== y);
}

describe('Platzhalter: die Kürzel (F20 A, AK8)', () => {
  it('lauten user-N und host-N, fortlaufend, an einer Stelle', () => {
    expect(KUERZEL_PERSON).toBe('user');
    expect(KUERZEL_RECHNER).toBe('host');
    expect(platzhalter(KUERZEL_PERSON, 1)).toBe('user-1');
    expect(platzhalter(KUERZEL_RECHNER, 2)).toBe('host-2');
  });

  it('vergibt je Person und je Rechner getrennt in der Reihenfolge des ersten Auftretens', () => {
    const z = erstelleZuordnung();
    expect(z.person('anna')).toBe('user-1');
    expect(z.rechner('pc-anna')).toBe('host-1');
    expect(z.person('bert')).toBe('user-2');
    expect(z.person('anna')).toBe('user-1');
    expect(z.rechner('pc-bert')).toBe('host-2');
    // Ein Name, der als Person und als Rechner vorkommt, zählt in beiden getrennt.
    expect(z.rechner('anna')).toBe('host-3');
    expect(z.person(null)).toBe(null);
    expect(z.rechner('')).toBe(null);
    expect(z.zahlen()).toEqual({ personen: 2, rechner: 3 });
  });

  it('hängt nicht an der Sprache: kein Text der Sprachdateien enthält ein Kürzel', () => {
    const wurzel = path.join(__dirname, '../../src/i18n/fragments');
    for (const sprache of ['de', 'en', 'fr', 'es', 'it']) {
      const text = fs.readFileSync(path.join(wurzel, sprache, 'database.json'), 'utf8');
      expect(text).not.toMatch(/\b(user|host)-\d/);
    }
  });

  it('gibt nach außen nur Zahlen; die Namen bleiben im Speicher des Aufrufs', () => {
    const z = erstelleZuordnung();
    z.person('anna');
    z.rechner('pc-anna');
    expect(Object.keys(z).sort()).toEqual(['person', 'rechner', 'zahlen']);
    expect(JSON.stringify(z)).not.toContain('anna');
    expect(Object.isFrozen(z)).toBe(true);
  });
});

describe('Platzhalter: Ersetzen in einer Beleg-Datei (B4, AK3)', () => {
  // 4T-002772: Der Anker (siebte Art) trägt die Identität des Empfängers, der
  // eingelesen hat; sie wird wie bei jedem anderen Beleg ersetzt.
  it('ersetzt in allen sieben Arten genau die beiden letzten Zellen, der übrige Text bleibt', () => {
    const text = datei(
      beleg(ART_CREATE, 'anna', 'pc-anna'),
      beleg(ART_UPDATE, 'bert', 'pc-bert'),
      beleg(ART_DELETE, 'anna', 'pc-anna'),
      beleg(ART_DEFINITION, 'anna', 'pc-bert'),
      beleg(ART_EXTERNAL, 'anna', 'pc-anna'),
      beleg(ART_MERGED, 'anna', 'pc-anna', {
        verdichtung: { anzahl: 2, seit: AT, arten: [ART_UPDATE] },
      }),
      beleg(ART_ANCHOR, 'bert', 'pc-anna', { felder: [], anker: { paket: 'pk-1', stand: 2 } }),
    );
    expect(BELEG_ARTEN).toHaveLength(7);
    const z = erstelleZuordnung();
    const ergebnis = ersetzeNamen(text, z);
    expect(ergebnis.ok).toBe(true);
    // Fremd-Änderung und verdichteter Beleg tragen keinen Urheber und bleiben unberührt.
    expect(ergebnis.ersetzt).toBe(5);
    expect(abweichungen(text, ergebnis.text)).toEqual([
      ['| anna', '| user-1'],
      ['| pc-anna', '| host-1'],
      ['| bert', '| user-2'],
      ['| pc-bert', '| host-2'],
      ['| anna', '| user-1'],
      ['| pc-anna', '| host-1'],
      ['| anna', '| user-1'],
      ['| pc-bert', '| host-2'],
      ['| bert', '| user-2'],
      ['| pc-anna', '| host-1'],
    ]);
    const gelesen = leseBelege(ergebnis.text).belege;
    expect(gelesen.map((b) => [b.art, b.benutzer, b.rechner])).toEqual([
      [ART_CREATE, 'user-1', 'host-1'],
      [ART_UPDATE, 'user-2', 'host-2'],
      [ART_DELETE, 'user-1', 'host-1'],
      [ART_DEFINITION, 'user-1', 'host-2'],
      [ART_EXTERNAL, null, null],
      [ART_MERGED, null, null],
      [ART_ANCHOR, 'user-2', 'host-1'],
    ]);
    expect(z.zahlen()).toEqual({ personen: 2, rechner: 2 });
  });

  it('zwei Änderungen derselben Person tragen auch über zwei Dateien denselben Platzhalter', () => {
    const z = erstelleZuordnung();
    const eins = ersetzeNamen(datei(beleg(ART_UPDATE, 'anna', 'pc-1')), z);
    const zwei = ersetzeNamen(
      datei(beleg(ART_UPDATE, 'bert', 'pc-2'), beleg(ART_UPDATE, 'anna', 'pc-1')),
      z,
    );
    expect(leseBelege(eins.text).belege[0]).toMatchObject({
      benutzer: 'user-1',
      rechner: 'host-1',
    });
    expect(leseBelege(zwei.text).belege.map((b) => b.benutzer)).toEqual(['user-2', 'user-1']);
  });

  it('kein vorgefundener Name steht im Ergebnis, die Verkettung bleibt lückenlos', () => {
    const text = datei(
      beleg(ART_CREATE, 'Anna Muster', 'ANNA-PC', {
        felder: [{ name: 'titel', alt: null, neu: 'A' }],
      }),
      beleg(ART_UPDATE, 'Bert Beispiel', 'BERT-PC', {
        felder: [{ name: 'titel', alt: 'A', neu: 'B' }],
      }),
    );
    const ergebnis = ersetzeNamen(text, erstelleZuordnung());
    for (const name of ['Anna Muster', 'ANNA-PC', 'Bert Beispiel', 'BERT-PC'])
      expect(ergebnis.text).not.toContain(name);
    expect(pruefeVerkettung(leseBelege(ergebnis.text).belege).lueckenlos).toBe(true);
  });

  it('ersetzt eine mehrzeilige Zelle vor dem Benutzer nicht und erkennt ihre Zeilen nicht als Zelle', () => {
    const text = datei(
      beleg(ART_UPDATE, 'anna', 'pc-anna', {
        felder: [{ name: 'notiz', alt: 'erste\n| keine Zelle\nzweite', neu: 'x\n\n' }],
      }),
    );
    const ergebnis = ersetzeNamen(text, erstelleZuordnung());
    expect(ergebnis.ok).toBe(true);
    expect(abweichungen(text, ergebnis.text)).toEqual([
      ['| anna', '| user-1'],
      ['| pc-anna', '| host-1'],
    ]);
    expect(leseBelege(ergebnis.text).belege[0].felder).toEqual([
      { name: 'notiz', alt: 'erste\n| keine Zelle\nzweite', neu: 'x\n\n' },
    ]);
  });

  it('lässt leere Namen leer und eine Datei ohne Namen Zeichen für Zeichen', () => {
    const ohne = datei(beleg(ART_UPDATE, '', ''), beleg(ART_EXTERNAL, 'x', 'y'));
    const z = erstelleZuordnung();
    expect(ersetzeNamen(ohne, z)).toEqual({ ok: true, text: ohne, ersetzt: 0 });
    expect(z.zahlen()).toEqual({ personen: 0, rechner: 0 });
    // Nur der Rechner fehlt: Die leere Zelle bleibt, wie sie war.
    const halb = datei(beleg(ART_UPDATE, 'anna', ''));
    const ergebnis = ersetzeNamen(halb, erstelleZuordnung());
    expect(abweichungen(halb, ergebnis.text)).toEqual([['| anna', '| user-1']]);
    expect(leseBelege(ergebnis.text).belege[0]).toMatchObject({
      benutzer: 'user-1',
      rechner: null,
    });
  });

  it('lässt Text vor dem ersten Beleg, Leerzeilen, ungedeutete Angaben und Windows-Zeilenenden stehen', () => {
    const text = [
      '',
      '|- id="r-1" kind="update" at="2026-11-22T09:00:00Z" tx="9" n="0" zukunft="ja"',
      '| anna  ',
      '|   pc-anna',
      '',
      '',
      '|- id="r-00002" kind="create" at="2026-11-22T09:00:00Z" tx="10" n="0"',
      '| bert',
      '| pc-bert',
      '',
    ].join('\r\n');
    const ergebnis = ersetzeNamen(text, erstelleZuordnung());
    expect(ergebnis.ok).toBe(true);
    expect(abweichungen(text, ergebnis.text)).toEqual([
      ['| anna  \r', '| user-1\r'],
      ['|   pc-anna\r', '| host-1\r'],
      ['| bert\r', '| user-2\r'],
      ['| pc-bert\r', '| host-2\r'],
    ]);
    // Auch das Beispiel der Demo-Datenbank: genau die Zellen der Herkunft ändern sich.
    const demo = fs.readFileSync(path.join(__dirname, '../../src/demo/Library.mddl'), 'utf8');
    const ausDemo = ersetzeNamen(demo, erstelleZuordnung());
    expect(ausDemo.ok).toBe(true);
    for (const [vorher, nachher] of abweichungen(demo, ausDemo.text))
      expect([vorher, nachher]).toEqual(
        vorher === '| demo' ? ['| demo', '| user-1'] : ['| demo-pc', '| host-1'],
      );
  });

  it('ersetzt einen mehrzeiligen Namen ganz und lässt den Trennabstand dahinter stehen', () => {
    const text = [
      '|- id="r-00001" kind="update" at="2026-11-22T09:00:00Z" tx="1" n="0"',
      '| anna',
      'zweite Zeile',
      '| pc',
      '  ',
      '',
      '|- id="r-00001" kind="update" at="2026-11-22T09:00:00Z" tx="2" n="0"',
      '| bert',
      '| pc',
      '',
    ].join('\n');
    const ergebnis = ersetzeNamen(text, erstelleZuordnung());
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.text.split('\n').slice(0, 5)).toEqual([
      '|- id="r-00001" kind="update" at="2026-11-22T09:00:00Z" tx="1" n="0"',
      '| user-1',
      '| host-1',
      '  ',
      '',
    ]);
    expect(ergebnis.text).not.toContain('zweite Zeile');
    // Eine maskierte Folge-Zeile im Namen ist keine Zelle und wird mit ersetzt.
    const maskiert = [
      '|- id="r-00001" kind="update" at="2026-11-22T09:00:00Z" tx="1" n="0"',
      '| anna',
      '\\| vom Team',
      '| pc',
      '',
    ].join('\n');
    expect(ersetzeNamen(maskiert, erstelleZuordnung()).text.split('\n')).toEqual([
      '|- id="r-00001" kind="update" at="2026-11-22T09:00:00Z" tx="1" n="0"',
      '| user-1',
      '| host-1',
      '',
    ]);
  });
});

describe('Platzhalter: Abweisungen (B4)', () => {
  it('weist einen beschädigten Beleg ab und vergibt dabei keinen Platzhalter', () => {
    const abgerissen = datei(
      beleg(ART_UPDATE, 'anna', 'pc'),
      '\n|- id="r-00002" kind="update" at="2026-11-22T09:00:00Z" tx="3" n="1"\n| titel\n',
    );
    const z = erstelleZuordnung();
    expect(ersetzeNamen(abgerissen, z)).toMatchObject({
      ok: false,
      code: PLATZHALTER_CODES.belegBeschaedigt,
      position: 1,
      belegCode: 'belegZellenUnvollstaendig',
    });
    expect(vergibPlatzhalter(abgerissen, z)).toMatchObject({ ok: false, code: 'belegBeschaedigt' });
    expect(z.zahlen()).toEqual({ personen: 0, rechner: 0 });
    // Loser Zell-Text vor dem ersten Marker ist ein Beleg ohne Art.
    expect(
      ersetzeNamen(`| lose\n${beleg(ART_UPDATE, 'a', 'b')}`, erstelleZuordnung()),
    ).toMatchObject({
      ok: false,
      code: 'belegBeschaedigt',
      position: 0,
    });
  });

  it('weist einen Namen vor dem ersten Beleg, im Vorspann und in ungedeuteten Angaben ab', () => {
    const z = () => erstelleZuordnung();
    const vor = `Notiz von anna\n${beleg(ART_UPDATE, 'anna', 'pc')}`;
    expect(ersetzeNamen(vor, z())).toMatchObject({
      ok: false,
      code: PLATZHALTER_CODES.nameAusserhalbDerZellen,
      position: null,
    });
    const vorspann = [
      '|- id="r-00001" kind="update" at="2026-11-22T09:00:00Z" tx="1" n="0"',
      'gesehen am pc-anna',
      '| anna',
      '| pc-anna',
      '',
    ].join('\n');
    expect(ersetzeNamen(vorspann, z())).toMatchObject({
      code: 'nameAusserhalbDerZellen',
      position: 0,
    });
    const angabe = datei(
      beleg(ART_UPDATE, 'bert', 'pc'),
      '\n|- id="r-00001" kind="update" at="2026-11-22T09:00:00Z" tx="2" n="0" von="bert"\n| anna\n| pc\n',
    );
    expect(ersetzeNamen(angabe, z())).toMatchObject({
      code: 'nameAusserhalbDerZellen',
      position: 1,
    });
    // Gegenprobe: Der Name in einem Wert eines Datensatzes ist Daten und hält nicht an.
    const wert = beleg(ART_UPDATE, 'anna', 'pc', {
      felder: [{ name: 'notiz', alt: 'anna', neu: 'x' }],
    });
    expect(ersetzeNamen(wert, z()).ok).toBe(true);
  });

  it('findet den Namen einer späteren Datei, wenn alle Dateien zuerst vergeben werden', () => {
    const erste = `Übergabe an bert\n${beleg(ART_UPDATE, 'anna', 'pc')}`;
    const zweite = beleg(ART_UPDATE, 'bert', 'pc');
    const ohneVorlauf = erstelleZuordnung();
    expect(ersetzeNamen(erste, ohneVorlauf).ok).toBe(true);
    const mitVorlauf = erstelleZuordnung();
    expect(vergibPlatzhalter(erste, mitVorlauf)).toEqual({ ok: true });
    expect(vergibPlatzhalter(zweite, mitVorlauf)).toEqual({ ok: true });
    expect(ersetzeNamen(erste, mitVorlauf)).toMatchObject({ code: 'nameAusserhalbDerZellen' });
  });

  it('weist eine Eingabe ohne Form ab und wirft nie', () => {
    for (const [text, z] of [
      [undefined, erstelleZuordnung()],
      [7, erstelleZuordnung()],
      ['', null],
      ['', { person: () => 'x', rechner: () => 'y', zahlen: () => ({}) }],
    ]) {
      expect(() => ersetzeNamen(text, z)).not.toThrow();
      expect(ersetzeNamen(text, z)).toMatchObject({ ok: false, code: PLATZHALTER_CODES.eingabe });
      expect(vergibPlatzhalter(text, z)).toMatchObject({ ok: false, code: 'eingabe' });
    }
    expect(ersetzeNamen('', erstelleZuordnung())).toEqual({ ok: true, text: '', ersetzt: 0 });
    expect(Object.keys(PLATZHALTER_CODES)).toEqual([
      'eingabe',
      'belegBeschaedigt',
      'nameAusserhalbDerZellen',
      'selbstpruefung',
    ]);
  });
});

describe('Platzhalter: die Selbstprüfung (B4)', () => {
  const text = datei(beleg(ART_UPDATE, 'anna', 'pc-anna'), beleg(ART_UPDATE, 'bert', 'pc-bert'));

  it('nimmt das richtige Ergebnis an', () => {
    const z = erstelleZuordnung();
    const ergebnis = ersetzeNamen(text, z);
    expect(pruefeErsetzung(text, ergebnis.text, z)).toBe(true);
  });

  it('weist jede Abweichung außer dem Platzhalter ab', () => {
    const z = erstelleZuordnung();
    const { text: richtig } = ersetzeNamen(text, z);
    for (const falsch of [
      richtig.replace('| user-1', '| anna'),
      richtig.replace('| host-2', '| host-1'),
      richtig.replace('kind="update"', 'kind="create"'),
      richtig.replace('| B', '| C'),
      richtig.replace('tx="7"', 'tx="8"'),
      `Vorspann\n${richtig}`,
      richtig.slice(0, richtig.lastIndexOf('|- ')),
      richtig.replace('| user-1\n| host-1', '| user-1'),
    ]) {
      expect(falsch).not.toBe(richtig);
      expect(pruefeErsetzung(text, falsch, z)).toBe(false);
    }
    expect(pruefeErsetzung(text, richtig, null)).toBe(false);
  });
});
