// Postbuild-Aufgabe nach `npm run build`:
//   Versions-EXEs aus dist/ nach releases/ verschieben (Versions-Archiv)
//   und die Release-Notes der gebauten Version nach releases/ kopieren
//   (X-10, 4T-000182; auf die gebaute Version begrenzt seit 4T-000683).
// dist/ bleibt damit reiner Build-Output von electron-builder mit nur dem
// aktuellen Build; releases/ sammelt die Setup- und Portable-EXEs ueber alle
// Releases hinweg. Beide Ordner sind gitignored. Intern liegt das Archiv seit
// 4T-002486 am gemeinsamen Ablage-Ort statt in releases/ (archivOrdner unten).
//
// X-01 (4T-000182): Tag-Guard. Existiert fuer die Version im EXE-Namen bereits
// ein lokaler Release-Tag v<version>, wird NICHT ueberschrieben (Exit 1):
// das faengt den vergessenen Versions-Bump ab, der zweimal offizielle
// Release-EXEs zerstoert hat (4T-000049, 4T-000054). Test-Iterationen derselben
// noch ungetaggten Zielversion ueberschreiben weiterhin.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execSync } = require('node:child_process');
// 4T-000375 (Epic 3E-000070): Build-Nummer-Guard — reine Vergleichslogik.
const { buildNumberGuardError } = require('../src/shared/build-version');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
// 4T-002486: Ziel-Ordner des Versions-Archivs. Intern liegt das Archiv am
// gemeinsamen Ablage-Ort; die geführte Release-Vorbereitung gibt den Ort über
// EM4ME_VERSIONS_ARCHIV an den Bau weiter (ein relativer Wert gilt gegen die
// Wurzel). Ohne die Variable archiviert der öffentliche Stand wie bisher nach
// releases/. Der interne Stand erkennt sich am Modul versions-archiv.js, das
// nicht exportiert wird, und bricht dann ab, statt lokal ein zweites Archiv
// anzulegen; geladen wird das Modul hier nicht, weil diese Datei exportiert ist.
const ARCHIV_UMGEBUNG = 'EM4ME_VERSIONS_ARCHIV';

// 4T-002624: Ein Wert, der weder absolut ist noch als beabsichtigter relativer
// Pfad gelten kann, wird abgewiesen, statt still aufgelöst zu werden. Anlass ist
// die Release-Strecke 1.159.0: Der in der Git-Bash gesetzte UNC-Pfad kam mit
// EINEM führenden Backslash an, `path.resolve` machte daraus einen Ordner auf
// dem Laufwerk C:, und die Meldung lautete weiter «-> Versions-Archiv».
// Abgewiesen werden unter Windows ein Pfad mit genau einem führenden Trenner
// (wurzel-relativ zum aktuellen Laufwerk; ein UNC-Pfad beginnt mit zweien) und
// ein laufwerks-relativer Pfad wie `C:ordner` (relativ zum Arbeitsordner des
// Laufwerks); außerhalb von Windows ein Wert mit Backslash, der dort kein
// Trenner ist und auf einen Windows-Pfad deutet. Ein gewöhnlicher relativer
// Wert wie `releases` bleibt zugesagt (gegen die Wurzel), ebenso jeder absolute
// Pfad. Liefert den Grund der Abweisung oder null.
function pruefeArchivWert(wert, plattform = process.platform) {
  if (plattform !== 'win32')
    return wert.includes('\\') ? 'enthält einen Backslash, der hier kein Pfad-Trenner ist' : null;
  if (/^[\\/](?![\\/])/.test(wert))
    return 'beginnt mit genau einem Trenner und hängt damit am aktuellen Laufwerk (ein UNC-Pfad beginnt mit zwei Backslashes)';
  if (/^[A-Za-z]:(?![\\/])/.test(wert))
    return 'ist laufwerks-relativ (Laufwerks-Buchstabe ohne folgenden Trenner)';
  return null;
}

