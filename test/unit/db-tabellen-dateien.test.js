// 4T-002769 (Epic 3E-000269, Entwurf A1; Schritt 0, Punkt 3): Prüffälle der
// Auskunft «alle Dateien einer Tabelle» am echten Dateisystem, in beiden
// Ablage-Formen.
//
// Der Dateizugriff trägt allein `readFile` und `stat`: Eine Auskunft, die zu
// schreiben versuchte, bräche daran.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
  TABELLEN_ROLLEN,
  FEHLER_CODES,
  relativerPfad,
  dateienDerTabelle,
} from '../../src/main/database/tabellen-dateien.js';
import {
  raeumeAuf,
  bereich,
  lege,
  bibliothek,
  NUR_LESEN,
  LIBRARY_KOPF,
} from './paket-bereich-helfer.js';

afterEach(raeumeAuf);

const dateien = (wurzel, kopf) => dateienDerTabelle({ fsp: NUR_LESEN, wurzel, kopf });
const relativ = (liste) => liste.map((e) => e.relativ);

describe('Alle Dateien einer Tabelle: Tabellen-Form (4T-002769)', () => {
  it('nennt Kopf-Datei und Folge-Segment mit Text und genau eine Beleg-Datei', async () => {
    const { wurzel, pfade } = bibliothek();
    const ergebnis = await dateien(wurzel, pfade.library);
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis).toMatchObject({ name: 'Library', form: 'tabelle', datensaetze: 3 });
    expect(ergebnis.kopf).toEqual({
      pfad: pfade.library,
      relativ: 'Library.md',
      rolle: TABELLEN_ROLLEN.kopf,
      text: LIBRARY_KOPF,
    });
    expect(relativ(ergebnis.segmente)).toEqual(['Library•part-00002.md']);
    expect(ergebnis.segmente[0].rolle).toBe(TABELLEN_ROLLEN.segment);
    expect(ergebnis.segmente[0].text).toBe(fs.readFileSync(pfade.segment, 'utf8'));
    expect(ergebnis.karteikarten).toEqual([]);
    // Der Beleg eines Datensatzes im Segment geht an die Kopf-Datei.
    expect(ergebnis.belege).toEqual([
      {
        pfad: path.join(wurzel, 'Library.mddl'),
        relativ: 'Library.mddl',
        rolle: TABELLEN_ROLLEN.beleg,
        bezug: 'Library.md',
        vorhanden: true,
      },
    ]);
  });

  it('meldet eine fehlende Beleg-Datei als nicht vorhanden und nennt ihren Pfad', async () => {
    const { wurzel, pfade } = bibliothek();
    const ergebnis = await dateien(wurzel, pfade.loans);
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.segmente).toEqual([]);
    expect(ergebnis.datensaetze).toBe(1);
    expect(ergebnis.belege).toEqual([
      expect.objectContaining({ relativ: 'Loans.mddl', bezug: 'Loans.md', vorhanden: false }),
    ]);
  });

  it('sucht Folge-Segmente nur, wenn die Kopf-Datei eine Teil-Zeile trägt', async () => {
    const wurzel = bereich();
    const kopf = lege(wurzel, 'T.md', '---\ndb-table:\n  fields:\n    - name: a\n---\n');
    lege(wurzel, 'T•part-00002.md', '---\ndoc-part: v1|2|T\n---\n');
    const ergebnis = await dateien(wurzel, kopf);
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.segmente).toEqual([]);
  });

  it('nennt Pfade in Unterordnern relativ mit Schrägstrich', async () => {
    const wurzel = bereich();
    const kopf = lege(wurzel, 'A/B/T.md', '---\ndb-table:\n  fields:\n    - name: a\n---\n');
    const ergebnis = await dateien(wurzel, kopf);
    expect(ergebnis.kopf.relativ).toBe('A/B/T.md');
    expect(ergebnis.belege[0]).toMatchObject({ relativ: 'A/B/T.mddl', bezug: 'A/B/T.md' });
  });
});

