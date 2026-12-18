// 4T-003235: «Feld umbenennen» findet den bisherigen Namen im Dateikopf auch
// dann, wenn er ein Leerzeichen oder ein Zeichen trägt, das YAML nur in
// Anführungszeichen liest. Geprüft wird die Definition: Feld-Liste, Schlüssel und
// Anzeige-Form in jeder Schreibweise. Den Rückweg über den ganzen Auftrag samt
// Masken-Platzhalter prüft `db-schema-umbenennen.test.js`.
import { describe, it, expect } from 'vitest';

import {
  UMBENENNEN_CODES,
  benenneDefinitionUm,
} from '../../src/main/database/schema-umbenennen-plan.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';

const roh = (text) => extractFrontmatter(text).data['db-table'];
const tabelle = (...zeilen) => ['---', 'db-table:', ...zeilen, '---', '', 'Text', ''].join('\n');

describe('Feld umbenennen: Namen mit Sonderzeichen in der Definition (4T-003235)', () => {
  const NAMEN = [
    ['Erster Ort', 'Erster Ort'],
    ['Erster Ort', '"Erster Ort"'],
    ['Erster Ort', "'Erster Ort'"],
    ['Größe in cm', 'Größe in cm'],
    ['Preis: netto', '"Preis: netto"'],
    ['#Nr', "'#Nr'"],
    ["Peter's Wert", "Peter's Wert"],
    ["Peter's Wert", "'Peter''s Wert'"],
    ['Sagt "Ja"', '"Sagt \\"Ja\\""'],
    ['a, b [c]', 'a, b [c]'],
    ['a, b [c]', '"a, b [c]"'],
  ];

  for (const [name, geschrieben] of NAMEN)
    it(`findet ${geschrieben} in Feld-Liste, Schlüssel und Anzeige-Form`, () => {
      const text = tabelle(
        '  fields:',
        '    - name: title',
        `    - name: ${geschrieben} # erklärt`,
        '      type: string',
        '  key:',
        '    - title',
        `    - ${geschrieben}`,
        `  display: ${geschrieben}`,
      );
      expect(roh(text).fields[1].name).toBe(name);
      const um = benenneDefinitionUm(text, name, 'Ziel');
      expect(um.ok).toBe(true);
      expect(roh(um.text)).toEqual({
        fields: [{ name: 'title' }, { name: 'Ziel', type: 'string' }],
        key: ['title', 'Ziel'],
        display: 'Ziel',
      });
      expect(um.text).toContain('# erklärt');
    });

  it('findet ihn in einer Liste in eckigen Klammern, auch über mehrere Zeilen', () => {
    const text = tabelle(
      '  fields:',
      '    - name: Erster Ort',
      '    - name: Ort',
      '    - name: "a, b"',
      '  key: [Erster Ort, Ort, "a, b"]',
      '  display: Ort',
    );
    const eins = benenneDefinitionUm(text, 'erster ort', 'Wohnort neu');
    expect(roh(eins.text).key).toEqual(['Wohnort neu', 'Ort', 'a, b']);
    const zwei = benenneDefinitionUm(eins.text, 'a, b', 'Paar');
    expect(roh(zwei.text).key).toEqual(['Wohnort neu', 'Ort', 'Paar']);
    const mehr = text.replace(
      '[Erster Ort, Ort, "a, b"]',
      '[\n    Erster Ort,\n    Ort, "a, b"\n  ]',
    );
    expect(roh(benenneDefinitionUm(mehr, 'Erster Ort', 'Ziel').text).key).toEqual([
      'Ziel',
      'Ort',
      'a, b',
    ]);
  });

  it('lässt ein Feld stehen, dessen Name den alten nur als Wort enthält', () => {
    const text = tabelle(
      '  fields:',
      '    - name: Ort',
      '    - name: Erster Ort',
      '    - name: "Ort, alt"',
      '  key: [Ort, Erster Ort]',
      '  display: Erster Ort',
    );
    const um = benenneDefinitionUm(text, 'Ort', 'Stadt');
    expect(um.ok).toBe(true);
    expect(roh(um.text)).toEqual({
      fields: [{ name: 'Stadt' }, { name: 'Erster Ort' }, { name: 'Ort, alt' }],
      key: ['Stadt', 'Erster Ort'],
      display: 'Erster Ort',
    });
  });

  it('behält die Anführungszeichen und maskiert darin den neuen Namen', () => {
    const doppelt = tabelle('  fields:', '    - name: "Erster Ort"');
    const einfach = tabelle('  fields:', "    - name: 'Erster Ort'");
    expect(roh(benenneDefinitionUm(doppelt, 'Erster Ort', 'a "b"').text).fields[0].name).toBe(
      'a "b"',
    );
    expect(roh(benenneDefinitionUm(einfach, 'Erster Ort', "Peter's").text).fields[0].name).toBe(
      "Peter's",
    );
  });

  it('kommt von jedem erlaubten Namen zum nächsten und zurück', () => {
    let text = tabelle('  fields:', '    - name: Ort', '  key: Ort');
    const vorher = text;
    const kette = ['Wohn Ort', 'Preis: netto', '#Nr', "Peter's", 'a "b" c', 'true', '12', 'Ort'];
    let name = 'Ort';
    for (const neu of kette) {
      const um = benenneDefinitionUm(text, name, neu);
      expect([name, neu, um.ok]).toEqual([name, neu, true]);
      expect(roh(um.text)).toEqual({ fields: [{ name: neu }], key: neu });
      text = um.text;
      name = neu;
    }
    expect(roh(text)).toEqual(roh(vorher));
  });

  it('verwechselt ein Feld «null» nicht mit einem Namen, dessen Schreibung er nicht liest', () => {
    // "\x41" ist gültiges YAML (A), aber kein gültiges JSON.
    const text = tabelle('  fields:', '    - name: "null"', '    - name: "\\x41"');
    const um = benenneDefinitionUm(text, 'null', 'Ziel');
    expect(um.ok).toBe(true);
    expect(roh(um.text).fields).toEqual([{ name: 'Ziel' }, { name: 'A' }]);
  });

  it('weist eine Feld-Liste in geschweiften Klammern weiter ab, statt zu raten', () => {
    const text = tabelle('  fields:', '    - { name: Erster Ort, type: string }');
    expect(benenneDefinitionUm(text, 'Erster Ort', 'Ziel')).toEqual({
      ok: false,
      code: UMBENENNEN_CODES.nichtZeilenweise,
    });
  });
});
