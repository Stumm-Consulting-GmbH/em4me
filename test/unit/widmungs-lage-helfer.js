// 4T-003344: Feste Widmungs-Lage für Prüfdateien, die die Frühwarnung aufrufen
// (`entscheide` in scripts/mandat-fruehwarnung.js). Ohne sie liest die Frühwarnung
// bei jedem Schreibziel im Bereich das Register am Ablage-Ort und legt unter der
// Wurzel des Falls einen Zwischenspeicher an. Die Lage ist frei und ohne fremde
// Zuordnung; wer die Widmung selbst prüft, reicht eine eigene Lage herein.
export const LAGE_NEUTRAL = Object.freeze({
  bereich: { rechner: 'SC-000', bereich: 'Prüfstand', ordner: 'wegwerf' },
  quelle: 'register',
  alterStunden: null,
  eigene: { rechner: 'SC-000', bereich: 'Prüfstand', widmung: null, art: 'frei', frei: true },
  fremde: [],
  befund: null,
});

// Zum Einsetzen in die Optionen von `entscheide`.
export const OHNE_ABLAGE_ORT = Object.freeze({
  widmungsLage: LAGE_NEUTRAL,
  widmungsLeser: () => null,
});
