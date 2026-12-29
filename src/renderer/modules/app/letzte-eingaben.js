// 4T-003458 (Epic 3E-000500): Letzte Eingaben der Seitenleiste vor dem
// Schließen des Fensters.
//
// Notiz und Block-Eigenschaften schreiben erst kurz nach der letzten Eingabe.
// Beim Entladen der Seite ist es dafür zu spät: Das Fenster ist im Hauptprozess
// dann oft schon zerstört, und dessen Eingangs-Prüfung weist das Schreiben ab.
// Das Schließen (app-broadcasts.js) ruft deshalb vorher `sichereLetzteEingaben`:
// Jedes angemeldete Feld stößt sein wartendes Schreiben an, und gewartet wird
// auf alle laufenden Aufträge. Was danach nicht geschrieben ist, führt zu
// einer Rückfrage; still geht nichts verloren.
'use strict';

import { schreibenGelungen, schreibGrundKey } from '../schreib-meldung.js';

// Obergrenze des Wartens. Ein Schreiben, das nie antwortet, hielte das Fenster
// sonst fest; der Rückfall im Hauptprozess greift hier nicht, weil seine Frist
// ruht, solange ein Aufruf des Fensters läuft (schliess-rueckfall.js).
export const SICHERUNGS_FRIST_MS = 5000;

// So lange vor dem Schließen zählt ein Fehlschlag noch mit. Es ist die Dauer
// der Meldung in der Statusleiste: Wer in dieser Zeit schließt, hat sie
// womöglich nicht gesehen. Ein älterer Fehlschlag ist gemeldet; sein Text ginge
// sonst später über eine neuere Fassung aus einem anderen Fenster.
export const RUECKBLICK_MS = 5000;

const anstoesse = new Set();
const laufend = new Set();
// Je Eingabe-Feld (Schlüssel) der jüngste Auftrag, solange er nicht gelungen
// ist. Nur er zählt: Sein Text schließt den der älteren ein.
const juengste = new Map();
// Schlüssel der Felder, auf deren Text ein Schließen gewartet hat und deren
// jüngster Auftrag noch nicht gelungen ist. Bricht der Anwender die Rückfrage
// ab, fragt das nächste Schließen wieder nach ihnen.
const ungesichert = new Set();

/**
 * Meldet ein Feld an, das verzögert schreibt.
 *
 * @param {() => void} anstoss Stößt das wartende Schreiben sofort an.
 */
export function meldeLetzteEingabenAn(anstoss) {
  anstoesse.add(anstoss);
}

/**
 * Führt einen Schreib-Auftrag aus und mit, bis er beantwortet ist.
 *
 * @template T
 * @param {() => Promise<T>} aufruf Schreibt; muss sich wiederholen lassen, wenn
 *   `eingabe` angegeben ist.
 * @param {{schluessel: string, titelKey: string, pfad: string}} [eingabe] Das
 *   Feld, dessen Text geschrieben wird. Ohne Angabe wartet das Schließen auf
 *   den Auftrag, fragt aber nicht nach ihm.
 * @returns {Promise<T>} Antwort des Aufrufs; ein Fehlschlag bleibt einer.
 */
export function verfolgeSchreiben(aufruf, eingabe = null) {
  const auftrag = {
    aufruf,
    eingabe,
    antwort: null,
    gescheitertUm: -1,
    lauf: new Promise((ja) => ja(aufruf())),
  };
  laufend.add(auftrag);
  if (eingabe) juengste.set(eingabe.schluessel, auftrag);
  auftrag.lauf.then(
    (antwort) => {
      auftrag.antwort = antwort;
      beende(auftrag, schreibenGelungen(antwort));
    },
    () => beende(auftrag, false),
  );
  return auftrag.lauf;
}

const istJuengster = (auftrag) => juengste.get(auftrag.eingabe.schluessel) === auftrag;

function beende(auftrag, gelungen) {
  laufend.delete(auftrag);
  if (!auftrag.eingabe || !istJuengster(auftrag)) return;
  const { schluessel } = auftrag.eingabe;
  if (gelungen) {
    juengste.delete(schluessel);
    ungesichert.delete(schluessel);
  } else {
    auftrag.gescheitertUm = Date.now();
  }
}

