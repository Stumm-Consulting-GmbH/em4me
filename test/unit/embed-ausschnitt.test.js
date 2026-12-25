// 4T-002072 (Epic 3E-000192): Der Ausschnitt einer Einbettung `![[Datei#^id]]`
// aus dem Text des Ziel-Dokuments (extractEmbedSnippet in
// src/main/index/embed.js). Geprüft wird, dass die Einbettung ihre Kennung über
// die Heimat src/shared/block-anchors.js findet: den Namen aus der Kopf-Angabe
// `table:` einer Datentabelle, die Zeile `^name` unter ihr, und dieselbe Regel
// wie der Index — erstes Vorkommen außerhalb von Code-Blöcken und Frontmatter,
// Groß- und Kleinschreibung zählen. Den Weg des Anwenders in der Anzeige geht
// die Ablauf-Prüfdatei der Block-Kennungen. Nachbesserung nach der Durchsicht:
// der Ausschnitt ohne die Zeile `table:` (F2) und ein BOM am Textanfang (F8).
import { describe, it, expect } from 'vitest';
import { extractEmbedSnippet } from '../../src/main/index/embed.js';

const Z = '`'.repeat(3);

const TABELLE_MIT_KOPF = [
  `${Z}perspective-datatable`,
  'table: Umsatz',
  'columns: Monat:text, Betrag:number',
  '| Januar | 100 |',
  Z,
];
// Nachbesserung F2: Der Ausschnitt trägt die Zeile `table:` nicht, sonst trüge
// die eingebettete Kopie den Namen als `id`. Alles andere bleibt Byte für Byte.
const AUSSCHNITT = TABELLE_MIT_KOPF.filter((z) => z !== 'table: Umsatz');

describe('embed-ausschnitt: Name in der Kopf-Angabe einer Datentabelle', () => {
  it('bettet den ganzen Zaun ohne die Zeile table: ein', () => {
    const text = ['# Kopf', '', 'Davor.', '', ...TABELLE_MIT_KOPF, '', 'Danach.', ''].join('\n');
    expect(extractEmbedSnippet(text, '^Umsatz')).toBe(AUSSCHNITT.join('\n'));
  });

  it('bettet einen offenen Zaun bis zum Textende ein', () => {
    const offen = TABELLE_MIT_KOPF.slice(0, -1);
    const text = ['Davor.', '', ...offen].join('\n');
    expect(extractEmbedSnippet(text, '^Umsatz')).toBe(AUSSCHNITT.slice(0, -1).join('\n'));
  });

  it('findet den Namen auch hinter einer Leerzeile im Kopf und im Tilden-Zaun', () => {
    const tabelle = ['~~~perspective-datatable', '', '  TABLE:  Umsatz', '| 1 |', '~~~'];
    expect(extractEmbedSnippet(['Davor.', '', ...tabelle].join('\n'), '^Umsatz')).toBe(
      ['~~~perspective-datatable', '', '| 1 |', '~~~'].join('\n'),
    );
  });

  // Nachbesserung F8: Ein UTF-8-BOM am Textanfang störte die Suche, wenn die
  // Tabelle, das Frontmatter oder die Überschrift in Zeile 1 stand.
  it('ein BOM am Textanfang stört nicht: Tabelle, Frontmatter und Überschrift in Zeile 1', () => {
    const BOM = '\uFEFF';
    expect(extractEmbedSnippet(BOM + TABELLE_MIT_KOPF.join('\n'), '^Umsatz')).toBe(
      AUSSCHNITT.join('\n'),
    );
    const vorspann = BOM + ['---', 'notiz: ^ziel', '---', '', 'Text.'].join('\n');
    expect(extractEmbedSnippet(vorspann, '^ziel')).toBe(null);
    expect(extractEmbedSnippet(BOM + '# Kopf\n\nText.\n', 'Kopf')).toBe('# Kopf\n\nText.\n');
  });

  it('Groß- und Kleinschreibung zählen: ^umsatz findet table: Umsatz nicht', () => {
    const text = ['Davor.', '', ...TABELLE_MIT_KOPF, ''].join('\n');
    expect(extractEmbedSnippet(text, '^umsatz')).toBe(null);
  });

  it('ein Name in einem Zitat ist keine Kennung', () => {
    const text = TABELLE_MIT_KOPF.map((z) => '> ' + z).join('\n');
    expect(extractEmbedSnippet(text, '^Umsatz')).toBe(null);
  });
});

