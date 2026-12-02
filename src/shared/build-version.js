// 4T-000375 (Epic 3E-000070): Reine Logik der erweiterten Versionsnummer.
// Die vierte Stelle (Build-Nummer = Commit-Anzahl beim Release-Commit) lebt
// in src/shared/build-info.json und wird versions-gekoppelt angewandt: die
// volle Nummer gilt nur, wenn build-info.version zur gebauten Version passt.
// Elektron- und Git-frei, damit unit-testbar; Main-Prozess, Build-Wrapper und
// Archiv-Guard reichen die realen Werte hinein.
'use strict';

// Plausibilitätsprüfung der Build-Info: passende Version und eine positive
// ganze Build-Nummer. Fehlende oder defekte Info führt überall zum
// dreiteiligen Fallback, ohne Fehler.
function hasBuildNumberFor(version, buildInfo) {
  return !!(
    buildInfo &&
    buildInfo.version === version &&
    Number.isInteger(buildInfo.buildNumber) &&
    buildInfo.buildNumber > 0
  );
}

// 4T-000921: Technische Form eines temporären Baus. Die Basis-Version steht
// vorne, weil das Bau-Werkzeug daraus das numerische Windows-Vierertupel
// bildet und ein führender Buchstabe den Bau abbricht; am 2026-08-07 an der
// Bibliothek gemessen ("Invalid major number") und am Ressourcen-Werkzeug
// ("Unable to parse version string"). Der Zeitstempel ist zwölfstellig:
// Jahr, Monat, Tag, Stunde, Minute.
const TEMP_MUSTER = /^(\d+\.\d+\.\d+)-T\.(\d{12})$/;

// Anzeige- und Datei-Form derselben Angabe, mit der Marke T an erster Stelle
// (Entscheidung des Product Owners vom 2026-08-07). Liefert null, wenn die
// Versions-Angabe kein temporärer Bau ist.
function temporaereKennzeichnung(version) {
  const treffer = TEMP_MUSTER.exec(String(version ?? ''));
  return treffer ? `T-${treffer[1]}-${treffer[2]}` : null;
}

// Volle Anzeige-Version: die temporäre Kennzeichnung, sonst X.Y.Z.N, wenn die
// Build-Info zur App-Version passt, sonst die dreiteilige App-Version
// (Fallback). Der temporäre Bau geht vor, weil seine Build-Info stets zu einer
// anderen Version gehört und die Nummer dort nichts aussagt.
function computeFullVersion(appVersion, buildInfo) {
  const temporaer = temporaereKennzeichnung(appVersion);
  if (temporaer) return temporaer;
  if (hasBuildNumberFor(appVersion, buildInfo)) {
    return `${appVersion}.${buildInfo.buildNumber}`;
  }
  return appVersion;
}

// Zwölfstelliger Zeitstempel in **lokaler** Zeit (Entscheidung des Product
// Owners vom 2026-08-07, bewusste Abweichung von der UTC-Konvention für
// persistierte Zeitstempel): Die Angabe ist ein Etikett, das neben dem
// lokalen Änderungs-Zeitstempel der Datei gelesen wird, und ein Versatz von
// ein bis zwei Stunden zwischen beiden kostet jedes Mal eine Rückfrage.
function zeitstempelFuerBau(datum) {
  const zwei = (wert) => String(wert).padStart(2, '0');
  return (
    String(datum.getFullYear()) +
    zwei(datum.getMonth() + 1) +
    zwei(datum.getDate()) +
    zwei(datum.getHours()) +
    zwei(datum.getMinutes())
  );
}

/**
 * 4T-000921: Entscheidet, mit welchen Angaben gebaut wird. Reine Funktion ohne
 * Git- und Datei-Zugriff; der Aufrufer reicht die Tatsachen herein.
 *
 * Trägt die Versions-Angabe bereits eine Release-Marke, ist das Release
 * ausgeliefert und die Nummer verbraucht: Der Bau bekommt eine temporäre
 * Kennzeichnung, damit nie wieder eine Programmdatei mit einer bereits
 * veröffentlichten Nummer entsteht. Trägt sie keine, läuft der Bau wie bisher.
 *
 * marken: Liste der vorhandenen Release-Marken (`v0.105.0`), oder null, wenn
 * die Auskunft nicht zu bekommen war. Dann liefert die Funktion einen Befund
 * statt einer Entscheidung (fail closed): Ohne die Marken lässt sich die
 * Zusicherung nicht halten, und ein Bau ist billiger zu wiederholen als eine
 * falsch benannte Programmdatei zurückzuholen.
 */
