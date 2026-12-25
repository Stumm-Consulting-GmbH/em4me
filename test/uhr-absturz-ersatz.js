// 4T-003303: Ersatz-Programm für den Uhr-Absturz der Node-Werkzeuge.
//
// Der echte Absturz («Assertion failed: new_time >= loop->time», libuv
// win/core.c) ist nicht auf Abruf auslösbar. Das Ersatz-Programm gibt die
// Meldung auf der Fehler-Ausgabe aus und endet mit dem Rückgabewert des echten
// Falls, unter Windows 3221226505 (0xC0000409), unter Linux 134 (Abbruch durch
// SIGABRT, wie ihn die Shell meldet). Es zählt seine Starts in einer Datei
// neben sich und stürzt bei den ersten `abstuerze` Starts ab; danach endet es
// mit `danach` (Vorgabe 0). Mit `schreibe` legt es vor dem Absturz eine Datei
// an, für die Variante «Absturz nach dem Schreiben».
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

export const UHR_MELDUNG_ZEILE =
  'Assertion failed: new_time >= loop->time, file c:\\ws\\deps\\uv\\src\\win\\core.c, line 327';
export const UHR_RUECKGABE = process.platform === 'win32' ? 3221226505 : 134;

/**
 * Legt das Ersatz-Programm an.
 *
 * @param {string} ordner Ziel-Ordner (Wegwerf).
 * @param {{name?: string, abstuerze?: number, danach?: number,
 *   stdout?: string, stderr?: string, schreibe?: {pfad: string, inhalt: string}}} [art]
 *   `stdout` und `stderr` gibt jeder Start vor dem Ende aus.
 * @returns {{pfad: string, starts: () => number}}
 */
export function legeErsatzAn(ordner, art = {}) {
  const pfad = path.join(ordner, art.name || 'uhr-ersatz.cjs');
  const zaehler = `${pfad}.starts`;
  const vorgabe = {
    zaehler,
    abstuerze: art.abstuerze ?? 1,
    danach: art.danach ?? 0,
    stdout: art.stdout || '',
    stderr: art.stderr || '',
    schreibe: art.schreibe || null,
    meldung: UHR_MELDUNG_ZEILE,
    rueckgabe: UHR_RUECKGABE,
  };
  const quelltext = `'use strict';
const fs = require('node:fs');
const v = ${JSON.stringify(vorgabe)};
const n = (fs.existsSync(v.zaehler) ? Number(fs.readFileSync(v.zaehler, 'utf8')) : 0) + 1;
fs.writeFileSync(v.zaehler, String(n));
if (v.schreibe) fs.writeFileSync(v.schreibe.pfad, v.schreibe.inhalt);
if (v.stdout) process.stdout.write(v.stdout);
if (v.stderr) process.stderr.write(v.stderr);
if (n <= v.abstuerze) {
  process.stderr.write(v.meldung + '\\n');
  process.exit(v.rueckgabe);
}
process.exit(v.danach);
`;
  fs.writeFileSync(pfad, quelltext, 'utf8');
  return {
    pfad,
    starts: () => (fs.existsSync(zaehler) ? Number(fs.readFileSync(zaehler, 'utf8')) : 0),
  };
}
