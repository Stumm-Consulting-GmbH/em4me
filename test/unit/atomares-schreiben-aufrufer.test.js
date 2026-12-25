// 4T-001435 (Story 4S-000868, Epic 3E-000248): Wächter über die Schreibwege
// des Haupt-Prozesses.
//
// Die Zusicherung «ganz oder gar nicht» gilt erst, wenn sie überall gilt. Eine
// einzige übersehene Schreibstelle ist genau die, an der später eine Datei
// zerreißt, und sie ist von außen nicht von den umgestellten zu unterscheiden.
// Ohne diesen Wächter wächst der alte Weg zurück, sobald jemand eine neue
// Funktion baut: `fs.writeFile` ist der naheliegende Griff, und nichts an ihm
// sieht falsch aus.
//
// DIE REGEL, und warum sie zwei Wege zulässt:
//
//   Wer eine Datei ERSETZT, nimmt den gemeinsamen Weg aus atomic-write.js.
//   Wer eine Datei EXKLUSIV ANLEGT (`flag: 'wx'`), darf `fs.writeFile` nehmen:
//   Dort ist das Anlegen selbst schon die Zusicherung, denn die Datei entsteht
//   ganz oder gar nicht, und es gibt keinen alten Inhalt, der verloren gehen
//   könnte. Genau elf Stellen im Bestand arbeiten so (zehn bis 4T-001731).
//
// Muster: save-guard-aufrufer.test.js, einschließlich der Argument-Zerlegung
// über einen Klammer-Zähler statt über einen regulären Ausdruck — ein Aufruf
// enthält selbst Klammern und Objekt-Literale.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BESTAND_ZEITLIMIT } from '../zeitlimits.js';

// 4T-001632: Diese Pruefung liest einen Baum des Repositoriums im Rumpf
// ihrer Prueffaelle und faellt damit unter testTimeout. Gemessen am
// 2026-09-09 vom Lese-Ort-Waechter (scripts/lese-ort-regel.js); die Regel
// steht in test/README.md, Abschnitt "Bestands-Lesungen gehoeren in den
// Modulkopf".
vi.setConfig({ testTimeout: BESTAND_ZEITLIMIT });

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAIN = path.join(WURZEL, 'src', 'main');

// Der gemeinsame Schreibweg selbst: Er IST die Schattenkopie samt Umbenennen
// und kann sich nicht über sich selbst schreiben.
const AUSNAHMEN = [path.join('documents', 'atomic-write.js')];

function jsDateien(verzeichnis) {
  const gefunden = [];
  for (const eintrag of fs.readdirSync(verzeichnis, { withFileTypes: true })) {
    const voll = path.join(verzeichnis, eintrag.name);
    if (eintrag.isDirectory()) gefunden.push(...jsDateien(voll));
    else if (eintrag.name.endsWith('.js')) gefunden.push(voll);
  }
  return gefunden;
}

// Argumentliste eines Aufrufs ab der öffnenden Klammer, mit Klammer-Zähler.
function argumentListe(text, abIndex) {
  let tiefe = 0;
  for (let i = abIndex; i < text.length; i++) {
    const z = text[i];
    if (z === '(') tiefe += 1;
    else if (z === ')') {
      tiefe -= 1;
      if (tiefe === 0) return text.slice(abIndex + 1, i);
    }
  }
  return text.slice(abIndex);
}

