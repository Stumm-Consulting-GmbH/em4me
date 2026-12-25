// 4T-002923 (Story 4S-001262, Epic 3E-000451): Der Kindprozess der Prüfungen
// in `schreib-sperre.test.js`, eine zweite Instanz in reinem Node.
//
// Er nimmt die Sperre einer Datei mit der Fassung des Moduls und hält sie, bis
// der Eltern-Prozess «freigeben» schickt. Auf «schreiben» schreibt er unter der
// Sperre einen Inhalt in die Datei. Ein hartes Ende (`kill`) stellt den Absturz
// nach: Kein Freigeben, das Betriebssystem schließt den Griff.
//
// Aufruf über `fork`: `schreib-sperre-helfer.js <Datei> <griff|ohne-exklusiv>`.
// Eine Prüfdatei ist das nicht; vitest sammelt nur `*.test.js`.
'use strict';

const fs = require('node:fs');
const {
  erzeugeGriffFassung,
  GRIFF_FLAGS,
  O_EXLOCK,
} = require('../../src/main/documents/schreib-sperre.js');

const ziel = process.argv[2];
// Rot-Probe: dieselbe Fassung ohne den exklusiven Griff und ohne `O_EXCL`
// (4T-003184).
const fassung =
  process.argv[3] === 'ohne-exklusiv'
    ? erzeugeGriffFassung({ flags: GRIFF_FLAGS & ~O_EXLOCK & ~fs.constants.O_EXCL })
    : erzeugeGriffFassung();

// Ohne Eltern-Prozess gibt es niemanden, der freigibt: Ende statt Waise.
process.on('disconnect', () => process.exit(0));

fassung.nimmSperren([ziel], { wartezeitMs: 0 }).then(
  (sperre) => {
    process.on('message', (nachricht) => {
      if (nachricht.art === 'schreiben') {
        fs.writeFileSync(ziel, nachricht.inhalt, 'utf8');
        process.send({ art: 'geschrieben' });
      } else if (nachricht.art === 'freigeben') {
        if (sperre.ok) sperre.freigeben();
        process.send({ art: 'frei' });
      } else if (nachricht.art === 'ende') {
        process.exit(0);
      }
    });
    process.send({ art: 'gehalten', ok: sperre.ok });
  },
  (err) => {
    process.send({ art: 'fehler', meldung: String(err && err.message) });
    process.exit(1);
  },
);
