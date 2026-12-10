// 4T-001789 (Epic 3E-000255): Das Mitziehen der Begleit-Dateien beim
// Umbenennen und Verschieben (AK5 bis AK9, AK11, AK13, AK15).
//
// Der tragende Teil ist nicht der Erfolgsfall, sondern die Trennung der beiden
// Fälle, die bis zu diesem Vorgang dasselbe Schweigen teilten: «es gibt keine
// Begleit-Datei» und «es gibt eine, sie lässt sich aber nicht bewegen». Nach
// der Entscheidung des Product Owners vom 2026-09-18 scheitert das Umbenennen
// im zweiten Fall als Ganzes, mit Meldung und Rücknahme. Ein Prüffall, der nur
// den Erfolg misst, wäre auch dann grün, wenn die Rücknahme gar nicht liefe.
//
// Gearbeitet wird an echten Temp-Verzeichnissen, weil der Gegenstand
// Datei-Bewegung ist; eine Attrappe des Dateisystems prüfte die Attrappe. Der
// Fall «vorhanden und nicht bewegbar» entsteht über einen gezielten Ersatz von
// fs.rename für genau einen Pfad — ein gehaltenes Datei-Handle verhielte sich
// je nach Plattform anders und wäre kein verlässlicher Prüffall.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  benenneUmMitWiederholung,
  WIEDERHOL_ABSTAENDE_MS,
} from '../../src/main/documents/atomic-write.js';
import {
  BEGLEIT_ARTEN,
  BEGLEIT_CODES,
  bewegeMitBegleitDateien,
  pruefeBegleitZiele,
} from '../../src/main/documents/companion-files.js';
import { createLinkUpdate } from '../../src/main/documents/link-update.js';
import { createFileWatching } from '../../src/main/documents/file-watching.js';
import {
  belegPfadFuer,
  belegeDesDatensatzes,
  schreibeBeleg,
} from '../../src/main/database/change-log.js';

// Kurzes Wiederhol-Fenster für die Prüffälle: Der Ausschöpfungs-Fall soll
// nicht drei Sekunden echte Zeit verwarten (dieselbe Begründung wie in
// atomic-write.test.js, wo der Zeitgeber-Ersatz unter Last unzuverlässig war).
const KURZ = [1, 1];

let tmpDirs = [];

function makeRoot() {
  const dir = fsSync.mkdtempSync(path.join(os.tmpdir(), 'em4me-begleit-'));
  tmpDirs.push(dir);
  return dir;
}

function schreibe(root, rel, inhalt) {
  const p = path.join(root, rel);
  fsSync.mkdirSync(path.dirname(p), { recursive: true });
  fsSync.writeFileSync(p, inhalt, 'utf8');
  return p;
}

function liegtDa(p) {
  return fsSync.existsSync(p);
}

function inhalt(p) {
  return fsSync.readFileSync(p, 'utf8');
}

// Lässt jede Bewegung für genau einen Pfad (als Quelle ODER als Ziel) mit dem
// angegebenen Code scheitern und reicht alles Übrige an das echte Dateisystem
// durch. 4T-003024: Hauptdatei und Beleg-Datei bewegen sich seither über einen
// festen Verweis (fs.link) und nur im Rückfall über fs.rename; ein gehaltener
// Pfad hält deshalb beide Wege.
function halteBewegung(soll) {
  const echtesRename = fs.rename.bind(fs);
  const echterVerweis = fs.link.bind(fs);
  vi.spyOn(fs, 'link').mockImplementation(async (von, nach) => {
    const fehler = soll(von, nach);
    if (fehler) throw fehler;
    return echterVerweis(von, nach);
  });
  return vi.spyOn(fs, 'rename').mockImplementation(async (von, nach) => {
    const fehler = soll(von, nach);
    if (fehler) throw fehler;
    return echtesRename(von, nach);
  });
}

function haltePfad(pfad, code = 'EPERM') {
  const fehler = new Error(`Pfad gehalten: ${pfad}`);
  fehler.code = code;
  return halteBewegung((von, nach) => (von === pfad || nach === pfad ? fehler : null));
}