const AUFRUF = /\bwriteFile(Sync)?\s*\(/g;

// Liefert die ersetzenden Schreibaufrufe einer Datei, also alle ohne `wx`.
export function ersetzendeAufrufe(quelltext) {
  const treffer = [];
  for (const m of quelltext.matchAll(AUFRUF)) {
    const start = m.index + m[0].length - 1;
    // Kommentarzeilen zählen nicht: Der Bestand erklärt den alten Weg an
    // mehreren Stellen in Prosa, und ein Wächter, der Erklärungen meldet,
    // wird abgeschaltet.
    const zeilenAnfang = quelltext.lastIndexOf('\n', m.index) + 1;
    const vorText = quelltext.slice(zeilenAnfang, m.index);
    if (/(^|\s)(\/\/|\*)/.test(vorText)) continue;

    const argumente = argumentListe(quelltext, start);
    if (/flag:\s*'wx'/.test(argumente)) continue;
    const zeile = quelltext.slice(0, m.index).split('\n').length;
    treffer.push({ zeile, text: argumente.replace(/\s+/g, ' ').trim().slice(0, 80) });
  }
  return treffer;
}

describe('Schreibwege des Haupt-Prozesses: kein direktes Ersetzen', () => {
  it('kein Modul unter src/main ersetzt eine Datei am gemeinsamen Weg vorbei', () => {
    const befunde = [];
    for (const datei of jsDateien(MAIN)) {
      const rel = path.relative(MAIN, datei);
      if (AUSNAHMEN.includes(rel)) continue;
      for (const t of ersetzendeAufrufe(fs.readFileSync(datei, 'utf8'))) {
        befunde.push(`${rel.split(path.sep).join('/')}:${t.zeile} — ${t.text}`);
      }
    }
    expect(
      befunde,
      'Direktes Ersetzen am gemeinsamen Weg vorbei. Wer eine Datei ersetzt, nimmt ' +
        'ersetzeDatei bzw. ersetzeDateiOderWirf aus documents/atomic-write.js; wer sie ' +
        `exklusiv anlegt, nimmt fs.writeFile mit flag 'wx':\n${befunde.join('\n')}`,
    ).toEqual([]);
  });

  // Die Gegenprobe hält den Wächter ehrlich: Ein Wächter, der nichts findet,
  // weil sein Muster nicht greift, ist von einem sauberen Bestand nicht zu
  // unterscheiden (Fehlerklasse L11: Konfiguration statt Wirkung).
  it('meldet einen eingefügten Verstoß', () => {
    const verstoss = `
      async function speichern(pfad, text) {
        await fs.writeFile(pfad, text, { encoding: 'utf8' });
      }
    `;
    const gefunden = ersetzendeAufrufe(verstoss);
    expect(gefunden).toHaveLength(1);
    expect(gefunden[0].text).toContain('pfad, text');
  });

  it('meldet auch die synchrone Fassung', () => {
    const verstoss = `fs.writeFileSync(pfad, text, 'utf8');`;
    expect(ersetzendeAufrufe(verstoss)).toHaveLength(1);
  });

  it('laesst das exklusive Anlegen durch', () => {
    const erlaubt = `await fs.writeFile(ziel, '', { encoding: 'utf8', flag: 'wx' });`;
    expect(ersetzendeAufrufe(erlaubt)).toEqual([]);
  });

  it('laesst das exklusive Anlegen auch mehrzeilig durch', () => {
    const erlaubt = `
      await fs.writeFile(bookSettingsPathFor(bookDir), serializeBookContainer(container), {
        encoding: 'utf8',
        flag: 'wx',
      });
    `;
    expect(ersetzendeAufrufe(erlaubt)).toEqual([]);
  });

  it('meldet eine Erwaehnung in einem Kommentar nicht', () => {
    const prosa = `
      // Bewusst kein fs.cp: der Weg ueber readFile/writeFile(ziel, daten) ist
      // aus der asar heraus zuverlaessig.
    `;
    expect(ersetzendeAufrufe(prosa)).toEqual([]);
  });

  // Der Bestand nach der Umstellung: genau die exklusiven Anlagen bleiben.
  // Wächst diese Zahl, ist das kein Fehler, sondern eine Frage — deshalb steht
  // sie hier und nicht als Obergrenze im Wächter oben.
  //
  // **Die Frage ist am 2026-09-18 mit 4T-001731 (Epic 3E-000306) einmal
  // gestellt und beantwortet worden: 10 auf 11.** Hinzugekommen ist die
  // Begleitdatei der Datei-Kopie im Bereichs-Panel
  // (`src/main/ipc/area-copy.js`, `kopiereBegleitdatei`). Sie erfüllt die
  // Bedingung des zugelassenen Wegs in ihrem Kern: Am Ziel-Pfad liegt nichts —
  // die Datei-Kopie selbst ist unmittelbar davor mit `COPYFILE_EXCL`
  // entstanden, wäre der Name belegt gewesen, hätte sie die nächste Nummer
  // genommen —, es gibt also keinen alten Inhalt, der verloren gehen könnte.
  // Das `wx` ist hier nicht die bequemere Schreibweise, sondern die zweite
  // Absicherung genau dieser Aussage: Fände es doch eine Datei vor, wäre die
  // Annahme falsch, und dann soll der Vorgang scheitern statt fremde
  // Begleitdaten zu ersetzen. Ein Weg über `ersetzeDateiOderWirf` wäre hier
  // gerade das Schwächere — er würde ersetzen, wo nichts zu ersetzen ist, und
  // die Kollision stillschweigend gewinnen.
  //
  // 4T-001806 (Epic 3E-000292): elf auf zwölf. Die Frage ist ein zweites Mal
  // gestellt und beantwortet — das Einlesen einer JSON-Canvas-Datei legt ein
  // Dokument neben der gewählten Datei an und darf dabei **nie** ein
  // bestehendes überschreiben (Akzeptanzkriterium AK5 des Tasks). Das
  // exklusive Anlegen ist genau die Zusicherung, die dort gebraucht wird: Es
  // hält den Abstand auch dann, wenn zwischen der Namens-Suche und dem
  // Schreiben jemand anders geschrieben hat.
  //
  // 4T-001787 (Epic 3E-000255): Die elfte ist der Sperr-Speicher der Datenbank
  // (`src/main/database/lock-store.js`). Die Frage ist beantwortet: Das exklusive
  // Anlegen ist dort kein Schreibweg, der auch ersetzend sein könnte, sondern der
  // Zweck selbst, denn das Anlegen der Sperr-Datei IST die Prüfung, ob die Sperre
  // frei war.
  //
  // Rebase des Zuges 3E-000314 auf das Release 1.139.0 am 2026-09-20: Beide
  // Seiten hatten unabhängig voneinander 10 auf 11 gezählt; vereinigt sind es
  // 12. Kein neuer Grund, sondern die Summe beider beantworteter Fragen.
  //
  // 4T-001823 (Epic 3E-000254): Die Klammer des Absichts-Protokolls
  // (`src/main/database/intent-log.js`) legt ihr Protokoll exklusiv an, weil zwei
  // Prozesse nie dasselbe Protokoll schreiben dürfen, auch nicht bei einem
  // Fehler der Vorgangs-Kennung, die den Namen bildet. Die Zahl wächst dadurch
  // NICHT: Die Klammer ruft die eine exklusive Schreib-Stelle des
  // Sperr-Speichers, `schreibeExklusiv` in `lock-store.js`, und schreibt kein
  // zweites `wx`. Gezählt werden Schreib-Stellen, nicht ihre Benutzer.
  //
  // 4T-001824 (Epic 3E-000254): Die Aufräum-Sperre eines liegengebliebenen
  // Protokolls ist eine Sperre der fünften Art und entsteht über die
  // Sperr-Verwaltung, also über dieselbe exklusive Stelle des Sperr-Speichers.
  // Der Wiederanlauf (`src/main/database/intent-recovery.js`) schreibt kein
  // eigenes `wx`; die Zahl bleibt zwölf.
  it('haelt die Zahl der exklusiven Anlagen fest', () => {
    let anlagen = 0;
    for (const datei of jsDateien(MAIN)) {
      const quelltext = fs.readFileSync(datei, 'utf8');
      for (const m of quelltext.matchAll(AUFRUF)) {
        const start = m.index + m[0].length - 1;
        const zeilenAnfang = quelltext.lastIndexOf('\n', m.index) + 1;
        if (/(^|\s)(\/\/|\*)/.test(quelltext.slice(zeilenAnfang, m.index))) continue;
        if (/flag:\s*'wx'/.test(argumentListe(quelltext, start))) anlagen += 1;
      }
    }
    // Rebase des Zuges 3E-000314 auf das Release 1.140.0 am 2026-09-24: Das
    // Release zählte 11 auf 12 (JSON-Canvas), der Zug 11 auf 12 (Sperr-Speicher);
    // vereinigt sind es 13. Kein neuer Grund, sondern die Summe beider Fragen.
    //
    // 4T-001943 (Epic 3E-000257): 13 auf 14. Die Frage ist beantwortet: Das
    // Herausschreiben der erzeugten Maske (`src/main/database/masken-datei.js`)
    // legt eine neue Datei neben der Tabelle an und darf **nie** eine
    // vorhandene ersetzen, weil sie eine gestaltete Maske sein kann. Das
    // exklusive Anlegen ist dort die Prüfung selbst, ohne Lücke zwischen einem
    // Vorab-Blick und dem Schreiben.
    //
    // 4T-002348 (Epic 3E-000184): 14 auf 15. Die Frage ist beantwortet: Der
    // Workflow-Befehl `create` (`src/main/workflows/workflow-file-steps.js`)
    // legt eine neue Datei an und darf nach der Entscheidung des Product Owners
    // vom 2026-10-22 **nie** eine vorhandene überschreiben; ein vorhandenes Ziel
    // lässt den Schritt scheitern. Das exklusive Anlegen ist dort die Prüfung
    // selbst, wie bei `area:createFile`, ohne Lücke zwischen einem Vorab-Blick
    // und dem Schreiben. Ein Weg über `ersetzeDateiOderWirf` würde die Kollision
    // stillschweigend gewinnen. `copy` (`COPYFILE_EXCL`) und `mkdir` schreiben
    // keine Datei über `writeFile` und zählen nicht.
    //
    // 4T-002355 (Epic 3E-000184): 15 auf 16. Die Frage ist beantwortet: «Neuer
    // Workflow …» (`src/main/workflows/workflow-new-file.js`) legt im
    // Workflow-Ordner eine neue Datei an und darf nie eine vorhandene gleichen
    // Namens ersetzen, die ein gestalteter Workflow sein kann; ein vorhandenes
    // Ziel lässt die Anlage scheitern. Das exklusive Anlegen ist dort die
    // Prüfung selbst, wie bei `area:createFile` und `templates:createFile`.
    //
    // 4T-003181 (Epic 3E-000492): 16 auf 17. Die Frage ist beantwortet: Das
    // Ablegen eines geteilten Dokuments als Anlage (`attachment:store` in
    // `src/main/ipc/attachments.js`) schreibt den ganzen Text ohne
    // Zuordnungs-Zeile unter einen eben gesuchten freien Namen und darf nie
    // eine vorhandene Datei ersetzen, die zwischen Namenssuche und Schreiben
    // entstanden ist. Das exklusive Anlegen ist dort die Prüfung selbst, wie
    // `COPYFILE_EXCL` beim Kopieren einer gewöhnlichen Datei gleich daneben.
    //
    // 4T-003400 (Nachtrag Fehler-Release 2): 17 auf 18. Die Frage ist
    // beantwortet: `copy` eines Workflows (`src/main/workflows/workflow-file-steps.js`)
    // schreibt den ungespeicherten Stand eines anderen Fensters, den derselbe
    // Lauf dort geändert hat, als neue Datei und darf wie die Platten-Kopie mit
    // `COPYFILE_EXCL` daneben nie ein vorhandenes Ziel ersetzen; ein
    // vorhandenes Ziel lässt den Schritt mit `targetExists` scheitern. Das
    // exklusive Anlegen ist dort die Prüfung selbst.
    expect(anlagen).toBe(18);
  });
});
