// 4T-002771 (Epic 3E-000269, Entwurf E1 bis E6): das Einlesen eines Pakets in
// einen Bereich, an echten Paket-Dateien, einer echten Schreib-Schnittstelle
// mit echter Sperr-Verwaltung, Klammer und Papierkorb in temporären Ordnern.
//
// **Gemessen wird an den Dateien des Bereichs**: was nach dem Einlesen dasteht,
// was nach einem Rückweg fort ist, und was eine Abweisung unberührt lässt.
//
// Der Index ist eine Naht mit derselben Sicht, die der Index bilden würde
// (`sichtVon` aus dem Bereichs-Helfer), und einem Nachtragen, das sie wie
// `trageDateienNach` sofort fortschreibt; die Prüfung kann ihn auf «nicht
// bereit» stellen. Der Papierkorb ist ein Ordner außerhalb des Bereichs.
//
// Der Aufbau steht in `paket-einlesen-aufbau.js`, den auch die Prüfdatei des
// Kanals nutzt.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';

import { erzeugeEinlesen } from '../../src/main/database/paket-einlesen.js';
import { erzeugeMarken, PHASEN } from '../../src/main/database/paket-einlesen-marke.js';
import {
  EINLESE_CODES as C,
  HINWEIS_CODES as H,
} from '../../src/main/database/paket-einlesen-plan.js';
import { BESCHREIBUNG_NAME } from '../../src/shared/paket/paket-beschreibung.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { erstelleZip } from '../../src/shared/archive/zip-writer.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { zieheVorgang } from '../../src/main/database/vorgangs-kennung.js';

import {
  raeumeEinlesenAuf,
  ZEITPUNKT,
  HERKUNFT,
  KONFIG,
  KENNUNG,
  ANDERE,
  enc,
  sha,
  tempOrdner,
  steckbrief,
  BELEGE,
  paketDateien,
  ANGABEN,
  paket,
  paketOhneDaten,
  fremdesPaket,
  aufbau,
  liesEin,
  datei,
  text,
  da,
  bestand,
  kennungen,
  lege,
  BILD,
  LIBRARY_KOPF,
} from './paket-einlesen-aufbau.js';
import { datensatz } from './paket-bereich-helfer.js';
import { setzeUhrVersatzAus } from '../uhr-versatz.js';

// Der Fall «der Handgriff beansprucht die Marke» rechnet das Alter der Marken-Datei (Datei-Zeit)
// gegen die Sperr-Frist mit der Uhr; die verschobene Uhr des Gates test:uhr
// erreicht Datei-Zeiten nicht (test/README.md, Regel 33, «Zwei Uhren in einem Fall»).
setzeUhrVersatzAus('vergleicht die Uhr mit Datei-Zeiten (Alter der Marke gegen die Sperr-Frist)');

afterEach(() => raeumeEinlesenAuf());

// --- Vorschau und Ziel (E3, AK2, AK3) ---------------------------------------------------