describe('embed-ausschnitt: Zeile ^name unter der Datentabelle (Bestand)', () => {
  // Charakterisierung: Die alte Form bettet den Zaun ein, die Anker-Zeile
  // selbst gehört nicht zum Ausschnitt.
  it('bettet den Zaun ohne die Anker-Zeile ein', () => {
    const tabelle = [`${Z}perspective-datatable`, 'columns: A:number', '| 1 |', Z];
    const text = ['Davor.', '', ...tabelle, '^umsatz', '', 'Danach.'].join('\n');
    expect(extractEmbedSnippet(text, '^umsatz')).toBe(tabelle.join('\n'));
  });
});

describe('embed-ausschnitt: dieselbe Regel wie der Index', () => {
  // Bis 4T-002072 fand die Einbettung das erste Vorkommen im ganzen Text,
  // auch in einem Code-Beispiel; dann bettete sie den Code-Block ein.
  it('ein Anker in einem Code-Beispiel davor zählt nicht, eingebettet wird der echte Block', () => {
    const text = [
      'So schreibt man einen Anker:',
      '',
      `${Z}markdown`,
      'Absatz ^ziel',
      Z,
      '',
      'Der echte Absatz. ^ziel',
      '',
    ].join('\n');
    expect(extractEmbedSnippet(text, '^ziel')).toBe('Der echte Absatz.');
  });

  it('ein Anker im Frontmatter zählt nicht', () => {
    const text = ['---', 'notiz: siehe ^ziel', '---', '', 'Text.'].join('\n');
    expect(extractEmbedSnippet(text, '^ziel')).toBe(null);
  });

  it('der Anker am Ende eines Absatzes wird abgestreift, die übrigen Zeilen bleiben', () => {
    const text = ['Erste Zeile', 'zweite Zeile ^absatz', '', 'Anderes.'].join('\n');
    expect(extractEmbedSnippet(text, '^absatz')).toBe('Erste Zeile\nzweite Zeile');
  });

  it('eine Anker-Zeile unter einem Code-Block bettet den Code-Block ein', () => {
    const code = [`${Z}js`, 'const a = 1;', Z];
    const text = ['Davor.', '', ...code, '^code', '', 'Danach.'].join('\n');
    expect(extractEmbedSnippet(text, '^code')).toBe(code.join('\n'));
  });
});

// 4T-001912 (Epic 3E-000360): Die Überschriften-Suche überspringt Code-Blöcke
// nach der Zaun-Regel (fence-level.js). Ein Block endet allein an einer Zeile
// desselben Zeichens, mindestens so lang wie die öffnende, ohne Sprach-Angabe;
// bis dahin endete er an jeder Zaun-Zeile desselben Zeichens, und eine
// Überschrift im Rest eines äußeren Blocks wurde gefunden beziehungsweise
// beendete den Abschnitt.
describe('embed-ausschnitt: Überschriften in verschachtelten Code-Blöcken (4T-001912)', () => {
  const T = '~';
  function lagen(innen) {
    return {
      'längerer Zaun um einen kürzeren': [`${Z}\`markdown`, Z, ...innen, Z, ...innen, `${Z}\``],
      Tilden: [T.repeat(4), T.repeat(3), ...innen, T.repeat(3), ...innen, T.repeat(4)],
      'Sprach-Angabe an der inneren Zeile': [Z, 'Beispiel:', `${Z}js`, ...innen, Z],
    };
  }

  for (const [lage, block] of Object.entries(lagen(['## Ziel', 'Beispiel-Text']))) {
    it(`${lage}: eine Überschrift im äußeren Block ist kein Anker-Ziel`, () => {
      const text = ['Davor.', '', ...block, '', '## Ziel', 'Echter Inhalt.'].join('\n');
      expect(extractEmbedSnippet(text, 'Ziel')).toBe('## Ziel\nEchter Inhalt.');
    });
  }

  for (const [lage, block] of Object.entries(lagen(['# Ende']))) {
    it(`${lage}: eine Überschrift im äußeren Block beendet den Abschnitt nicht`, () => {
      const text = ['## Ziel', 'Text.', ...block, 'Weiter.', '## Nächstes', 'Anderes.'].join('\n');
      const erwartet = ['## Ziel', 'Text.', ...block, 'Weiter.'].join('\n');
      expect(extractEmbedSnippet(text, 'Ziel')).toBe(erwartet);
    });
  }
});

