// 4T-003499 (Epic 3E-000161): Der Hinweis bei einem fehlenden Teil rät nicht
// zum Löschen der Begleitdatei, denn darin stehen auch Historie, Notiz und
// Block-Eigenschaften. Er nennt das Handbuch-Kapitel mit dessen Namen, und der
// dort beschriebene Ausweg wird hier wörtlich nachgestellt: Dateiname und
// Inhalt der Ersatz-Datei stammen aus dem Handbuch-Text, nicht aus dem Prüffall.
import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readAssembledDocument, mddPathFor } from '../../src/main/documents/document-parts-io.js';
import { emptyContainer, serializeContainer } from '../../src/main/documents/mdd-store.js';
import { writePartLine, PART_SEP, PART_INFIX } from '../../src/shared/document-parts.js';

const HIER = path.resolve(import.meta.dirname, '../..');
const lies = (p) => fs.readFileSync(path.join(HIER, p), 'utf8');

// Je Sprache der Name des Kapitels und das Wort für die Begleitdatei.
const SPRACHEN = {
  de: { kapitel: 'Wenn ein Teil fehlt', begleitdatei: 'Begleitdatei' },
  en: { kapitel: 'When a part is missing', begleitdatei: 'companion file' },
  es: { kapitel: 'Cuando falta una parte', begleitdatei: 'archivo complementario' },
  fr: { kapitel: "Lorsqu'une partie manque", begleitdatei: 'fichier compagnon' },
  it: { kapitel: 'Quando manca una parte', begleitdatei: 'file di accompagnamento' },
};
// Größte Länge, die die Statusleiste im kleinsten Fenster ganz zeigt; die Rechnung
// dazu steht in renderer/statusbar-meldung-lesbar.test.js. Die eingesetzte
// Teil-Liste zählt wie dort mit 20 Zeichen.
const ANZEIGE_ZEICHEN = 237;
const LOESCHEN = /lösch|\bdelete|\belimin|\bsupprime/i;

const wurzeln = [];
afterAll(() => {
  for (const w of wurzeln) fs.rmSync(w, { recursive: true, force: true });
});

function kapitelText(sprache) {
  const text = lies(`src/i18n/help/document-parts.${sprache}.md`);
  const anfang = text.indexOf(`## ${SPRACHEN[sprache].kapitel}\n`);
  expect(anfang, 'Kapitel im Handbuch').toBeGreaterThan(-1);
  return text.slice(anfang, text.indexOf('\n## ', anfang + 3));
}

// Dateiname und Inhalt der Ersatz-Datei, wie das Handbuch sie nennt.
function ersatzAusHandbuch(sprache) {
  const kapitel = kapitelText(sprache);
  const name = kapitel.match(/`([^`]+)•part-00002\.md`/);
  const inhalt = kapitel.match(/```yaml\n([\s\S]*?)```/);
  expect(name, 'Dateiname im Kapitel').not.toBeNull();
  expect(inhalt, 'Inhalt im Kapitel').not.toBeNull();
  return { grund: name[1], inhalt: inhalt[1] };
}

// Die Nummer eines anderen Teils, wie das Handbuch sie am zwölften Teil zeigt:
// erst die Form im Dateinamen, danach die Form in der Zuordnungs-Zeile.
function nummerAusHandbuch(sprache) {
  const satz = kapitelText(sprache).match(/`part-(\d+)`[^`]*`(\d+)`/);
  expect(satz, 'Nummer im Kapitel').not.toBeNull();
  return { imNamen: satz[1], inDerZeile: satz[2] };
}

const teilName = (grund, n) => `${grund}${PART_SEP}${PART_INFIX}${String(n).padStart(5, '0')}.md`;