function archivOrdner({ umgebung = process.env, plattform = process.platform } = {}) {
  const ersatz = umgebung[ARCHIV_UMGEBUNG];
  if (ersatz) {
    const aufgeloest = path.resolve(ROOT, ersatz);
    const grund = pruefeArchivWert(ersatz, plattform);
    if (grund)
      throw new Error(
        `${ARCHIV_UMGEBUNG}=${ersatz} ${grund}; aufgelöst ergäbe er ${aufgeloest}. ` +
          'Nichts abgelegt. Den Wert als absoluten Pfad setzen (UNC mit zwei führenden ' +
          'Backslashes; in der Git-Bash in einfachen Anführungszeichen oder mit Schrägstrichen) ' +
          'oder den Bau über die geführte Release-Vorbereitung starten.',
      );
    return aufgeloest;
  }
  if (fs.existsSync(path.join(__dirname, 'versions-archiv.js'))) {
    throw new Error(
      'Interner Stand: Ein Release-Bau archiviert in das Versions-Archiv am Ablage-Ort. ' +
        'Den Bau über die geführte Release-Vorbereitung starten (node scripts/release-vorbereitung.js) ' +
        `oder ${ARCHIV_UMGEBUNG} auf den Ort setzen, den node scripts/versions-archiv.js ausgibt.`,
    );
  }
  return path.join(ROOT, 'releases');
}

// 4T-001223: Die Artefakt-Namensmuster sind in scripts/artefakt-muster.js
// herausgeschnitten (Datei-Groessen-Budget); die Re-Exporte unten bleiben, weil
// die Muster fachlich zur Archiv-Strecke gehoeren und dort erwartet werden.
const {
  VERSION_RE,
  EXE_PATTERN,
  matchArtefakt,
  NOTES_PATTERN,
  TEMP_EXE_PATTERN,
  TEMP_ARTEFAKT_PATTERN,
  tempStempel,
  tempPlattform,
} = require('./artefakt-muster');

// 4T-003215 (Anforderung 4S-000783, AK9 und AK10): Teilt temporäre Artefakte in
// frische und überholte, je Plattform. Frisch ist, was den jüngsten Stempel
// seiner Plattform trägt; ein jüngerer Bau einer anderen Plattform überholt
// nichts. Anlass vom 2026-12-13: Ein Linux-Bau mit jüngerem Stempel entfernte
// die Dateien des Windows-Baus, weil alle Artefakte gegen den einen jüngsten
// Stempel gehalten wurden. Der Zeitstempel ist zwölfstellig und sortiert als
// Zeichenkette wie als Zeitpunkt.
function teileNachPlattform(namen) {
  const juengsterJe = new Map();
  for (const name of namen) {
    const plattform = tempPlattform(name);
    const stempel = tempStempel(name);
    if (!juengsterJe.has(plattform) || stempel > juengsterJe.get(plattform))
      juengsterJe.set(plattform, stempel);
  }
  const istFrisch = (name) => tempStempel(name) === juengsterJe.get(tempPlattform(name));
  return {
    frisch: namen.filter(istFrisch).sort(),
    ueberholt: namen.filter((name) => !istFrisch(name)).sort(),
  };
}

// Die Stempel einer Namensliste, absteigend und ohne Wiederholung.
function stempelAbsteigend(namen) {
  return [...new Set(namen.map(tempStempel))].sort().reverse();
}

// 4T-000683: Version aus package.json, fuer den Notes-Filter. Ohne lesbare
// package.json gibt es keinen Build und damit auch keine Notes-Kopie.
function pkgVersionAusDatei() {
  try {
    return require('../package.json').version;
  } catch {
    return null;
  }
}

