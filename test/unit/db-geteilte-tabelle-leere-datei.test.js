// 4T-003498: Eine geteilte Tabelle, deren letzte Datei keinen Datensatz mehr
// trägt, etwa weil der Anwender alle gelöscht oder eine endgültig verlorene
// Datei durch eine leere mit ihrer Zuordnungs-Zeile ersetzt hat. Sie nimmt
// wieder Datensätze an; eine fehlende Datei hält weiter an (4T-003494).
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { schreibeDatensaetze } from '../../src/shared/database/record-write.js';
import { datensatzRumpf, leererFolgeRumpf } from '../../src/shared/database/record-segment.js';
import { parseRecordBlock } from '../../src/shared/database/record-block.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { parseContainer } from '../../src/main/documents/mdd-store.js';
import { getCatalog } from '../../src/shared/document-assembly.js';
import { bereich, lege } from './paket-bereich-helfer.js';
import {
  fsp,
  TEIL_2,
  TEIL_3,
  raeumeStreckeAuf,
  zuordnung,
  kopfText,
  teil2,
  teil3,
  legeVerzeichnis,
  strecke,
  unveraendert,
  csv,
  HINZU,
  UMBENENNEN,
  SPRACHEN,
} from './db-geteilte-tabelle-helfer.js';

afterEach(raeumeStreckeAuf);

const FELDER = [{ name: 'titel' }, { name: 'seiten', type: 'number' }];
const ZAUN = '```';
const BOM = String.fromCharCode(0xfeff);
const NEU = { art: 'create', werte: { titel: 'Neu', seiten: '1' } };
const TITEL = { 1: 'Dune', 2: 'Ubik', 3: 'Solaris', 4: 'Eden', 5: 'Fiasko', 6: 'Lem' };
const SEITEN = { 1: '412', 2: '202', 3: '224', 4: '270', 5: '380', 6: '99' };
const kennung = (nr) => `r-0000${nr}`;

// Die Tabelle «Buecher» in zwei oder drei Dateien, je zwei Datensätze, mit
// Verzeichnis. Der schließende Zaun steht in der letzten Datei.
function tabelle(anzahl) {
  const wurzel = bereich();
  lege(wurzel, 'Buecher.md', kopfText({ stand: anzahl * 2 }));
  const zweite = teil2(zuordnung(2));
  lege(wurzel, TEIL_2, (anzahl === 2 ? [...zweite.slice(0, -1), ZAUN, ''] : zweite).join('\n'));
  if (anzahl === 3) lege(wurzel, TEIL_3, teil3(zuordnung(3)).join('\n'));
  legeVerzeichnis(wurzel, 'Buecher', anzahl);
  return wurzel;
}

const letzte = (anzahl) => (anzahl === 2 ? TEIL_2 : TEIL_3);
const lies = (wurzel, datei) => fs.readFileSync(path.join(wurzel, datei), 'utf8');

async function loesche(s, nummern) {
  for (const nr of nummern) {
    const erwartet = { titel: TITEL[nr], seiten: SEITEN[nr] };
    expect(await s.auftrag({ art: 'delete', id: kennung(nr), erwartet })).toMatchObject({
      ok: true,
    });
  }
}

// Der Lese-Weg der Anzeige: alle Datensätze der Tabelle als Kennung -> Titel.
async function gelesen(wurzel) {
  const bestand = await leseTabellenBestand(fsp, path.join(wurzel, 'Buecher.md'), 'Buecher.md', {
    nurLesen: true,
  });
  expect(bestand.ok).toBe(true);
  const titel = {};
  for (const datei of bestand.dateien)
    for (const [id, record] of datei.records) {
      expect(titel[id]).toBeUndefined();
      titel[id] = record.cells[0].text;
    }
  return titel;
}

function verzeichnis(wurzel) {
  const { ok, container } = parseContainer(lies(wurzel, 'Buecher.mdd'));
  return ok ? getCatalog(container).parts.map((t) => t.basename) : null;
}

const namen = (anzahl) =>
  Array.from({ length: anzahl }, (_, k) => (k === 0 ? 'Buecher' : `Buecher•part-0000${k + 1}`));

const zeilenOhneWagen = (text) => text.split('\n').map((z) => z.replace(/\r$/, ''));

