// 4T-000375 (Epic 3E-000070): Build-Wrapper um electron-builder. Liest die
// Build-Nummer aus src/shared/build-info.json und übergibt sie als
// Umgebungsvariable BUILD_NUMBER. electron-builder setzt damit die Windows-
// FileVersion vierstellig (version.BUILD_NUMBER; siehe app-builder-lib
// appInfo.js), während die dreiteilige ProductVersion aus package.json
// unverändert bleibt. Die Nummer wird nur gesetzt, wenn die Build-Info zur
// gebauten Version passt; sonst baut electron-builder die dreiteilige
// Default-Version. Die electron-builder-Argumente (Targets) reicht der
// Wrapper unverändert durch.
//
// 4T-001205 (Epic 3E-000121): Der Wrapper ist ziel-neutral — die Plattform kommt
// als durchgereichtes Argument (npm-Skripte geben heute `--win` vor; weitere
// Targets ergänzen die Plattform-Epics als eigene Skript-Einträge). Die
// Build-Nummer ist je Release GEMEINSAM für alle Artefakt-Sätze
// (PO-Entscheidung vom 2026-08-25): Sie ist die Commit-Anzahl des
// Release-Commits und damit plattformunabhängig; die vierstellige FileVersion
// ist lediglich ihre Windows-Ausprägung. Die artifactName-Zusätze des
// temporären Baus unten kennzeichnen die Windows-Targets und seit 4T-001223
// (Epic 3E-000122) die Linux-Formate; macOS ergänzt seine Kennzeichnung an
// derselben Stelle.
//
// 4T-001335 (Epic 3E-000237): Zweite Auspraegung. Der Schalter `--pruefstand`
// baut dieselbe Anwendung mit einer ZUSAETZLICHEN Identitaet, damit sie neben
// der produktiv genutzten laufen kann. Umgesetzt ausschliesslich ueber
// electron-builder-Ueberschreibungen — die package.json des Repositoriums
// bleibt unangetastet, und der Identitaets-Waechter
// (test/unit/installer-identitaet.test.js) bleibt ohne Anpassung gruen.
// Tragend ist `extraMetadata.name`: Electron leitet daraus den userData-Pfad
// ab, und an dem haengt der Einzel-Instanz-Lock (siehe src/main/main.js, wo
// die Test-Isolation genau deshalb vor requestSingleInstanceLock() steht).
//
// 4T-002898 (Epic 3E-000454): Jeder Bau traegt seine Herkunft in der
// eingepackten package.json: vollstaendiger Commit, Bau-Zeitpunkt in UTC und
// ob der Arbeitsbaum an dem, was in die Programmdatei eingeht, ungesicherte
// Aenderungen trug. Lesbar ohne Start mit scripts/bau-herkunft.js. Ohne
// Git-Auskunft bricht der Bau ab (src/shared/build-version.js, bauHerkunft).
'use strict';

const path = require('node:path');
const { execSync } = require('node:child_process');
const {
  buildNumberEnvValue,
  bauAngaben,
  bauHerkunft,
  HERKUNFT_FELDER,
} = require('../src/shared/build-version');
// 4T-001816 (Epic 3E-000317): maschinenlesbare Fassung der Dokumentation, die
// unverpackt neben dem Programm liegt.
const { erzeuge: erzeugeSyntaxReferenz } = require('./syntax-referenz.js');

const ROOT = path.join(__dirname, '..');

function loadBuildInfo() {
  try {
    return require(path.join(ROOT, 'src', 'shared', 'build-info.json'));
  } catch {
    return null;
  }
}

// 4T-000921: Vorhandene Release-Marken. null heisst „nicht zu ermitteln"; der
// Aufrufer bricht dann ab (fail closed), weil ohne die Marken nicht
// entscheidbar ist, ob die Versions-Angabe bereits veroeffentlicht ist. Eine
// leere Liste ist dagegen eine gueltige Auskunft (Erst-Release).
// 4T-002898: Pfade, deren Inhalt in die Programmdatei eingeht. Der Bau packt
// ausschliesslich src/** und package.json (Release-Strecke, Kapitel 4);
// erzeugte Dateien unter src/ sind per .gitignore ausgenommen und zaehlen
// deshalb nicht als Aenderung.
const HERKUNFT_PFADE = ['src', 'package.json'];