// 4T-002057 (Epic 3E-000360): Charakterisierung der Anker-Erkennung beim
// Einbetten. Seit 4T-002072 liest `extractEmbedSnippet` die Heimat
// (src/shared/block-anchors.js); die Fälle halten den erreichten Stand fest,
// damit eine neue eigene Erkennung an dieser Stelle auffällt.
describe('embed-ausschnitt: Anker-Erkennung (4T-002057, Charakterisierung)', () => {
  it('ein Anker am Zeilenende bettet den Absatz ohne Anker ein', () => {
    expect(extractEmbedSnippet('Davor.\n\nDer Absatz. ^ziel\n\nDanach.', '^ziel')).toBe(
      'Der Absatz.',
    );
  });

  it('ohne Leerraum vor dem Zeichen ist es kein Anker', () => {
    expect(extractEmbedSnippet('Text^ziel\n', '^ziel')).toBe(null);
  });

  it('von zwei gleichen Kennungen zählt das erste Vorkommen', () => {
    const text = ['Erster. ^doppelt', '', 'Zweiter. ^doppelt', ''].join('\n');
    expect(extractEmbedSnippet(text, '^doppelt')).toBe('Erster.');
  });

  it('ein Anker in einem Code-Beispiel zählt nicht, ein echter danach schon', () => {
    const text = [`${Z}`, 'Beispiel ^ziel', Z, '', 'Echt. ^ziel', ''].join('\n');
    expect(extractEmbedSnippet(text, '^ziel')).toBe('Echt.');
  });

  it('eine unbekannte Kennung liefert nichts', () => {
    expect(extractEmbedSnippet('Absatz. ^da\n', '^fehlt')).toBe(null);
  });
});

