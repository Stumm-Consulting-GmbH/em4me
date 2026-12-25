// 4T-003197 (Story 4S-000846, AK12): Schreibt ein Workflow ein großes Dokument
// ungeteilt, weil kein Schnittpunkt vorliegt oder eine fremde Datei im Weg
// steht, nennt die Statusleiste Dokument und Grund, wie beim Speichern von
// Hand (`views/save-export.js`), dort ohne Dateiname.
//
// Je Dokument und Lauf erscheint ein Hinweis. Die Statusleiste zeigt nur eine
// Meldung zugleich; mehrere Hinweise stehen deshalb nacheinander, jeder für
// die volle Dauer. Die Reihe gehört dem Fenster, nicht dem Lauf, damit ein
// zweiter Lauf den Hinweis des ersten nicht verdrängt.
//
// Der Grund kommt aus der Wirkung des Schritts (`effect.hinweis`) und gilt nur
// mit einem Wert der geschlossenen Liste; der Text entsteht hier.
import { state } from '../app/app-state.js';
import { showStatusbarHint } from '../views/views.js';
import { pathCompareKey } from '../../../shared/platform.js';
import { ungeteiltText } from './workflow-lauf-texte.js';

export const UNGETEILT_DAUER_MS = 8000;

const wartend = [];
let zeigt = false;

function zeigeNaechsten() {
  const text = wartend.shift();
  if (text === undefined) {
    zeigt = false;
    return;
  }
  zeigt = true;
  showStatusbarHint('workflow.hinweis.ungeteilt', { text, duration: UNGETEILT_DAUER_MS });
  setTimeout(zeigeNaechsten, UNGETEILT_DAUER_MS);
}

// Der Pfad, wie der Anwender ihn kennt: relativ zum Bereich, sonst der Dateiname.
function anzeigePfad(pfad) {
  const p = String(pfad).replace(/\\/g, '/');
  const wurzel = String(state.areaPath || '')
    .replace(/\\/g, '/')
    .replace(/\/+$/, '');
  if (wurzel !== '' && pathCompareKey(p).startsWith(`${pathCompareKey(wurzel)}/`)) {
    return p.slice(wurzel.length + 1);
  }
  return p.slice(p.lastIndexOf('/') + 1);
}

/**
 * Die Hinweise eines Laufs.
 *
 * @returns {(pfad: string, grund: string) => void} meldet ein ungeteilt
 *   gebliebenes Dokument; je Dokument wirkt nur der erste Aufruf, ein
 *   unbekannter Grund gar nicht.
 */
export function neueUngeteiltHinweise() {
  const gemeldet = new Set();
  return (pfad, grund) => {
    const schluessel = pathCompareKey(String(pfad).replace(/\\/g, '/'));
    if (gemeldet.has(schluessel)) return;
    const text = ungeteiltText('workflow.hinweis.ungeteilt', grund, { path: anzeigePfad(pfad) });
    if (text === null) return;
    gemeldet.add(schluessel);
    wartend.push(text);
    if (!zeigt) zeigeNaechsten();
  };
}
