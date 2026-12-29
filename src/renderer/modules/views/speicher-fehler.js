// Meldung eines Fehlschlags beim Speichern und der Ausweg, wenn der Ordner des
// Bereichs fehlt. Aus save-export.js geschnitten (4T-003204, Bündel 3E-000494),
// weil die Datei mit dem Ausweg ihr Zeilen-Budget überschritten hätte; die
// Fehler-Meldung von 4T-002875 kam unverändert mit, weil sie denselben
// Gegenstand hat: was das Fenster zeigt, wenn nicht geschrieben wurde.

import { api } from '../app/api.js';

// Zustand und Anzeige-Wege kommen nicht über Importe, sondern einmal beim
// Laden von save-export.js über `verdrahteSpeicherFehler`. Ein Import von
// app-state.js, editor.js, tabbar.js oder views.js schlösse diese Datei in den
// eingefrorenen Import-Kreis über Ordner-Grenzen ein, weil save-export.js sie
// importiert (Wächter scripts/lint-ordner-importe.js).
let umgebung = null;

// `u`: { zustand, withDialog, showStatusbarHint, renderTabbar, updateWindowTitle,
// persistState, reloadFile }; `zustand()` liefert `state` aus app-state.js, die
// übrigen rufen die gleichnamigen Funktionen.
export function verdrahteSpeicherFehler(u) {
  umgebung = u;
}

// 4T-003185 (AK8): Der Schreib-Aufruf beider Speicher-Wege mit der Erwartung
// des Reiters. Ohne Vorentscheidung ist sie der zuletzt geladene Stand; nach
// «Eigene Version behalten» der fremde Stand, gegen den entschieden wurde, und
// die überschriebene Fassung wird gesichert (4T-000945). Trägt die Datei
// inzwischen wieder den geladenen Stand, ist der Merker verfallen: Es zählt der
// Inhalt der Datei, nicht ihre Zeit, und geschrieben wird ohne Rückfrage gegen
// den geladenen Stand. Ein anderer fremder Stand bleibt ein Zusammenstoß.
export async function speichereGegenStand(tab, text, zusatz = {}) {
  const geladen = tab.originalContent;
  const vorentschieden = tab.foreignOverride != null;
  const res = await api.saveFile(tab.path, text, {
    expected: vorentschieden ? tab.foreignOverride : geladen,
    force: vorentschieden,
    ...zusatz,
  });
  const verfallen =
    vorentschieden &&
    !!res &&
    res.reason === 'conflict' &&
    res.vorgefunden === geladen &&
    tab.originalContent === geladen;
  if (!verfallen) return res;
  tab.foreignOverride = null;
  return api.saveFile(tab.path, text, { expected: geladen, force: false, ...zusatz });
}

// 4T-002875 (Epic 3E-000451, Plan-Punkte 5 und 11): Die Meldung eines
// Fehlschlags beim Speichern, bei «Speichern unter» und bei den beiden Exporten.
// «Belegt» (`busy`) ist ein vorübergehender Zustand des Schreib-Bausteins und
// erscheint als Hinweis in der Statusleiste mit dem gemeinsamen Satz; der Reiter
// bleibt dabei geändert, weil der Aufrufer false zurückgibt. Jeder andere
// Fehlschlag geht als Angabe mit Pfad und Code an den Fehler-Dialog des
// Hauptprozesses (`dialog:showSaveError` in src/main/ipc/dialogs.js), der dazu
// einen Satz in der Sprache der Anwendung bildet. Der rohe Fehler-Text reist nur
// als `roh` fürs Protokoll mit und erscheint nie im Dialog.
export function speicherFehlerAngabe(pfad, antwort) {
  const a = antwort && typeof antwort === 'object' ? antwort : {};
  const angabe = { pfad: typeof pfad === 'string' ? pfad : '', code: 'unknown' };
  if (typeof a.code === 'string' && a.code) angabe.code = a.code;
  else if (typeof a.reason === 'string' && a.reason) angabe.code = a.reason;
  if (typeof a.satz === 'string' && a.satz) angabe.satz = a.satz;
  if (typeof a.error === 'string' && a.error) angabe.roh = a.error;
  return angabe;
}

// Zug 3E-000406, Zweitblick vom 2026-12-09 (Befund 1 der Anzeige): Wege über
// «Speichern unter» enden still, wenn der Anwender den Datei-Dialog oder die
// Rückfrage zur geänderten Tabellen-Definition abbricht. Geschrieben ist dann
// nichts, und es gibt keinen Fehler zu melden.
export function istStillerAbbruch(antwort) {
  return !!antwort && (antwort.canceled === true || antwort.reason === 'definitionCanceled');
}