describe.each([[2], [3]])('Tabelle in %i Dateien, letzte Datei ohne Datensatz', (anzahl) => {
  const letzteNummern = [anzahl * 2 - 1, anzahl * 2];
  const neueKennung = kennung(anzahl * 2 + 1);

  it('AK1: nach dem Löschen aller ihrer Datensätze entsteht ein neuer in ihr', async () => {
    const wurzel = tabelle(anzahl);
    const s = await strecke(wurzel);
    await loesche(s, letzteNummern);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });

    const titel = await gelesen(wurzel);
    expect(Object.keys(titel).sort()).toEqual(
      [...Array.from({ length: anzahl * 2 - 2 }, (_, k) => kennung(k + 1)), neueKennung].sort(),
    );
    expect(titel[neueKennung]).toBe('Neu');
    expect(lies(wurzel, letzte(anzahl))).toContain(`|- id="${neueKennung}"`);
  });

  it('AK2: Zuordnungs-Zeilen, Verzeichnis und Block-Ende bleiben', async () => {
    const wurzel = tabelle(anzahl);
    const s = await strecke(wurzel);
    const mitte = anzahl === 3 ? lies(wurzel, TEIL_2) : null;
    await loesche(s, letzteNummern);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });

    expect(fs.readdirSync(wurzel).filter((n) => n.endsWith('.md')).length).toBe(anzahl);
    expect(verzeichnis(wurzel)).toEqual(namen(anzahl));
    expect(lies(wurzel, letzte(anzahl))).toBe(
      [...zuordnung(anzahl), `|- id="${neueKennung}"`, '| Neu', '| 1', ZAUN, ''].join('\n'),
    );
    if (mitte !== null) expect(lies(wurzel, TEIL_2)).toBe(mitte);
    expect(lies(wurzel, 'Buecher.md')).toContain(`lastId: ${anzahl * 2 + 1}`);
    await s.neuGelesen();
    expect(await csv(s)).toMatchObject({ ok: true, datensaetze: anzahl * 2 - 1 });
  });

  it('weitere Datensätze folgen, Ändern und Löschen des neuen gelingen', async () => {
    const wurzel = tabelle(anzahl);
    const s = await strecke(wurzel);
    await loesche(s, letzteNummern);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
    const zweiter = { art: 'create', werte: { titel: 'Zwei', seiten: '2' } };
    expect(await s.auftrag(zweiter)).toMatchObject({ ok: true });
    const aendern = {
      art: 'update',
      id: neueKennung,
      erwartet: { titel: 'Neu', seiten: '1' },
      werte: { seiten: '7' },
    };
    expect(await s.auftrag(aendern)).toMatchObject({ ok: true });
    const titel = await gelesen(wurzel);
    expect(titel[neueKennung]).toBe('Neu');
    expect(titel[kennung(anzahl * 2 + 2)]).toBe('Zwei');
    expect(lies(wurzel, letzte(anzahl))).toContain('| 7');
  });

  // AK4: Die verlorene letzte Datei ist durch eine leere ersetzt, die allein die
  // Zuordnungs-Zeile trägt, wie das Handbuch es beschreibt.
  it.each([
    ['allein die Zuordnungs-Zeile', (k) => [...k, ''].join('\n')],
    ['ohne abschließenden Zeilenumbruch', (k) => k.join('\n')],
    ['mit Windows-Zeilenenden', (k) => [...k, ''].join('\r\n')],
    ['mit Block-Ende', (k) => [...k, ZAUN, ''].join('\n')],
    ['mit Block-Ende und Windows-Zeilenenden', (k) => [...k, '', ZAUN, ''].join('\r\n')],
    ['mit Leerzeilen', (k) => [...k, '', '', ''].join('\n')],
  ])('AK4: ersetzt durch eine leere Datei, %s', async (_titel, inhalt) => {
    const wurzel = tabelle(anzahl);
    const leer = inhalt(zuordnung(anzahl));
    fs.writeFileSync(path.join(wurzel, letzte(anzahl)), leer);
    const s = await strecke(wurzel);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });

    const titel = await gelesen(wurzel);
    expect(Object.keys(titel)).toHaveLength(anzahl * 2 - 1);
    expect(titel[neueKennung]).toBe('Neu');
    // Die leere Datei behält, was sie trug; hinzu kommt allein der Datensatz.
    const danach = lies(wurzel, letzte(anzahl));
    const wagen = leer.includes('\r\n');
    expect(danach.includes('\r\n')).toBe(wagen);
    expect(/(^|[^\r])\n/.test(danach)).toBe(!wagen);
    const satz = [`|- id="${neueKennung}"`, '| Neu', '| 1'];
    const vorher = zeilenOhneWagen(leer);
    const nachher = zeilenOhneWagen(danach);
    expect(nachher.slice(0, 3)).toEqual(vorher.slice(0, 3));
    expect(nachher.slice(3, 6)).toEqual(satz);
    expect(nachher.filter((z) => !satz.includes(z)).filter((z) => z !== '')).toEqual(
      vorher.filter((z) => z !== ''),
    );
    expect(verzeichnis(wurzel)).toEqual(namen(anzahl));
    await s.neuGelesen();
    expect(await csv(s)).toMatchObject({ ok: true, datensaetze: anzahl * 2 - 1 });
  });

  it('Gegenprobe: sämtliche Datensätze der Tabelle gelöscht, danach einer neu', async () => {
    const wurzel = tabelle(anzahl);
    const s = await strecke(wurzel);
    await loesche(
      s,
      Array.from({ length: anzahl * 2 }, (_, k) => k + 1),
    );
    expect(await gelesen(wurzel)).toEqual({});
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
    expect(await gelesen(wurzel)).toEqual({ [neueKennung]: 'Neu' });
    expect(lies(wurzel, letzte(anzahl))).toContain(`|- id="${neueKennung}"`);
    expect(verzeichnis(wurzel)).toEqual(namen(anzahl));
    await s.neuGelesen();
    expect(await csv(s)).toMatchObject({ ok: true, datensaetze: 1 });
  });

  it('AK3: fehlt die letzte Datei ganz, hält das Anlegen weiter an', async () => {
    const wurzel = tabelle(anzahl);
    fs.rmSync(path.join(wurzel, letzte(anzahl)));
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.auftrag(NEU), {
      ok: false,
      lagen: [{ code: 'auftragTeilFehlt', datei: letzte(anzahl) }],
    });
  });

  it('Gegenprobe: mehrere große Datensätze, bis eine weitere Datei entsteht', async () => {
    const wurzel = tabelle(anzahl);
    const s = await strecke(wurzel);
    await loesche(s, letzteNummern);
    const gross = 'x'.repeat(300 * 1024);
    for (let i = 0; i < 3; i++) {
      const werte = { titel: `Band ${i} ${gross}`, seiten: String(i) };
      expect(await s.auftrag({ art: 'create', werte })).toMatchObject({ ok: true });
    }
    expect(fs.readdirSync(wurzel).filter((n) => n.endsWith('.md')).length).toBe(anzahl + 1);
    expect(verzeichnis(wurzel)).toEqual(namen(anzahl + 1));
    const titel = await gelesen(wurzel);
    expect(Object.keys(titel)).toHaveLength(anzahl * 2 - 2 + 3);
    for (let i = 0; i < 3; i++)
      expect(titel[kennung(anzahl * 2 + 1 + i)]).toBe(`Band ${i} ${gross}`);
    // Das Block-Ende steht danach allein in der neuen letzten Datei.
    const dateien = namen(anzahl + 1).map((n) => lies(wurzel, `${n}.md`));
    expect(dateien.map((t) => t.trimEnd().endsWith(`\n${ZAUN}`))).toEqual(
      dateien.map((_, k) => k === anzahl),
    );
    await s.neuGelesen();
    expect(await csv(s)).toMatchObject({ ok: true, datensaetze: anzahl * 2 - 2 + 3 });
  });
});

