// 4T-003236: die Bereinigung der Werte eines YAML-Frontmatter-Blocks, wie der
// Bereichs-Index sie führt. Umgezogen aus src/main/index/parse.js, damit der
// Index und der Lese-Weg der Datenbank den Namen einer Karteikarte aus
// denselben Werten bilden (`karteikartenName` in
// src/shared/database/karteikarte.js). Eine zweite Auslegung hielte eine
// unveränderte Karte für umbenannt, sobald ein Listen-Eintrag Leerraum am Rand
// trägt oder leer ist. Ohne Abhängigkeiten, Electron-frei.
'use strict';

// 4T-000354 (Epic 3E-000065): Frontmatter-Properties für die Abfrage extrahieren.
// Ergebnis ist ein Objekt mit klein-normalisierten Schlüsseln auf Skalar-Strings
// bzw. String-Listen. Nicht-Skalare (verschachtelte Objekte) sowie leere und
// null-Werte sind in v1 nicht abfragbar und werden weggelassen.
function extractProperties(fm) {
  const out = {};
  for (const key of Object.keys(fm)) {
    const val = normalizePropertyValue(fm[key]);
    if (val === null) continue;
    out[key.toLowerCase()] = val;
  }
  return out;
}

// Normalisiert einen einzelnen Frontmatter-Wert: Skalar -> getrimmter String,
// Liste -> Array getrimmter Strings (leere Elemente raus); Objekte, null und
// leere Werte -> null (nicht abfragbar).
function normalizePropertyValue(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    const v = raw.trim();
    return v ? v : null;
  }
  if (typeof raw === 'number' || typeof raw === 'boolean') {
    return String(raw);
  }
  if (Array.isArray(raw)) {
    const out = [];
    for (const item of raw) {
      if (typeof item === 'string') {
        const v = item.trim();
        if (v) out.push(v);
      } else if (typeof item === 'number' || typeof item === 'boolean') {
        out.push(String(item));
      }
      // Verschachtelte Objekte in Listen: übersprungen (v1 nicht abfragbar).
    }
    return out.length ? out : null;
  }
  return null;
}

module.exports = { extractProperties, normalizePropertyValue };