// Liefert true, wenn der lokale Git-Tag v<version> existiert.
function gitTagExists(version) {
  try {
    // 4T-003416: `execSync` läuft über die Wirt-Shell; `windowsHide` gegen deren Fenster.
    const out = execSync(`git tag -l v${version}`, {
      cwd: ROOT,
      encoding: 'utf8',
      windowsHide: true,
    });
    return out.trim() === `v${version}`;
  } catch {
    // Ohne Git-Auskunft lieber NICHT blockieren (z.B. Build ausserhalb
    // eines Klons); der Guard ist eine Zusatzsicherung.
    return false;
  }
}

// 4T-000375: Build-Nummer-Guard. Vergleicht die in build-info.json geschriebene
// Nummer mit der realen Commit-Anzahl des HEAD. Greift nur, wenn die
// Build-Info zur package.json-Version gehoert (Release-Fenster); in der
// laufenden Entwicklung (Versions-Mismatch oder Fallback-Zustand) steigt die
// Funktion ohne Git-Aufruf frueh aus. Liefert null oder eine Fehlermeldung.
function defaultGuardBuildNumber() {
  let info, pkgVersion;
  try {
    info = require('../src/shared/build-info.json');
    pkgVersion = require('../package.json').version;
  } catch {
    return null;
  }
  if (!info || info.version !== pkgVersion || !Number.isInteger(info.buildNumber)) return null;
  let gitCount;
  try {
    const out = execSync('git rev-list --count HEAD', {
      cwd: ROOT,
      encoding: 'utf8',
      windowsHide: true,
    });
    gitCount = parseInt(out.trim(), 10);
  } catch {
    // Ohne Git-Auskunft nicht blockieren (wie der Tag-Guard).
    return null;
  }
  return buildNumberGuardError(info, pkgVersion, gitCount);
}

// Verschiebt eine EXE; X-03 (4T-000182): Fehler pro Datei abfangen (typisch:
// Ziel-EXE laeuft gerade), gesammelt als Exit-Code melden statt halbfertig
// hart abzubrechen. 4T-002624: Quell- und Ziel-Ordner sind für die Prüffälle
// injizierbar; die Meldung nennt den aufgelösten Zielpfad.
function moveFile(name, { von = DIST, nach = archivOrdner() } = {}) {
  const from = path.join(von, name);
  const to = path.join(nach, name);
  if (!fs.existsSync(from)) return true;
  try {
    // K-05 (4T-000309): copy-then-delete statt delete-then-rename. Schlaegt der
    // Transfer fehl, bleibt die vorher archivierte EXE erhalten (delete-then-
    // rename haette sie schon geloescht, bevor renameSync fehlschlug).
    // copyFileSync ueberschreibt ein vorhandenes Ziel.
    fs.copyFileSync(from, to);
    fs.rmSync(from);
    console.log(`archive-build: ${name} -> Versions-Archiv ${to}`);
    return true;
  } catch (err) {
    console.error(
      `archive-build: FEHLER beim Verschieben von ${name} (laeuft die EXE noch?): ${err.message}`,
    );
    return false;
  }
}