// renameSingleFile mit den Bezügen, die es wirklich braucht. Die Beobachtung
// kommt als ECHTES moveWatchEntry herein: Die Rücknahme läuft in seinem
// Rückruf, und ein nachgebauter Rückruf prüfte genau diese Annahme nicht mit.
// 4T-002364: `extra` ergänzt oder ersetzt einzelne Bezüge (Nachzug der
// Belegungen eines Workflows).
function baueUmbenennen(extra = {}) {
  const meldungen = [];
  const { moveWatchEntry } = createFileWatching({ windows: () => new Map() });
  const lu = createLinkUpdate({
    moveWatchEntry,
    mddKeyOf: (p) => p.toLowerCase(),
    mddOpenPackets: new Map(),
    mddSuspendedPaths: new Set(),
    getStore: () => null,
    applyMenuToAllWindows: () => {},
    broadcast: (kanal, daten) => meldungen.push({ kanal, daten }),
    books: { followChapterFileMove: async () => ({ ok: true, changed: false }) },
    followAreaStartPage: async () => {},
    ...extra,
  });
  return { renameSingleFile: lu.renameSingleFile, meldungen };
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tmpDirs) {
    try {
      fsSync.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

// --- AK15: die eine Wiederhol-Schleife ----------------------------------------

describe('benenneUmMitWiederholung — die eine Schleife (AK15)', () => {
  it('wiederholt bei einem wiederholbaren Fehler und gelingt danach', async () => {
    const root = makeRoot();
    const von = schreibe(root, 'Quelle.md', 'Inhalt\n');
    const nach = path.join(root, 'Ziel.md');
    const echtesRename = fs.rename.bind(fs);
    const fehler = new Error('vom Virenscanner gehalten');
    fehler.code = 'EPERM';
    let aufrufe = 0;
    vi.spyOn(fs, 'rename').mockImplementation(async (a, b) => {
      aufrufe += 1;
      if (aufrufe === 1) throw fehler;
      return echtesRename(a, b);
    });

    const ergebnis = await benenneUmMitWiederholung(von, nach, { abstaende: KURZ });

    expect(ergebnis.versuche).toBe(2);
    expect(liegtDa(nach)).toBe(true);
    expect(liegtDa(von)).toBe(false);
  });

  it('wirft nach dem letzten Abstand den letzten Fehler samt Code', async () => {
    const root = makeRoot();
    const von = schreibe(root, 'Quelle.md', 'Inhalt\n');
    const nach = path.join(root, 'Ziel.md');
    const fehler = new Error('dauerhaft gehalten');
    fehler.code = 'EBUSY';
    const rename = vi.spyOn(fs, 'rename').mockRejectedValue(fehler);

    await expect(benenneUmMitWiederholung(von, nach, { abstaende: KURZ })).rejects.toMatchObject({
      code: 'EBUSY',
    });
    // Ein Versuch mehr als Abstände: Der letzte Abstand führt zum letzten
    // Versuch, danach wird aufgegeben.
    expect(rename).toHaveBeenCalledTimes(KURZ.length + 1);
    expect(inhalt(von)).toBe('Inhalt\n');
  });

  it('wiederholt nicht, wo Warten nichts ändert', async () => {
    const root = makeRoot();
    const von = schreibe(root, 'Quelle.md', 'Inhalt\n');
    const fehler = new Error('kein Platz');
    fehler.code = 'ENOSPC';
    const rename = vi.spyOn(fs, 'rename').mockRejectedValue(fehler);

    await expect(
      benenneUmMitWiederholung(von, path.join(root, 'Ziel.md'), { abstaende: KURZ }),
    ).rejects.toThrow();

    expect(rename).toHaveBeenCalledTimes(1);
  });

  it('nutzt ohne Angabe das gemessene Fenster des gemeinsamen Schreibwegs (AK6)', async () => {
    // Das Fenster ist der Grund der Schleife: Auf einer Netz-Freigabe
    // scheiterte das Umbenennen in bis zu 39 Prozent der Fälle mit EPERM.
    const summe = WIEDERHOL_ABSTAENDE_MS.reduce((a, b) => a + b, 0);
    expect(summe).toBeGreaterThanOrEqual(3000);

    // Und ohne Angabe gilt genau dieses Fenster: Ein einzelner EPERM wird
    // überstanden, ohne dass der Aufrufer etwas mitgibt.
    const root = makeRoot();
    const von = schreibe(root, 'Quelle.md', 'Inhalt\n');
    const nach = path.join(root, 'Ziel.md');
    const echtesRename = fs.rename.bind(fs);
    const fehler = new Error('kurz gehalten');
    fehler.code = 'EPERM';
    let aufrufe = 0;
    vi.spyOn(fs, 'rename').mockImplementation(async (a, b) => {
      aufrufe += 1;
      if (aufrufe === 1) throw fehler;
      return echtesRename(a, b);
    });

    const ergebnis = await benenneUmMitWiederholung(von, nach);

    expect(ergebnis.versuche).toBe(2);
    expect(liegtDa(nach)).toBe(true);
  });
});

// --- AK5: Mechanik über eine Liste --------------------------------------------

describe('Begleit-Datei-Arten als Liste (AK5)', () => {
  it('führt die Dokument-Begleitdatei und die Beleg-Datei mit ihrem Pflicht-Merkmal', () => {
    expect(BEGLEIT_ARTEN.map((a) => a.endung)).toEqual(['.mdd', '.mddl']);
    expect(BEGLEIT_ARTEN.find((a) => a.endung === '.mdd').pflicht).toBe(false);
    expect(BEGLEIT_ARTEN.find((a) => a.endung === '.mddl').pflicht).toBe(true);
  });

  it('benennt die drei Fehlschlag-Kennungen an einer Stelle', () => {
    expect(BEGLEIT_CODES).toEqual(['companion', 'companion-exists', 'companion-rollback']);
  });

  it('bewegt die Pflicht-Art vor der Dokument-Begleitdatei', async () => {
    // Die Reihenfolge ist kein Zufall: Scheitert die Pflicht-Art, ist bis dahin
    // so wenig bewegt wie möglich, und die Rücknahme bleibt entsprechend kurz.
    const root = makeRoot();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mdd', 'begleit\n');
    schreibe(root, 'Kunden.mddl', 'beleg\n');
    const nach = path.join(root, 'Kundschaft.md');
    const folge = [];
    halteBewegung((a) => {
      folge.push(path.extname(a));
      return null;
    });

    await bewegeMitBegleitDateien(von, nach, { abstaende: KURZ });

    expect(folge).toEqual(['.md', '.mddl', '.mdd']);
  });

  it('bewegt jede Art der Liste, ohne die Art der Hauptdatei zu kennen', async () => {
    const root = makeRoot();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mdd', 'begleit\n');
    schreibe(root, 'Kunden.mddl', 'beleg\n');
    const nach = path.join(root, 'Kundschaft.md');

    const ergebnis = await bewegeMitBegleitDateien(von, nach, { abstaende: KURZ });

    expect(ergebnis).toEqual({ ok: true });
    expect(liegtDa(path.join(root, 'Kundschaft.mdd'))).toBe(true);
    expect(liegtDa(path.join(root, 'Kundschaft.mddl'))).toBe(true);
    expect(liegtDa(path.join(root, 'Kunden.mdd'))).toBe(false);
    expect(liegtDa(path.join(root, 'Kunden.mddl'))).toBe(false);
  });
});

// --- AK7, AK9: vorhanden, nicht vorhanden, anderer Ordner ---------------------

describe('Mitziehen beim Umbenennen und Verschieben (AK7, AK9)', () => {
  it('zieht die Beleg-Datei beim Umbenennen mit', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mddl', 'beleg-eins\n');
    const nach = path.join(root, 'Kundschaft.md');

    const ergebnis = await renameSingleFile(von, nach, { abstaende: KURZ });

    expect(ergebnis.ok).toBe(true);
    expect(inhalt(path.join(root, 'Kundschaft.mddl'))).toBe('beleg-eins\n');
    expect(liegtDa(path.join(root, 'Kunden.mddl'))).toBe(false);
  });

  it('zieht die Beleg-Datei beim Verschieben in einen anderen Ordner mit', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mddl', 'beleg-eins\n');
    fsSync.mkdirSync(path.join(root, 'Archiv'));
    const nach = path.join(root, 'Archiv', 'Kunden.md');

    const ergebnis = await renameSingleFile(von, nach, { abstaende: KURZ });

    expect(ergebnis.ok).toBe(true);
    expect(inhalt(path.join(root, 'Archiv', 'Kunden.mddl'))).toBe('beleg-eins\n');
    expect(liegtDa(path.join(root, 'Kunden.mddl'))).toBe(false);
  });

  it('ist ohne Begleit-Datei kein Fehler', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const von = schreibe(root, 'Notiz.md', '# Notiz\n');
    const nach = path.join(root, 'Merkzettel.md');

    const ergebnis = await renameSingleFile(von, nach, { abstaende: KURZ });

    expect(ergebnis.ok).toBe(true);
    expect(liegtDa(nach)).toBe(true);
    expect(liegtDa(path.join(root, 'Merkzettel.mddl'))).toBe(false);
  });

  it('meldet «vorhanden und nicht bewegbar» statt still zu schweigen', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mddl', 'beleg-eins\n');
    haltePfad(path.join(root, 'Kunden.mddl'));

    const ergebnis = await renameSingleFile(von, path.join(root, 'Kundschaft.md'), {
      abstaende: KURZ,
    });

    expect(ergebnis.ok).toBe(false);
    expect(ergebnis.code).toBe('companion');
    expect(typeof ergebnis.error).toBe('string');
    expect(ergebnis.error.length).toBeGreaterThan(0);
  });
});