describe('Tabelle in drei Dateien, mittlere Datei ohne Datensatz', () => {
  it('Gegenprobe: nach dem Löschen ihrer Datensätze entsteht der neue in der letzten Datei', async () => {
    const wurzel = tabelle(3);
    const s = await strecke(wurzel);
    await loesche(s, [3, 4]);
    const mitte = lies(wurzel, TEIL_2);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
    expect(lies(wurzel, TEIL_2)).toBe(mitte);
    expect(lies(wurzel, TEIL_3)).toContain('|- id="r-00007"');
    expect(Object.keys(await gelesen(wurzel)).sort()).toEqual([1, 2, 5, 6, 7].map(kennung));
    expect(verzeichnis(wurzel)).toEqual(namen(3));
  });

  it('AK4: ersetzt durch eine leere Datei mit ihrer Zuordnungs-Zeile', async () => {
    const wurzel = tabelle(3);
    const leer = [...zuordnung(2), ''].join('\n');
    fs.writeFileSync(path.join(wurzel, TEIL_2), leer);
    const s = await strecke(wurzel);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
    expect(lies(wurzel, TEIL_2)).toBe(leer);
    expect(Object.keys(await gelesen(wurzel)).sort()).toEqual([1, 2, 5, 6, 7].map(kennung));
    await s.neuGelesen();
    expect(await csv(s)).toMatchObject({ ok: true, datensaetze: 5 });
  });

  it('Gegenprobe: mittlere und letzte Datei leer, danach einer neu', async () => {
    const wurzel = tabelle(3);
    const s = await strecke(wurzel);
    await loesche(s, [3, 4, 5, 6]);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
    expect(await gelesen(wurzel)).toEqual({
      'r-00001': 'Dune',
      'r-00002': 'Ubik',
      'r-00007': 'Neu',
    });
  });

  it('AK3: leere letzte Datei, die mittlere fehlt ganz: das Anlegen hält an', async () => {
    const wurzel = tabelle(3);
    const s = await strecke(wurzel);
    await loesche(s, [5, 6]);
    fs.rmSync(path.join(wurzel, TEIL_2));
    await unveraendert(wurzel, () => s.auftrag(NEU), {
      ok: false,
      lagen: [{ code: 'auftragTeilFehlt', datei: TEIL_2 }],
    });
  });

  it('eine leere Datei mit falscher Position in der Zuordnungs-Zeile hält weiter an', async () => {
    const wurzel = tabelle(3);
    fs.writeFileSync(path.join(wurzel, TEIL_3), [...zuordnung(2), ''].join('\n'));
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.auftrag(NEU), {
      ok: false,
      lagen: [{ code: 'auftragTeilPasstNicht', datei: TEIL_3 }],
    });
  });

  // Maßgeblich sind Dateiname und Position; der Tabellen-Name in der
  // Zuordnungs-Zeile wird bei keiner Folge-Datei verglichen, ob leer oder nicht.
  it.each([
    ['ohne Datensatz', [''], 5],
    ['mit Datensätzen', teil3(zuordnung(3)).slice(3), 7],
  ])('anderer Tabellen-Name in der Zuordnungs-Zeile, %s: angenommen', async (...fall) => {
    const [, rumpf, anzahl] = fall;
    const wurzel = tabelle(3);
    lege(wurzel, TEIL_3, ['---', 'doc-part: v1|3|Andere', '---', ...rumpf].join('\n'));
    const s = await strecke(wurzel);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
    expect(Object.keys(await gelesen(wurzel))).toHaveLength(anzahl);
  });
});