describe('die Vorschau eines Einlesens (4T-002771, E3)', () => {
  it('leerer Bereich: nennt die Dateien des ersten Schritts, die Datensätze je Tabelle und die Vorgabe-Rolle; geschrieben ist nichts', async () => {
    const a = await aufbau();
    const paketPfad = await paket();
    const vorher = bestand(a.wurzel);
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan.ok).toBe(true);
    const { vorschau } = plan;
    expect(vorschau.dateien.map((x) => x.pfad).sort()).toEqual(
      // 4T-002772 (E5, E6): dazu die Merk-Datei und je Datensatz-Ort ohne
      // mitgebrachte Belege eine Beleg-Datei mit den Anker-Belegen.
      Object.keys(paketDateien())
        .filter((p) => p !== 'Library•part-00002.md')
        .concat(['Area_Package.mdda', 'Loans.mddl', 'Personen/Ada.mddl', 'Personen/Alan.mddl'])
        .sort(),
    );
    expect(Object.fromEntries(vorschau.dateien.map((x) => [x.pfad, x.art]))).toMatchObject({
      'Library Database.md': 'steckbrief',
      'Library.md': 'tabelle',
      'Personen/Ada.md': 'karteikarte',
      'Library Form.md': 'maske',
      'Notizen/Idee.md': 'dokument',
      'Bilder/cover.png': 'bild',
      'Library.mddl': 'beleg',
      'Loans.mddl': 'beleg',
      'Area_Package.mdda': 'merkdatei',
    });
    expect(vorschau.tabellen).toEqual([
      { pfad: 'Library.md', form: 'tabelle', datensaetze: 3 },
      { pfad: 'Loans.md', form: 'tabelle', datensaetze: 1 },
      { pfad: 'Personen/Personen.md', form: 'kartei', datensaetze: 2 },
    ]);
    expect(vorschau.vorgabeRolle).toBe('assistant');
    expect(vorschau.rollen).toEqual(['librarian', 'assistant']);
    expect(vorschau.belege).toBe('full');
    expect(vorschau.paket).toMatchObject({ name: 'Library', kennung: KENNUNG, stand: 3 });
    expect(typeof vorschau.signatur).toBe('string');
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('ein Bereich mit eigenen Notizen anderen Namens wird eingelesen', async () => {
    const a = await aufbau({ vorher: (w) => lege(w, 'Eigenes/Tagebuch.md', '# Tagebuch\n') });
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: await paket() });
    expect(plan.ok).toBe(true);
  });

  it('gleicher Name in anderem Ordner und anderer Schreibung, und eine Datei am gleichen Pfad: alle Fälle genannt (AK3)', async () => {
    const a = await aufbau({
      vorher: (w) => {
        lege(w, 'Archiv/LIBRARY FORM.md', '# Meine Notiz\n');
        lege(w, 'Bilder/cover.png', BILD);
      },
    });
    const vorher = bestand(a.wurzel);
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: await paket() });
    expect(plan).toMatchObject({ ok: false, code: C.nameVorhanden });
    expect(plan.faelle).toEqual([
      { pfad: 'Bilder/cover.png', vorhanden: ['Bilder/cover.png'] },
      { pfad: 'Library Form.md', vorhanden: ['Archiv/LIBRARY FORM.md'] },
    ]);
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('eine andere Datenbank im Bereich weist ab, dieselbe ebenso mit eigenem Code (F5 A, F8 A)', async () => {
    const andere = await aufbau({
      vorher: (w) => lege(w, 'Alt/Steckbrief.md', steckbrief({ kennung: ANDERE })),
    });
    const paketPfad = await paket();
    expect(await andere.einlesen.plane({ wurzel: andere.wurzel, paketPfad })).toMatchObject({
      ok: false,
      code: C.andereDatenbank,
      steckbrief: 'Alt/Steckbrief.md',
    });
    const gleiche = await aufbau({ vorher: (w) => lege(w, 'Alt/Steckbrief.md', steckbrief()) });
    expect(await gleiche.einlesen.plane({ wurzel: gleiche.wurzel, paketPfad })).toMatchObject({
      ok: false,
      code: C.dieselbeDatenbank,
    });
  });

  it('ohne bereiten Index weist die Vorschau ab', async () => {
    const a = await aufbau();
    a.index.zustand.bereit = false;
    expect(await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: await paket() })).toMatchObject({
      ok: false,
      code: C.indexNichtBereit,
      status: 'indexing',
    });
  });

  it('ein Datensatz gegen die Regeln seiner Tabelle weist das ganze Paket ab, mit Tabelle und Kennung (AK5)', async () => {
    const a = await aufbau();
    const ohnePflicht = LIBRARY_KOPF.replace('| Dune', '|');
    const vorher = bestand(a.wurzel);
    const plan = await a.einlesen.plane({
      wurzel: a.wurzel,
      paketPfad: await paket({ 'Library.md': ohnePflicht }),
    });
    expect(plan).toMatchObject({ ok: false, code: C.datenRegelwidrig });
    expect(plan.befunde).toEqual([
      expect.objectContaining({
        code: 'konsistenzPflichtFehlt',
        id: 'r-00002',
        datei: 'Library.md',
      }),
    ]);
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('ein Befund an einer Maske weist nicht ab, er steht als Hinweis in der Vorschau', async () => {
    const a = await aufbau();
    const maske = ['---', 'db-form:', '  table: Library', '---', '', '{{gibtsnicht}}', ''].join(
      '\n',
    );
    const plan = await a.einlesen.plane({
      wurzel: a.wurzel,
      paketPfad: await paket({ 'Library Form.md': maske }),
    });
    expect(plan.ok).toBe(true);
    const codes = plan.vorschau.hinweise.map((h) => h.code);
    expect(codes.length).toBeGreaterThan(0);
    expect(codes.every((c) => c.startsWith('konsistenzMaske'))).toBe(true);
  });

  it('Angaben am Datensatz-Marker außer der Kennung nennt die Vorschau als Hinweis; eingelesen wird ohne sie (E3.7)', async () => {
    const a = await aufbau();
    const amMarker = (plan) => plan.vorschau.hinweise.filter((h) => h.code === H.angabenAmMarker);
    // Ohne Rest am Marker kein solcher Hinweis.
    expect(
      amMarker(await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: await paket() })),
    ).toEqual([]);
    const mitRest = LIBRARY_KOPF.replace('|- id="r-00002"', '|- id="r-00002" farbe="rot"');
    expect(mitRest).not.toBe(LIBRARY_KOPF);
    const paketPfad = await paket({ 'Library.md': mitRest });
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan.ok).toBe(true);
    expect(amMarker(plan)).toEqual([
      { code: H.angabenAmMarker, tabelle: 'Library.md', id: 'r-00002', angaben: 'farbe="rot"' },
    ]);
    // Das Einlesen gelingt, der Datensatz steht da, der Rest fehlt wie angekündigt.
    const bericht = await liesEin(a, paketPfad);
    expect(bericht).toMatchObject({ ok: true });
    const segment = 'Library•part-00002.md';
    const library = [
      text(a.wurzel, 'Library.md'),
      ...(da(a.wurzel, segment) ? [text(a.wurzel, segment)] : []),
    ].join('\n');
    expect(library).toContain('| Dune');
    expect(library).not.toContain('farbe=');
    expect(kennungen(a.wurzel, 'Library.md')).toContain('r-00002');
  });
});

// --- Regeln des Anlegens (E4, S9, AK6) --------------------------------------------------

