// Deinstallation und Aktualisierung des Windows-Programms: Fremde Werte und
// Unterschlüssel im Eintrag der Programmdatei bleiben stehen (4T-003188).
//
// Geprüft wird ohne Windows-Registry. Die Makros aus build/installer.nsh laufen
// Zeile für Zeile an einer Nachbildung der Registry im Speicher. Die Nachbildung
// kennt nur die Anweisungen, die dort stehen, und bricht bei jeder anderen ab.
//
// Tragende Eigenschaft der Nachbildung: «DeleteRegKey /ifempty» prüft allein die
// Unterschlüssel, nicht die Werte. So steht es im Quelltext der Fassung 3.04 von
// NSIS (Source/exehead/exec.c, DeleteRegTree mit DRTF_ONLYIFNOSUBKEYS), und das
// Bau-Werkzeug verwendet NSIS 3.0.4.1. Spätere Fassungen prüfen auch die Werte.
// Die Messung am echten Installations-Programm gehört in die Prüfmaschine.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const wurzel = path.resolve(__dirname, '..', '..');
const nsh = readFileSync(path.join(wurzel, 'build', 'installer.nsh'), 'utf8').replace(/\r/g, '');

const KLASSEN = 'Software\\Classes';
const EINTRAG = `${KLASSEN}\\Applications\\EM4me.exe`;
const PORTABEL = `${KLASSEN}\\Applications\\EM4me-1.0.0-Portable.exe`;
const ENDUNGEN = ['.md', '.markdown', '.mdown', '.mkd'];

// Wirksame Zeilen eines Makros, ohne Kommentare und Leerzeilen.
function makroZeilen(name, quelle = nsh) {
  const treffer = new RegExp(`!macro ${name}\\b[^\\n]*\\n([\\s\\S]*?)!macroend`).exec(quelle);
  if (!treffer) throw new Error(`Makro ${name} fehlt in build/installer.nsh`);
  return treffer[1]
    .split('\n')
    .map((z) => z.trim())
    .filter((z) => z && !z.startsWith(';'));
}

// --- Nachbildung der Registry ------------------------------------------------
// Ein Zweig genügt: Bei der Wahl «Nur für mich» ist SHELL_CONTEXT = HKCU.
// Schlüssel und Wert-Namen vergleicht Windows ohne Groß- und Kleinschreibung.
class Registry {
  constructor() {
    this.schluessel = new Map();
  }
  anlegen(pfad) {
    const teile = pfad.split('\\');
    for (let i = 1; i <= teile.length; i += 1) {
      const p = teile.slice(0, i).join('\\');
      if (!this.schluessel.has(p.toLowerCase())) {
        this.schluessel.set(p.toLowerCase(), { pfad: p, werte: new Map() });
      }
    }
    return this.schluessel.get(pfad.toLowerCase());
  }
  setzen(pfad, name, wert) {
    this.anlegen(pfad).werte.set(name.toLowerCase(), { name, wert });
  }
  besteht(pfad) {
    return this.schluessel.has(pfad.toLowerCase());
  }
  lesen(pfad, name) {
    return this.schluessel.get(pfad.toLowerCase())?.werte.get(name.toLowerCase())?.wert;
  }
  wertNamen(pfad) {
    return [...(this.schluessel.get(pfad.toLowerCase())?.werte.values() ?? [])].map((w) => w.name);
  }
  unterschluessel(pfad) {
    const anfang = `${pfad.toLowerCase()}\\`;
    return [...this.schluessel.keys()].filter((k) => k.startsWith(anfang));
  }
  wertLoeschen(pfad, name) {
    return this.schluessel.get(pfad.toLowerCase())?.werte.delete(name.toLowerCase()) ?? false;
  }
  schluesselLoeschen(pfad, nurOhneUnterschluessel) {
    if (!this.besteht(pfad)) return false;
    const darunter = this.unterschluessel(pfad);
    if (nurOhneUnterschluessel && darunter.length) return false;
    for (const k of darunter) this.schluessel.delete(k);
    return this.schluessel.delete(pfad.toLowerCase());
  }
}

// --- Ausführung der NSIS-Zeilen ----------------------------------------------
const BAU_WERTE = {
  '${PRODUCT_FILENAME}': 'EM4me',
  '${PRODUCT_NAME}': 'EM4me',
  '${BST_CHECKED}': '1',
};

