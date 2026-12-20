// 4T-002923 (Epic 3E-000451): Wächter für die kurze Schreib-Sperre an der
// ausgelieferten Laufzeit der Anwendung (AK7).
//
// **Was die Datei festhält.** Die kurze Schreib-Sperre öffnet unter Windows
// eine Sperr-Datei neben dem Dokument mit dem exklusiven Griff
// (`UV_FS_O_EXLOCK`, 0x10000000) und mit Löschen beim Schließen
// (`UV_FS_O_TEMPORARY`, 0x40). Beide Zahlenwerte stehen im Code von
// src/main/documents/schreib-sperre.js, weil `fs.constants` sie nicht führt.
// Ob die Laufzeit sie auswertet, entscheidet libuv in der Node-Fassung von
// Electron; reines Node auf dem Rechner beweist dafür nichts. Eine neue
// Electron-Fassung, die einen der Werte überginge, ließe zwei Instanzen still
// gleichzeitig vergleichen und ersetzen; die Unit-Fälle unter reinem Node
// blieben grün.
//
//   SPERRE-GRIFF-01  Mit dem Modul der Anwendung genommen, liegt die Sperr-Datei;
//                    ein zweites Öffnen, exklusiv wie nur lesend, scheitert mit
//                    `EBUSY`; ein zweites Nehmen meldet nach seiner Wartezeit
//                    «belegt». Nach dem Freigeben ist die Datei fort, und ein
//                    erneutes Nehmen gelingt.
//
// **Nur unter Windows.** Unter Linux gilt die leere Fassung (Entscheidung des
// Auftraggebers vom 2026-11-26); dort ist nichts festzuhalten. Der Fall läuft
// in der Windows-Prüfmaschine auf deren eigener Platte, nie am Rechner.
//
// **Vorbild.** Die Wegwerf-Prüfung vom 2026-11-26 (Abschnitt «Laufzeit der
// Anwendung, Ergebnis» in 4T-002923) prüfte den Zahlenwert mit einer eigenen
// Datei; dieser Fall nimmt die Sperre über das Modul selbst, damit genau die
// Werte des Moduls geprüft sind (Plan-Punkt 3). Das Modul wird im Hauptprozess
// über `createRequire` geladen, unter dem Pfad, unter dem es dort läuft
// (`hauptModulPfad`, 4T-003220): gegen die Programmdatei also das gepackte Modul
// und nicht das des Repositoriums.
'use strict';

const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { hauptLesen, hauptModulPfad } = require('../helpers/haupt-zugriff');

const SPERRE = 'src/main/documents/schreib-sperre.js';
const ATOMIC = 'src/main/documents/atomic-write.js';

test.describe('4T-002923: kurze Schreib-Sperre an der Laufzeit der Anwendung', () => {
  test('SPERRE-GRIFF-01: exklusiver Griff hält, Löschen beim Schließen wirkt', async () => {
    test.skip(process.platform !== 'win32', 'nur Windows: unter Linux gilt die leere Fassung');
    const { app, userData } = await launchApp();
    try {
      // Der Rumpf räumt selbst auf und legt seinen Ordner neu an; ein zweiter
      // Aufruf durch hauptLesen nach verlorener Rückmeldung schadet nicht.
      const ergebnis = await hauptLesen(
        app,
        async (_e, { sperreModul, atomicModul }) => {
          const nfs = process.getBuiltinModule('node:fs');
          const npath = process.getBuiltinModule('node:path');
          const nos = process.getBuiltinModule('node:os');
          const laden = process.getBuiltinModule('node:module').createRequire(sperreModul);
          const sperre = laden(sperreModul);
          const { sperrPfadFuer } = laden(atomicModul);
          const ordner = nfs.mkdtempSync(npath.join(nos.tmpdir(), 'em4me-sperre-griff-'));
          try {
            const ziel = npath.join(ordner, 'probe.md');
            nfs.writeFileSync(ziel, 'Probe\n');
            const sperrDatei = sperrPfadFuer(ziel);
            const versuch = (flags) => {
              try {
                nfs.closeSync(nfs.openSync(sperrDatei, flags));
                return 'offen';
              } catch (err) {
                return err.code;
              }
            };
            const fassung = sperre.fassungFuerPlattform();
            const erst = await fassung.nimmSperren([ziel], { wartezeitMs: 0 });
            let liegtWaehrend = false;
            let zweitGriff = null;
            let zweitLesend = null;
            let zweitNehmen = null;
            if (erst.ok) {
              liegtWaehrend = nfs.existsSync(sperrDatei);
              zweitGriff = versuch(sperre.GRIFF_FLAGS);
              zweitLesend = versuch(nfs.constants.O_RDONLY);
              const zwei = await fassung.nimmSperren([ziel], { wartezeitMs: 300 });
              if (zwei.ok) zwei.freigeben();
              zweitNehmen = zwei.ok ? 'ok' : zwei.reason;
              erst.freigeben();
            }
            const liegtDanach = nfs.existsSync(sperrDatei);
            const wieder = await fassung.nimmSperren([ziel], { wartezeitMs: 0 });
            if (wieder.ok) wieder.freigeben();
            return {
              electron: process.versions.electron,
              node: process.versions.node,
              uv: process.versions.uv,
              griffFassung: fassung === sperre.GRIFF_FASSUNG,
              flags: sperre.GRIFF_FLAGS,
              erstNehmen: erst.ok ? 'ok' : erst.reason,
              liegtWaehrend,
              zweitGriff,
              zweitLesend,
              zweitNehmen,
              liegtDanach,
              wiederNehmen: wieder.ok ? 'ok' : wieder.reason,
            };
          } finally {
            nfs.rmSync(ordner, { recursive: true, force: true });
          }
        },
        {
          sperreModul: await hauptModulPfad(app, SPERRE),
          atomicModul: await hauptModulPfad(app, ATOMIC),
        },
      );
      console.log('SPERRE-GRIFF ' + JSON.stringify(ergebnis));
      expect(ergebnis.griffFassung).toBe(true);
      expect(ergebnis.erstNehmen).toBe('ok');
      expect(ergebnis.liegtWaehrend).toBe(true);
      expect(ergebnis.zweitGriff).toBe('EBUSY');
      expect(ergebnis.zweitLesend).toBe('EBUSY');
      expect(ergebnis.zweitNehmen).toBe('busy');
      expect(ergebnis.liegtDanach).toBe(false);
      expect(ergebnis.wiederNehmen).toBe('ok');
    } finally {
      await closeApp(app, userData);
    }
  });
});