// --- AK8a: Rücknahme -----------------------------------------------------------

describe('Rücknahme nach einem gescheiterten Mitziehen (AK8a)', () => {
  it('setzt den gesamten bewegten Bestand auf seine alten Namen zurück', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mdd', 'begleit\n');
    schreibe(root, 'Kunden.mddl', 'beleg-eins\n');
    const nach = path.join(root, 'Kundschaft.md');
    haltePfad(path.join(root, 'Kunden.mddl'));

    const ergebnis = await renameSingleFile(von, nach, { abstaende: KURZ });

    expect(ergebnis.code).toBe('companion');
    // Der eigentliche Nachweis: Danach steht der Bestand wie vorher, mit
    // Inhalt, und am neuen Namen liegt nichts.
    expect(inhalt(von)).toBe('# Kunden\n');
    expect(inhalt(path.join(root, 'Kunden.mdd'))).toBe('begleit\n');
    expect(inhalt(path.join(root, 'Kunden.mddl'))).toBe('beleg-eins\n');
    expect(liegtDa(nach)).toBe(false);
    expect(liegtDa(path.join(root, 'Kundschaft.mdd'))).toBe(false);
  });

  it('nennt bei endgültig gescheiterter Rücknahme beide Pfade der Hauptdatei', async () => {
    const root = makeRoot();
    const { renameSingleFile, meldungen } = baueUmbenennen();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mddl', 'beleg-eins\n');
    const nach = path.join(root, 'Kundschaft.md');
    // Die Protokoll-Zeile der gescheiterten Rücknahme gehört zum geprüften
    // Verhalten; sie wird abgefangen, damit sie den Lauf nicht zurauscht.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Beides gehalten: das Mitziehen der Beleg-Datei UND die Rücknahme der
    // Hauptdatei, die auf ihren alten Pfad zurück müsste.
    const fehler = new Error('gehalten');
    fehler.code = 'EPERM';
    halteBewegung((a, b) => (a === path.join(root, 'Kunden.mddl') || b === von ? fehler : null));

    const ergebnis = await renameSingleFile(von, nach, { abstaende: KURZ });

    expect(ergebnis.ok).toBe(false);
    expect(ergebnis.code).toBe('companion-rollback');
    expect(ergebnis.from).toBe(von);
    expect(ergebnis.to).toBe(nach);
    // Der Zustand, den die Meldung beschreibt: Die Datei heißt neu, ihre
    // Belege liegen noch unter dem alten Namen.
    expect(liegtDa(nach)).toBe(true);
    expect(liegtDa(path.join(root, 'Kunden.mddl'))).toBe(true);
    // Die Anwendung folgt der Wirklichkeit: Die Datei liegt am neuen Pfad, also
    // geht der Rundruf hinaus. Bliebe er aus, hielte die Oberfläche die Datei
    // weiter unter dem alten Namen für geöffnet, und das nächste Speichern
    // legte dort eine zweite an.
    expect(meldungen).toEqual([{ kanal: 'file:renamed', daten: { oldPath: von, newPath: nach } }]);
  });

  it('meldet bei gelungener Rücknahme keine Umbenennung an die Fenster', async () => {
    const root = makeRoot();
    const { renameSingleFile, meldungen } = baueUmbenennen();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    const beleg = schreibe(root, 'Kunden.mddl', 'beleg-eins\n');
    haltePfad(beleg);

    const ergebnis = await renameSingleFile(von, path.join(root, 'Kundschaft.md'), {
      abstaende: KURZ,
    });

    expect(ergebnis.code).toBe('companion');
    expect(meldungen).toEqual([]);
  });
});