// Manche Editoren setzen ein Byte-Order-Mark an den Anfang einer Textdatei. Die
// Datei gehört weiter zur Tabelle, mit und ohne Datensätze, und behält es.
describe('Folge-Datei mit Byte-Order-Mark', () => {
  const mitBom = (wurzel, datei) => lege(wurzel, datei, BOM + lies(wurzel, datei));
  const alle = [1, 2, 3, 4, 5, 6];

  it('leere Ersatz-Datei: ein neuer Datensatz entsteht, das Zeichen bleibt am Anfang', async () => {
    const wurzel = tabelle(3);
    lege(wurzel, TEIL_3, [...zuordnung(3), ''].join('\n'));
    mitBom(wurzel, TEIL_3);
    const s = await strecke(wurzel);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
    expect(lies(wurzel, TEIL_3)).toBe(
      BOM + [...zuordnung(3), '|- id="r-00007"', '| Neu', '| 1', ''].join('\n'),
    );
    expect(Object.keys(await gelesen(wurzel)).sort()).toEqual([1, 2, 3, 4, 7].map(kennung));
  });

  it.each([
    ['mittlere', TEIL_2, 3],
    ['letzte', TEIL_3, 5],
  ])(
    '%s Datei mit Datensätzen: Ausgabe vollständig, Ändern und Anlegen gelingen',
    async (...fall) => {
      const [, datei, nr] = fall;
      const wurzel = tabelle(3);
      mitBom(wurzel, datei);
      const s = await strecke(wurzel);
      expect(await csv(s)).toMatchObject({ ok: true, datensaetze: 6 });
      expect(Object.keys(await gelesen(wurzel)).sort()).toEqual(alle.map(kennung));
      const erwartet = { titel: TITEL[nr], seiten: SEITEN[nr] };
      const aendern = { art: 'update', id: kennung(nr), erwartet, werte: { seiten: '7' } };
      expect(await s.auftrag(aendern)).toMatchObject({ ok: true });
      expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
      expect(Object.keys(await gelesen(wurzel)).sort()).toEqual([...alle, 7].map(kennung));
      expect(lies(wurzel, datei).lastIndexOf(BOM)).toBe(0);
    },
  );

  // Verglichen mit derselben Änderung ohne das Zeichen.
  it.each([
    ['neues Feld', HINZU],
    ['Feld umbenennen', UMBENENNEN],
    ['Feld löschen', { art: 'deleteField', name: 'seiten' }],
  ])(
    '%s: derselbe Text wie ohne das Zeichen, danach gelingen Ausgabe und Anlegen',
    async (...fall) => {
      const [, schritt] = fall;
      const lauf = async (bom) => {
        const wurzel = tabelle(3);
        if (bom) for (const datei of [TEIL_2, TEIL_3]) mitBom(wurzel, datei);
        const s = await strecke(wurzel);
        expect(await s.schritt(schritt)).toMatchObject({ ok: true });
        const texte = [TEIL_2, TEIL_3].map((datei) => lies(wurzel, datei));
        await s.neuGelesen();
        expect(await csv(s)).toMatchObject({ ok: true, datensaetze: 6 });
        expect(await s.auftrag({ art: 'create', werte: { titel: 'Neu' } })).toMatchObject({
          ok: true,
        });
        expect(Object.keys(await gelesen(wurzel))).toHaveLength(7);
        return texte;
      };
      expect(await lauf(true)).toEqual((await lauf(false)).map((t) => BOM + t));
    },
  );

  it.each([TEIL_2, TEIL_3])('die Tabelle wächst um eine Datei, %s bleibt lesbar', async (datei) => {
    const wurzel = tabelle(3);
    mitBom(wurzel, datei);
    const s = await strecke(wurzel);
    for (let i = 0; i < 3; i += 1) {
      const werte = { titel: `Band ${i} ${'x'.repeat(300 * 1024)}`, seiten: '1' };
      expect(await s.auftrag({ art: 'create', werte })).toMatchObject({ ok: true });
    }
    expect(fs.existsSync(path.join(wurzel, 'Buecher•part-00004.md'))).toBe(true);
    expect(lies(wurzel, datei).lastIndexOf(BOM)).toBe(0);
    await s.neuGelesen();
    expect(await csv(s)).toMatchObject({ ok: true, datensaetze: 9 });
  });
});