function stosseAlleAn() {
  for (const anstoss of anstoesse) {
    try {
      anstoss();
    } catch (err) {
      // Ein Feld hält weder die anderen noch das Schließen auf.
      console.error('[letzte-eingaben] Anstoß gescheitert:', err);
    }
  }
}

// Stößt alle wartenden Eingaben an und wartet auf die laufenden Aufträge,
// zusammen höchstens SICHERUNGS_FRIST_MS. Mit `erneut` schreibt es auch, was
// zuletzt nicht gelungen ist. `verworfen` trägt die Schlüssel der Eingaben, die
// der Anwender aufgegeben hat; Fehlschläge vor `seit` zählen nicht. Ergebnis:
// die nicht geschriebenen Aufträge.
async function warteAufSchreiben(erneut, verworfen, seit) {
  // Ein überholter Auftrag zählt nicht, ein verworfener auch nicht.
  const offene = () =>
    [...laufend].filter(
      (a) => !a.eingabe || (istJuengster(a) && !verworfen.has(a.eingabe.schluessel)),
    );
  const uebrig = () =>
    [...ungesichert].filter((schluessel) => !verworfen.has(schluessel)).map((s) => juengste.get(s));
  // Wer nur überholt ist, ist nicht gescheitert: Sein Nachfolger läuft noch.
  const gescheitert = () => uebrig().some((a) => !laufend.has(a));
  let abgelaufen = false;
  let zeitgeber;
  const frist = new Promise((fertig) => {
    zeitgeber = setTimeout(() => {
      abgelaufen = true;
      fertig();
    }, SICHERUNGS_FRIST_MS);
  });
  stosseAlleAn();
  for (const [schluessel, auftrag] of juengste) {
    if (auftrag.gescheitertUm >= seit) ungesichert.add(schluessel);
  }
  if (erneut) {
    for (const auftrag of uebrig()) {
      // Läuft er noch, genügt seine Antwort.
      if (!laufend.has(auftrag)) {
        verfolgeSchreiben(auftrag.aufruf, auftrag.eingabe).catch(() => {});
      }
    }
  }
  // Während des Wartens kann weitergetippt werden; angestoßen wird deshalb
  // erneut, bis nichts mehr läuft oder etwas gescheitert ist.
  for (let liste = offene(); liste.length > 0; liste = offene()) {
    for (const auftrag of liste) {
      if (auftrag.eingabe) ungesichert.add(auftrag.eingabe.schluessel);
    }
    await Promise.race([Promise.allSettled(liste.map((a) => a.lauf)), frist]);
    if (abgelaufen || gescheitert()) break;
    stosseAlleAn();
  }
  clearTimeout(zeitgeber);
  return uebrig();
}

/**
 * Sichert die letzten Eingaben vor dem Schließen des Fensters. Gelingt das
 * nicht oder nicht rechtzeitig, entscheidet der Anwender.
 *
 * @param {(eingaben: Array<{titelKey: string, pfad: string, grundKey: string}>)
 *   => Promise<'save'|'discard'|'cancel'>} frage Fragt nach den Eingaben, die
 *   nicht geschrieben sind.
 * @param {number} [beginn] Zeitpunkt, zu dem das Schließen begonnen hat; davor
 *   liegen womöglich Rückfragen zu geänderten Dokumenten.
 * @returns {Promise<boolean>} Ob das Fenster schließen darf. Nach einem Abbruch
 *   bleiben die Eingaben gemerkt, und das nächste Schließen fragt wieder.
 */
export async function sichereLetzteEingaben(frage, beginn = Date.now()) {
  const verworfen = new Set();
  let erneut = false;
  for (;;) {
    const uebrig = await warteAufSchreiben(erneut, verworfen, beginn - RUECKBLICK_MS);
    if (uebrig.length === 0) return true;
    const antwort = await frage(
      uebrig.map(({ eingabe, antwort: schreibAntwort }) => ({
        titelKey: eingabe.titelKey,
        pfad: eingabe.pfad,
        grundKey: schreibGrundKey(schreibAntwort),
      })),
    );
    erneut = antwort === 'save';
    if (antwort === 'discard') {
      for (const { eingabe } of uebrig) verworfen.add(eingabe.schluessel);
    } else if (!erneut) {
      return false;
    }
  }
}