// --- AK11: die Dokument-Begleitdatei bleibt, wie sie war ----------------------

describe('Dokument-Begleitdatei unverändert (AK11)', () => {
  it('zieht sie beim Umbenennen mit', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const von = schreibe(root, 'Notiz.md', '# Notiz\n');
    schreibe(root, 'Notiz.mdd', 'begleit\n');
    const nach = path.join(root, 'Merkzettel.md');

    const ergebnis = await renameSingleFile(von, nach, { abstaende: KURZ });

    expect(ergebnis.ok).toBe(true);
    expect(inhalt(path.join(root, 'Merkzettel.mdd'))).toBe('begleit\n');
  });

  it('lässt das Umbenennen nicht scheitern, wenn sie nicht bewegbar ist', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const von = schreibe(root, 'Notiz.md', '# Notiz\n');
    schreibe(root, 'Notiz.mdd', 'begleit\n');
    const nach = path.join(root, 'Merkzettel.md');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    haltePfad(path.join(root, 'Notiz.mdd'));

    const ergebnis = await renameSingleFile(von, nach, { abstaende: KURZ });

    // Unverändertes Verhalten: Das Umbenennen gelingt, die Begleitdatei bleibt
    // liegen. Neu ist allein der Protokoll-Eintrag.
    expect(ergebnis.ok).toBe(true);
    expect(liegtDa(nach)).toBe(true);
    expect(liegtDa(path.join(root, 'Notiz.mdd'))).toBe(true);
    expect(warn).toHaveBeenCalled();
  });

  it('überschreibt ein vorhandenes Ziel wie bisher', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const von = schreibe(root, 'Notiz.md', '# Notiz\n');
    schreibe(root, 'Notiz.mdd', 'neue Begleitdatei\n');
    schreibe(root, 'Merkzettel.mdd', 'alte Begleitdatei\n');
    const nach = path.join(root, 'Merkzettel.md');

    const ergebnis = await renameSingleFile(von, nach, { abstaende: KURZ });

    expect(ergebnis.ok).toBe(true);
    expect(inhalt(path.join(root, 'Merkzettel.mdd'))).toBe('neue Begleitdatei\n');
  });
});