// Legt ein Dokument aus `anzahl` Teilen samt Begleitdatei an und öffnet es einmal,
// damit das Verzeichnis der Teile entsteht.
async function legeDokumentAn(grund, anzahl) {
  const w = fs.mkdtempSync(path.join(os.tmpdir(), 'teil-fehlt-'));
  wurzeln.push(w);
  const kopf = path.join(w, `${grund}.md`);
  const teil = (n) => (n === 1 ? kopf : path.join(w, teilName(grund, n)));
  for (let n = 1; n <= anzahl; n++) {
    const rumpf = `# Kapitel ${n}\n\nText ${n}.\n`;
    fs.writeFileSync(teil(n), writePartLine(rumpf, { index: n, base: grund }).text, 'utf8');
  }
  fs.writeFileSync(mddPathFor(kopf), serializeContainer(emptyContainer()), 'utf8');
  const oeffne = () => readAssembledDocument(kopf, fs.readFileSync(kopf, 'utf8'));
  expect((await oeffne()).fehlend).toEqual([]);
  return { w, kopf, teil, oeffne };
}

describe('Hinweis bei fehlendem Teil', () => {
  for (const [sprache, { kapitel, begleitdatei }] of Object.entries(SPRACHEN)) {
    it(`${sprache}: rät nicht zum Löschen und nennt das Kapitel`, () => {
      const texte = JSON.parse(lies(`src/i18n/fragments/${sprache}/statusbar.json`));
      const hinweis = texte['statusbar.partsMissing'];
      expect(hinweis).toContain('{teile}');
      expect(hinweis).not.toMatch(LOESCHEN);
      expect(hinweis.toLowerCase()).not.toContain(begleitdatei.toLowerCase());
      expect(hinweis).toContain(kapitel);
      kapitelText(sprache);
    });

    it(`${sprache}: der Hinweis ist in der Statusleiste ganz lesbar`, () => {
      const texte = JSON.parse(lies(`src/i18n/fragments/${sprache}/statusbar.json`));
      const gezeigt = texte['statusbar.partsMissing'].replace('{teile}', 'x'.repeat(20));
      expect(gezeigt.length).toBeLessThanOrEqual(ANZEIGE_ZEICHEN);
    });

    it(`${sprache}: der Ausweg des Handbuchs hilft, zwölfter Teil`, async () => {
      const { grund, inhalt } = ersatzAusHandbuch(sprache);
      const { imNamen, inDerZeile } = nummerAusHandbuch(sprache);
      const { w, teil, oeffne } = await legeDokumentAn(grund, 13);
      fs.rmSync(teil(12));
      expect((await oeffne()).fehlend).toEqual([12]);

      const ersatz = path.join(w, `${grund}${PART_SEP}${PART_INFIX}${imNamen}.md`);
      fs.writeFileSync(ersatz, inhalt.replace('v1|2|', `v1|${inDerZeile}|`), 'utf8');
      const danach = await oeffne();
      expect(danach.ok).toBe(true);
      expect(danach.fehlend).toEqual([]);
      expect(danach.text).toContain('Text 13.');
      expect(danach.text).not.toContain('Text 12.');
    });

    it(`${sprache}: das Kapitel rät nicht zum Löschen der Begleitdatei`, () => {
      const saetze = kapitelText(sprache).split(/(?<=[.:])\s/);
      const treffer = saetze.filter(
        (s) => LOESCHEN.test(s) && (s.includes('.mdd') || s.includes(begleitdatei)),
      );
      expect(treffer).toEqual([]);
    });

    for (const [art, fehlt] of [
      ['mittlerer', 2],
      ['letzter', 3],
    ]) {
      it(`${sprache}: der Ausweg des Handbuchs hilft, ${art} Teil`, async () => {
        const { grund, inhalt } = ersatzAusHandbuch(sprache);
        const { kopf, teil, oeffne } = await legeDokumentAn(grund, 3);
        fs.rmSync(teil(fehlt));
        expect((await oeffne()).fehlend).toEqual([fehlt]);

        fs.writeFileSync(teil(fehlt), inhalt.replace('v1|2|', `v1|${fehlt}|`), 'utf8');
        const danach = await oeffne();
        expect(danach.ok).toBe(true);
        expect(danach.fehlend).toEqual([]);
        for (const n of [1, 2, 3])
          expect(danach.text.includes(`Text ${n}.`), `Text ${n}`).toBe(n !== fehlt);
        expect(fs.existsSync(mddPathFor(kopf))).toBe(true);
      });
    }
  }
});
