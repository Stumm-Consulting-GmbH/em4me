// 4T-001005: Wächter der Installer-Identität. Der Windows-Installer leitet
// seine Registrierungs-Identität per UUIDv5 aus der appId ab; eine geänderte
// appId installiert parallel statt zu aktualisieren (realer Vorfall beim
// Hauptrelease 1: appId-Wechsel in 4T-000905, die 0.105.0-Installation blieb
// als zweiter Eintrag stehen). appId und Produktname sind deshalb
// eingefroren; eine bewusste Änderung braucht eine Product-Owner-Entscheidung
// und einen Migrations-Pfad im Installer (Entwicklungsrichtlinien,
// Abschnitt 12). Der dritte Fall hält den Aufräum-Anker für den Alt-Eintrag
// der früheren appId im Installer-Skript fest.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const wurzel = path.resolve(__dirname, '..', '..');
const pkg = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));

describe('Installer-Identität (4T-001005)', () => {
  it('appId ist eingefroren', () => {
    expect(pkg.build.appId).toBe('net.stumm.em4me');
  });

  it('Produktname ist eingefroren', () => {
    expect(pkg.build.productName).toBe('EM4me');
  });

  it('der Installer räumt den Alt-Eintrag der früheren appId auf', () => {
    const nsh = readFileSync(path.join(wurzel, 'build', 'installer.nsh'), 'utf8');
    // UUIDv5 von net.stumm.perspective-markdown im Namensraum des Bau-Werkzeugs
    expect(nsh).toContain('ad498cc2-6de3-53e6-b6c0-7fba67d55371');
  });
});

// 4T-003017: Die Seite zur Datei-Zuordnung steht zwischen Zielordner und
// Installation (Anforderung 4S-000682, AK1 und AK12). Im Makro customHeader
// landete sie hinter der Installations-Seite, ihre Wahl wirkte nicht mehr.
// Die Bau-Vorlage (app-builder-lib, assistedInstaller.nsh) fügt das Makro
// customPageAfterChangeDir nach der Zielordner-Seite und vor MUI_PAGE_INSTFILES ein.
describe('Installer-Seite zur Datei-Zuordnung (4T-003017)', () => {
  const nsh = readFileSync(path.join(wurzel, 'build', 'installer.nsh'), 'utf8');
  const makro = (name) => {
    const m = new RegExp(`!macro ${name}\\b([\\s\\S]*?)!macroend`).exec(nsh);
    return m ? m[1] : null;
  };

  it('die Seite hängt im Makro zwischen Zielordner und Installation', () => {
    expect(makro('customPageAfterChangeDir')).toMatch(/Page custom AssocPageCreate AssocPageLeave/);
  });

  it('kein anderes Makro fügt die Seite ein', () => {
    expect(nsh.match(/Page custom AssocPageCreate/g)).toHaveLength(1);
    expect(makro('customHeader')).toBeNull();
  });

  it('die Bau-Vorlage setzt das Makro vor die Installations-Seite', () => {
    const vorlage = readFileSync(
      path.join(
        wurzel,
        'node_modules',
        'app-builder-lib',
        'templates',
        'nsis',
        'assistedInstaller.nsh',
      ),
      'utf8',
    );
    const seite = vorlage.indexOf('!insertmacro customPageAfterChangeDir');
    expect(seite).toBeGreaterThan(vorlage.indexOf('!insertmacro MUI_PAGE_DIRECTORY'));
    expect(seite).toBeLessThan(vorlage.indexOf('!insertmacro MUI_PAGE_INSTFILES'));
  });

  it('abgewählt entfernt die Installation eine Zuordnung einer früheren Fassung', () => {
    // AK13 und AK14: Installation über eine frühere Fassung folgt der Wahl.
    const install = makro('customInstall');
    const sonst = install.slice(install.indexOf('${Else}'));
    expect(sonst).toMatch(/!insertmacro EM4meZuordnungEntfernen/);
    expect(makro('customUnInstall')).toMatch(/!insertmacro EM4meZuordnungEntfernen/);
    expect(makro('EM4meZuordnungEntfernen')).toMatch(
      /DeleteRegKey HKCU "Software\\Classes\\MarkdownViewer\.md"/,
    );
  });
});