// --- AK13: Vorab-Prüfung -------------------------------------------------------

describe('Beleg-Datei an Quelle und Ziel (AK13)', () => {
  it('weist vor jeder Bewegung ab und lässt alle drei Dateien unberührt', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mddl', 'beleg-neu\n');
    const zielBeleg = schreibe(root, 'Kundschaft.mddl', 'beleg-alt\n');
    const nach = path.join(root, 'Kundschaft.md');

    const ergebnis = await renameSingleFile(von, nach, { abstaende: KURZ });

    expect(ergebnis.ok).toBe(false);
    expect(ergebnis.code).toBe('companion-exists');
    expect(ergebnis.companionPath).toBe(zielBeleg);
    // Nichts bewegt, nichts überschrieben — der Inhalt beider Belege steht
    // unverändert, und das ist der Punkt: fs.rename hätte den alten Beleg
    // kommentarlos vernichtet.
    expect(inhalt(von)).toBe('# Kunden\n');
    expect(inhalt(path.join(root, 'Kunden.mddl'))).toBe('beleg-neu\n');
    expect(inhalt(zielBeleg)).toBe('beleg-alt\n');
    expect(liegtDa(nach)).toBe(false);
  });

  it('lässt eine reine Änderung der Groß-Klein-Schreibung zu', async () => {
    const root = makeRoot();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mddl', 'beleg-eins\n');

    const ergebnis = await pruefeBegleitZiele(von, path.join(root, 'KUNDEN.md'));

    expect(ergebnis).toEqual({ ok: true });
  });

  it('greift nicht, wo am Ziel nichts liegt', async () => {
    const root = makeRoot();
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mddl', 'beleg-eins\n');

    const ergebnis = await pruefeBegleitZiele(von, path.join(root, 'Kundschaft.md'));

    expect(ergebnis).toEqual({ ok: true });
  });

  it('greift nicht für die Dokument-Begleitdatei, die überschrieben werden darf', async () => {
    const root = makeRoot();
    const von = schreibe(root, 'Notiz.md', '# Notiz\n');
    schreibe(root, 'Notiz.mdd', 'neue Begleitdatei\n');
    schreibe(root, 'Merkzettel.mdd', 'alte Begleitdatei\n');

    const ergebnis = await pruefeBegleitZiele(von, path.join(root, 'Merkzettel.md'));

    expect(ergebnis).toEqual({ ok: true });
  });
});