// 4T-003404 (Nachtrag Fehler-Release 2): Zwei Folgen der Anzeige-Regel aus
// 4T-003195 werden zurückgenommen, die Behebungen von 4T-003195 bleiben.
// A: Wird das Ziel über eine Raute gefunden, endet der Abschnitt wie im Release
// 1.166.1 (Tag v1.166.1) an der nächsten Raute gleichen oder höheren Rangs; ein
// Absatz mit `---` oder `===` ohne Leerzeile darunter und eine eingerückte
// Raute beenden ihn nicht (Akzeptanzkriterium 5 von 4T-003195).
// B: Der Treffer der Titel-Suche gilt vor dem Anker der Ansicht, wenn seine
// Zeile eine sichtbare Überschrift ist.
describe('embed-ausschnitt: Ende und Ziel wie im Release 1.166.1 (4T-003404)', () => {
  const text = (...zeilen) => zeilen.join('\n');

  describe('A: Ende des Abschnitts', () => {
    it('A1: Absatz mit `---` direkt darunter bleibt in der Einbettung', () => {
      const t = text(
        '## Kapitel',
        '',
        'Absatz eins.',
        'Trennlinie gemeint',
        '---',
        'Danach.',
        '',
        '## Nächstes',
        '',
        'Anders.',
        '',
      );
      expect(extractEmbedSnippet(t, 'Kapitel')).toBe(
        text('## Kapitel', '', 'Absatz eins.', 'Trennlinie gemeint', '---', 'Danach.', ''),
      );
    });

    it('A2: Absatz mit `===` direkt darunter bleibt in der Einbettung, auch auf Ebene 1', () => {
      const t = text('# Kapitel', '', 'Absatz.', '===', '', 'Danach.', '', '# Nächstes', '');
      expect(extractEmbedSnippet(t, 'kapitel')).toBe(
        text('# Kapitel', '', 'Absatz.', '===', '', 'Danach.', ''),
      );
    });

    it('A3: eingerückte Raute gleichen Rangs beendet den Abschnitt nicht', () => {
      const t = text('## Kapitel', '', 'Text.', '', '  ## Eingerückt', '', 'Weiter.', '');
      expect(extractEmbedSnippet(t, 'kapitel')).toBe(t);
    });

    it('A4: auch ein über den Anker der Ansicht gefundenes Ziel endet nach der Raute', () => {
      const t = text(
        '## Name',
        '',
        'A.',
        '',
        '## Name',
        '',
        'Absatz.',
        '---',
        'B.',
        '',
        '## Ende',
        '',
      );
      expect(extractEmbedSnippet(t, 'name-1')).toBe(
        text('## Name', '', 'Absatz.', '---', 'B.', ''),
      );
    });

    it('A5: eine unterstrichene Überschrift als Ziel endet wie in der Ansicht', () => {
      const t = text('Ziel', '----', '', 'Text.', '', 'Anders', '------', '', 'Fremd.', '');
      expect(extractEmbedSnippet(t, 'ziel')).toBe(text('Ziel', '----', '', 'Text.', ''));
    });
  });

  describe('B: Ziel der Einbettung', () => {
    it('B1: «Woche», «Woche», «Woche 1»: #Woche 1 trifft «Woche 1»', () => {
      const t = text(
        '## Woche',
        '',
        'Eins.',
        '',
        '## Woche',
        '',
        'Zwei.',
        '',
        '## Woche 1',
        '',
        'Drei.',
        '',
      );
      expect(extractEmbedSnippet(t, 'Woche 1')).toBe(text('## Woche 1', '', 'Drei.', ''));
    });

    it('B2: `## Alt {#neu}` vor `## Neu`: #Neu trifft «Neu»', () => {
      const t = text('## Alt {#neu}', '', 'A.', '', '## Neu', '', 'B.', '');
      expect(extractEmbedSnippet(t, 'Neu')).toBe(text('## Neu', '', 'B.', ''));
    });

    it('B3: Titel-Treffer im privaten Kommentar ist nicht sichtbar, der Anker der Ansicht gilt', () => {
      const t = text(
        '%%',
        '## Woche 1',
        '%%',
        '',
        '## Woche',
        '',
        'Eins.',
        '',
        '## Woche',
        '',
        'Zwei.',
        '',
      );
      expect(extractEmbedSnippet(t, 'woche-1')).toBe(text('## Woche', '', 'Zwei.', ''));
    });
  });

  describe('Erhalt der Behebungen von 4T-003195', () => {
    it('#name-1 trifft die zweite gleichnamige Überschrift', () => {
      const t = text('## Name', '', 'A.', '', '## Name', '', 'B.', '');
      expect(extractEmbedSnippet(t, 'name-1')).toBe(text('## Name', '', 'B.', ''));
    });

    it('eigene Kennung {#eigen}', () => {
      const t = text('## Eigene Kennung {#eigen}', '', 'A.', '', '## Weiter', '', 'B.', '');
      expect(extractEmbedSnippet(t, 'eigen')).toBe(
        text('## Eigene Kennung {#eigen}', '', 'A.', ''),
      );
    });

    it('Auszeichnung im Titel', () => {
      const t = text(
        '## Ein _schräger_ Titel',
        '',
        'A.',
        '',
        '## Ein **fetter** Titel',
        '',
        'B.',
        '',
      );
      expect(extractEmbedSnippet(t, 'ein-schrager-titel')).toBe(
        text('## Ein _schräger_ Titel', '', 'A.', ''),
      );
      expect(extractEmbedSnippet(t, 'ein-fetter-titel')).toBe(
        text('## Ein **fetter** Titel', '', 'B.', ''),
      );
    });
  });
});
