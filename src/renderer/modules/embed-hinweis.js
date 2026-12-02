// --- Hinweis einer Einbettung ohne Ziel ---------------------------------------
// 4T-002935 (Epic 3E-000454): aus render-mermaid.js ausgezogen, als der Hinweis
// den Fall «Name passt auf mehrere Dateien» dazubekam; render-mermaid.js steht
// unter der Größen-Ratsche. Aufrufer sind die vier Einbettungs-Arten dort.
'use strict';

import { t } from '../i18n.js';
import { EMBED_GRUND_VERKNUEPFTER_BEREICH } from '../../shared/area-link-syntax.js';

// 4T-002092: Der Hinweis nennt den Grund in der Sprache der Oberfläche und nie
// eine Systemmeldung; ein unbekannter Grund liest sich wie «nicht gefunden».
// 4T-002120: Er nennt das Ziel, wie es im Dokument steht ('data-embed-name'),
// nicht mit dem '.md', das die Aufloesung angehaengt hat.
//
// 4T-002935 (Epic 3E-000454): Passt ein Name auf mehrere Dateien, zeigte die
// Einbettung bis dahin still die erste. Seither nennt der Hinweis den Fall und
// die Kandidaten, gekürzt um ihren gemeinsamen Ordner, damit der Unterschied
// sichtbar bleibt («x/Gleich.md, y/Gleich.md»).
export function renderBrokenEmbed(span, embedPath, grund, kandidaten) {
  span.classList.add('wiki-embed-broken');
  span.innerHTML = '';
  const name = span.dataset.embedName || embedPath;
  if (grund === 'ambiguous' && Array.isArray(kandidaten) && kandidaten.length > 1) {
    span.textContent = t('embed.ambiguous')
      .replace('{path}', name)
      .replace('{candidates}', ohneGemeinsamenOrdner(kandidaten).join(', '));
    return;
  }
  const verknuepft = grund === EMBED_GRUND_VERKNUEPFTER_BEREICH;
  span.textContent = t(verknuepft ? 'embed.linkedArea' : 'embed.notFound').replace('{path}', name);
}

// 4T-002935: Pfade um ihren gemeinsamen Ordner gekürzt, mit '/' als Trenner;
// sortiert, damit der Hinweis nicht von der Reihenfolge der Suche abhängt.
// 4T-002896: auch für den Hinweis der Editor-Prüfung auf einen doppelten Namen.
export function ohneGemeinsamenOrdner(pfade) {
  // Ohne Pfade gibt es nichts zu kürzen; die Schleife unten bliebe sonst
  // stehen, weil das Minimum einer leeren Liste unendlich ist.
  if (!pfade || pfade.length === 0) return [];
  const teile = pfade.map((p) => String(p).split(/[\\/]/));
  let gemeinsam = 0;
  const kuerzeste = Math.min(...teile.map((z) => z.length)) - 1;
  while (gemeinsam < kuerzeste && teile.every((z) => z[gemeinsam] === teile[0][gemeinsam])) {
    gemeinsam++;
  }
  return teile.map((z) => z.slice(gemeinsam).join('/')).sort();
}
