// 4T-002879 (Epic 3E-000451): Satz für eine Datei, die der Verweis-Nachzug beim
// Umbenennen (Weg W8) nicht schreiben konnte. Ein Ausgang des Bausteins
// (`collision`, `busy`, `definitionAbgewiesen`) bekommt den Satz des Speicherns
// (Festlegungen 2 und 3 aus 4T-002906, kein neuer Wortlaut); jeder andere Fehler
// zeigt wie bisher seinen Text.
import { abweisungsText } from '../../../shared/database/abweisungs-text.js';
// 4T-003402 (Nachtrag Fehler-Release 2): Anzeigename eines Dokuments wie im Bericht.
import { toLogicalName } from '../../../shared/subpages.js';

export function linkFehlerText(eintrag, t) {
  const f = eintrag || {};
  if (f.code === 'busy') return t('save.writeBusy');
  if (f.code === 'collision') return t('save.writeCollision');
  if (f.code === 'definitionAbgewiesen') return abweisungsText(f.urteil || {}, t);
  return f.error || '';
}

// 4T-003402 (Nachtrag Fehler-Release 2): Der Nachzug hat Verweise ohne Endung
// auf eine Datei, die kein Dokument ist, in Dokumenten stehen lassen, deren
// Bereichs-Index noch nicht bereit war (`linkUpdate.ohneIndex` aus
// documents/link-update.js). Die Angabe für die Anzeige: Zahl und Name des
// ersten Dokuments, oder null, wenn nichts übersprungen ist.
export function ohneIndexAngabe(linkUpdate) {
  const o = linkUpdate && linkUpdate.ohneIndex;
  if (!o || !Number.isSafeInteger(o.anzahl) || o.anzahl < 1) return null;
  const erstes = typeof o.erstes === 'string' ? o.erstes : '';
  return { anzahl: o.anzahl, name: toLogicalName(erstes.split(/[\\/]/).pop()) };
}

// 4T-003402: Der Satz dazu, für den Bericht nach dem Umbenennen, den Hinweis
// im Buch und den Hinweis im Workflow; `angabe` aus `ohneIndexAngabe` oder aus
// dem Journal eines Laufs (`{ anzahl, name }`).
export function ohneIndexText(angabe, t) {
  if (!angabe) return null;
  return t('linkUpdate.report.ohneIndex')
    .replace('{n}', String(angabe.anzahl))
    .replace('{name}', angabe.name);
}