export async function meldeSpeicherFehlschlag(pfad, antwort) {
  if (antwort && antwort.reason === 'busy') {
    umgebung.showStatusbarHint('save.writeBusy', { error: true, duration: 6000 });
    return;
  }
  await api.showSaveError(speicherFehlerAngabe(pfad, antwort));
}

// Eine Ausnahme im Anzeige-Prozess selbst (etwa ein abgebrochener Aufruf über
// die Prozess-Grenze) bekommt den allgemeinen Satz; ihr Text geht ins Protokoll.
export function ausnahmeAlsAntwort(err) {
  return { code: 'unknown', error: (err && err.message) || String(err) };
}

// Wo steht dieser Reiter jetzt? Nach dem Warten in der Reihe können Spalten-
// und Reiter-Nummer veraltet sein (verschoben, andere Reiter geschlossen), der
// Reiter selbst kann geschlossen sein; dann null.
export function findeReiterOrt(tab) {
  const panes = umgebung.zustand().panes;
  for (let p = 0; p < panes.length; p++) {
    const i = panes[p].tabs.indexOf(tab);
    if (i >= 0) return { paneIdx: p, tabIdx: i };
  }
  return null;
}

// 4T-003204 (Bündel 3E-000494): Ausgang des Schreibens, wenn der Ordner des
// Bereichs fehlt oder nicht erreichbar ist. Geschrieben ist nichts.
export const BEREICH_FEHLT = Symbol('bereichFehlt');

// Dialog mit drei Auswegen, aufgerufen von saveTab nach der Freigabe der
// Speicher-Reihe, weil «Speichern unter…» und «Erneut versuchen» sich wieder
// in sie einreihen. «Abbrechen» lässt Text und Markierung, wie sie sind, und
// gibt false: Schließen, Beenden und «alle speichern» brechen dann ab, statt
// den Reiter zu verwerfen. «Erneut versuchen» fragt den Hauptprozess neu; ist
// der Ordner wieder da, speichert es am bisherigen Ort. «Speichern unter…»
// öffnet den Datei-Dialog des Systems. `wege` trägt saveTab und saveTabAs aus
// save-export.js, damit kein Kreis zwischen den Modulen entsteht.
export async function frageBereichFehlt(tab, wege) {
  const wahl = await umgebung.withDialog(() => api.showAreaMissing({ pfad: tab.path }));
  const ort = findeReiterOrt(tab);
  if (!ort) return false;
  if (wahl === 'retry') return wege.saveTab(ort.paneIdx, ort.tabIdx);
  if (wahl === 'saveAs') return wege.saveTabAs(ort.paneIdx, ort.tabIdx);
  return false;
}

// 4T-003504: Ausgang des Schreibens, wenn der Anwender im Dialog «Sicherung
// nicht möglich» den Weg «Speichern unter…» gewählt hat. Geschrieben ist nichts.
export const SPEICHERN_UNTER = Symbol('speichernUnter');

// 4T-003504: Die Gründe, zu denen es einen eigenen Satz gibt. Ein Wert von
// außen wählt nie selbst einen Schlüssel.
export function sicherungsGrund(antwort) {
  return ['defekt', 'gesperrt'].find((g) => antwort && g === antwort.grund) || 'sonstig';
}

