// 4T-001222 (Epic 3E-000122): Linux-Bau im Docker-Container.
//
// PO-Entscheidung vom 2026-08-26: Linux-Targets entstehen von Windows aus im
// Referenz-Image von electron-builder (electronuserland/builder), nicht in
// einer selbst gepflegten Umgebung. Dieser Wrapper kapselt den
// docker-run-Aufruf: das Repositorium als /project, node_modules als
// benanntes Volume je Clone (die Linux-Binaries dürfen die
// Windows-Installation nicht überschreiben), die Electron-Caches als
// gemeinsame Volumes je Rechner. Im Container laufen npm install, der
// Renderer-Bau und der ziel-neutrale Build-Wrapper (scripts/build-app.js);
// node_modules/.bin gehört dort ausdrücklich in den PATH, weil der
// Direkt-Aufruf — anders als ein npm-Skript — ihn nicht mitbringt.
// Argumente werden unverändert an build-app.js durchgereicht; ohne Argumente
// entstehen die konfigurierten Linux-Ziele (--linux, seit 4T-001223 AppImage
// und deb), das entpackte Probe-Ziel bleibt über `--linux dir` erreichbar.
'use strict';

const path = require('node:path');
const { execSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
// Node-Parität zum Bestand (22.x); ein Major-Wechsel folgt dem Node-Entscheid
// aller Rechner gemeinsam (Konzept «Verteiltes Arbeitsmodell», Kapitel 5).
const IMAGE = 'electronuserland/builder:22';

// 4T-003215 (Anforderung 4S-000783, AK10): Der Bau-Zeitpunkt im Dateinamen eines
// temporären Baus ist Ortszeit (Entscheidung des Product Owners vom 2026-08-07).
// Der Container lief bis dahin in UTC und stempelte im Winter eine Stunde früher
// als ein Windows-Bau zur selben Zeit. Er bekommt deshalb die Zeitzone des
// Rechners als Umgebungs-Variable TZ. Liefert der Rechner keinen gültigen Namen,
// gibt die Funktion null zurück, und der Bau bricht ab, statt in UTC zu stempeln.
// Zugelassen sind nur Zeichen eines IANA-Namens (etwa `Europe/Zurich`,
// `Etc/GMT+5`), weil der Wert in die Befehlszeile von docker run eingeht;
// `Etc/Unknown` ist die Antwort von ICU, wenn es die Zeitzone nicht kennt.
const ZEITZONEN_NAME = /^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/;
function zeitzoneDesRechners(auskunft = () => Intl.DateTimeFormat().resolvedOptions().timeZone) {
  let name;
  try {
    name = auskunft();
  } catch {
    return null;
  }
  if (typeof name !== 'string' || !ZEITZONEN_NAME.test(name) || name === 'Etc/Unknown') return null;
  return name;
}

// Setzt den docker-run-Aufruf zusammen; rein, damit er ohne Docker prüfbar ist.
// `ziele` sind die durchgereichten Argumente an build-app.js.
function dockerAufruf({ root, ziele, zeitzone }) {
  if (!zeitzone) throw new Error('Ohne Zeitzone des Rechners entsteht kein Linux-Bau.');
  const slot = path.basename(root).replace(/[^A-Za-z0-9_.-]/g, '-');
  const zielText = ziele.join(' ') || '--linux';
  const kommandos = [
    'git config --global --add safe.directory /project',
    'cd /project',
    'export PATH=/project/node_modules/.bin:$PATH',
    'npm install --no-audit --no-fund',
    'npm run build:renderer',
    `node scripts/build-app.js ${zielText}`,
  ].join(' && ');
  return [
    'docker run --rm',
    `-e TZ=${zeitzone}`,
    `-v "${root}:/project"`,
    `-v em4me-node-modules-${slot}:/project/node_modules`,
    '-v em4me-electron-cache:/root/.cache/electron',
    '-v em4me-electron-builder-cache:/root/.cache/electron-builder',
    IMAGE,
    `/bin/bash -c "${kommandos}"`,
  ].join(' ');
}

// 4T-003215: Aufruf, Zeitzonen-Auskunft, Meldung und Beenden sind für die
// Prüffälle einspritzbar; ohne Angaben gilt der Bestand.
function main(deps = {}) {
  const exec = deps.exec || execSync;
  const fehler = deps.fehler || console.error;
  const beenden = deps.beenden || ((code) => process.exit(code));
  const argumente = deps.argumente || process.argv.slice(2);

  const zeitzone = zeitzoneDesRechners(deps.zeitzoneAuskunft);
  if (!zeitzone) {
    fehler(
      'build-linux-docker: ABBRUCH — die Zeitzone des Rechners ist nicht ermittelbar. Der ' +
        'Container stempelte den Dateinamen sonst in UTC statt in Ortszeit, und das Aufräumen ' +
        'hielte einen Bau einer anderen Zeitzone für überholt (Konzept «Release-Strecke», Kapitel 5).',
    );
    beenden(1);
    return;
  }

  try {
    exec('docker --version', { stdio: 'ignore', windowsHide: true });
  } catch {
    fehler(
      'build-linux-docker: ABBRUCH — Docker ist nicht verfügbar. Der Linux-Bau läuft im ' +
        'Container (Konzept «Verteiltes Arbeitsmodell», Kapitel 5, Voraussetzungen je Rechner).',
    );
    beenden(1);
    return;
  }

  exec(dockerAufruf({ root: ROOT, ziele: argumente, zeitzone }), {
    cwd: ROOT,
    stdio: 'inherit',
    windowsHide: true,
  });
}

if (require.main === module) {
  main();
}

module.exports = { main, zeitzoneDesRechners, dockerAufruf };