// --- 4T-002390 (Epic 3E-000265, Schritt 4): die Beleg-Datei einer Karteikarte ------------

describe('Mitziehen der Beleg-Datei einer Karteikarte (4T-002390, AK2)', () => {
  // Eine Kartei-Tabelle mit der Karteikarte «Ada Lovelace» und zwei echten
  // Belegen in deren Beleg-Datei; geprüft wird ohne Code-Änderung am Mitziehen.
  async function karteikarte(root) {
    schreibe(
      root,
      'Autoren/Autoren.md',
      '---\ndb-table:\n  storage: cards\n  fields:\n    - name: Ort\n---\n',
    );
    const ada = schreibe(
      root,
      'Autoren/Ada Lovelace.md',
      '---\ndb-record: r-00001\nOrt: Paris\n---\n',
    );
    const uhr = ['2026-10-25T09:00:00Z', '2026-10-25T09:05:00Z'];
    for (const [i, feld] of [
      { name: 'Ort', neu: 'London' },
      { name: 'Ort', alt: 'London', neu: 'Paris' },
    ].entries()) {
      const erg = await schreibeBeleg(
        ada,
        {
          art: i === 0 ? 'create' : 'update',
          id: 'r-00001',
          vorgang: String(i + 1),
          felder: [feld],
        },
        { jetzt: () => uhr[i], herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }) },
      );
      expect(erg.ok).toBe(true);
    }
    return { ada, kette: inhalt(belegPfadFuer(ada)) };
  }

  it('zieht sie beim Umbenennen mit, Kette unverändert', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const { ada, kette } = await karteikarte(root);
    const nach = path.join(root, 'Autoren', 'Ada King.md');

    const ergebnis = await renameSingleFile(ada, nach, { abstaende: KURZ });

    expect(ergebnis.ok).toBe(true);
    expect(liegtDa(belegPfadFuer(ada))).toBe(false);
    expect(inhalt(belegPfadFuer(nach))).toBe(kette);
    const gelesen = await belegeDesDatensatzes(nach, 'r-00001');
    expect(gelesen.belege.map((b) => b.art)).toEqual(['create', 'update']);
    expect(gelesen.verkettung.lueckenlos).toBe(true);
  });

  it('zieht sie beim Verschieben in einen anderen Ordner mit, Kette unverändert', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen();
    const { ada, kette } = await karteikarte(root);
    fsSync.mkdirSync(path.join(root, 'Archiv'));
    const nach = path.join(root, 'Archiv', 'Ada Lovelace.md');

    const ergebnis = await renameSingleFile(ada, nach, { abstaende: KURZ });

    expect(ergebnis.ok).toBe(true);
    expect(liegtDa(belegPfadFuer(ada))).toBe(false);
    expect(inhalt(belegPfadFuer(nach))).toBe(kette);
  });
});