function argumente(text) {
  return [...text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}

function fahren(reg, name, { register = {}, quelle = nsh } = {}) {
  const r = { $0: '', $INSTDIR: 'C:\\Programm', ...register };
  const stapel = [];
  const bedingungen = [];
  let fehler = false;

  const einsetzen = (text) => {
    let t = text;
    for (const [k, v] of Object.entries(BAU_WERTE)) t = t.replaceAll(k, v);
    t = t.replace(/\$\((\w+)\)/g, '<$1>');
    return t.replace(/\$[A-Za-z_]\w*|\$\d/g, (v) => {
      if (!(v in r)) throw new Error(`Nachbildung kennt die Variable ${v} nicht`);
      return r[v];
    });
  };
  const bedingung = (ausdruck) => {
    const a = ausdruck.trim();
    if (/^\$\{Errors\}$/i.test(a)) {
      // LogicLib: Die Abfrage setzt das Fehler-Kennzeichen zurück.
      const war = fehler;
      fehler = false;
      return war;
    }
    const [links, vergleich, rechts] = argumente(a).map(einsetzen);
    if (vergleich === '==') return links.toLowerCase() === (rechts ?? '').toLowerCase();
    if (vergleich === '!=') return links.toLowerCase() !== (rechts ?? '').toLowerCase();
    throw new Error(`Nachbildung kennt die Bedingung nicht: ${a}`);
  };

  const ausfuehren = (zeilen) => {
    for (const zeile of zeilen) {
      const wenn = /^\$\{(If|IfNot|Unless)\}\s+(.*)$/i.exec(zeile);
      if (wenn) {
        const aktiv = bedingungen.every(Boolean);
        const ja = aktiv && bedingung(wenn[2]);
        bedingungen.push(aktiv && (/^If$/i.test(wenn[1]) ? ja : !ja));
        continue;
      }
      if (/^\$\{Else\}$/i.test(zeile)) {
        const letzte = bedingungen.pop();
        bedingungen.push(bedingungen.every(Boolean) && !letzte);
        continue;
      }
      if (/^\$\{(EndIf|EndUnless)\}$/i.test(zeile)) {
        bedingungen.pop();
        continue;
      }
      if (!bedingungen.every(Boolean)) continue;
      const makro = /^!insertmacro\s+(\w+)$/.exec(zeile);
      if (makro) {
        ausfuehren(makroZeilen(makro[1], quelle));
        continue;
      }
      const [befehl, ...roh] = argumente(zeile);
      if (befehl === 'System::Call') continue;
      if (befehl === 'ClearErrors') {
        fehler = false;
      } else if (befehl === 'Push') {
        stapel.push(einsetzen(roh[0]));
      } else if (befehl === 'Pop') {
        r[roh[0]] = stapel.pop();
      } else if (befehl === 'WriteRegStr') {
        reg.setzen(einsetzen(roh[1]), einsetzen(roh[2]), einsetzen(roh[3]));
      } else if (befehl === 'ReadRegStr') {
        const wert = reg.lesen(einsetzen(roh[2]), einsetzen(roh[3]));
        r[roh[0]] = wert ?? '';
        if (wert === undefined) fehler = true;
      } else if (befehl === 'EnumRegValue') {
        const gefunden = reg.wertNamen(einsetzen(roh[2]))[Number(einsetzen(roh[3]))];
        r[roh[0]] = gefunden ?? '';
        if (gefunden === undefined) fehler = true;
      } else if (befehl === 'DeleteRegValue') {
        if (!reg.wertLoeschen(einsetzen(roh[1]), einsetzen(roh[2]))) fehler = true;
      } else if (befehl === 'DeleteRegKey') {
        const nurLeer = roh[0] === '/ifempty';
        const pfad = einsetzen(roh[nurLeer ? 2 : 1]);
        if (!reg.schluesselLoeschen(pfad, nurLeer)) fehler = true;
      } else {
        throw new Error(`Nachbildung kennt die Anweisung nicht: ${zeile}`);
      }
    }
  };
  ausfuehren(makroZeilen(name, quelle));
  return r;
}

const installieren = (reg, zuordnung = '1') =>
  fahren(reg, 'customInstall', { register: { $AssocCheckbox_State: zuordnung } });
const deinstallieren = (reg, quelle) => fahren(reg, 'customUnInstall', { quelle });

function installiert(zuordnung = '1') {
  const reg = new Registry();
  installieren(reg, zuordnung);
  expect(reg.lesen(EINTRAG, 'FriendlyAppName')).toBe('EM4me');
  return reg;
}

describe('Deinstallation am Eintrag der Programmdatei', () => {
  it('AK1: ein fremder Wert bleibt, der eigene Anzeigename ist entfernt', () => {
    const reg = installiert();
    reg.setzen(EINTRAG, 'FremderWert', 'bleibt');
    deinstallieren(reg);
    expect(reg.wertNamen(EINTRAG)).toEqual(['FremderWert']);
  });

  it('AK1: ein fremder Wert bleibt auch ohne Datei-Zuordnung', () => {
    // Ohne Zuordnung fehlen die Einträge, die EM4meZuordnungEntfernen liest und
    // entfernt; das setzt vor der Abfrage das Fehler-Kennzeichen. Erst das
    // ClearErrors vor EnumRegValue lässt die Bedingung nur auf die Abfrage hören.
    const reg = installiert('0');
    reg.setzen(EINTRAG, 'FremderWert', 'bleibt');
    deinstallieren(reg);
    expect(reg.wertNamen(EINTRAG)).toEqual(['FremderWert']);
  });

  it('AK1: ein fremder Vorgabe-Wert (leerer Name) bleibt', () => {
    const reg = installiert();
    reg.setzen(EINTRAG, '', 'bleibt');
    deinstallieren(reg);
    expect(reg.lesen(EINTRAG, '')).toBe('bleibt');
  });

  it('AK2: ein fremder Unterschlüssel bleibt samt einem Wert daneben', () => {
    const reg = installiert();
    reg.setzen(EINTRAG, 'FremderWert', 'bleibt');
    reg.setzen(`${EINTRAG}\\shell\\open\\command`, '', 'fremd');
    deinstallieren(reg);
    expect(reg.lesen(`${EINTRAG}\\shell\\open\\command`, '')).toBe('fremd');
    expect(reg.wertNamen(EINTRAG)).toEqual(['FremderWert']);
  });

  it('AK3: ohne fremde Angaben ist der Schlüssel verschwunden', () => {
    const reg = installiert();
    deinstallieren(reg);
    expect(reg.besteht(EINTRAG)).toBe(false);
    expect(reg.besteht(`${KLASSEN}\\Applications`)).toBe(true);
  });

  it('AK4: nach einer Installation über die Fassung besteht der fremde Wert, der Name steht wieder da', () => {
    const reg = installiert();
    reg.setzen(EINTRAG, 'FremderWert', 'bleibt');
    // Die Bau-Vorlage fährt erst den Deinstaller der früheren Fassung.
    deinstallieren(reg);
    installieren(reg);
    expect(reg.wertNamen(EINTRAG).sort()).toEqual(['FremderWert', 'FriendlyAppName']);
  });

  it('AK5: Einträge anderer Programme und der portablen Fassung bleiben unverändert', () => {
    const reg = installiert();
    reg.setzen(PORTABEL, 'FremderWert', 'bleibt');
    reg.setzen(`${KLASSEN}\\Applications\\anderes.exe`, 'FriendlyAppName', 'Anderes');
    reg.setzen(`${KLASSEN}\\.md`, '', 'Fremd.Programm');
    for (const e of ENDUNGEN) reg.setzen(`${KLASSEN}\\${e}\\OpenWithProgids`, 'Fremd.Programm', '');
    deinstallieren(reg);
    expect(reg.lesen(PORTABEL, 'FremderWert')).toBe('bleibt');
    expect(reg.lesen(`${KLASSEN}\\Applications\\anderes.exe`, 'FriendlyAppName')).toBe('Anderes');
    expect(reg.lesen(`${KLASSEN}\\.md`, '')).toBe('Fremd.Programm');
    for (const e of ENDUNGEN) {
      expect(reg.wertNamen(`${KLASSEN}\\${e}\\OpenWithProgids`)).toEqual(['Fremd.Programm']);
    }
    expect(reg.besteht(`${KLASSEN}\\MarkdownViewer.md`)).toBe(false);
  });
});

describe('Text des Makros customUnInstall', () => {
  // Reihenfolge der drei Anweisungen am Eintrag der Programmdatei; -1 = fehlt.
  const stellen = (zeilen) => {
    const eintrag = 'SHELL_CONTEXT "Software\\Classes\\Applications\\${PRODUCT_FILENAME}.exe"';
    return {
      wertWeg: zeilen.findIndex((z) => z === `DeleteRegValue ${eintrag} "FriendlyAppName"`),
      abfrage: zeilen.findIndex((z) => z.startsWith('EnumRegValue ') && z.includes(eintrag)),
      schluesselWeg: zeilen.findIndex((z) => z === `DeleteRegKey /ifempty ${eintrag}`),
    };
  };

  it('AK6: erst den eigenen Wert entfernen, dann die Werte abfragen, dann den Schlüssel', () => {
    const s = stellen(makroZeilen('customUnInstall'));
    expect(s.wertWeg, 'eigener Wert wird entfernt').toBeGreaterThan(-1);
    expect(s.schluesselWeg, 'Schlüssel wird entfernt').toBeGreaterThan(s.wertWeg);
    expect(s.abfrage, 'Abfrage der übrigen Werte (EnumRegValue)').toBeGreaterThan(s.wertWeg);
    expect(s.abfrage).toBeLessThan(s.schluesselWeg);
  });

  it('AK5: gelöscht werden nur eigene Schlüssel, der Zwischenspeicher bleibt unberührt', () => {
    const wirksam = nsh.split('\n').filter((z) => !/^\s*;/.test(z));
    const geloescht = wirksam
      .map((z) => /^\s*DeleteRegKey\s+(.*)$/.exec(z)?.[1])
      .filter(Boolean)
      .map((z) => /"([^"]*)"/.exec(z)[1]);
    const alt = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\';
    expect([...new Set(geloescht)].sort()).toEqual(
      [
        'Software\\Classes\\Applications\\${PRODUCT_FILENAME}.exe',
        'Software\\Classes\\MarkdownViewer.md',
        'Software\\MarkdownViewer',
        `${alt}ad498cc2-6de3-53e6-b6c0-7fba67d55371`,
        `${alt}{ad498cc2-6de3-53e6-b6c0-7fba67d55371}`,
      ].sort(),
    );
    expect(wirksam.join('\n')).not.toMatch(/MuiCache/i);
  });
});