// 4T-002898: Git-Auskuenfte fuer die Herkunft. null heisst „nicht zu
// ermitteln"; bauHerkunft macht daraus den Abbruch-Befund.
function gitAuskunft(befehl) {
  try {
    // 4T-003416: `execSync` läuft über die Wirt-Shell; `windowsHide` gegen deren Fenster.
    return execSync(befehl, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
  } catch {
    return null;
  }
}

function herkunftDesBaus(datum) {
  const commit = gitAuskunft('git rev-parse HEAD');
  // --porcelain zeigt auch neue, noch nicht versionierte Dateien, die in die
  // Programmdatei eingingen.
  const status = gitAuskunft(`git status --porcelain -- ${HERKUNFT_PFADE.join(' ')}`);
  return bauHerkunft(commit, status, datum);
}

/**
 * 4T-002898: electron-builder-Ueberschreibungen der Herkunfts-Angaben. Rein,
 * damit ein Waechter Form und Feldnamen festhalten kann.
 */
function herkunftsArgumente(herkunft) {
  return [
    `-c.extraMetadata.${HERKUNFT_FELDER.commit}=${herkunft.commit}`,
    `-c.extraMetadata.${HERKUNFT_FELDER.zeitpunkt}=${herkunft.zeitpunkt}`,
    `-c.extraMetadata.${HERKUNFT_FELDER.arbeitsbaum}=${herkunft.arbeitsbaum}`,
  ];
}

function releaseMarken() {
  try {
    return execSync('git tag --list "v*"', { cwd: ROOT, encoding: 'utf8', windowsHide: true })
      .split('\n')
      .map((zeile) => zeile.trim())
      .filter(Boolean);
  } catch {
    return null;
  }
}

// 4T-001335: Identitaet der zweiten Auspraegung. Rein und ohne Datei- oder
// Git-Zugriff, damit ein Waechter die Werte festhalten kann.
//
// Alle Angaben sind bewusst ASCII: Die Argumente laufen als Kommandozeile
// durch execSync, und ein Umlaut haengt dort an der Codepage der jeweiligen
// Shell. Der Fenstertitel zeigt deshalb "Pruefstand" ohne Umlaut — eine
// bewusste Ausnahme von der Umlaut-Konvention, begruendet im Bau-Weg.
const AUSPRAEGUNG_PRUEFSTAND = {
  // Traegt den userData-Pfad und damit den Einzel-Instanz-Lock.
  name: 'em4me-pruefstand',
  // Eigene Windows-Identitaet: getrennte Taskleisten-Gruppe. Die produktive
  // appId (net.stumm.em4me) bleibt unberuehrt.
  appId: 'net.stumm.em4me.pruefstand',
  // Datei- und Anzeige-Name der Programmdatei.
  produktName: 'EM4me-Pruefstand',
  // Kennzeichnung im Fenstertitel (src/shared/build-version.js).
  kennzeichnung: 'Pruefstand',
  // Eigenes Symbol, mechanisch aus den vorhandenen Quellen abgeleitet
  // (scripts/build-icon.js).
  icon: 'src/assets/icon-pruefstand.ico',
};

/**
 * 4T-001335: electron-builder-Ueberschreibungen der zweiten Auspraegung.
 *
 * Bewusst OHNE eigenen artifactName: Sowohl die Vorgabe in package.json als
 * auch die Kennzeichnung des temporaeren Baus setzen dort den Platzhalter
 * ${productName} ein, und der ist hier bereits ueberschrieben. Beide Namen
 * entstehen damit von selbst richtig, und es gibt keine zweite Stelle, an der
 * die Benennung auseinanderlaufen koennte.
 */
function auspraegungsArgumente(a = AUSPRAEGUNG_PRUEFSTAND) {
  return [
    `-c.extraMetadata.name=${a.name}`,
    `-c.extraMetadata.auspraegung=${a.kennzeichnung}`,
    `-c.appId=${a.appId}`,
    `-c.productName=${a.produktName}`,
    `-c.win.icon=${a.icon}`,
  ];
}

function main() {
  // 4T-001335: eigener Schalter, der NICHT an electron-builder durchgereicht
  // wird; er waehlt die zweite Auspraegung.
  const rohArgumente = process.argv.slice(2);
  const pruefstand = rohArgumente.includes('--pruefstand');
  const durchgereicht = rohArgumente.filter((a) => a !== '--pruefstand');
  const pkg = require(path.join(ROOT, 'package.json'));
  const jetzt = new Date();
  const angaben = bauAngaben(pkg.version, releaseMarken(), jetzt);
  if (angaben.befund) {
    console.error(`build-app: ABBRUCH — ${angaben.befund}`);
    process.exit(1);
  }
  // 4T-002898: Herkunft fuer jeden Bau, Release wie temporaer, beide
  // Auspraegungen. Ohne Git-Auskunft kein Bau (fail closed).
  const herkunft = herkunftDesBaus(jetzt);
  if (herkunft.befund) {
    console.error(`build-app: ABBRUCH — ${herkunft.befund}`);
    process.exit(1);
  }

  const env = { ...process.env };
  const zusatz = [...herkunftsArgumente(herkunft)];
  console.log(
    `build-app: Herkunft ${herkunft.commit} (${herkunft.arbeitsbaum}), gebaut ${herkunft.zeitpunkt}.`,
  );
  if (pruefstand) {
    zusatz.push(...auspraegungsArgumente());
    console.log(
      'build-app: zweite Auspraegung (Pruefstand) — eigene Identitaet, eigenes Nutzerdaten-Verzeichnis.',
    );
  }
  if (angaben.temporaer) {
    // 4T-000921: Die Marke T steht in Dateiname und Anzeige an erster Stelle,
    // in der technischen Versions-Angabe dagegen hinter der Basis-Version,
    // weil beide Windows-Versions-Felder vorne eine Ziffer verlangen.
    // Bewusst OHNE Build-Nummer: die vierte numerische Stelle bleibt damit 0,
    // und weil jedes Release dort seine Stand-Nummer traegt, ist die Null ein
    // zweites, unabhaengiges Erkennungsmerkmal eines temporaeren Baus.
    delete env.BUILD_NUMBER;
    const kern = angaben.kennzeichnung;
    zusatz.push(`-c.extraMetadata.version=${angaben.version}`);
    zusatz.push(`-c.portable.artifactName=\${productName}-${kern}-Portable.\${ext}`);
    zusatz.push(`-c.nsis.artifactName=\${productName}-${kern}-Setup.\${ext}`);
    // 4T-001223 (Epic 3E-000122): dieselbe Kennzeichnung fuer die Linux-Formate
    // (AppImage und deb teilen sich den variantenfreien linux.artifactName).
    zusatz.push(`-c.linux.artifactName=\${productName}-${kern}.\${ext}`);
    console.log(
      `build-app: temporaerer Bau ${kern} — Basis ${angaben.basis} ist bereits ausgeliefert, ` +
        `die Nummer wird nicht erneut vergeben.`,
    );
  } else {
    const value = buildNumberEnvValue(pkg.version, loadBuildInfo());
    if (value) env.BUILD_NUMBER = value;
  }

  // 4T-001223: Die Zusatz-Argumente tragen electron-builder-Platzhalter wie
  // `${productName}`, die die Shell NICHT expandieren darf. Windows-cmd laesst
  // sie in doppelten Quotes literal stehen, eine POSIX-Shell (Container-Bau)
  // expandiert sie dort zu Leerstrings — deshalb je Plattform das Quote-Zeichen,
  // das die jeweilige Shell literal haelt.
  // 4T-001816 (Epic 3E-000317): Die Syntax-Referenz entsteht VOR dem Packen und
  // wandert als unverpackte Datei mit (src/i18n/** ist in der Bau-Konfiguration
  // bereits als asarUnpack gefuehrt). Bewusst hier und nicht als zusaetzlicher
  // Schritt in package.json: Eine Aenderung an package.json machte den Vorgang
  // zu einem mit Produkt-Code-Anteil und zoege das Zug-Modell nach sich.
  // Ein Fehlschlag bricht den Bau ab, statt still eine veraltete oder fehlende
  // Fassung mitzuliefern.
  console.log('build-app: Syntax-Referenz erzeugen …');
  erzeugeSyntaxReferenz();

  const quote = process.platform === 'win32' ? '"' : "'";
  const args = [...durchgereicht, ...zusatz.map((z) => `${quote}${z}${quote}`)].join(' ');
  // 4T-003416: `windowsHide` gegen ein Konsolen-Fenster der Wirt-Shell; die
  // geerbte Ausgabe (`stdio: 'inherit'`) berührt die Option nicht.
  execSync(`electron-builder ${args}`, { cwd: ROOT, stdio: 'inherit', env, windowsHide: true });
}

if (require.main === module) {
  main();
}

module.exports = {
  main,
  auspraegungsArgumente,
  AUSPRAEGUNG_PRUEFSTAND,
  herkunftsArgumente,
  HERKUNFT_PFADE,
};
