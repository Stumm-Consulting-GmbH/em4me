// 4T-003181 (Epic 3E-000492): Der Zustand eines Reiters, dessen geteiltes
// Dokument beim LESEN nicht vollständig war.
//
// Ein Reiter eines geteilten Dokuments kann aus zwei verschiedenen Gründen auf
// «nur lesen» stehen, und beide tragen dieselben Felder `readOnly` und
// `fehlendeTeile`:
//
//   - **Lage 1, unvollständig geladen:** Schon beim Öffnen, Wiederherstellen
//     oder Neuladen fehlte ein Teil. Der Text des Reiters hat an dieser Stelle
//     eine Lücke.
//   - **Lage 2, abgewiesenes Speichern:** Der Reiter wurde vollständig geladen,
//     ein Teil ist erst danach verschwunden, und der Haupt-Prozess hat das
//     Speichern abgewiesen. Der Text des Reiters ist ganz, und er ist der
//     einzige Ort, an dem der verschwundene Teil noch steht.
//
// «Speichern unter» muss beide unterscheiden: In Lage 2 ist es der Rettungsweg
// und muss möglich sein, in Lage 1 legte es eine Datei an, die wie das ganze
// Dokument aussieht und es nicht ist. Das Merkmal `textUnvollstaendig` hält
// deshalb fest, dass der TEXT eine Lücke hat. Gesetzt wird es allein hier, und
// jede Stelle, die einen Lese-Stand in einen Reiter übernimmt, ruft diese
// Funktion; die beiden Stellen, die ein abgewiesenes Speichern vermerken, setzen
// es nicht. Zurück nimmt es außerdem tabs/tabs.js, wenn ein anderes Fenster
// ungespeicherten, ganzen Text in den Reiter bringt (4T-003450).
// Jedes Lesen ermittelt es neu, ein vollständiges Neuladen nimmt es also zurück.
//
// 4T-003456 (Story 4S-001314): Dasselbe gilt für eine Datei, die nicht in UTF-8
// vorliegt. Ihr Text ist nicht der der Datei, denn wo ein Zeichen nicht lesbar
// war, steht ein Ersatzzeichen; er darf weder bearbeitet noch irgendwo gespeichert
// werden. `textUnvollstaendig` sperrt deshalb auch sie, und `keinUtf8` sagt den
// Grund für den Hinweis.
//
// Ohne Abhängigkeiten, damit jede Lade-Stelle das Modul laden kann.

/**
 * Übernimmt den Zustand einer Lese-Antwort (`file:read`) in den Reiter und
 * gibt den Reiter zurück.
 *
 * @param {object} tab Reiter aus `createTab`.
 * @param {{ nurLesen?: string|boolean, fehlend?: number[], ausgelassen?: object[] }} data
 *   Lese-Antwort; `ausgelassen` nennt Dateien, die nur wie ein Teil heißen.
 */
export function uebernimmLeseZustand(tab, data) {
  tab.readOnly = !!data.nurLesen;
  tab.fehlendeTeile = Array.isArray(data.fehlend) ? data.fehlend : null;
  tab.keinUtf8 = data.nurLesen === 'keinUtf8';
  tab.textUnvollstaendig = data.nurLesen === 'partsMissing' || tab.keinUtf8;
  // 4T-003450: Ein Text mit Lücke lässt sich nirgends speichern, also auch
  // nicht bearbeiten. Ein beim Neuladen eingeschalteter Stift geht aus, sonst
  // stünde er auf «Bearbeiten» über einem gesperrten Editor.
  if (tab.textUnvollstaendig) {
    tab.editMode = false;
    tab.bearbeitenVorLeseAnsicht = false;
  }
  tab.ausgelasseneTeile = Array.isArray(data.ausgelassen) ? data.ausgelassen : null;
  // 4T-003452: Der Text kommt aus einer Datei; die Rückgängig-Liste beginnt neu.
  tab.leseStand = (tab.leseStand || 0) + 1;
  return tab;
}

/**
 * Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 122): der
 * Zusatz, mit dem der Anwender eine ausgelassene Datei wieder zuordnet. Er nennt
 * die Zeile für den Dateikopf; bei mehreren Dateien steht der Name dahinter.
 * Neben einem ungeteilten Dokument (`kopfUngeteilt`) hilft die Zeile nicht,
 * dann bleibt er leer.
 *
 * @param {Array<{pfad: string, grund: string, zeile?: string}>} ausgelassen
 * @param {(schluessel: string) => string} t Übersetzung.
 * @param {(pfad: string) => string} nameVon Dateiname zu einem Pfad.
 */