// AK4: Die Ersatz-Datei, wie das Handbuch sie abdruckt. Dort steht der Name der
// Beispiel-Tabelle und die Position 2; für eine andere Datei steht an ihrer
// Stelle die Nummer aus dem Namen.
describe.each(SPRACHEN)('Ersatz-Datei nach dem Handbuch, «%s»', (sprache) => {
  const handbuch = fs.readFileSync(`src/i18n/help/database.${sprache}.md`, 'utf8');
  const zeile = /`(doc-part: v1\|)2(\|)[^`]+`/.exec(handbuch);
  const ersatz = (position) => `---\n${zeile[1]}${position}${zeile[2]}Buecher\n---\n`;

  it.each([
    ['letzte von zwei Dateien', 2, TEIL_2, 2],
    ['mittlere von drei Dateien', 3, TEIL_2, 2],
    ['letzte von drei Dateien', 3, TEIL_3, 3],
  ])('%s: das Anhalten endet, ein neuer Datensatz entsteht', async (...fall) => {
    const [, anzahl, datei, position] = fall;
    const wurzel = tabelle(anzahl);
    fs.rmSync(path.join(wurzel, datei));
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.auftrag(NEU), {
      ok: false,
      lagen: [{ code: 'auftragTeilFehlt', datei }],
    });
    lege(wurzel, datei, ersatz(position));
    expect(await s.auftrag(NEU)).toMatchObject({
      ok: true,
      ergebnisse: [{ id: kennung(anzahl * 2 + 1) }],
    });
    const titel = await gelesen(wurzel);
    expect(Object.keys(titel)).toHaveLength(anzahl * 2 - 1);
    expect(titel[kennung(anzahl * 2 + 1)]).toBe('Neu');
    expect(lies(wurzel, letzte(anzahl))).toContain(`|- id="${kennung(anzahl * 2 + 1)}"`);
    // Auch ein neues Feld gelingt danach und steht beim neuen Datensatz.
    expect(await s.schritt(HINZU)).toMatchObject({ ok: true });
    expect(Object.keys(await gelesen(wurzel))).toHaveLength(anzahl * 2 - 1);
  });
});

describe('Leere letzte Datei auf den Wegen neben dem Auftrag', () => {
  it('Prüf-Lauf der Maske und Eröffnen einer Neuanlage weisen nichts ab', async () => {
    const wurzel = tabelle(3);
    const s = await strecke(wurzel);
    await loesche(s, [5, 6]);
    const auftrag = { anweisungen: [{ tabelle: 'Buecher.md', ...NEU }] };
    expect(await s.schreib.pruefeAuftrag(wurzel, auftrag)).toMatchObject({ ok: true });
    expect(await s.schreib.eroeffneNeuanlage(wurzel, 'Buecher.md')).toMatchObject({ ok: true });
  });

  it('ohne Verzeichnis der Dateien gilt dasselbe', async () => {
    const wurzel = tabelle(3);
    fs.rmSync(path.join(wurzel, 'Buecher.mdd'));
    const s = await strecke(wurzel);
    await loesche(s, [5, 6]);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
    expect(Object.keys(await gelesen(wurzel)).sort()).toEqual([1, 2, 3, 4, 7].map(kennung));
    expect(fs.existsSync(path.join(wurzel, 'Buecher.mdd'))).toBe(false);
  });

  it('ein neues Feld nach dem Leeren der letzten Datei, danach ein Datensatz', async () => {
    const wurzel = tabelle(3);
    const s = await strecke(wurzel);
    await loesche(s, [5, 6]);
    expect(await s.schritt(HINZU)).toMatchObject({ ok: true });
    const werte = { titel: 'Neu', isbn: '978', seiten: '1' };
    expect(await s.auftrag({ art: 'create', werte })).toMatchObject({ ok: true });
    expect(lies(wurzel, TEIL_3)).toContain(
      ['|- id="r-00007"', '| Neu', '| 978', '| 1', ZAUN].join('\n'),
    );
    expect(Object.keys(await gelesen(wurzel)).sort()).toEqual([1, 2, 3, 4, 7].map(kennung));
  });
});

describe('Zurückschreiben in ein Folge-Segment ohne Datensatz', () => {
  const kopf = ['---', 'doc-part: v1|3|Buecher', 'db-fields: [titel, seiten]', '---'];
  const anlegen = [{ art: 'create', id: 'r-00007', zellen: ['Neu', '1'] }];
  const satz = ['|- id="r-00007"', '| Neu', '| 1'];

  it.each([
    ['ohne Rumpf', [...kopf, ''], [...kopf, ...satz, '']],
    ['ohne abschließenden Zeilenumbruch', kopf, [...kopf, ...satz]],
    ['mit Block-Ende', [...kopf, ZAUN, ''], [...kopf, ...satz, ZAUN, '']],
    ['mit Leerzeile vor dem Block-Ende', [...kopf, '', ZAUN, ''], [...kopf, ...satz, '', ZAUN, '']],
    ['mit längerem Block-Ende', [...kopf, '`````', ''], [...kopf, ...satz, '`````', '']],
  ])('%s, mit beiden Zeilenenden', (_titel, vorher, nachher) => {
    // Ohne abschließenden Zeilenumbruch bleibt die Schluss-Zeile des Dateikopfs
    // einer Datei mit Windows-Zeilenenden, wie sie ist; der Fall steht unten.
    const offen = vorher[vorher.length - 1] !== '';
    for (const trenner of offen ? ['\n'] : ['\n', '\r\n']) {
      const ergebnis = schreibeDatensaetze(vorher.join(trenner), FELDER, anlegen);
      expect(ergebnis).toMatchObject({ ok: true });
      expect(ergebnis.text).toBe(nachher.join(trenner));
      expect(ergebnis.ergebnisse).toEqual([{ art: 'create', id: 'r-00007', zeile: kopf.length }]);
    }
  });

  it('Windows-Zeilenenden ohne abschließenden Zeilenumbruch: Dateikopf bleibt, Werte ohne Wagenrücklauf', () => {
    const vorher = kopf.join('\r\n');
    const ergebnis = schreibeDatensaetze(vorher, FELDER, anlegen);
    expect(ergebnis).toMatchObject({ ok: true });
    expect(ergebnis.text.startsWith(`${vorher}\n|- id="r-00007"\r\n`)).toBe(true);
    const rumpf = datensatzRumpf(ergebnis.text);
    expect(rumpf).toMatchObject({ rolle: 'folge', vonZeile: kopf.length });
    const zeilen = rumpf.rumpf.split('\n').map((z) => z.replace(/\r$/, ''));
    const { records, hints } = parseRecordBlock(zeilen.join('\n'), FELDER);
    expect(hints).toEqual([]);
    expect(records.map((r) => [r.id, ...r.cells.map((c) => c.text)])).toEqual([
      ['r-00007', 'Neu', '1'],
    ]);
  });

  it('das Block-Ende aus Tilden gilt wie beim Lesen', () => {
    const ergebnis = schreibeDatensaetze([...kopf, '~~~', ''].join('\n'), FELDER, anlegen);
    expect(ergebnis.text).toBe([...kopf, ...satz, '~~~', ''].join('\n'));
  });

  it('Ändern und Löschen haben darin kein Ziel', () => {
    const text = [...kopf, ZAUN, ''].join('\n');
    for (const art of ['update', 'delete'])
      expect(schreibeDatensaetze(text, FELDER, [{ art, id: 'r-00001', zellen: [] }])).toMatchObject(
        { ok: false, code: 'nichtGefunden' },
      );
  });

  // Im Zweifel anhalten: Was kein leeres Folge-Segment ist, bleibt abgewiesen.
  it.each([
    ['Text im Rumpf', [...kopf, 'Notiz', '']],
    ['Text vor dem Block-Ende', [...kopf, 'Notiz', ZAUN, '']],
    ['Überschrift im Rumpf', [...kopf, '', '# Kapitel', '']],
    ['zwei Zaun-Zeilen', [...kopf, ZAUN, ZAUN, '']],
    ['Text hinter dem Block-Ende', [...kopf, ZAUN, 'Notiz', '']],
    ['Werte-Zeile ohne Marker', [...kopf, '| Neu', '| 1', ZAUN, '']],
    ['öffnender Zaun mit Sprache', [...kopf, '```js', '']],
    ['ohne Zuordnungs-Zeile', ['---', 'db-fields: [titel, seiten]', '---', '']],
    ['Zuordnungs-Zeile der ersten Datei', ['---', 'doc-part: v1|1|Buecher', '---', '']],
    ['unlesbare Zuordnungs-Zeile', ['---', 'doc-part: irgendwas', '---', '']],
    ['ohne Dateikopf', ['']],
    ['Dateikopf nicht geschlossen', ['---', 'doc-part: v1|3|Buecher', '']],
  ])('%s: abgewiesen', (_titel, zeilen) => {
    for (const trenner of ['\n', '\r\n']) {
      const text = zeilen.join(trenner);
      expect(leererFolgeRumpf(text)).toBe(null);
      expect(schreibeDatensaetze(text, FELDER, anlegen)).toMatchObject({
        ok: false,
        code: 'keineTabelle',
      });
    }
  });
});