describe('die Regeln des Anlegens (4T-002771, E4)', () => {
  const NOTIZ = '# Notiz\n';

  it.each([
    ['ein Pfad mit führendem Punkt', '.versteckt/Notiz.md'],
    ['eine Betriebs-Datei', 'Area_Database.mdda'],
    ['eine Endung außerhalb der Positiv-Liste', 'Notizen/Plan.txt'],
    ['ein Pfad aus dem Bereich hinaus', '../draussen.md'],
  ])('%s weist das Paket ab', async (_titel, pfad) => {
    const a = await aufbau();
    const paketPfad = fremdesPaket([
      ['Library Database.md', steckbrief()],
      [pfad, NOTIZ],
    ]);
    expect(await a.einlesen.plane({ wurzel: a.wurzel, paketPfad })).toMatchObject({
      ok: false,
      code: C.paketUngueltig,
    });
  });

  it('eine Datei, die die Beschreibung nicht nennt, wird nicht angelegt', async () => {
    const a = await aufbau();
    const genannt = enc(steckbrief());
    const beschreibung = JSON.stringify({
      format: 'em4me-database-package',
      formatVersion: 1,
      ...ANGABEN,
      files: [{ path: 'Library Database.md', sha256: sha(genannt), size: genannt.length }],
    });
    const paketPfad = path.join(tempOrdner('em4me-paket-fremd-'), 'Mehr.em4db');
    fs.writeFileSync(
      paketPfad,
      erstelleZip(
        [
          { name: BESCHREIBUNG_NAME, daten: enc(beschreibung) },
          { name: 'Library Database.md', daten: genannt },
          { name: 'Untergeschoben.md', daten: enc(NOTIZ) },
        ],
        { deflate: deflateRawSync, zeitpunkt: new Date('2026-11-21T15:00:00Z') },
      ),
    );
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan.ok).toBe(true);
    expect(plan.vorschau.dateien.map((x) => x.pfad)).toEqual([
      'Library Database.md',
      'Area_Package.mdda',
    ]);
    expect(plan.plan.dateien.map((x) => x.pfad)).toEqual([
      'Library Database.md',
      'Area_Package.mdda',
    ]);
  });

  it('Beleg-Dateien ohne Angabe der Änderungsbelege in der Beschreibung weisen ab', async () => {
    const a = await aufbau();
    const paketPfad = fremdesPaket(
      [
        ['Library Database.md', steckbrief()],
        ['Library.mddl', BELEGE],
      ],
      { changeRecords: 'none' },
    );
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan).toMatchObject({ ok: false, code: C.belegeOhneAngabe, pfad: 'Library.mddl' });
  });

  it('ohne Steckbrief oder mit zweien weist das Paket ab', async () => {
    const a = await aufbau();
    const ohne = fremdesPaket([['Notizen/Idee.md', NOTIZ]]);
    expect(await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: ohne })).toMatchObject({
      code: C.steckbriefFehlt,
      anzahl: 0,
    });
    const zwei = fremdesPaket([
      ['Library Database.md', steckbrief()],
      ['Zweiter.md', steckbrief()],
    ]);
    expect(await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: zwei })).toMatchObject({
      code: C.steckbriefFehlt,
      anzahl: 2,
    });
  });

  it('ein vorhandener Ordner, der aus dem Bereich hinaus verweist, weist ab', async () => {
    const draussen = tempOrdner('em4me-draussen-');
    const a = await aufbau({
      vorher: (w) => fs.symlinkSync(draussen, path.join(w, 'Notizen'), 'junction'),
    });
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: await paket() });
    expect(plan).toMatchObject({ ok: false, code: C.pfadUnzulaessig, pfad: 'Notizen' });
    expect(fs.readdirSync(draussen)).toEqual([]);
  });
});

// --- Anwenden (E1, AK4, AK8, AK13) ------------------------------------------------------