describe('Alle Dateien einer Tabelle: Kartei-Form (4T-002769)', () => {
  it('nennt die Karteikarten und je Bezugs-Datei eine Beleg-Datei', async () => {
    const { wurzel, pfade } = bibliothek();
    lege(wurzel, 'Personen/Ada.mddl', '{}');
    const ergebnis = await dateien(wurzel, pfade.personen);
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis).toMatchObject({ name: 'Personen', form: 'kartei', datensaetze: 2 });
    expect(ergebnis.kopf.relativ).toBe('Personen/Personen.md');
    expect(ergebnis.segmente).toEqual([]);
    expect(relativ(ergebnis.karteikarten)).toEqual(['Personen/Ada.md', 'Personen/Alan.md']);
    expect(ergebnis.karteikarten.every((k) => k.rolle === TABELLEN_ROLLEN.karteikarte)).toBe(true);
    expect(ergebnis.karteikarten[0].text).toBe(fs.readFileSync(pfade.ada, 'utf8'));
    expect(ergebnis.belege.map((b) => [b.relativ, b.bezug, b.vorhanden])).toEqual([
      ['Personen/Personen.mddl', 'Personen/Personen.md', false],
      ['Personen/Ada.mddl', 'Personen/Ada.md', true],
      ['Personen/Alan.mddl', 'Personen/Alan.md', false],
    ]);
  });

  it('führt ein Dokument ohne Kennung im Ordner nicht als Karteikarte', async () => {
    const { wurzel, pfade } = bibliothek();
    lege(wurzel, 'Personen/Notiz.md', '# Notiz\n');
    const ergebnis = await dateien(wurzel, pfade.personen);
    expect(relativ(ergebnis.karteikarten)).toEqual(['Personen/Ada.md', 'Personen/Alan.md']);
  });
});

describe('Alle Dateien einer Tabelle: Abweisungen (4T-002769)', () => {
  it('weist eine Datei ohne Definition und eine fehlende Datei ab', async () => {
    const wurzel = bereich();
    const notiz = lege(wurzel, 'Notiz.md', '# Notiz\n');
    expect(await dateien(wurzel, notiz)).toMatchObject({ ok: false, code: 'keineTabelle' });
    const fehlt = await dateien(wurzel, path.join(wurzel, 'Fehlt.md'));
    expect(fehlt).toMatchObject({ ok: false, code: 'lesenFehlgeschlagen' });
    expect(typeof fehlt.grund).toBe('string');
  });

  it('weist eine Kopf-Datei außerhalb des Bereichs ab, ohne sie zu lesen', async () => {
    const wurzel = bereich();
    const draussen = lege(bereich(), 'T.md', '---\ndb-table:\n---\n');
    const gelesen = [];
    const fsp = {
      readFile: async (p, ...rest) => (gelesen.push(p), fs.promises.readFile(p, ...rest)),
      stat: NUR_LESEN.stat,
    };
    const ergebnis = await dateienDerTabelle({ fsp, wurzel, kopf: draussen });
    expect(ergebnis).toMatchObject({ ok: false, code: 'ausserhalb', pfad: draussen });
    expect(gelesen).toEqual([]);
  });

  it('weist einen Fehler beim Nachsehen der Beleg-Datei ab, statt sie fehlen zu lassen', async () => {
    const { wurzel, pfade } = bibliothek();
    const fsp = {
      readFile: NUR_LESEN.readFile,
      stat: async () => {
        const err = new Error('EACCES: kein Zugriff');
        err.code = 'EACCES';
        throw err;
      },
    };
    const ergebnis = await dateienDerTabelle({ fsp, wurzel, kopf: pfade.loans });
    expect(ergebnis).toMatchObject({ ok: false, code: 'lesenFehlgeschlagen' });
    expect(ergebnis.grund).toContain('EACCES');
  });

  it('verlangt Dateizugriff, Wurzel und Kopf-Datei und hält den Katalog geschlossen', async () => {
    await expect(dateienDerTabelle({ fsp: null, wurzel: 'x', kopf: 'y' })).rejects.toThrow(
      TypeError,
    );
    await expect(dateienDerTabelle({ fsp: NUR_LESEN, wurzel: '', kopf: 'y' })).rejects.toThrow(
      TypeError,
    );
    expect(FEHLER_CODES).toEqual([
      'ausserhalb',
      'keineTabelle',
      'lesenFehlgeschlagen',
      'teilPasstNicht',
      'teilFehlt',
    ]);
  });

  it('rechnet relative Pfade nur im Bereich', () => {
    const wurzel = bereich();
    expect(relativerPfad(wurzel, path.join(wurzel, 'a', 'b.md'))).toBe('a/b.md');
    expect(relativerPfad(wurzel, wurzel)).toBe(null);
    expect(relativerPfad(wurzel, path.join(wurzel, '..', 'x.md'))).toBe(null);
  });
});
