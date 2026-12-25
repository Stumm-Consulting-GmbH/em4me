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
//                    ein zweites Öffnen mit den Flags des Moduls scheitert mit
//                    `EEXIST` (`O_EXCL`, 4T-003184), ohne `O_EXCL` und nur
//                    lesend mit `EBUSY`; das Entfernen ihres Namens scheitert
//                    mit `EBUSY`; ein zweites Nehmen meldet nach seiner
//                    Wartezeit «belegt». Nach dem Freigeben ist die Datei fort,
//                    und ein erneutes Nehmen gelingt, auch über eine liegen
//                    gebliebene Sperr-Datei ohne Halter hinweg.
//   SPERRE-VERKN-01  4T-003184: die Fälle S1 bis S4 und AK2, AK3 aus
//                    test/unit/schreib-sperre-verknuepfung.test.js an der
//                    Laufzeit der Anwendung. Die Prüfmaschine hat das Recht,
//                    Verknüpfungen anzulegen, der Arbeitsrechner nicht; dort
//                    überspringen sich die Unit-Fälle und sind kein Beleg. Hier
//                    gibt es deshalb kein Überspringen: Fehlt das Recht, ist
//                    der Fall rot. AK2 und AK3 setzen die Verknüpfung genau in
//                    die Lücke zwischen Prüfung (`fs.lstat` auf die Sperr-Datei)
//                    und Öffnen, wie die Unit-Fälle.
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
            let zweitOhneExcl = null;
            let zweitLesend = null;
            let zweitEntfernen = null;
            let zweitNehmen = null;
            if (erst.ok) {
              liegtWaehrend = nfs.existsSync(sperrDatei);
              zweitGriff = versuch(sperre.GRIFF_FLAGS);
              zweitOhneExcl = versuch(sperre.GRIFF_FLAGS & ~nfs.constants.O_EXCL);
              zweitLesend = versuch(nfs.constants.O_RDONLY);
              try {
                nfs.unlinkSync(sperrDatei);
                zweitEntfernen = 'entfernt';
              } catch (err) {
                zweitEntfernen = err.code;
              }
              const zwei = await fassung.nimmSperren([ziel], { wartezeitMs: 300 });
              if (zwei.ok) zwei.freigeben();
              zweitNehmen = zwei.ok ? 'ok' : zwei.reason;
              erst.freigeben();
            }
            const liegtDanach = nfs.existsSync(sperrDatei);
            const wieder = await fassung.nimmSperren([ziel], { wartezeitMs: 0 });
            if (wieder.ok) wieder.freigeben();
            // Liegen gebliebene Sperr-Datei ohne Halter (4S-001262 AK8).
            nfs.writeFileSync(sperrDatei, '');
            const ueberLiegen = await fassung.nimmSperren([ziel], { wartezeitMs: 0 });
            if (ueberLiegen.ok) ueberLiegen.freigeben();
            const liegtNachLiegen = nfs.existsSync(sperrDatei);
            return {
              electron: process.versions.electron,
              node: process.versions.node,
              uv: process.versions.uv,
              griffFassung: fassung === sperre.GRIFF_FASSUNG,
              flags: sperre.GRIFF_FLAGS,
              erstNehmen: erst.ok ? 'ok' : erst.reason,
              liegtWaehrend,
              zweitGriff,
              zweitOhneExcl,
              zweitLesend,
              zweitEntfernen,
              zweitNehmen,
              liegtDanach,
              wiederNehmen: wieder.ok ? 'ok' : wieder.reason,
              ueberLiegenNehmen: ueberLiegen.ok ? 'ok' : ueberLiegen.reason,
              liegtNachLiegen,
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
      expect(ergebnis.zweitGriff).toBe('EEXIST');
      expect(ergebnis.zweitOhneExcl).toBe('EBUSY');
      expect(ergebnis.zweitLesend).toBe('EBUSY');
      expect(ergebnis.zweitEntfernen).toBe('EBUSY');
      expect(ergebnis.zweitNehmen).toBe('busy');
      expect(ergebnis.liegtDanach).toBe(false);
      expect(ergebnis.wiederNehmen).toBe('ok');
      expect(ergebnis.ueberLiegenNehmen).toBe('ok');
      expect(ergebnis.liegtNachLiegen).toBe(false);
    } finally {
      await closeApp(app, userData);
    }
  });

  test('SPERRE-VERKN-01: eine Verknüpfung an der Stelle der Sperr-Datei schont ihr Ziel', async () => {
    test.skip(process.platform !== 'win32', 'nur Windows: unter Linux gilt die leere Fassung');
    const { app, userData } = await launchApp();
    try {
      const ergebnis = await hauptLesen(
        app,
        async (_e, { sperreModul, atomicModul }) => {
          const nfs = process.getBuiltinModule('node:fs');
          const npath = process.getBuiltinModule('node:path');
          const nos = process.getBuiltinModule('node:os');
          const laden = process.getBuiltinModule('node:module').createRequire(sperreModul);
          const sperre = laden(sperreModul);
          const { sperrPfadFuer, SPERR_MARKE } = laden(atomicModul);
          const { O_EXCL } = nfs.constants;
          const mitExcl = sperre.GRIFF_FLAGS | O_EXCL;
          const ohneExcl = sperre.GRIFF_FLAGS & ~O_EXCL;
          const ordner = nfs.mkdtempSync(npath.join(nos.tmpdir(), 'em4me-sperre-verkn-'));
          const istVerknuepfung = (p) => {
            try {
              return nfs.lstatSync(p).isSymbolicLink();
            } catch {
              return false;
            }
          };
          const versuch = (pfad, flags) => {
            try {
              nfs.closeSync(nfs.openSync(pfad, flags));
              return 'gelungen';
            } catch (err) {
              return err.code;
            }
          };
          // Je Fall ein frischer Ordner: Dokument, Stelle der Sperr-Datei, Ziel.
          let nr = 0;
          const fall = () => {
            const d = npath.join(ordner, String(++nr));
            nfs.mkdirSync(d);
            const a = npath.join(d, 'a.md');
            nfs.writeFileSync(a, 'alt');
            return { a, stelle: sperrPfadFuer(a), ziel: npath.join(d, 'wertvoll.txt') };
          };
          // Setzt genau in die Lücke ein: nach der Antwort der Prüfung, vor dem
          // Öffnen. Der Baustein ruft `fs.lstat` zur Aufrufzeit.
          const sperreMitEinsatz = async (a, einsetzen) => {
            const echt = nfs.lstat;
            let eingesetzt = false;
            nfs.lstat = (p, ...rest) => {
              const rueckruf = rest.pop();
              return echt(p, ...rest, (err, st) => {
                if (!eingesetzt && String(p).endsWith(SPERR_MARKE)) {
                  eingesetzt = true;
                  einsetzen();
                }
                rueckruf(err, st);
              });
            };
            try {
              const r = await sperre.GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 0 });
              if (r.ok) r.freigeben();
            } finally {
              nfs.lstat = echt;
            }
            return eingesetzt;
          };
          try {
            const aus = {
              electron: process.versions.electron,
              flagsMitExcl: (sperre.GRIFF_FLAGS & O_EXCL) === O_EXCL,
            };
            {
              const { ziel } = fall();
              const probe = `${ziel}.probe`;
              try {
                nfs.symlinkSync(ziel, probe, 'file');
                nfs.unlinkSync(probe);
                aus.recht = true;
              } catch (err) {
                aus.recht = err.code;
              }
            }
            if (aus.recht !== true) return aus;
            {
              const { stelle, ziel } = fall();
              nfs.writeFileSync(ziel, 'wertvoll');
              nfs.symlinkSync(ziel, stelle, 'file');
              aus.s1Oeffnen = versuch(stelle, ohneExcl);
              aus.s1ZielDa = nfs.existsSync(ziel);
              aus.s1Verknuepfung = istVerknuepfung(stelle);
            }
            {
              const { stelle, ziel } = fall();
              nfs.symlinkSync(ziel, stelle, 'file');
              const fd = nfs.openSync(stelle, ohneExcl);
              aus.s2ZielWaehrend = nfs.existsSync(ziel);
              nfs.closeSync(fd);
              aus.s2ZielDanach = nfs.existsSync(ziel);
            }
            {
              const { stelle, ziel } = fall();
              nfs.writeFileSync(ziel, 'wertvoll');
              nfs.symlinkSync(ziel, stelle, 'file');
              aus.s3Oeffnen = versuch(stelle, mitExcl);
              aus.s3Ziel = nfs.readFileSync(ziel, 'utf8');
            }
            {
              const { stelle, ziel } = fall();
              nfs.symlinkSync(ziel, stelle, 'file');
              const fd = nfs.openSync(stelle, mitExcl);
              aus.s4ZielWaehrend = nfs.existsSync(ziel);
              nfs.closeSync(fd);
              aus.s4ZielDanach = nfs.existsSync(ziel);
              aus.s4Verknuepfung = istVerknuepfung(stelle);
            }
            {
              const { a, stelle, ziel } = fall();
              nfs.writeFileSync(ziel, 'wertvoll');
              aus.ak2Eingesetzt = await sperreMitEinsatz(a, () =>
                nfs.symlinkSync(ziel, stelle, 'file'),
              );
              aus.ak2Ziel = nfs.existsSync(ziel) ? nfs.readFileSync(ziel, 'utf8') : null;
            }
            {
              const { a, stelle, ziel } = fall();
              aus.ak3Eingesetzt = await sperreMitEinsatz(a, () =>
                nfs.symlinkSync(ziel, stelle, 'file'),
              );
              aus.ak3ZielDa = nfs.existsSync(ziel);
            }
            return aus;
          } finally {
            nfs.rmSync(ordner, { recursive: true, force: true });
          }
        },
        {
          sperreModul: await hauptModulPfad(app, SPERRE),
          atomicModul: await hauptModulPfad(app, ATOMIC),
        },
      );
      console.log('SPERRE-VERKN ' + JSON.stringify(ergebnis));
      // Kein Überspringen: ohne das Recht ist der Fall kein Beleg und deshalb rot.
      expect(ergebnis.recht).toBe(true);
      expect(ergebnis.flagsMitExcl).toBe(true);
      // S1, S2: ohne O_EXCL folgt das Öffnen der Verknüpfung, das Schließen
      // löscht das Ziel; das begründet den Weg.
      expect(ergebnis.s1Oeffnen).toBe('gelungen');
      expect(ergebnis.s1ZielDa).toBe(false);
      expect(ergebnis.s1Verknuepfung).toBe(true);
      expect(ergebnis.s2ZielWaehrend).toBe(true);
      expect(ergebnis.s2ZielDanach).toBe(false);
      // S3, S4: mit O_EXCL bleibt ein vorhandenes Ziel; ein fehlendes entsteht
      // nur für die Dauer des Griffs.
      expect(ergebnis.s3Oeffnen).toBe('EEXIST');
      expect(ergebnis.s3Ziel).toBe('wertvoll');
      expect(ergebnis.s4ZielWaehrend).toBe(true);
      expect(ergebnis.s4ZielDanach).toBe(false);
      expect(ergebnis.s4Verknuepfung).toBe(true);
      // AK2 (vor der Behebung rot) und AK3 (Zustands-Fall).
      expect(ergebnis.ak2Eingesetzt).toBe(true);
      expect(ergebnis.ak2Ziel).toBe('wertvoll');
      expect(ergebnis.ak3Eingesetzt).toBe(true);
      expect(ergebnis.ak3ZielDa).toBe(false);
    } finally {
      await closeApp(app, userData);
    }
  });
});