describe('das Anwenden eines Einlesens (4T-002771, E1)', () => {
  it('legt alles an, die Datensätze beider Ablage-Formen mit ihren Kennungen, und zuletzt die Rollen (AK4, AK13)', async () => {
    const a = await aufbau({ vorher: (w) => lege(w, 'Eigenes/Tagebuch.md', '# Tagebuch\n') });
    const bericht = await liesEin(a, await paket());
    expect(bericht).toMatchObject({ ok: true, rollenGesetzt: true });
    // Struktur: Steckbrief mit den Rollen des Pakets, Masken, Dokumente, Bilder byte-gleich.
    expect(text(a.wurzel, 'Library Database.md')).toBe(steckbrief());
    expect(text(a.wurzel, 'Library Form.md')).toBe(paketDateien()['Library Form.md']);
    expect(text(a.wurzel, 'Notizen/Idee.md')).toBe('# Idee\n\nMitgegeben.\n');
    expect(Buffer.compare(fs.readFileSync(datei(a.wurzel, 'Bilder/cover.png')), BILD)).toBe(0);
    // Tabellen-Form, auch der Datensatz aus dem Folge-Segment, und der Verweis darauf.
    const library = [
      ...kennungen(a.wurzel, 'Library.md'),
      ...(da(a.wurzel, 'Library•part-00002.md')
        ? kennungen(a.wurzel, 'Library•part-00002.md')
        : []),
    ];
    expect(library.sort()).toEqual(['r-00001', 'r-00002', 'r-00003']);
    expect(text(a.wurzel, 'Library.md')).toContain('| Neuromancer');
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001']);
    // Kartei-Form: Kennung zurück im Dateikopf, Freitext erhalten.
    expect(text(a.wurzel, 'Personen/Ada.md')).toContain('db-record: r-00001');
    expect(text(a.wurzel, 'Personen/Ada.md')).toContain('# Ada');
    expect(text(a.wurzel, 'Personen/Alan.md')).toContain('db-record: r-00002');
    // Die mitgebrachten Belege stehen vorn, die des Einlesens dahinter.
    const belege = text(a.wurzel, 'Library.mddl');
    expect(belege.startsWith(BELEGE)).toBe(true);
    expect(belege.length).toBeGreaterThan(BELEGE.length);
    // Eigenes bleibt, keine Marke bleibt liegen.
    expect(text(a.wurzel, 'Eigenes/Tagebuch.md')).toBe('# Tagebuch\n');
    expect(await a.marken.alle(a.wurzel)).toEqual([]);
    // Der Bericht nennt die Tabellen und die angelegten Dateien.
    expect(bericht.tabellen.map((t) => [t.pfad, t.datensaetze])).toEqual([
      ['Library.md', 3],
      ['Loans.md', 1],
      ['Personen/Personen.md', 2],
    ]);
    expect(bericht.dateien).toEqual(expect.arrayContaining(['Library.md', 'Bilder/cover.png']));
    // Nach dem Einlesen gilt die Vorgabe-Rolle, auch für den Empfänger.
    const rechte = await a.rechteFuer(a.wurzel);
    expect(rechte).toMatchObject({ status: 'ready', rolle: 'assistant' });
  });

  it('ein Paket ohne Rollen kennt keinen dritten Schritt', async () => {
    const a = await aufbau();
    const bericht = await liesEin(
      a,
      await paket({ 'Library Database.md': steckbrief({ rollen: false }) }),
    );
    expect(bericht).toMatchObject({ ok: true, rollenGesetzt: false });
    expect(text(a.wurzel, 'Library Database.md')).toBe(steckbrief({ rollen: false }));
  });

  it('ein Paket ohne Daten ergibt leere Tabellen mit Definition und ohne Belege', async () => {
    const a = await aufbau();
    const bericht = await liesEin(a, await paketOhneDaten());
    expect(bericht.ok).toBe(true);
    expect(bericht.tabellen.map((t) => [t.pfad, t.datensaetze])).toEqual([
      ['Library.md', 0],
      ['Loans.md', 0],
      ['Personen/Personen.md', 0],
    ]);
    for (const pfad of ['Library.md', 'Loans.md', 'Personen/Personen.md']) {
      const kopf = extractFrontmatter(text(a.wurzel, pfad)).data['db-table'];
      expect(kopf.fields.length).toBeGreaterThan(0);
      expect(kopf.lastId).toBeUndefined();
      expect(kennungen(a.wurzel, pfad)).toEqual([]);
    }
    // Keine Beleg-Datei im ganzen Bereich, keine Karteikarte neben der Kopf-Datei.
    const alle = bestand(a.wurzel);
    expect(alle.filter((p) => p.endsWith('.mddl'))).toEqual([]);
    expect(alle.filter((p) => p.startsWith('Personen/'))).toEqual([
      'Personen/',
      'Personen/Personen.md',
    ]);
  });

  it('hebt einen niedrigeren Zähler über die höchste mitgebrachte Vorgangs-Kennung', async () => {
    const a = await aufbau();
    const naht = (arbeit) => arbeit();
    const vorher = await zieheVorgang(a.wurzel, { mitSperre: naht });
    expect(vorher).toMatchObject({ ok: true, vorgang: 1 });
    expect((await liesEin(a, await paket())).ok).toBe(true);
    const danach = await zieheVorgang(a.wurzel, { mitSperre: naht });
    expect(danach.vorgang).toBeGreaterThan(41);
  });

  it('ein geänderter Stand zwischen Vorschau und Anwenden weist ab, geschrieben ist nichts (AK8)', async () => {
    const a = await aufbau();
    const paketPfad = await paket();
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    fs.mkdirSync(datei(a.wurzel, 'Bilder'));
    const vorher = bestand(a.wurzel);
    const bericht = await a.einlesen.wende({
      wurzel: a.wurzel,
      paketPfad,
      signatur: plan.vorschau.signatur,
    });
    expect(bericht).toMatchObject({ ok: false, code: C.standGeaendert });
    expect(bericht.vorschau.signatur).not.toBe(plan.vorschau.signatur);
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('eine geänderte Paket-Datei zwischen Vorschau und Anwenden weist ebenso ab', async () => {
    const a = await aufbau();
    const paketPfad = await paket();
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    const anders = await paket({ 'Notizen/Idee.md': '# Idee\n\nAnders.\n' });
    fs.copyFileSync(anders, paketPfad);
    const bericht = await a.einlesen.wende({
      wurzel: a.wurzel,
      paketPfad,
      signatur: plan.vorschau.signatur,
    });
    expect(bericht).toMatchObject({ ok: false, code: C.standGeaendert });
    expect(da(a.wurzel, 'Library.md')).toBe(false);
  });
});

// --- Rückweg und Marke (E5, E6, AK7) ----------------------------------------------------

describe('Rückweg und Marke eines Einlesens (4T-002771, E5, E6)', () => {
  const abweisend = () => () => ({
    fuehreAuftragAus: async () => ({ ok: false, code: 'abgewiesen', lagen: [{ grund: 'test' }] }),
  });

  it('weist der zweite Schritt ab, ist alles Angelegte fort und Eigenes unverändert (AK7)', async () => {
    const a = await aufbau({
      vorher: (w) => lege(w, 'Eigenes/Tagebuch.md', '# Tagebuch\n'),
      schnittstelle: abweisend(),
    });
    const vorher = bestand(a.wurzel);
    const bericht = await liesEin(a, await paket());
    expect(bericht).toMatchObject({ ok: false, code: C.datenAbgewiesen, grund: 'abgewiesen' });
    expect(bericht.rueckweg).toMatchObject({ ok: true });
    const eigen = (p) => !p.startsWith('.') && p !== 'Area_Database.mdda';
    expect(bestand(a.wurzel).filter(eigen)).toEqual(vorher.filter(eigen));
    expect(text(a.wurzel, 'Eigenes/Tagebuch.md')).toBe('# Tagebuch\n');
    expect(await a.marken.alle(a.wurzel)).toEqual([]);
    expect(fs.readdirSync(a.korb).length).toBeGreaterThan(0);
  });

  it('wirft der zweite Schritt, folgt derselbe Rückweg', async () => {
    const a = await aufbau({
      schnittstelle: () => ({
        fuehreAuftragAus: async () => {
          throw new Error('Bruch');
        },
      }),
    });
    const bericht = await liesEin(a, await paket());
    expect(bericht).toMatchObject({ ok: false, code: C.datenAbgewiesen, grund: 'unerwartet' });
    expect(da(a.wurzel, 'Library.md')).toBe(false);
  });

  it('ist der Index nach dem ersten Schritt nicht bereit, folgt der Rückweg', async () => {
    const a = await aufbau();
    const paketPfad = await paket();
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    const echt = a.index.trageNach;
    let erster = true;
    a.index.trageNach = () => false;
    const einlesen = erzeugeEinlesen({
      absichtsProtokoll: erzeugeAbsichtsProtokoll({
        sperrVerwaltung: erzeugeSperrVerwaltung(KONFIG),
        ...KONFIG,
        papierkorb: async (p) => {
          fs.rmSync(p);
          return { ok: true };
        },
      }),
      schreibSchnittstelle: { fuehreAuftragAus: async () => ({ ok: true }) },
      sperrVerwaltung: erzeugeSperrVerwaltung(KONFIG),
      marken: a.marken,
      tabellenSicht: a.index.tabellenSicht,
      trageNach: (w, p) => {
        if (erster) {
          erster = false;
          return false;
        }
        return echt(w, p);
      },
      warteAbstaende: [],
    });
    const bericht = await einlesen.wende({
      wurzel: a.wurzel,
      paketPfad,
      signatur: plan.vorschau.signatur,
    });
    expect(bericht).toMatchObject({ ok: false, code: C.indexNichtBereit });
    expect(bericht.rueckweg).toMatchObject({ ok: true });
    expect(da(a.wurzel, 'Library.md')).toBe(false);
    expect(da(a.wurzel, 'Personen')).toBe(false);
  });

  it('eine zwischendurch geänderte Datei bleibt und wird genannt, die Marke bleibt liegen', async () => {
    const a = await aufbau({
      schnittstelle: (_echt, wurzel) => ({
        fuehreAuftragAus: async () => {
          fs.appendFileSync(datei(wurzel, 'Notizen/Idee.md'), 'Von Hand.\n');
          return { ok: false, code: 'abgewiesen', lagen: [] };
        },
      }),
    });
    const bericht = await liesEin(a, await paket());
    expect(bericht.rueckweg).toMatchObject({
      ok: false,
      code: C.rueckwegUnvollstaendig,
      verblieben: [{ pfad: 'Notizen/Idee.md', grund: 'geaendert' }],
    });
    expect(text(a.wurzel, 'Notizen/Idee.md')).toContain('Von Hand.');
    expect(da(a.wurzel, 'Library.md')).toBe(false);
    const liegt = await a.marken.alle(a.wurzel);
    expect(liegt.map((m) => m.marke.phase)).toEqual([PHASEN.struktur]);
  });

  it('die Marke trägt im zweiten Schritt Phase, Paket, Ordner, Prüfsummen und den Steckbrief des Pakets', async () => {
    let gesehen = null;
    const a = await aufbau({
      schnittstelle: (echt, wurzel) => ({
        fuehreAuftragAus: async (...args) => {
          gesehen = await erzeugeMarken({ ...KONFIG, herkunft: () => HERKUNFT }).alle(wurzel);
          return echt.fuehreAuftragAus(...args);
        },
      }),
    });
    expect((await liesEin(a, await paket())).ok).toBe(true);
    expect(gesehen).toHaveLength(1);
    const { marke } = gesehen[0];
    expect(marke).toMatchObject({
      phase: PHASEN.struktur,
      paket: { name: 'Library', kennung: KENNUNG, stand: 3 },
      ordner: ['Bilder', 'Notizen', 'Personen'],
      steckbriefPfad: 'Library Database.md',
      steckbrief: steckbrief(),
      zeitpunkt: ZEITPUNKT,
      halter: { rechner: 'SC-026', pid: process.pid },
    });
    const bild = marke.dateien.find((x) => x.pfad === 'Bilder/cover.png');
    expect(bild.sha256).toBe(sha(BILD));
    expect(marke.dateien.map((x) => x.pfad)).not.toContain('Library•part-00002.md');
  });

  it('scheitert der dritte Schritt, bleiben die Daten und die Marke in Phase rollen; der Handgriff setzt die Rollen', async () => {
    let scheitern = true;
    const a = await aufbau({
      klammer: (echt) => async (auftrag) => {
        const vorbereitet = await auftrag.vorbereiten();
        const ersetzt = vorbereitet.plan.dateien.some(
          (x) => x.tabelle === 'Library Database.md' && x.anlegen !== true,
        );
        if (ersetzt && scheitern) return { ok: false, code: 'test', lagen: [] };
        return echt.fuehreAuftragDurch({ ...auftrag, vorbereiten: async () => vorbereitet });
      },
    });
    const bericht = await liesEin(a, await paket());
    expect(bericht).toMatchObject({ ok: false, code: C.rollenNichtGesetzt });
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001']);
    expect(text(a.wurzel, 'Library Database.md')).not.toContain('defaultRole');
    const [liegt] = await a.marken.alle(a.wurzel);
    expect(liegt).toMatchObject({ laeuft: false, marke: { phase: PHASEN.rollen } });
    // Der Handgriff zur falschen Phase steht nicht.
    expect(
      await a.einlesen.nimmZurueck({ wurzel: a.wurzel, vorgang: liegt.vorgang }),
    ).toMatchObject({ ok: false, code: C.markeUnbekannt });
    scheitern = false;
    expect(await a.einlesen.setzeRollen({ wurzel: a.wurzel, vorgang: liegt.vorgang })).toEqual({
      ok: true,
    });
    expect(text(a.wurzel, 'Library Database.md')).toBe(steckbrief());
    expect(await a.marken.alle(a.wurzel)).toEqual([]);
  });

  it('der Handgriff beansprucht die Marke: ein anderer Rechner sieht sie währenddessen als laufend', async () => {
    let scheitern = true;
    let dortLaeuft = null;
    const dort = erzeugeMarken({ ...KONFIG, herkunft: () => ({ ...HERKUNFT, rechner: 'SC-099' }) });
    const a = await aufbau({
      klammer: (echt) => async (auftrag) => {
        const vorbereitet = await auftrag.vorbereiten();
        const ersetzt = vorbereitet.plan.dateien.some(
          (x) => x.tabelle === 'Library Database.md' && x.anlegen !== true,
        );
        if (ersetzt && scheitern) return { ok: false, code: 'test', lagen: [] };
        if (ersetzt) dortLaeuft = (await dort.alle(a.wurzel)).map((m) => m.laeuft);
        return echt.fuehreAuftragDurch({ ...auftrag, vorbereiten: async () => vorbereitet });
      },
    });
    expect(await liesEin(a, await paket())).toMatchObject({
      ok: false,
      code: C.rollenNichtGesetzt,
    });
    const [liegt] = await a.marken.alle(a.wurzel);
    // Die Marke ist alt, wie nach einem Einlesen vom Vortag.
    const alt = new Date(Date.now() - 5 * 60 * 60 * 1000);
    fs.utimesSync(liegt.pfad, alt, alt);
    expect((await dort.alle(a.wurzel)).map((m) => m.laeuft)).toEqual([false]);
    scheitern = false;
    expect(await a.einlesen.setzeRollen({ wurzel: a.wurzel, vorgang: liegt.vorgang })).toEqual({
      ok: true,
    });
    expect(dortLaeuft).toEqual([true]);
  });

  it('nach einem Abbruch im zweiten Schritt: Übersicht und Rückweg aus einem anderen Prozess; im eigenen läuft er noch', async () => {
    let angekommen;
    const da2 = new Promise((fertig) => {
      angekommen = fertig;
    });
    let freigeben;
    const a = await aufbau({
      schnittstelle: () => ({
        fuehreAuftragAus: () => {
          angekommen();
          return new Promise((fertig) => {
            freigeben = fertig;
          });
        },
      }),
    });
    const paketPfad = await paket();
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    const lauf = a.einlesen.wende({
      wurzel: a.wurzel,
      paketPfad,
      signatur: plan.vorschau.signatur,
    });
    await da2;
    const [hier] = await a.einlesen.markenFuerUebersicht(a.wurzel);
    expect(hier).toMatchObject({ phase: PHASEN.struktur, laeuft: true, zeitpunkt: ZEITPUNKT });
    expect(await a.einlesen.nimmZurueck({ wurzel: a.wurzel, vorgang: hier.vorgang })).toMatchObject(
      { ok: false, code: C.einlesenLaeuft },
    );
    // Ein neues Einlesen sieht die Marke.
    expect(await a.einlesen.plane({ wurzel: a.wurzel, paketPfad })).toMatchObject({
      ok: false,
      code: C.einlesenUnterbrochen,
      vorgang: hier.vorgang,
    });
    const anderer = a.anderer();
    const [dort] = await anderer.markenFuerUebersicht(a.wurzel);
    expect(dort.laeuft).toBe(false);
    expect(await anderer.nimmZurueck({ wurzel: a.wurzel, vorgang: dort.vorgang })).toMatchObject({
      ok: true,
    });
    expect(da(a.wurzel, 'Library.md')).toBe(false);
    expect(da(a.wurzel, 'Personen')).toBe(false);
    expect(await a.marken.alle(a.wurzel)).toEqual([]);
    freigeben({ ok: false, code: 'abgebrochen', lagen: [] });
    expect((await lauf).rueckweg).toMatchObject({ ok: true });
  });

  it('«Hinweis entfernen» nimmt allein die Marke, die Dateien bleiben', async () => {
    const a = await aufbau({
      schnittstelle: (_echt, wurzel) => ({
        fuehreAuftragAus: async () => {
          fs.appendFileSync(datei(wurzel, 'Library Form.md'), 'x\n');
          return { ok: false, code: 'abgewiesen', lagen: [] };
        },
      }),
    });
    await liesEin(a, await paket());
    const [liegt] = await a.marken.alle(a.wurzel);
    expect(await a.einlesen.verwirf({ wurzel: a.wurzel, vorgang: liegt.vorgang })).toEqual({
      ok: true,
    });
    expect(await a.marken.alle(a.wurzel)).toEqual([]);
    expect(da(a.wurzel, 'Library Form.md')).toBe(true);
    expect(await a.einlesen.verwirf({ wurzel: a.wurzel, vorgang: liegt.vorgang })).toMatchObject({
      ok: false,
      code: C.markeUnbekannt,
    });
  });

  // 3E-000269 (Review): Eine Marke, deren Pfade aus dem Bereich hinausführen, ist
  // unbrauchbar; weder die Rücknahme noch «Rollen setzen» rühren dann etwas
  // außerhalb des Bereichs an.
  const nachAussen = (wurzel, ziel) => {
    const relativ = path.relative(wurzel, ziel).split(path.sep).join('/');
    expect(relativ.startsWith('../')).toBe(true);
    return relativ;
  };

  it('eine Marke mit Pfaden aus dem Bereich hinaus ist unbrauchbar; die Rücknahme rührt draußen nichts an', async () => {
    const a = await aufbau({
      schnittstelle: (_echt, wurzel) => ({
        fuehreAuftragAus: async () => {
          fs.appendFileSync(datei(wurzel, 'Library Form.md'), 'x\n');
          return { ok: false, code: 'abgewiesen', lagen: [] };
        },
      }),
    });
    await liesEin(a, await paket());
    const [liegt] = await a.marken.alle(a.wurzel);
    expect(liegt.marke.phase).toBe(PHASEN.struktur);
    const aussen = tempOrdner('em4me-aussen-');
    const opfer = path.join(aussen, 'Opfer.md');
    fs.writeFileSync(opfer, '# Opfer\n');
    const leer = path.join(aussen, 'Leer');
    fs.mkdirSync(leer);
    const zuOpfer = nachAussen(a.wurzel, opfer);
    const urtext = fs.readFileSync(liegt.pfad, 'utf8');
    const faelle = {
      dateien: (m) => ({
        ...m,
        dateien: [...m.dateien, { pfad: zuOpfer, sha256: sha(enc('# Opfer\n')) }],
      }),
      ordner: (m) => ({ ...m, ordner: [...m.ordner, nachAussen(a.wurzel, leer)] }),
      steckbriefPfad: (m) => ({ ...m, steckbriefPfad: zuOpfer }),
    };
    for (const [art, aendere] of Object.entries(faelle)) {
      fs.writeFileSync(liegt.pfad, `${JSON.stringify(aendere(liegt.marke), null, 2)}\n`);
      expect(
        await a.einlesen.nimmZurueck({ wurzel: a.wurzel, vorgang: liegt.vorgang }),
        art,
      ).toMatchObject({ ok: false, code: C.markeUnbekannt });
      expect(await a.marken.alle(a.wurzel), art).toMatchObject([
        { vorgang: liegt.vorgang, unlesbar: true },
      ]);
      expect(fs.readFileSync(opfer, 'utf8'), art).toBe('# Opfer\n');
      expect(fs.existsSync(leer), art).toBe(true);
    }
    // Mit dem unveränderten Text ist die Marke wieder brauchbar.
    fs.writeFileSync(liegt.pfad, urtext);
    expect(await a.marken.alle(a.wurzel)).toMatchObject([
      { vorgang: liegt.vorgang, marke: { phase: PHASEN.struktur } },
    ]);
  });

  it('«Rollen setzen» an einer Marke mit Steckbrief-Pfad aus dem Bereich hinaus schreibt draußen nichts', async () => {
    const a = await aufbau({
      klammer: (echt) => async (auftrag) => {
        const vorbereitet = await auftrag.vorbereiten();
        const ersetzt = vorbereitet.plan.dateien.some(
          (x) => x.tabelle === 'Library Database.md' && x.anlegen !== true,
        );
        if (ersetzt) return { ok: false, code: 'test', lagen: [] };
        return echt.fuehreAuftragDurch({ ...auftrag, vorbereiten: async () => vorbereitet });
      },
    });
    expect(await liesEin(a, await paket())).toMatchObject({
      ok: false,
      code: C.rollenNichtGesetzt,
    });
    const [liegt] = await a.marken.alle(a.wurzel);
    expect(liegt.marke.phase).toBe(PHASEN.rollen);
    const aussen = tempOrdner('em4me-aussen-');
    const opfer = path.join(aussen, 'Library Database.md');
    fs.copyFileSync(datei(a.wurzel, 'Library Database.md'), opfer);
    const vorher = fs.readFileSync(opfer, 'utf8');
    const marke = { ...liegt.marke, steckbriefPfad: nachAussen(a.wurzel, opfer) };
    fs.writeFileSync(liegt.pfad, `${JSON.stringify(marke, null, 2)}\n`);
    expect(
      await a.einlesen.setzeRollen({ wurzel: a.wurzel, vorgang: liegt.vorgang }),
    ).toMatchObject({ ok: false, code: C.markeUnbekannt });
    expect(fs.readFileSync(opfer, 'utf8')).toBe(vorher);
    expect(await a.marken.alle(a.wurzel)).toMatchObject([
      { vorgang: liegt.vorgang, unlesbar: true },
    ]);
  });
});

describe('ein Zusammenstoß, den erst die Klammer bemerkt (4T-002771, E1 Schritt 4)', () => {
  it('entsteht eine Datei am Ziel nach der Neuplanung, wird nichts überschrieben; Ordner und Marke sind fort', async () => {
    const fremd = '# Fremd\n';
    let gelegt = false;
    const a = await aufbau({
      klammer: (echt) => async (auftrag) => {
        const vorbereitet = await auftrag.vorbereiten();
        if (!gelegt && vorbereitet.plan.dateien.some((x) => x.anlegen === true)) {
          gelegt = true;
          fs.writeFileSync(datei(a.wurzel, 'Notizen/Idee.md'), fremd);
        }
        return echt.fuehreAuftragDurch({ ...auftrag, vorbereiten: async () => vorbereitet });
      },
    });
    const vorher = bestand(a.wurzel);
    const bericht = await liesEin(a, await paket());
    expect(bericht).toMatchObject({ ok: false, code: C.nameVorhanden });
    expect(bericht.faelle.map((f) => f.pfad)).toEqual(['Notizen/Idee.md']);
    expect(text(a.wurzel, 'Notizen/Idee.md')).toBe(fremd);
    expect(da(a.wurzel, 'Library.md')).toBe(false);
    expect(da(a.wurzel, 'Personen')).toBe(false);
    expect(await a.marken.alle(a.wurzel)).toEqual([]);
    const eigen = (p) => !p.startsWith('.') && p !== 'Area_Database.mdda';
    expect(bestand(a.wurzel).filter(eigen)).toEqual(
      [...vorher, 'Notizen/', 'Notizen/Idee.md'].filter(eigen).sort(),
    );
  });
});

describe('Dateien, die die Vorschau nicht einzeln nennt (4T-002771, E2)', () => {
  const eigen = (p) => !p.startsWith('.') && p !== 'Area_Database.mdda';
  // Name und Inhalt jeder Datei, ohne Betriebs-Dateien und ohne den Zähler, der
  // auch bei einer Abweisung nach dem Ziehen der Vorgangs-Kennung höher steht.
  const inhalte = (wurzel) =>
    Object.fromEntries(
      bestand(wurzel)
        .filter(eigen)
        .map((n) => [n, n.endsWith('/') ? null : text(wurzel, n)]),
    );
  // Zusammen über der Schwelle der Ablage (0,7 MB): Der zweite Schritt teilt die
  // Tabelle und legt eine Folge-Datei an, die der Plan nicht kennt.
  const ANZAHL = 90;
  const titel = (i) => `Band ${i} ${'x'.repeat(10000)}`;
  const grosseLibrary = () => {
    const kopf = LIBRARY_KOPF.slice(0, LIBRARY_KOPF.indexOf('|- id='))
      .replace('doc-part: v1|1|Library\n', '')
      .replace('lastId: 3', `lastId: ${ANZAHL}`);
    const saetze = [];
    for (let i = 1; i <= ANZAHL; i++)
      saetze.push(...datensatz(`r-${String(i).padStart(5, '0')}`, titel(i), String(i)));
    return [kopf + saetze.join('\n'), '```', ''].join('\n');
  };
  const grossesPaket = () =>
    paket({ 'Library.md': grosseLibrary(), 'Library•part-00002.md': null, 'Library.mddl': null });

  it('eine große Tabelle bekommt beim Einlesen eine Folge-Datei, die in der Vorschau nicht steht', async () => {
    const a = await aufbau();
    const paketPfad = await grossesPaket();
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan.vorschau.dateien.map((x) => x.pfad)).not.toContain('Library•part-00002.md');
    const bericht = await liesEin(a, paketPfad);
    expect(bericht.ok).toBe(true);
    expect(da(a.wurzel, 'Library•part-00002.md')).toBe(true);
    expect(bericht.dateien).toContain('Library•part-00002.md');
  });

  for (const [fall, inhalt] of [
    ['eine Notiz', '# Meine Notiz\n'],
    ['ein Rest einer früheren Tabelle', '---\ndoc-part: v1|2|Library\n---\n\nRest\n```\n'],
  ])
    it(`liegt am Namen der Folge-Datei schon ${fall}, weist das Einlesen ab und lässt sie unverändert`, async () => {
      const a = await aufbau({ vorher: (w) => lege(w, 'Library•part-00002.md', inhalt) });
      const vorher = inhalte(a.wurzel);
      const bericht = await liesEin(a, await grossesPaket());
      expect(bericht).toMatchObject({ ok: false, code: C.datenAbgewiesen });
      // Die Abweisung nennt die Datei, die im Weg liegt.
      expect(bericht.lagen.map((l) => String(l.datei).split(/[\\/]/).pop())).toContain(
        'Library•part-00002.md',
      );
      expect(bericht.rueckweg).toMatchObject({ ok: true });
      expect(text(a.wurzel, 'Library•part-00002.md')).toBe(inhalt);
      expect(inhalte(a.wurzel)).toEqual(vorher);
    });

  it('eine vorhandene Zähler-Datei wird weitergezählt und nie ersetzt: Fremdes darin bleibt', async () => {
    const zaehler = { schemaVersion: 1, transactions: { lastTx: 99 }, eigenes: { bleibt: true } };
    const a = await aufbau({
      vorher: (w) => lege(w, 'Area_Database.mdda', JSON.stringify(zaehler)),
    });
    expect((await liesEin(a, await paket())).ok).toBe(true);
    const danach = JSON.parse(text(a.wurzel, 'Area_Database.mdda'));
    expect(danach.eigenes).toEqual({ bleibt: true });
    expect(danach.transactions.lastTx).toBeGreaterThan(99);
  });

  it('eine Zähler-Datei aus einer neueren Fassung bleibt unberührt, das Einlesen weist ab', async () => {
    const neuer = JSON.stringify({ schemaVersion: 99, transactions: { lastTx: 5 } });
    const a = await aufbau({ vorher: (w) => lege(w, 'Area_Database.mdda', neuer) });
    const vorher = inhalte(a.wurzel);
    const bericht = await liesEin(a, await paket());
    expect(bericht).toMatchObject({ ok: false, code: C.zaehlerFehlgeschlagen });
    expect(text(a.wurzel, 'Area_Database.mdda')).toBe(neuer);
    expect(inhalte(a.wurzel)).toEqual(vorher);
  });
});