function bauAngaben(pkgVersion, marken, datum) {
  if (!Array.isArray(marken)) {
    return {
      befund:
        'Die vorhandenen Release-Marken sind nicht zu ermitteln. Ohne sie ist nicht ' +
        'entscheidbar, ob die Versions-Angabe bereits veroeffentlicht ist; der Bau bricht ' +
        'deshalb ab, statt moeglicherweise eine bereits vergebene Nummer erneut zu vergeben. ' +
        'Git-Auskunft wiederherstellen und erneut bauen.',
    };
  }
  const veroeffentlicht = marken.includes(`v${pkgVersion}`);
  if (!veroeffentlicht) return { temporaer: false, version: pkgVersion };

  const version = `${pkgVersion}-T.${zeitstempelFuerBau(datum)}`;
  const kennzeichnung = temporaereKennzeichnung(version);
  if (!kennzeichnung || version === pkgVersion) {
    return {
      befund:
        `Die temporaere Kennzeichnung fuer ${pkgVersion} ist nicht bildbar (Ergebnis: ` +
        `"${version}"). Der Bau bricht ab, statt die bereits veroeffentlichte Nummer erneut zu vergeben.`,
    };
  }
  return { temporaer: true, version, kennzeichnung, basis: pkgVersion };
}

// 4T-001335 (Epic 3E-000237): Kennzeichnung einer zweiten Ausprägung.
//
// Die zweite Ausprägung entsteht ausschließlich über Bau-Zeit-Überschreibungen
// (`-c.extraMetadata.*`), die electron-builder in die eingepackte package.json
// mischt; die package.json des Repositoriums bleibt unangetastet, und der
// Identitäts-Wächter bleibt damit ohne Anpassung grün. Das Feld `auspraegung`
// ist der einzige Träger dieser Auskunft: Es fehlt in der produktiven
// Ausprägung und im Entwicklungs-Lauf, und dann ist das Ergebnis null.
//
// Bewusst NICHT aus dem App-Namen abgeleitet: Der trägt mit `em4me-pruefstand`
// eine technische Form, die im Fenstertitel nichts zu suchen hat, und eine
// Ableitungs-Tabelle wäre eine zweite Wahrheit neben der Bau-Angabe.
function auspraegungsKennzeichnung(pkg) {
  const wert = pkg && typeof pkg.auspraegung === 'string' ? pkg.auspraegung.trim() : '';
  return wert || null;
}

// 4T-002898 (Epic 3E-000454): Herkunft eines Baus.
//
// Jede gebaute Programmdatei trägt in ihrer eingepackten package.json drei
// Angaben (Auflage 1 der Antwort 20 der Steuerung vom 2026-11-26, nichts
// darüber hinaus, weil die Programmdatei veröffentlicht wird): den
// vollständigen Commit, den Bau-Zeitpunkt in UTC und, ob der Arbeitsbaum beim
// Bau ungesicherte Änderungen an dem trug, was in die Programmdatei eingeht.
// Eingespeist werden sie wie die übrigen Bau-Angaben über
// `-c.extraMetadata.*` (scripts/build-app.js); gelesen werden sie ohne Start
// des Programms mit scripts/bau-herkunft.js.
const HERKUNFT_FELDER = Object.freeze({
  commit: 'bauCommit',
  zeitpunkt: 'bauZeitpunkt',
  arbeitsbaum: 'bauArbeitsbaum',
});
const ARBEITSBAUM_SAUBER = 'sauber';
const ARBEITSBAUM_GEAENDERT = 'geaendert';
const COMMIT_MUSTER = /^[0-9a-f]{40}$/;
const ZEITPUNKT_MUSTER = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

