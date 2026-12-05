// 4T-002879 (Epic 3E-000451): Satz für eine Datei, die der Verweis-Nachzug beim
// Umbenennen (Weg W8) nicht schreiben konnte. Ein Ausgang des Bausteins
// (`collision`, `busy`, `definitionAbgewiesen`) bekommt den Satz des Speicherns
// (Festlegungen 2 und 3 aus 4T-002906, kein neuer Wortlaut); jeder andere Fehler
// zeigt wie bisher seinen Text.
import { abweisungsText } from '../../../shared/database/abweisungs-text.js';

export function linkFehlerText(eintrag, t) {
  const f = eintrag || {};
  if (f.code === 'busy') return t('save.writeBusy');
  if (f.code === 'collision') return t('save.writeCollision');
  if (f.code === 'definitionAbgewiesen') return abweisungsText(f.urteil || {}, t);
  return f.error || '';
}