describe('Gegenproben zur Nachbildung', () => {
  const schluesselZeile =
    /^ *DeleteRegKey \/ifempty SHELL_CONTEXT "Software\\Classes\\Applications.*\n/m;

  // Bedingung um die Lösch-Zeile des Schlüssels: «${If} ${Errors}» davor und
  // das erste «${EndIf}» danach.
  const ohneBedingung = (quelle) =>
    quelle.replace(
      /^( *)\$\{If\} \$\{Errors\}\n( *DeleteRegKey \/ifempty SHELL_CONTEXT "Software\\Classes\\Applications.*\n) *\$\{EndIf\}\n/m,
      '$2',
    );

  it('ohne die Bedingung nimmt «/ifempty» den fremden Wert mit: Die Nachbildung sieht nur Unterschlüssel', () => {
    const ohne = ohneBedingung(nsh);
    expect(ohne).not.toBe(nsh);
    const reg = installiert();
    reg.setzen(EINTRAG, 'FremderWert', 'bleibt');
    deinstallieren(reg, ohne);
    expect(reg.wertNamen(EINTRAG)).toEqual([]);
  });

  it('ohne das ClearErrors vor der Abfrage fällt der fremde Wert, wenn keine Zuordnung bestand', () => {
    const ohne = nsh.replace(/^ *ClearErrors\n(?= *EnumRegValue )/m, '');
    expect(ohne).not.toBe(nsh);
    const reg = installiert('0');
    reg.setzen(EINTRAG, 'FremderWert', 'bleibt');
    deinstallieren(reg, ohne);
    expect(reg.wertNamen(EINTRAG)).toEqual([]);
  });

  it('die Nachbildung bricht bei einer unbekannten Anweisung ab', () => {
    const fremd = nsh.replace(schluesselZeile, '  Delete "C:\\\\x"\n');
    expect(() => deinstallieren(installiert(), fremd)).toThrow(/kennt die Anweisung nicht/);
  });
});