// --- 4T-002364: Nachzug der Belegungen eines Workflows ----------------------

describe('renameSingleFile und der Nachzug der Belegungen (4T-002364, AK5)', () => {
  it('ruft ihn mit altem und neuem Pfad nach gelungener Bewegung', async () => {
    const root = makeRoot();
    const aufrufe = [];
    const { renameSingleFile } = baueUmbenennen({
      followWorkflowBindings: async (alt, neu) => {
        aufrufe.push({ alt, neu, liegtNeu: liegtDa(neu), liegtAlt: liegtDa(alt) });
      },
    });
    const von = schreibe(root, 'Hallo.md', '# Hallo\n');
    const nach = path.join(root, 'Hallo umbenannt.md');

    expect(await renameSingleFile(von, nach, { abstaende: KURZ })).toEqual({
      ok: true,
      bookDir: null,
    });
    // Gerufen wird, wenn die Datei schon am neuen Ort liegt.
    expect(aufrufe).toEqual([{ alt: von, neu: nach, liegtNeu: true, liegtAlt: false }]);
  });

  it('ruft ihn nicht, wenn die Bewegung scheitert', async () => {
    const root = makeRoot();
    const aufrufe = [];
    const { renameSingleFile } = baueUmbenennen({
      followWorkflowBindings: async (alt, neu) => aufrufe.push([alt, neu]),
    });
    const von = schreibe(root, 'Kunden.md', '# Kunden\n');
    schreibe(root, 'Kunden.mddl', 'beleg-neu\n');
    schreibe(root, 'Kundschaft.mddl', 'beleg-alt\n');

    const ergebnis = await renameSingleFile(von, path.join(root, 'Kundschaft.md'), {
      abstaende: KURZ,
    });

    expect(ergebnis.ok).toBe(false);
    expect(aufrufe).toEqual([]);
  });

  it('eine Ausnahme darin lässt das Ergebnis ok und wird gemeldet', async () => {
    const root = makeRoot();
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { renameSingleFile, meldungen } = baueUmbenennen({
      followWorkflowBindings: async () => {
        throw new Error('Nachzug kaputt');
      },
    });
    const von = schreibe(root, 'Hallo.md', '# Hallo\n');
    const nach = path.join(root, 'Neu.md');

    expect(await renameSingleFile(von, nach, { abstaende: KURZ })).toEqual({
      ok: true,
      bookDir: null,
    });
    expect(liegtDa(nach)).toBe(true);
    expect(meldungen.map((m) => m.kanal)).toEqual(['file:renamed']);
    expect(fehler).toHaveBeenCalledWith(
      '[workflow-belegung] Nachtrag der Belegungen fehlgeschlagen:',
      'Nachzug kaputt',
    );
  });

  it('fehlt er, bleibt die Bewegung wie bisher', async () => {
    const root = makeRoot();
    const { renameSingleFile } = baueUmbenennen({ followWorkflowBindings: undefined });
    const von = schreibe(root, 'Hallo.md', '# Hallo\n');
    expect((await renameSingleFile(von, path.join(root, 'B.md'), { abstaende: KURZ })).ok).toBe(
      true,
    );
  });
});
