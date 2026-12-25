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
import { createRequire } from 'node:module';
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

  // 4T-003116: Das Bau-Werkzeug schreibt das Feld description als
  // Datei-Beschreibung in die Windows-Programmdateien; Windows zeigt sie unter
  // «Öffnen mit» und in «Standard-Apps» als Programmnamen (Anforderung
  // 4S-001303). Die Linux-Pakete lesen ihren eigenen Text unter linux.description.
  it('die Datei-Beschreibung der Windows-Programmdateien ist der Produktname', () => {
    expect(pkg.description).toBe(pkg.build.productName);
    expect(pkg.build.linux.description).not.toBe(pkg.build.productName);
  });

  // 4T-003116, Nachbesserung nach der Abnahme 3E-000488/001: Ohne eigenen
  // Anzeigenamen nimmt Windows die Datei-Beschreibung und merkt sie sich je
  // Pfad; nach einer Installation über eine frühere Fassung blieb deren
  // Beschreibungs-Satz stehen. Der dokumentierte Wert FriendlyAppName im
  // Unterschlüssel Applications geht dem gemerkten vor (Messung 2026-12-14).
  it('der Installer trägt den Produktnamen als Anzeigenamen ein und entfernt ihn wieder', () => {
    const nsh = readFileSync(path.join(wurzel, 'build', 'installer.nsh'), 'utf8');
    // Nur wirksame Zeilen: Eine auskommentierte Zeile erfüllt die Zusage nicht.
    const makro = (name) =>
      new RegExp(`!macro ${name}\\b([\\s\\S]*?)!macroend`)
        .exec(nsh)[1]
        .split('\n')
        .filter((z) => !/^\s*;/.test(z))
        .join('\n');
    const schluessel = 'SHELL_CONTEXT "Software\\Classes\\Applications\\${PRODUCT_FILENAME}.exe"';
    const install = makro('customInstall');
    // Unabhängig von der Wahl zur Datei-Zuordnung, also vor deren Verzweigung.
    const verzweigung = install.indexOf('${If} $AssocCheckbox_State');
    expect(verzweigung).toBeGreaterThan(-1);
    const vorZuordnung = install.slice(0, verzweigung);
    expect(vorZuordnung).toContain(
      `WriteRegStr ${schluessel} "FriendlyAppName" "\${PRODUCT_NAME}"`,
    );
    // Entfernt wird nur der eigene Wert, der Schlüssel nur, wenn er leer ist;
    // fremde Unterschlüssel darunter bleiben (Muster X-04).
    const deinstall = makro('customUnInstall');
    expect(deinstall).toContain(`DeleteRegValue ${schluessel} "FriendlyAppName"`);
    expect(deinstall).toContain(`DeleteRegKey /ifempty ${schluessel}`);
    expect(deinstall).not.toMatch(/DeleteRegKey SHELL_CONTEXT "Software\\Classes\\Applications/);
    // 4T-003188: «/ifempty» schützt nur die Unterschlüssel. Die Reihenfolge
    // ist eigener Wert entfernen, Fehler-Kennzeichen zurücksetzen, übrige Werte
    // abfragen, Schlüssel entfernen, und das Entfernen des Schlüssels hängt am
    // Ergebnis der Abfrage. Zwischen dem Zurücksetzen und der Abfrage steht
    // nichts, damit kein früherer Fehlschlag die Bedingung auslöst.
    const wertWeg = deinstall.indexOf(`DeleteRegValue ${schluessel} "FriendlyAppName"`);
    const zurueck = deinstall.indexOf('ClearErrors', wertWeg);
    const abfrage = deinstall.indexOf(`EnumRegValue $0 ${schluessel} 0`);
    const bedingung = deinstall.indexOf('${If} ${Errors}', abfrage);
    const schluesselWeg = deinstall.indexOf(`DeleteRegKey /ifempty ${schluessel}`);
    const ende = deinstall.indexOf('${EndIf}', schluesselWeg);
    expect(wertWeg).toBeGreaterThan(-1);
    expect(zurueck).toBeGreaterThan(wertWeg);
    expect(abfrage).toBeGreaterThan(zurueck);
    expect(deinstall.slice(zurueck + 'ClearErrors'.length, abfrage).trim()).toBe('');
    expect(bedingung).toBeGreaterThan(abfrage);
    expect(schluesselWeg).toBeGreaterThan(bedingung);
    expect(ende).toBeGreaterThan(schluesselWeg);
    // Kein Eingriff in den Zwischenspeicher von Windows.
    expect(nsh).not.toMatch(/^[^;\n]*MuiCache/m);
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

// 4T-003137: Die Seite «Datei-Zuordnung» und die beiden Windows-Texte zur
// Zuordnung erscheinen in der Sprache des Assistenten, in den fünf Sprachen der
// Anwendung eigen, in jeder anderen Sprache des Assistenten englisch
// (Anforderung 4S-000682, AK16). Das Bau-Werkzeug baut den Assistenten mit
// allen Sprachen seiner Liste bundledLanguages und mit -WX; ein Sprach-Text,
// der für eine dieser Sprachen fehlt, bräche den Bau. Der Prüffall hält deshalb
// auch die Sprach-Liste im Bau-Skript gegen die des Bau-Werkzeugs.
describe('Installer-Seite zur Datei-Zuordnung: Texte und Sprache (4T-003137)', () => {
  const nsh = readFileSync(path.join(wurzel, 'build', 'installer.nsh'), 'utf8');
  const langs = createRequire(import.meta.url)(
    path.join(wurzel, 'node_modules', 'app-builder-lib', 'out', 'util', 'langs.js'),
  );
  const ABSATZ = '$\\r$\\n$\\r$\\n';
  const EIGENE = { de: 1031, es: 3082, fr: 1036, it: 1040 };
  const ENGLISCH = 1033;
  const erwartet = {
    em4meAssocTitel: {
      de: 'Datei-Zuordnung',
      en: 'File association',
      es: 'Asociación de archivos',
      fr: 'Association de fichiers',
      it: 'Associazione dei file',
    },
    em4meAssocUntertitel: {
      de: 'Optional: Markdown-Dateien direkt mit EM4me öffnen',
      en: 'Optional: open Markdown files directly with EM4me',
      es: 'Opcional: abrir los archivos Markdown directamente con EM4me',
      fr: 'Facultatif : ouvrir les fichiers Markdown directement avec EM4me',
      it: 'Facoltativo: aprire i file Markdown direttamente con EM4me',
    },
    em4meAssocHinweis: {
      de:
        'Sie können festlegen, ob Markdown-Dateien (.md, .markdown, .mdown, .mkd) standardmäßig mit EM4me geöffnet werden sollen.' +
        ABSATZ +
        'Diese Einstellung kann jederzeit über die Windows-Einstellungen («Standard-Apps») wieder geändert werden.',
      en:
        'You can choose whether Markdown files (.md, .markdown, .mdown, .mkd) open with EM4me by default.' +
        ABSATZ +
        'You can change this setting at any time in the Windows settings (“Default apps”).',
      es:
        'Puede decidir si los archivos Markdown (.md, .markdown, .mdown, .mkd) se abren con EM4me de forma predeterminada.' +
        ABSATZ +
        'Esta opción se puede cambiar en cualquier momento en la configuración de Windows («Aplicaciones predeterminadas»).',
      fr:
        "Vous pouvez choisir si les fichiers Markdown (.md, .markdown, .mdown, .mkd) s'ouvrent par défaut avec EM4me." +
        ABSATZ +
        'Ce réglage peut être modifié à tout moment dans les paramètres de Windows (« Applications par défaut »).',
      it:
        'È possibile stabilire se i file Markdown (.md, .markdown, .mdown, .mkd) si aprono con EM4me per impostazione predefinita.' +
        ABSATZ +
        'Questa impostazione può essere modificata in qualsiasi momento nelle impostazioni di Windows («App predefinite»).',
    },
    em4meAssocSchalter: {
      de: 'EM4me für Markdown-Dateien registrieren',
      en: 'Register EM4me for Markdown files',
      es: 'Registrar EM4me para los archivos Markdown',
      fr: 'Enregistrer EM4me pour les fichiers Markdown',
      it: 'Registrare EM4me per i file Markdown',
    },
    em4meAssocDateityp: {
      de: 'Markdown-Datei',
      en: 'Markdown file',
      es: 'Archivo Markdown',
      fr: 'Fichier Markdown',
      it: 'File Markdown',
    },
    em4meAssocOeffnen: { de: 'Öffnen', en: 'Open', es: 'Abrir', fr: 'Ouvrir', it: 'Apri' },
  };

  // Sprach-Texte mit eigener Sprach-Kennung, außerhalb eines Makros
  const direkt = [...nsh.matchAll(/^LangString (\w+) (\d+) "(.*)"$/gm)].map((m) => ({
    name: m[1],
    lcid: Number(m[2]),
    text: m[3],
  }));
  // Englisch samt allen übrigen Sprachen des Bau-Werkzeugs über ein Makro
  const englischAufrufe = [
    ...nsh.matchAll(/^!insertmacro EM4meEnglischFuerUebrige (\w+) "(.*)"$/gm),
  ].map((m) => ({ name: m[1], text: m[2] }));
  const makroRumpf = /!macro EM4meEnglischFuerUebrige NAME TEXT\b([\s\S]*?)!macroend/.exec(nsh);
  const makroKennungen = makroRumpf
    ? [...makroRumpf[1].matchAll(/^\s*LangString \$\{NAME\} (\d+) "\$\{TEXT\}"$/gm)].map((m) =>
        Number(m[1]),
      )
    : [];
  const funktion = (name) => {
    const m = new RegExp(`^Function ${name}\\b([\\s\\S]*?)^FunctionEnd`, 'm').exec(nsh);
    return m ? m[1] : '';
  };
  const ohneKommentare = (text) =>
    text
      .split('\n')
      .filter((z) => !/^\s*;/.test(z))
      .join('\n');

  it('jeder Text der Seite steht in den fünf Sprachen der Anwendung', () => {
    for (const [name, texte] of Object.entries(erwartet)) {
      for (const [sprache, lcid] of Object.entries(EIGENE)) {
        const treffer = direkt.filter((d) => d.name === name && d.lcid === lcid);
        expect(
          treffer.map((d) => d.text),
          `${name} ${sprache}`,
        ).toEqual([texte[sprache]]);
      }
      const englisch = englischAufrufe.filter((a) => a.name === name);
      expect(
        englisch.map((a) => a.text),
        `${name} en`,
      ).toEqual([texte.en]);
    }
  });

  it('jede andere Sprache des Bau-Werkzeugs bekommt den englischen Text', () => {
    const werkzeug = langs.bundledLanguages.map((l) => langs.lcid[l]);
    const eigene = Object.values(EIGENE);
    expect(makroKennungen).toContain(ENGLISCH);
    expect(new Set(makroKennungen).size).toBe(makroKennungen.length);
    expect(makroKennungen.filter((k) => eigene.includes(k))).toEqual([]);
    expect([...makroKennungen, ...eigene].sort((a, b) => a - b)).toEqual(
      [...werkzeug].sort((a, b) => a - b),
    );
  });

  it('die Seite trägt keinen festen Text, nur Sprach-Texte', () => {
    const seite = ohneKommentare(funktion('AssocPageCreate'));
    expect(seite).toMatch(
      /!insertmacro MUI_HEADER_TEXT "\$\(em4meAssocTitel\)" "\$\(em4meAssocUntertitel\)"/,
    );
    expect(seite).toMatch(/\$\{NSD_CreateLabel\} [^\n]* "\$\(em4meAssocHinweis\)"/);
    expect(seite).toMatch(/\$\{NSD_CreateCheckbox\} [^\n]* "\$\(em4meAssocSchalter\)"/);
    for (const [, inhalt] of seite.matchAll(/"([^"]*)"/g)) {
      expect(inhalt).toMatch(/^\$\(\w+\)$/);
    }
  });

  it('die Windows-Texte zu Dateityp und Öffnen-Befehl folgen der Sprache', () => {
    const install = /!macro customInstall\b([\s\S]*?)!macroend/.exec(nsh)[1];
    expect(install).toContain(
      'WriteRegStr HKCU "Software\\Classes\\MarkdownViewer.md" "" "$(em4meAssocDateityp)"',
    );
    expect(install).toContain(
      'WriteRegStr HKCU "Software\\Classes\\MarkdownViewer.md\\shell\\open" "" "$(em4meAssocOeffnen)"',
    );
    expect(ohneKommentare(install)).not.toMatch(/"(Markdown-Datei|Öffnen)"/);
  });

  it('jeder verwendete Sprach-Text ist angelegt, keiner trägt ein gerades Anführungszeichen', () => {
    const angelegt = new Set(direkt.map((d) => d.name));
    for (const [, name] of nsh.matchAll(/\$\((em4me\w+)\)/g)) {
      expect(angelegt.has(name), name).toBe(true);
    }
    for (const t of [...direkt, ...englischAufrufe]) {
      expect(t.text, t.name).not.toContain('"');
    }
  });

  it('der Hinweistext hat Platz für beide Sätze, der Schalter bleibt an seinem Ort', () => {
    const seite = funktion('AssocPageCreate');
    const hoehe = Number(/\$\{NSD_CreateLabel\} 0 0 100% (\d+)u /.exec(seite)?.[1]);
    const schalter = Number(/\$\{NSD_CreateCheckbox\} 0 (\d+)u 100% 12u /.exec(seite)?.[1]);
    expect(hoehe).toBeGreaterThanOrEqual(58);
    expect(schalter).toBe(60);
    expect(hoehe).toBeLessThan(schalter);
  });
});
