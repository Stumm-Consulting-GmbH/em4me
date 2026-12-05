// 4T-002879 (Epic 3E-000451): Satz im Bericht des Verweis-Nachzugs für eine
// nicht geschriebene Datei (`linkFehlerText` in
// src/renderer/modules/views/link-update-fehler.js).
import { describe, it, expect } from 'vitest';
import { linkFehlerText } from '../../../src/renderer/modules/views/link-update-fehler.js';

// Die Übersetzung gibt den Schlüssel zurück, beim Satz der Abweisung mit den
// Platzhaltern, die abweisungsText einsetzt.
const t = (key) => (key.startsWith('database.schutz.') ? `${key} {rolle} {tabelle}` : key);

describe('Satz für eine nicht geschriebene Datei im Verweis-Nachzug (4T-002879, W8)', () => {
  it('Zusammenstoß und belegte Sperre zeigen die Sätze des Speicherns', () => {
    expect(linkFehlerText({ code: 'collision', error: 'collision' }, t)).toBe(
      'save.writeCollision',
    );
    expect(linkFehlerText({ code: 'busy', error: 'busy' }, t)).toBe('save.writeBusy');
  });

  it('eine Abweisung zeigt den Satz des Definitions-Schutzes aus dem Urteil', () => {
    const urteil = {
      code: 'defineNichtErlaubt',
      art: 'tabelle',
      rolle: 'assistant',
      tabelle: 'Library',
    };
    const satz = linkFehlerText({ code: 'definitionAbgewiesen', urteil }, t);
    expect(satz).not.toBe('');
    expect(satz).not.toBe('definitionAbgewiesen');
    expect(satz).toBe('database.schutz.defineTabelle assistant Library');
  });

  it('ein anderer Fehler zeigt wie bisher seinen Text', () => {
    expect(linkFehlerText({ error: 'EACCES: permission denied' }, t)).toBe(
      'EACCES: permission denied',
    );
    expect(linkFehlerText({}, t)).toBe('');
  });
});