// Bau-Zeitpunkt nach der Zeitstempel-Konvention: UTC, sekundengenau,
// `JJJJ-MM-TTTHH:MM:SSZ`. Anders als das Etikett des temporären Baus
// (zeitstempelFuerBau, lokale Zeit) ist diese Angabe ein Datum für Werkzeuge.
function bauZeitpunktUtc(datum) {
  return datum.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * 4T-002898: Entscheidet die Herkunfts-Angaben eines Baus. Reine Funktion ohne
 * Git-Zugriff; der Aufrufer reicht die Git-Auskünfte herein.
 *
 * commit: Ausgabe von `git rev-parse HEAD`, oder null, wenn sie nicht zu
 * bekommen war. status: Ausgabe von `git status --porcelain` über die Pfade,
 * die in die Programmdatei eingehen, oder null. Fehlt eine der beiden
 * Auskünfte, liefert die Funktion einen Befund statt der Angaben (fail closed,
 * Auflage 5): Eine Programmdatei ohne Herkunft ist genau der Zustand, den die
 * Angabe beenden soll, und ein Bau ist billiger zu wiederholen.
 */
function bauHerkunft(commit, status, datum) {
  const wert = typeof commit === 'string' ? commit.trim().toLowerCase() : '';
  if (!COMMIT_MUSTER.test(wert)) {
    return {
      befund:
        'Der Commit des Baus ist nicht zu ermitteln (git rev-parse HEAD). Jede Programmdatei ' +
        'traegt den Commit, aus dem sie gebaut ist; ohne ihn bricht der Bau ab. Im ' +
        'Git-Arbeitsbaum des Repositoriums bauen und die Git-Auskunft wiederherstellen.',
    };
  }
  if (typeof status !== 'string') {
    return {
      befund:
        'Ob der Arbeitsbaum ungesicherte Aenderungen traegt, ist nicht zu ermitteln ' +
        '(git status). Ohne diese Auskunft waere die Herkunfts-Angabe unvollstaendig; der ' +
        'Bau bricht ab. Git-Auskunft wiederherstellen und erneut bauen.',
    };
  }
  return {
    commit: wert,
    zeitpunkt: bauZeitpunktUtc(datum),
    arbeitsbaum: status.trim() ? ARBEITSBAUM_GEAENDERT : ARBEITSBAUM_SAUBER,
  };
}

/**
 * 4T-002898: Liest die Herkunfts-Angaben aus einer (eingepackten)
 * package.json. Liefert null, wenn sie fehlen oder nicht der Form
 * entsprechen; dann trägt die Programmdatei keine gültige Herkunft.
 */
function herkunftAusPaket(pkg) {
  if (!pkg || typeof pkg !== 'object') return null;
  const commit = pkg[HERKUNFT_FELDER.commit];
  const zeitpunkt = pkg[HERKUNFT_FELDER.zeitpunkt];
  const arbeitsbaum = pkg[HERKUNFT_FELDER.arbeitsbaum];
  if (typeof commit !== 'string' || !COMMIT_MUSTER.test(commit)) return null;
  if (typeof zeitpunkt !== 'string' || !ZEITPUNKT_MUSTER.test(zeitpunkt)) return null;
  if (arbeitsbaum !== ARBEITSBAUM_SAUBER && arbeitsbaum !== ARBEITSBAUM_GEAENDERT) return null;
  return { commit, zeitpunkt, arbeitsbaum };
}

// Build-Nummer aus der Commit-Anzahl: der Release-Commit trägt seine eigene
// Nummer, deshalb die Anzahl der Vorgänger-Commits plus 1.
function nextBuildNumber(gitCount) {
  return gitCount + 1;
}

// Wert für die electron-builder-Umgebungsvariable BUILD_NUMBER. Nur setzen,
// wenn die Build-Info zur gebauten Version passt; sonst null, dann baut
// electron-builder die dreiteilige Default-FileVersion.
function buildNumberEnvValue(pkgVersion, buildInfo) {
  return hasBuildNumberFor(pkgVersion, buildInfo) ? String(buildInfo.buildNumber) : null;
}

// Guard: beim Release-Build muss die geschriebene Build-Nummer zur realen
// Commit-Anzahl des HEAD passen. Greift nur, wenn die Build-Info zur gebauten
// Version gehört (Release-Fenster nach set-build-number); in der laufenden
// Entwicklung (Versions-Mismatch) oder im Fallback-Zustand bleibt er still.
// Liefert null (in Ordnung) oder eine ASCII-Fehlermeldung für das Terminal.
function buildNumberGuardError(buildInfo, pkgVersion, gitCount) {
  if (!buildInfo || buildInfo.version !== pkgVersion) return null;
  if (!Number.isInteger(buildInfo.buildNumber)) return null;
  // 4T-000396 (Hotfix 0.42.1): Die Nummer ist die Commit-Anzahl des Release-
  // Commits (Vorgaenger-Commits + 1). Vor dem Release-Commit ist das
  // gitCount + 1 (die Nummer nimmt den kommenden Commit vorweg), nach dem
  // Commit gitCount. Beide sind gueltig, damit die EXE schon vor dem Commit
  // mit der richtigen Nummer baubar und testbar ist. Erst ein groesserer
  // Abstand ist ein Nachzuegler/Amend.
  if (buildInfo.buildNumber === gitCount || buildInfo.buildNumber === gitCount + 1) return null;
  return (
    `Build-Nummer-Abweichung: build-info.json nennt ${buildInfo.buildNumber} fuer Version ` +
    `${pkgVersion}, erwartet werden ${gitCount} oder ${gitCount + 1} (aktueller HEAD bzw. ` +
    `der antizipierte Release-Commit). Vermutlich kamen nach 'set-build-number' weitere ` +
    `Commits dazu (Amend/Nachzuegler). Nummer neu setzen (node scripts/set-build-number.js) ` +
    `und den Release-Commit erneuern.`
  );
}

module.exports = {
  hasBuildNumberFor,
  computeFullVersion,
  nextBuildNumber,
  buildNumberEnvValue,
  buildNumberGuardError,
  // 4T-000921: temporäre Kennzeichnung eines Baus zwischen zwei Releases.
  temporaereKennzeichnung,
  zeitstempelFuerBau,
  bauAngaben,
  // 4T-001335: Kennzeichnung der zweiten Ausprägung aus der Bau-Angabe.
  auspraegungsKennzeichnung,
  // 4T-002898: Herkunft eines Baus (Commit, Bau-Zeitpunkt, Arbeitsbaum).
  HERKUNFT_FELDER,
  ARBEITSBAUM_SAUBER,
  ARBEITSBAUM_GEAENDERT,
  bauZeitpunktUtc,
  bauHerkunft,
  herkunftAusPaket,
};
