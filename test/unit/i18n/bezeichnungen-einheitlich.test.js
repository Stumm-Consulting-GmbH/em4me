// 4T-003210 (Epic 3E-000494): Wächter über einheitliche Bezeichnungen derselben
// Sache innerhalb einer Sprache, in Oberfläche und Handbuch.
//
// Der Gegenstand sind drei Zusagen, die vor der Behebung verletzt waren:
//
// (a) Das Panel «Lesezeichen» heißt in der spanischen Oberfläche durchgehend
//     «Marcadores» (Einzahl «marcador»), in der französischen durchgehend
//     «Signets» (Einzahl «signet»). Vorher sagten Menü, Panel-Kopf und
//     Meldungen «Favoritos» bzw. «Favoris», Abschnitte und Handbuch dagegen
//     «Marcadores» bzw. «Signets». Geprüft werden alle Werte der Fragmente
//     beider Sprachen und alle Handbuch-Seiten beider Sprachen; ausgenommen ist
//     ein Schlagwort mit Raute (`#favoris` als Beispiel-Tag einer Abfrage).
// (b) Ein Kanban-Schalter trägt im Menü und in den Einstellungen denselben
//     Wortlaut, in jeder Sprache, in der das Deutsche ihn gleich führt.
// (c) Die Zeichenliste der Escape-Regel in `extensions-dev.*.md` nennt den
//     Rückstrich in allen fünf Sprachfassungen, wie das deutsche Original.
//
// Lese-Ort-Regel (4T-001632): Alle Lesungen des Repositoriums stehen im
// MODULKOPF; in den Prüffällen wird nur noch verglichen.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALE_CODES, zusammensetzen } from '../../../scripts/i18n-fragmente.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.resolve(HERE, '..', '..', '..');
const HELP_DIR = path.join(WURZEL, 'src', 'i18n', 'help');

// --- Bestands-Lesung, Modulkopf --------------------------------------------

const WOERTERBUECHER = Object.fromEntries(
  LOCALE_CODES.map((code) => [code, zusammensetzen(code).dict]),
);

const HILFE_DATEIEN = fs.readdirSync(HELP_DIR).filter((name) => name.endsWith('.md'));

function hilfeSeiten(code) {
  return HILFE_DATEIEN.filter((name) => name.endsWith(`.${code}.md`)).map((name) => ({
    name,
    text: fs.readFileSync(path.join(HELP_DIR, name), 'utf8'),
  }));
}

const HILFE = { es: hilfeSeiten('es'), fr: hilfeSeiten('fr') };

const EXTENSIONS_DEV = Object.fromEntries(
  LOCALE_CODES.map((code) => [
    code,
    fs.readFileSync(path.join(HELP_DIR, `extensions-dev.${code}.md`), 'utf8'),
  ]),
);

// --- Hilfen -----------------------------------------------------------------

// Wortgrenzen über Unicode-Buchstaben, damit «favoritismo» oder ein Wort mit
// Akzent davor nicht anschlägt; eine vorangestellte Raute markiert ein Tag.
const VERBOTEN = {
  es: /(?<![\p{L}#])favorit[oa]s?(?!\p{L})/iu,
  fr: /(?<![\p{L}#])favoris?(?!\p{L})/iu,
};

function treffer(eintraege, muster) {
  return eintraege.filter(([, text]) => muster.test(text)).map(([ort]) => ort);
}

// Paare aus Menü-Schlüssel und Einstellungs-Schlüssel derselben Sache.
const KANBAN_PAARE = [
  ['menu.view.kanbanTagsFooter', 'settings.kanban.tagsAmFuss'],
  ['menu.view.kanbanRelativeDates', 'settings.kanban.terminRelativ'],
];

// --- Prüffälle ----------------------------------------------------------------

describe('Einheitliche Bezeichnungen je Sprache (4T-003210)', () => {
  describe('(a) Lesezeichen heißen im Spanischen «Marcadores», im Französischen «Signets»', () => {
    for (const code of ['es', 'fr']) {
      it(`kein Oberflächen-Text in «${code}» nennt das Panel «favorit…»/«favori…»`, () => {
        const eintraege = Object.entries(WOERTERBUECHER[code]);
        expect(treffer(eintraege, VERBOTEN[code])).toEqual([]);
      });

      it(`keine Handbuch-Seite in «${code}» nennt das Panel «favorit…»/«favori…»`, () => {
        const zeilen = HILFE[code].flatMap(({ name, text }) =>
          text.split('\n').map((zeile, i) => [`${name}:${i + 1}`, zeile]),
        );
        expect(treffer(zeilen, VERBOTEN[code])).toEqual([]);
      });
    }

    it('Panel-Kopf, Menü und Funktions-Name tragen denselben Namen wie die Handbuch-Seite', () => {
      for (const code of ['es', 'fr']) {
        const dict = WOERTERBUECHER[code];
        const seite = dict['manual.page.bookmarks.title'];
        expect(dict['bookmarks.title'], code).toBe(seite);
        expect(dict['bookmarks.toggle'], code).toBe(seite);
        expect(dict['menu.view.bookmarks'], code).toBe(seite);
        expect(dict['help.featureName.bookmarks'], code).toBe(seite);
      }
    });
  });

  describe('(b) Kanban-Schalter tragen im Menü und in den Einstellungen denselben Wortlaut', () => {
    for (const code of LOCALE_CODES) {
      for (const [menue, einstellung] of KANBAN_PAARE) {
        it(`«${code}»: ${menue} gleich ${einstellung}`, () => {
          const de = WOERTERBUECHER.de;
          // Die Zusage gilt dort, wo das deutsche Original beide gleich führt.
          if (de[menue] !== de[einstellung]) return;
          const dict = WOERTERBUECHER[code];
          expect(dict[menue]).toBeTypeOf('string');
          expect(dict[menue]).toBe(dict[einstellung]);
        });
      }
    }
  });

  describe('(c) Die Zeichenliste der Escape-Regel nennt den Rückstrich', () => {
    for (const code of LOCALE_CODES) {
      it(`extensions-dev.${code}.md führt «\\» zwischen «[» und «]»`, () => {
        // Verglichen wird die eine Zeile der Liste, damit ein roter Lauf die
        // Zeile zeigt und nicht die ganze Seite.
        const zeile = EXTENSIONS_DEV[code].split('\n').find((z) => z.includes('`@`, `['));
        expect(zeile).toBeTypeOf('string');
        expect(zeile).toContain('`[`, `\\`, `]`');
      });
    }
  });
});