// Die Rückfragen, die vor dem Schreiben stehen können, in der Reihe des Pfads:
// der Zusammenstoß mit einem fremden Stand (4T-000945, 4T-002876) und die
// Sicherung, die nicht gelingt (4T-003504). Beide können einander folgen.
//
// Zusammenstoß: «Eigene Version behalten» gilt nur gegen den Stand, der beim
// Erscheinen des Dialogs vorlag (`res.vorgefunden`). Ist danach etwas
// dazugekommen, meldet der Hauptprozess erneut einen Zusammenstoß, und der
// Dialog erscheint noch einmal, nun mit dem Grund (`erneut`). Fehlt der
// vorgefundene Stand, weist der Hauptprozess ab (`force-ohne-stand`).
//
// Sicherung: Der Hauptprozess hat nicht geschrieben, weil er den Stand, der
// verloren ginge, nicht weglegen konnte. «Ohne Sicherung speichern»
// wiederholt genau den abgewiesenen Aufruf mit `ohneSicherung`, nach «Eigene
// Version behalten» also gegen den dort gezeigten Stand; liegt inzwischen ein
// anderer vor, ist das wieder ein Zusammenstoß. Die Antwort gilt nie
// stillschweigend für einen anderen fremden Stand. «Abbrechen» lässt Text und
// Markierung, wie sie sind.
//
// Jede Runde verlangt eine Antwort des Anwenders; eine Schleife ohne ihn gibt
// es nicht. Liefert `{ res, geschrieben }` zum Weiterarbeiten oder `{ ende }`
// mit dem Ergebnis des Speicherns (false oder `SPEICHERN_UNTER`).
export async function klaereVorDemSchreiben(tab, ersteAntwort, ersterText) {
  let res = ersteAntwort;
  let geschrieben = ersterText;
  let erneut = false;
  let gezeigt;
  while (res && (res.reason === 'conflict' || res.reason === 'sicherung')) {
    if (res.reason === 'conflict') {
      const angabe = { detail: tab.path, erneut };
      const choice = await umgebung.withDialog(() => api.confirmConflict(angabe));
      if (choice !== 'keepOurs') {
        // Neu laden: Der eigene Puffer weicht dem fremden Stand. Der Dialog
        // ist bereits beantwortet, deshalb ohne zweite Rückfrage.
        await umgebung.reloadFile(tab.path, { alreadyConfirmed: true });
        return { ende: false };
      }
      // Geschrieben ist dann der Text dieses Aufrufs; die überschriebene
      // fremde Fassung sichert der Hauptprozess vorher in der Historie.
      gezeigt = res.vorgefunden;
      geschrieben = tab.content;
      res = await api.saveFile(tab.path, geschrieben, { expected: gezeigt, force: true });
      erneut = true;
      continue;
    }
    const angabe = { pfad: tab.path, grund: sicherungsGrund(res), fremd: res.fremd === true };
    const wahl = await umgebung.withDialog(() => api.showBackupFailed(angabe));
    if (wahl !== 'ohne' || !findeReiterOrt(tab)) {
      return { ende: wahl === 'saveAs' ? SPEICHERN_UNTER : false };
    }
    geschrieben = tab.content;
    res = erneut
      ? await api.saveFile(tab.path, geschrieben, {
          expected: gezeigt,
          force: true,
          ohneSicherung: true,
        })
      : await speichereGegenStand(tab, geschrieben, { ohneSicherung: true });
  }
  return { res, geschrieben };
}

// Die beiden Ausgänge des Schreibens, die einen Dialog oder einen weiteren Weg
// nach der Freigabe der Speicher-Reihe verlangen, weil «Speichern unter…» und
// «Erneut versuchen» sich wieder in sie einreihen. Jedes andere Ergebnis geht
// unverändert zurück. Gilt für «Speichern» wie für «Speichern unter» auf eine
// Datei des eigenen Dokuments (4T-003504): Kein innerer Ausgang ist ein
// Ergebnis für die Aufrufer, die ein Ja oder Nein erwarten.
export function loeseAusgang(ergebnis, tab, wege) {
  if (ergebnis === BEREICH_FEHLT) return frageBereichFehlt(tab, wege);
  if (ergebnis !== SPEICHERN_UNTER) return ergebnis;
  const ort = findeReiterOrt(tab);
  return ort ? wege.saveTabAs(ort.paneIdx, ort.tabIdx) : false;
}

// 4T-003204 (Entscheidung zu T4): Bei fehlendem Bereichs-Ordner liegt die
// Datei jetzt außerhalb des Bereichs und öffnet sich in einer Applikation ohne
// Bereich. Der Reiter hier behält seinen Pfad und seinen Datei-Beobachter, sonst
// zeigten zwei Fenster dieselbe Datei. Er gilt als gespeichert, wenn während
// des Schreibens nichts getippt wurde; nur dann ist das Ergebnis true, damit
// Schließen und Beenden keinen Reiter mit neuen Eingaben verwerfen. Ein
// weiteres Speichern hier landet wieder beim Dialog «Bereich fehlt».
// `geschrieben` ist der Text, der in die Datei ging.
export function uebernimmAusserhalb(paneIdx, tab, geschrieben) {
  const unveraendert = tab.content === geschrieben;
  if (unveraendert) {
    tab.originalContent = geschrieben;
    tab.dirty = false;
  }
  umgebung.renderTabbar(paneIdx);
  if (paneIdx === umgebung.zustand().activePaneIndex) umgebung.updateWindowTitle();
  umgebung.persistState();
  return unveraendert;
}