// 4T-000658: SHA256 einer bereits archivierten EXE. Die Prüfsumme entsteht im
// Bau-Schritt und nicht am Ablage-Ort, weil sie die Datei beschreiben soll,
// die den Bau-Rechner verlässt; am Ziel gebildet bestätigte sie nur, dass eine
// Datei mit sich selbst identisch ist. Fehlende Datei liefert null (wie
// moveFile ist eine nicht vorhandene Datei kein Fehler).
function sha256OfArchived(name) {
  const file = path.join(archivOrdner(), name);
  if (!fs.existsSync(file)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// 4T-000658: Schreibt je Version eine Sammel-Datei mit den Prüfsummen der
// archivierten EXEs. Ohne Code-Signatur ist sie der einzige Integritäts-
// Nachweis für den Anwender und zugleich Pflichtangabe für eine spätere
// Aufnahme in eine Paketverwaltung. Sammel- statt Einzeldatei, weil ein
// Release beide Varianten trägt und der Inhalt am Stück in den Herkunfts-
// Nachweis am Quellcode-Host übernommen wird. Zeilenformat wie sha256sum:
// Hash, zwei Leerzeichen, Dateiname.
// 4T-001223: Die Artefaktsätze einer Version entstehen seit den Linux-Zielen in
// getrennten Bau-Läufen (Windows-Bau, Container-Bau). Eine vorhandene
// Sammel-Datei wird deshalb fortgeschrieben statt ersetzt: Zeilen fremder
// Dateinamen bleiben stehen, Zeilen der eben archivierten werden erneuert.
// Unverändert gilt, dass nur eine tatsächlich archivierte Datei eine Zeile
// bekommt; die Bestands-Zeilen stammen aus deren früherer Archivierung.
function writeChecksumFiles(names, deps = {}) {
  const hash = deps.hash || sha256OfArchived;
  const write = deps.write || ((file, content) => fs.writeFileSync(file, content, 'utf8'));
  const read =
    deps.read || ((file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null));
  const byVersion = new Map();
  for (const name of names) {
    const version = matchArtefakt(name)[1];
    if (!byVersion.has(version)) byVersion.set(version, []);
    byVersion.get(version).push(name);
  }
  let ok = true;
  for (const [version, files] of byVersion) {
    // Produktnamen-Präfix aus dem Artefakt-Namen übernehmen, damit die Datei
    // neben ihren Artefakten steht; das Muster erlaubt auch die drei Altnamen.
    // 4T-001205: Schnitt an `-<version>` statt `-<version>-`, weil Formate ohne
    // Varianten-Zusatz (AppImage/DMG) direkt nach der Version enden; fuer die
    // Windows-Namen ist die Schnittstelle identisch.
    const prefix = files[0].slice(0, files[0].indexOf(`-${version}`));
    const target = path.join(archivOrdner(), `${prefix}-${version}-SHA256SUMS.txt`);
    const zeilen = new Map();
    try {
      const bestand = read(target);
      if (bestand) {
        for (const zeile of bestand.split('\n')) {
          const treffer = zeile.match(/^([0-9a-f]{64}) {2}(.+)$/);
          if (treffer) zeilen.set(treffer[2], treffer[1]);
        }
      }
    } catch (err) {
      console.error(
        `archive-build: Pruefsummen-Bestand fuer ${version} nicht lesbar: ${err.message}`,
      );
      ok = false;
    }
    for (const name of [...files].sort()) {
      try {
        const digest = hash(name);
        if (digest) zeilen.set(name, digest);
      } catch (err) {
        console.error(`archive-build: Pruefsumme fuer ${name} fehlgeschlagen: ${err.message}`);
        ok = false;
      }
    }
    if (zeilen.size === 0) continue;
    // Sortiert, damit die Datei bei gleichem Bau-Ergebnis gleich aussieht.
    const lines = [...zeilen.keys()].sort().map((name) => `${zeilen.get(name)}  ${name}`);
    try {
      write(target, `${lines.join('\n')}\n`);
      console.log(`archive-build: ${path.basename(target)} -> Versions-Archiv ${target}`);
    } catch (err) {
      console.error(
        `archive-build: Pruefsummen-Datei fuer ${version} fehlgeschlagen: ${err.message}`,
      );
      ok = false;
    }
  }
  return ok;
}

// 4T-000921: Erinnert an den Ablage-Ort eines temporaeren Baus. Steht bewusst am
// Ende des Archivierungs-Schritts und damit am Ende von `npm run build`: Es ist
// das Letzte, was nach einem Bau auf dem Schirm steht.
//
// Genannt wird ausdruecklich der **frische** Stand. Der Ordner sammelt die
// temporaeren Bauten, weil keiner archiviert wird; eine blosse Aufzaehlung
// aller Treffer liesse den Leser raten, welche Datei die eben gebaute ist, und
// die Erinnerung verfehlte damit ihren Zweck. Der Zeitstempel im Namen ist
// zwoelfstellig und sortiert deshalb als Zeichenkette wie als Zeitpunkt.
//
// 4T-003215: Frisch ist der jüngste Bau **je Plattform**, wie beim Aufräumen.
// Der jüngste Windows-Bau neben einem jüngeren Linux-Bau ist kein älterer Stand.
function meldeTemporaere(namen, log = console.log) {
  if (namen.length === 0) return;
  const { frisch, ueberholt } = teileNachPlattform(namen);
  const aeltere = ueberholt.length;

  log(
    'archive-build: TEMPORAERER BAU — nicht archiviert, weil im Versions-Archiv nur Releases stehen.',
  );
  log('archive-build: Zuletzt gebaut, zu finden im Ordner dist/:');
  for (const name of frisch) log(`archive-build:   dist\\${name}`);
  if (aeltere > 0) {
    log(
      `archive-build: Daneben liegen ${aeltere} Datei(en) aelterer temporaerer Staende ` +
        `(${stempelAbsteigend(ueberholt).join(', ')}); sie sind nicht der frische Bau.`,
    );
  }
}

/**
 * 4T-000921: Raeumt verwaiste Blockmaps weg (Anordnung des Product Owners vom
 * 2026-08-07). Eine Blockmap ist eine Beigabe des Setup-Baus; ohne ihre
 * Programmdatei in `dist/` gehoert sie zu einem Bau, den es dort nicht mehr
 * gibt. Genau daran haengt die Regel: **Waise heisst entfernen**, ohne
 * Versions-Vergleich und ohne Namens-Liste, weshalb sie auch die drei
 * Produktnamen der Vorgeschichte ohne Zutun erfasst.
 *
 * Dass sie sich ansammelten, ist ein Rueckstand aus dem Ausbau des
 * Auto-Update-Apparats: Das Aufraeumen alter Blockmaps gab es bereits einmal
 * (Aenderungsprotokoll zu 0.11.0) und ging mit dem Rueckbau verloren. Verbraucht
 * werden sie von nichts mehr; ins Versions-Archiv gehen sie nicht ein.
 *
 * Best effort wie beim Aufraeumen der temporaeren Staende: eine gesperrte Datei
 * wird gemeldet, nicht erzwungen.
 */
function raeumeWaisenBlockmaps(verbleibend, deps = {}) {
  const entfernen = deps.entfernen || ((name) => fs.rmSync(path.join(DIST, name)));
  const log = deps.log || console.log;
  const vorhanden = new Set(verbleibend);
  // 4T-000957: Dieselbe Regel gilt fuer die Release-Hinweise (Entscheidung des
  // Product Owners vom 2026-08-11, Nebenpunkt zu Befund B-06). Ihre Version
  // steht im Dateinamen; kommt sie in keiner verbliebenen Programmdatei vor,
  // gehoert die Datei zu einem Bau, den es hier nicht mehr gibt. Das Muster
  // deckt Release-Bau und temporaeren Bau gleichermassen ab, weil beide ihre
  // Version im Namen fuehren. Im Versions-Archiv gilt weiter der
  // Vollstaendigkeits-Grundsatz; dort wird nichts entfernt.
  // 4T-001205: Programmdateien aller Formate zaehlen (Release- wie T-Bauten);
  // die Version steht bei beiden im Namen.
  const gebauteVersionen = new Set(
    verbleibend
      .filter((name) => matchArtefakt(name) !== null || TEMP_EXE_PATTERN.test(name))
      .map((name) => (name.match(VERSION_RE) || [])[0])
      .filter(Boolean),
  );
  const istWaisenNote = (name) => {
    const treffer = name.match(/^release-notes-(\d+\.\d+\.\d+)\.md$/);
    return !!treffer && !gebauteVersionen.has(treffer[1]);
  };
  const waisen = verbleibend
    .filter(
      (name) =>
        (name.endsWith('.blockmap') && !vorhanden.has(name.slice(0, -'.blockmap'.length))) ||
        istWaisenNote(name),
    )
    .sort();
  const entfernt = [];
  const gescheitert = [];
  for (const name of waisen) {
    try {
      entfernen(name);
      entfernt.push(name);
    } catch (err) {
      gescheitert.push(name);
      log(
        `archive-build: HINWEIS — verwaiste Beigabe ${name} liess sich nicht entfernen: ${err.message}`,
      );
    }
  }
  if (entfernt.length > 0) {
    log(
      `archive-build: ${entfernt.length} verwaiste Beigabe(n) entfernt (Blockmaps und Release-Hinweise) — ` +
        `sie gehoeren zu Bauten, die nicht mehr in dist/ liegen.`,
    );
  }
  return { entfernt, gescheitert };
}

/**
 * 4T-000921: Raeumt ueberholte temporaere Bauten weg (Anordnung des Product
 * Owners vom 2026-08-07). `dist/` traegt laut Konvention nur den aktuellen Bau;
 * weil ein temporaerer Bau nicht archiviert wird, sammelte er sich hier
 * dennoch an — je Bau rund 170 MB, und beim Testen die Frage, welche der
 * Dateien die gemeinte ist.
 *
 * Entfernt wird ausschliesslich, was das Muster eines temporaeren Artefakts
 * trifft **und** einen aelteren Zeitstempel traegt als der juengste Bau
 * **derselben Plattform**; Releases, Zwischenprodukte und der frische Bau jeder
 * Plattform bleiben unberuehrt. Die Blockmap-Beigabe der Setup-Datei geht mit,
 * sonst bliebe sie als Waise liegen.
 *
 * 4T-003215 (Anforderung 4S-000783, AK9 und AK10): Aufgeräumt wird je
 * Plattform, Windows (Setup und Portable samt Blockmap), Linux (AppImage und
 * deb) und macOS (dmg). Ein Linux-Bau, der Minuten nach einem Windows-Bau läuft,
 * trägt den jüngeren Stempel, überholt den Windows-Bau aber nicht; am 2026-12-13
 * kostete das Aufräumen über alle Plattformen hinweg zwei Bauten.
 *
 * Best effort, nie ein Abbruch: Eine laufende Programmdatei ist gesperrt und
 * laesst sich nicht entfernen. Das ist ein Hinweis wert, aber kein Grund, einen
 * gelungenen Bau rot zu machen; die Melde-Funktion nennt die verbliebenen
 * Staende dann ohnehin als solche.
 */
function raeumeTemporaere(entries, deps = {}) {
  const entfernen = deps.entfernen || ((name) => fs.rmSync(path.join(DIST, name)));
  const log = deps.log || console.log;
  const artefakte = entries.filter((name) => TEMP_ARTEFAKT_PATTERN.test(name));
  const { ueberholt } = teileNachPlattform(artefakte);
  if (ueberholt.length === 0) return { entfernt: [], gescheitert: [] };

  const entfernt = [];
  const gescheitert = [];
  for (const name of ueberholt) {
    try {
      entfernen(name);
      entfernt.push(name);
    } catch (err) {
      gescheitert.push(name);
      log(
        `archive-build: HINWEIS — ueberholter temporaerer Bau ${name} liess sich nicht ` +
          `entfernen (laeuft er noch?): ${err.message}`,
      );
    }
  }
  if (entfernt.length > 0) {
    log(
      `archive-build: ${entfernt.length} Datei(en) ueberholter temporaerer Staende entfernt ` +
        `(${stempelAbsteigend(entfernt).join(', ')}); dist/ traegt nur den aktuellen Bau je Plattform.`,
    );
  }
  return { entfernt, gescheitert };
}

// Kopiert die Release-Hinweise der gebauten Version ins Archiv; Ordner wie bei
// moveFile injizierbar, die Meldung nennt den aufgelösten Zielpfad (4T-002624).
function kopiereNotes(name, { von = DIST, nach = archivOrdner() } = {}) {
  try {
    const ziel = path.join(nach, name);
    fs.copyFileSync(path.join(von, name), ziel);
    console.log(`archive-build: ${name} -> Versions-Archiv ${ziel} (Kopie)`);
    return true;
  } catch (err) {
    console.error(`archive-build: Notes-Kopie ${name} fehlgeschlagen: ${err.message}`);
    return false;
  }
}

// Kern-Logik, testbar: entries = Dateinamen in dist/; deps injizierbar.
function archiveBuild(entries, deps = {}) {
  const tagExists = deps.tagExists || gitTagExists;
  const move = deps.move || moveFile;
  const guardBuildNumber = deps.guardBuildNumber || defaultGuardBuildNumber;
  const writeChecksums = deps.writeChecksums || writeChecksumFiles;
  const copyNotes = deps.copyNotes || kopiereNotes;

  // 4T-001205: alle Release-Artefakte (Windows-EXEs plus vorbereitete Formate).
  const exes = entries.filter((name) => matchArtefakt(name) !== null);
  // 4T-000683: Nur die Notes der gebauten Version. In dist/ sammeln sich die
  // Notes-Dateien aller Releases; pauschales Kopieren hat am 2026-07-22 eine
  // Archiv-Fassung mit einer aelteren Probe-Fassung ueberschrieben. Die
  // Release-Strecke beschreibt seit jeher dieses Soll ("die zur
  // package.json-Version passende Notes-Datei").
  const pkgVersion = deps.pkgVersion || pkgVersionAusDatei();
  const notes = entries.filter((name) => {
    const treffer = name.match(NOTES_PATTERN);
    return treffer !== null && treffer[1] === pkgVersion;
  });
  // 4T-000921: Ein temporaerer Bau ruehrt das Versions-Archiv ueberhaupt nicht
  // an — auch nicht mit einer Notes-Kopie. Der erste echte Lauf am 2026-08-07
  // zeigte, warum das ausdruecklich stehen muss: Die EXEs blieben zwar liegen,
  // die Notes-Kopie lief aber weiter und schrieb `release-notes-<version>.md`
  // erneut ins Archiv, weil ihr Filter allein an der package.json-Version
  // haengt. Diesmal war die Datei byte-gleich und nichts ging verloren; die
  // Regel lautet dennoch: In `releases/` steht ausschliesslich, was
  // ausgeliefert wurde.
  //
  // 4T-001028: Ob der Lauf ein temporaerer Bau ist, entscheidet seit der
  // Release-Vorbereitung 1.107.0 (2026-08-13) nicht mehr der Datei-Bestand in
  // dist/, sondern derselbe Umstand, der auch den Bau selbst dazu macht: eine
  // bereits ausgelieferte Versions-Angabe (build-app.js ueber bauAngaben, das
  // die Release-Marken befragt). Aus den Dateinamen allein ist der Fall nicht
  // entscheidbar, weil beide Richtungen denselben Bestand zeigen — ein
  // temporaerer Bau mit Release-Resten und ein Release-Bau mit T-Resten. Die
  // fruehere Namens-Heuristik las jeden Bestand als die erste Richtung: ein
  // liegen gebliebenes T-Artefakt genuegte, um einen frischen Release-Bau
  // unarchiviert zu lassen (Sofort-Abhilfe war das Raeumen von Hand).
  const temporaere = entries.filter((name) => TEMP_EXE_PATTERN.test(name));
  const melde = deps.meldeTemporaere || meldeTemporaere;
  const raeume = deps.raeumeTemporaere || raeumeTemporaere;
  const raeumeWaisen = deps.raeumeWaisenBlockmaps || raeumeWaisenBlockmaps;
  const temporaererLauf = !!pkgVersion && tagExists(pkgVersion);
  if (temporaererLauf) {
    // Erst aufraeumen, dann melden: Die Erinnerung soll den Stand nach dem
    // Aufraeumen beschreiben und nicht Dateien nennen, die es nicht mehr gibt.
    const aufgeraeumt = raeume(entries);
    const uebrig = entries.filter((name) => !aufgeraeumt.entfernt.includes(name));
    raeumeWaisen(uebrig);
    melde(temporaere.filter((name) => uebrig.includes(name)));
    return 0;
  }
  // Release-Lauf mit T-Resten: Sie sind kein Grund mehr, den Lauf anzuhalten,
  // gehoeren aber auch nicht ins Archiv. Ein Hinweis genuegt — dist/ ist
  // Wegwerf-Ausgabe, und ueber ihren Bestand entscheidet der Product Owner.
  if (temporaere.length > 0) {
    console.log(
      `archive-build: HINWEIS — ${temporaere.length} Programmdatei(en) frueherer temporaerer ` +
        'Bauten liegen in dist/; sie gehen nicht ins Versions-Archiv.',
    );
  }

  if (exes.length === 0 && notes.length === 0) {
    console.log('archive-build: nichts zu archivieren.');
    return 0;
  }

  // X-01: Tag-Guard ueber alle gefundenen Artefakt-Versionen.
  for (const name of exes) {
    const version = matchArtefakt(name)[1];
    if (tagExists(version)) {
      console.error(
        `archive-build: ABBRUCH — fuer Version ${version} existiert bereits der ` +
          `Release-Tag v${version}. Die offiziellen EXEs im Versions-Archiv werden nicht ` +
          'ueberschrieben. Vermutlich fehlt der Versions-Bump in package.json.',
      );
      return 1;
    }
  }

  // 4T-000375: Build-Nummer-Guard — Abweichung zwischen build-info.json und der
  // realen Commit-Anzahl (Amend/Nachzuegler) machte die archivierte EXE-Nummer
  // falsch, deshalb Abbruch vor dem Verschieben.
  if (exes.length > 0) {
    const buildNumberError = guardBuildNumber();
    if (buildNumberError) {
      console.error(`archive-build: ABBRUCH — ${buildNumberError}`);
      return 1;
    }
  }

  fs.mkdirSync(archivOrdner(), { recursive: true });
  let ok = true;
  // 4T-000658: nur tatsächlich archivierte EXEs bekommen eine Prüfsumme. Eine
  // fehlgeschlagene Verschiebung darf keinen Nachweis über eine Datei
  // hinterlassen, die so nicht im Versions-Archiv liegt.
  const archived = [];
  for (const name of exes) {
    if (move(name)) archived.push(name);
    else ok = false;
  }
  if (archived.length > 0 && !writeChecksums(archived)) ok = false;
  for (const name of notes) {
    if (!copyNotes(name)) ok = false;
  }
  // Nach dem Verschieben: Die Blockmaps der eben archivierten Programmdateien
  // sind damit ebenfalls Waisen, denn ins Versions-Archiv gehen sie nicht ein.
  raeumeWaisen(entries.filter((name) => !archived.includes(name)));
  return ok ? 0 : 1;
}

function main() {
  if (!fs.existsSync(DIST)) {
    console.log('archive-build: dist/ existiert nicht, nichts zu tun.');
    return;
  }
  const entries = fs.readdirSync(DIST);
  let code;
  try {
    code = archiveBuild(entries);
  } catch (err) {
    console.error(`archive-build: ABBRUCH — ${err.message}`); // 4T-002486
    code = 1;
  }
  if (code !== 0) process.exit(code);
}

if (require.main === module) {
  main();
}

module.exports = {
  archiveBuild,
  // 4T-002624: Abweisung verstümmelter Archiv-Werte und Ablage mit Zielpfad.
  archivOrdner,
  pruefeArchivWert,
  moveFile,
  kopiereNotes,
  writeChecksumFiles,
  meldeTemporaere,
  raeumeTemporaere,
  raeumeWaisenBlockmaps,
  matchArtefakt,
  EXE_PATTERN,
  NOTES_PATTERN,
  TEMP_EXE_PATTERN,
  TEMP_ARTEFAKT_PATTERN,
};
