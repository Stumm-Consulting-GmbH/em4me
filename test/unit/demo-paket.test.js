// 4T-002776 (Epic 3E-000269, Demo-Area-Prüfschritt): Wächter über das
// Beispiel-Paket «Library package.em4db» des mitgelieferten Demo-Bereichs.
// Ausgezogen aus test/unit/demo-area.test.js, damit jene Datei unter ihrem
// Größen-Budget bleibt; den Manifest-Eintrag der Paket-Datei hält weiter jene
// Datei, den Inhalt des Pakets diese.
import { describe, expect, it } from 'vitest';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lesePaketDatei } from '../../src/main/paket/paket-datei.js';
import {
  PAKET_ROLLEN,
  BELEG_VARIANTEN,
  sammleDatenbank,
  stellePaketZusammen,
} from '../../src/main/database/paket-zusammenstellen.js';
import { paketEndungen } from '../../src/shared/database/paket-positivliste.js';
import { schreibePaketAngaben } from '../../src/shared/database/paket-steckbrief.js';
import { steckbriefAngaben } from '../../src/main/database/paket-ausgabe-angaben.js';
import { sichtVon } from './paket-bereich-helfer.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEMO_DIR = path.resolve(HERE, '..', '..', 'src', 'demo');

// 4T-002776 (Epic 3E-000269, Demo-Area-Prüfschritt): Das Beispiel-Paket muss
// sich als Paket lesen lassen und denselben Inhalt tragen, den das Ausgeben aus
// dem heutigen Bestand der Demo-Datenbank zusammenstellen würde. Ändert sich
// eine Datei der Demo-Datenbank, wird dieser Block rot, bis das Paket neu
// erzeugt ist. Zeitpunkt, Stand und Programm-Angabe dürfen abweichen; Kennung
// und Stand im Steckbrief des Pakets werden aus der eigenen Beschreibung
// übernommen.
describe('Demo-Area: Beispiel-Paket der Bibliothek (4T-002776)', () => {
  const NEU_ERZEUGEN = 'Paket neu erzeugen mit: node scripts/demo-paket-erzeugen.js';
  const erlaubteEndungen = [...paketEndungen({ belegeReisenMit: false })];
  const text = (daten) => Buffer.from(daten).toString('utf8');

  it('Library package.em4db lässt sich als Paket lesen und entspricht der Demo-Datenbank', async () => {
    const gelesen = await lesePaketDatei(path.join(DEMO_DIR, 'Library package.em4db'), {
      erlaubteEndungen,
    });
    expect(gelesen.ok, `Paket nicht lesbar: ${JSON.stringify(gelesen)}`).toBe(true);
    const { beschreibung, pfade, ueberzaehlig, lies, pruefeAlle } = gelesen.inhalt;
    expect(pruefeAlle()).toEqual({ ok: true });
    expect(ueberzaehlig).toEqual([]);
    expect(beschreibung.changeRecords).toBe('none');

    // Was das Ausgeben heute zusammenstellen würde: alle Tabellen mit Daten,
    // keine Belege, keine weiteren Dokumente.
    const sicht = await sichtVon(DEMO_DIR);
    const db = await sammleDatenbank({ fsp, wurzel: DEMO_DIR, sicht });
    expect(db.ok, `Demo-Datenbank nicht lesbar: ${JSON.stringify(db)}`).toBe(true);
    const kopfDateien = db.tabellen.map((tabelle) => tabelle.kopf.relativ);
    const soll = await stellePaketZusammen({
      fsp,
      wurzel: DEMO_DIR,
      sicht,
      tabellenMitDaten: kopfDateien,
      weitere: [],
      aenderungsbelege: BELEG_VARIANTEN.ohne,
    });
    expect(soll.ok, `Zusammenstellen abgewiesen: ${JSON.stringify(soll)}`).toBe(true);

    const sollTexte = new Map();
    let steckbrief = null;
    for (const datei of soll.dateien) {
      let inhalt = datei.text;
      if (datei.rolle === PAKET_ROLLEN.steckbrief) {
        const mit = schreibePaketAngaben(inhalt, {
          id: beschreibung.id,
          revision: beschreibung.revision,
        });
        expect(mit.ok).toBe(true);
        inhalt = mit.text;
        steckbrief = datei.pfad;
      }
      sollTexte.set(datei.pfad, inhalt);
    }
    expect([...pfade].sort(), NEU_ERZEUGEN).toEqual([...sollTexte.keys()].sort());
    const abweichend = pfade.filter((pfad) => text(lies(pfad).daten) !== sollTexte.get(pfad));
    expect(abweichend, `Abweichende Dateien im Paket. ${NEU_ERZEUGEN}`).toEqual([]);

    // Die Angaben der Beschreibung folgen dem Steckbrief und den Tabellen.
    const { name, schemaVersion } = steckbriefAngaben(sollTexte.get(steckbrief), steckbrief);
    expect({ name: beschreibung.name, version: beschreibung.version }, NEU_ERZEUGEN).toEqual({
      name,
      version: schemaVersion,
    });
    expect([...beschreibung.data.tables].sort(), NEU_ERZEUGEN).toEqual(
      ['Authors', 'Library', 'Loans', 'Readings', 'Staff'].sort(),
    );
  });
});
