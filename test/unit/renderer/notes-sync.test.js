// 4T-000359 (Epic 3E-000066): Unit-Test der reinen Notiz-Sync-Entscheidung.
// decideNoteSync steuert, wie ein Panel auf einen note:changed-Broadcast
// reagiert (Eigen-Broadcast ignorieren, fremde Fassung uebernehmen, Konflikt).
import { describe, it, expect } from 'vitest';
import { decideNoteSync } from '../../../src/renderer/modules/panels/notes-sync.js';

describe('decideNoteSync (4T-000359)', () => {
  it('ignoriert einen Broadcast, der der Baseline gleicht (Eigen-Broadcast)', () => {
    // incoming === baseline: der eigene Schreib-Broadcast oder bereits aktuell,
    // unabhaengig davon, ob lokal getippt wurde.
    expect(decideNoteSync('Stand', 'Stand', 'Stand')).toBe('ignore');
    expect(decideNoteSync('Stand', 'Stand', 'lokal weiter getippt')).toBe('ignore');
  });

  it('uebernimmt die fremde Fassung ohne lokalen Bearbeitungsstand', () => {
    // currentValue === baseline: keine ungespeicherte Aenderung -> adopt.
    expect(decideNoteSync('neue Fassung', 'alt', 'alt')).toBe('adopt');
    expect(decideNoteSync('', 'alt', 'alt')).toBe('adopt');
  });

  it('meldet Konflikt bei lokaler ungespeicherter Aenderung', () => {
    // incoming != baseline UND currentValue != baseline -> conflict.
    expect(decideNoteSync('fremd', 'alt', 'lokal')).toBe('conflict');
  });

  // 4T-003135: Das eigene Echo wird am laufenden Schreib-Auftrag erkannt, nicht
  // mehr an einer vorab gesetzten Baseline.
  it('ignoriert das Echo eines laufenden eigenen Schreib-Auftrags', () => {
    // Echo vor der Antwort: Baseline noch alt, Feld trägt den geschriebenen Text.
    expect(decideNoteSync('neu', 'alt', 'neu', ['neu'])).toBe('ignore');
    // Spätes Echo eines überholten Auftrags: Das Feld ist schon weiter und die
    // Baseline auch; ohne die Liste wäre das eine stille Übernahme.
    expect(decideNoteSync('eins', 'eins zwei', 'eins zwei', ['eins'])).toBe('ignore');
    expect(decideNoteSync('eins', 'eins zwei', 'eins zwei')).toBe('adopt');
  });

  it('eine fremde Fassung bleibt neben einem laufenden Auftrag ein Konflikt', () => {
    expect(decideNoteSync('fremd', 'alt', 'neu', ['neu'])).toBe('conflict');
  });
});