export function zuordnungsZusatz(ausgelassen, t, nameVon) {
  const mitZeile = ausgelassen.filter((a) => a.zeile && a.grund !== 'kopfUngeteilt');
  if (mitZeile.length === 0) return '';
  const zeilen = mitZeile
    .map((a) => (ausgelassen.length > 1 ? `${a.zeile} ('${nameVon(a.pfad)}')` : a.zeile))
    .join(', ');
  return ` ${t('statusbar.partsForeignOwn').replace('{zeilen}', () => zeilen)}`;
}

/** Die Namen ausgelassener Dateien für einen Satz, jeder in Anführungszeichen. */
export function namenListe(ausgelassen, nameVon) {
  return ausgelassen.map((a) => `'${nameVon(a.pfad)}'`).join(', ');
}

/**
 * Nachtrag vom 2026-12-23 (Antwort 122): die Meldung zu fehlenden und
 * ausgelassenen Teilen eines Dokuments, eine Stelle für Öffnen, Speichern und
 * Wiederherstellen. Eine fehlende Position, an der eine ausgelassene Datei
 * liegt, heißt nicht «Teil fehlt»: Die Datei ist ja da, sie gehört nur nicht
 * dazu. Liegt keine dort, gilt der bisherige Satz.
 *
 * @param {{fehlend?: number[]|null, ausgelassen?: object[]|null}} stand
 * @param {(schluessel: string) => string} t Übersetzung.
 * @param {(pfad: string) => string} nameVon Dateiname zu einem Pfad.
 * @returns {string} Leer, wenn nichts fehlt und nichts ausgelassen ist.
 */
export function teileMeldung({ fehlend, ausgelassen }, t, nameVon) {
  const luecken = Array.isArray(fehlend) ? fehlend : [];
  const fremde = Array.isArray(ausgelassen) ? ausgelassen : [];
  const belegt = new Set(fremde.map((a) => a.index));
  const ohneDatei = luecken.filter((i) => !belegt.has(i));
  const saetze = [];
  if (ohneDatei.length > 0) {
    saetze.push(t('statusbar.partsMissing').replace('{teile}', ohneDatei.join(', ')));
  }
  if (fremde.length > 0) {
    const mittlere = luecken.some((i) => belegt.has(i));
    const satz = t(mittlere ? 'statusbar.partsForeignMiddle' : 'statusbar.partsForeign');
    saetze.push(
      satz.replace('{dateien}', () => namenListe(fremde, nameVon)) +
        zuordnungsZusatz(fremde, t, nameVon),
    );
  }
  return saetze.join(' ');
}

/**
 * Nimmt den Nur-Lese-Zustand zurück, nachdem der Text des Reiters vollständig
 * an einen Ort geschrieben wurde: Der Reiter gehört jetzt zu dieser Datei, und
 * was dem bisherigen Dokument fehlte, betrifft ihn nicht mehr.
 */
export function gibReiterFrei(tab) {
  tab.readOnly = false;
  tab.fehlendeTeile = null;
  tab.ausgelasseneTeile = null;
  tab.textUnvollstaendig = false;
  tab.keinUtf8 = false;
}

/** Die Angaben eines Reiters für `teileHinweis`. */
export function leseStandVon(tab) {
  return {
    fehlend: tab.fehlendeTeile,
    ausgelassen: tab.ausgelasseneTeile,
    keinUtf8: tab.keinUtf8 === true,
  };
}

/**
 * 4T-003450: Inhalt des Statusleisten-Hinweises zu fehlenden oder ausgelassenen
 * Teilen. Er steht länger, wenn er einen Dateinamen und eine Zeile zum Eintragen
 * nennt.
 *
 * 4T-003456: Mit `keinUtf8` nennt er stattdessen die Kodierung und den Ausweg.
 *
 * @param {{fehlend?: number[]|null, ausgelassen?: object[]|null, keinUtf8?: boolean}} stand
 * @param {(schluessel: string) => string} t Übersetzung.
 * @param {(pfad: string) => string} nameVon Dateiname zu einem Pfad.
 */
export function teileHinweis(stand, t, nameVon) {
  if (stand.keinUtf8) return { text: t('statusbar.notUtf8'), error: true, duration: 15000 };
  const mitDatei = Array.isArray(stand.ausgelassen) && stand.ausgelassen.length > 0;
  return {
    text: teileMeldung(stand, t, nameVon) || t('statusbar.partsMissing').replace('{teile}', '?'),
    error: true,
    duration: mitDatei ? 15000 : 10000,
  };
}
