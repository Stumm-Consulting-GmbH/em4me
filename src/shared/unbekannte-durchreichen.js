// 4T-002528 (Epic 3E-000494): Unbekannte Inhalte eines Abschnitts der
// Bereichsdatei beim Schreiben durchreichen statt verwerfen.
//
// Die Oberfläche bekommt einen Abschnitt nur in normalisierter Form; was diese
// Programmfassung nicht kennt (ein Feld, ein Eintrag einer unbekannten Art,
// ein Wert einer neueren Fassung), sieht sie nie und kann es deshalb auch
// nicht weglassen wollen. Die Schreiber legten bisher trotzdem allein ihre
// Form ab; im Mehr-Rechner-Betrieb löschte eine ältere Fassung so still, was
// eine neuere angelegt hatte. Dieser Baustein führt den alten Roh-Stand des
// Abschnitts mit dem neuen Stand der Oberfläche zusammen. Die Regel, auf jeder
// Ebene:
//   - Ein Feld des alten Stands, das seine normalisierte Form nicht trägt und
//     der neue Stand nicht setzt, bleibt erhalten.
//   - Ein Listen-Eintrag, dessen Kennung die Normalisierung des alten Stands
//     nicht kennt, ist verborgen und bleibt unverändert an seiner Stelle.
//   - Ein Wert, den die Normalisierung ersetzt hat (unbekannter Wert einer
//     neueren Fassung) und den die Oberfläche unverändert zurückgibt, bleibt
//     in seiner Roh-Form stehen.
//   - Gelöscht wird nur, was die Oberfläche kannte und weglässt.
// Die Kalender-Sektion trägt dieselbe Regel in einer auf sie zugeschnittenen
// Form (src/shared/calendar/calendar-passthrough.js, 4T-002361).
//
// Rein und prozess-neutral: kein fs, kein Electron. Die Normalisierung kommt
// als Parameter herein, damit ein Prüffall eine ältere Fassung nachstellen
// kann.
'use strict';

function istObjekt(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// Vorgabe-Kennung eines Listen-Eintrags: ein nicht leerer Text in `id`.
function idKennung(eintrag) {
  return istObjekt(eintrag) && typeof eintrag.id === 'string' ? eintrag.id.trim() : '';
}

function gleich(a, b) {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

// Inhalts-Kennung für Listen ohne eigene Kennung (Vorlagen-Regeln,
// Profil-Bindungen): die normalisierte Form des einzelnen Eintrags. Ein
// Eintrag, den die Normalisierung verwirft, hat keine Kennung und ist damit
// verborgen. Gleiche Einträge unterscheidet die Zählung in schluessel().
function inhaltsKennung(eintragNormalisieren) {
  return (eintrag) => {
    if (!istObjekt(eintrag)) return '';
    const form = eintragNormalisieren(eintrag);
    return form === null || form === undefined ? '' : JSON.stringify(form);
  };
}

// Eine Liste ist eine Kennungs-Liste, sobald einer ihrer Einträge (alt, neu
// oder normalisiert) eine Kennung trägt; sonst wird sie als Ganzes behandelt.
function istKennungsListe(listen, kennung) {
  return listen.some((l) => l.some((e) => kennung(e) !== ''));
}

// Schlüssel je Eintrag: die Kennung, beim zweiten und jedem weiteren Eintrag
// derselben Kennung mit ihrer laufenden Nummer. So entspricht der n-te gleiche
// Eintrag der Oberfläche dem n-ten des alten Stands, und ein Duplikat, das die
// Normalisierung verworfen hat, bleibt als unbekannt erkennbar.
function schluessel(liste, kennung) {
  const zaehler = new Map();
  return liste.map((eintrag) => {
    const k = kennung(eintrag);
    if (k === '') return '';
    const n = (zaehler.get(k) || 0) + 1;
    zaehler.set(k, n);
    return n === 1 ? k : `${k}\u0000#${n}`;
  });
}

// Reiht die verborgenen Roh-Einträge in die neue Liste ein: hinter den
// nächsten vorangehenden Roh-Eintrag, den es in der neuen Liste noch gibt,
// sonst an den Anfang. Ihre Reihenfolge untereinander bleibt.
function einreihen(neuListe, kNeu, rohListe, kRoh, istVerborgen) {
  const neuIds = new Set(kNeu.filter((id) => id !== ''));
  const vorne = [];
  const hinter = new Map();
  let anker = null;
  rohListe.forEach((roh, i) => {
    if (istVerborgen(i)) {
      if (anker === null) vorne.push(roh);
      else hinter.get(anker).push(roh);
    } else if (neuIds.has(kRoh[i]) && !hinter.has(kRoh[i])) {
      anker = kRoh[i];
      hinter.set(anker, []);
    }
  });
  const out = vorne.slice();
  neuListe.forEach((eintrag, i) => {
    out.push(eintrag);
    const folgende = hinter.get(kNeu[i]);
    if (folgende) out.push(...folgende);
    hinter.delete(kNeu[i]);
  });
  return out;
}

function listeAbgleichen(neu, roh, norm, kennung) {
  const kNeu = schluessel(neu, kennung);
  const kRoh = schluessel(roh, kennung);
  const kNorm = schluessel(norm, kennung);
  const normIds = new Set(kNorm.filter((id) => id !== ''));
  const zugeordnet = neu.map((eintrag, i) => {
    const id = kNeu[i];
    if (id === '' || !normIds.has(id)) return eintrag;
    return abgleichen(eintrag, roh[kRoh.indexOf(id)], norm[kNorm.indexOf(id)], kennung);
  });
  // Verborgen ist ein Roh-Eintrag in Objekt-Form, den die Normalisierung
  // nicht kennt: ohne gültige Kennung, mit unbekannter Kennung, oder als
  // späteres Duplikat einer bekannten Kennung, das die Normalisierung
  // (erster Eintrag zählt) verworfen hat.
  const verborgen = (i) => istObjekt(roh[i]) && !normIds.has(kRoh[i]);
  return einreihen(zugeordnet, kNeu, roh, kRoh, verborgen);
}

// Ein Wert des neuen Stands gegen seinen Roh- und seinen normalisierten
// Vorgänger. Ohne beide Vorgänger hat die Oberfläche den Wert neu gesetzt.
function abgleichen(neu, roh, norm, kennung) {
  if (roh === undefined || norm === undefined) return neu;
  if (istObjekt(neu) && istObjekt(roh) && istObjekt(norm)) {
    // Gleiche Art: ein Eintrag einer anderen Art bekommt keine fremden Felder.
    if ('type' in neu && 'type' in roh && neu.type !== roh.type) return neu;
    const out = { ...neu };
    for (const [k, wert] of Object.entries(roh)) {
      if (k === '__proto__') continue;
      if (Object.hasOwn(out, k)) out[k] = abgleichen(out[k], wert, norm[k], kennung);
      else if (!Object.hasOwn(norm, k)) out[k] = wert;
    }
    return out;
  }
  if (
    Array.isArray(neu) &&
    Array.isArray(roh) &&
    Array.isArray(norm) &&
    istKennungsListe([neu, roh, norm], kennung)
  ) {
    return listeAbgleichen(neu, roh, norm, kennung);
  }
  // Von der Normalisierung ersetzt und von der Oberfläche unverändert
  // zurückgegeben: der Roh-Wert bleibt.
  if (gleich(neu, norm) && !gleich(roh, norm)) return roh;
  return neu;
}

// Abzulegender Abschnitt: der neue Stand der Oberfläche, ergänzt um alles aus
// dem alten Roh-Stand, was die Normalisierung nicht kennt.
//   altRoh       Roh-Stand des Abschnitts in der Bereichsdatei (oder undefined)
//   neu          neuer Stand, wie ihn der Schreiber ablegen würde
//   normalisiere Normalisierung des Abschnitts dieser Programmfassung
//   optionen.kennung  Kennung eines Listen-Eintrags (Vorgabe: Feld `id`;
//                     für Listen ohne Kennung inhaltsKennung())
// Entfernt die Oberfläche den ganzen Abschnitt (neu ist null oder undefined),
// gilt das: Bei mehreren Abschnitten heißt das Fehlen «wie allgemein», und
// ein Rest unbekannter Felder würde daraus still eine Bereichs-Einstellung
// machen. Eine geleerte Liste ist dagegen kein Entfernen; ihre verborgenen
// Einträge bleiben.
function unbekannteDurchreichen(altRoh, neu, normalisiere, optionen = {}) {
  const kennung = typeof optionen.kennung === 'function' ? optionen.kennung : idKennung;
  if (altRoh === undefined || altRoh === null) return neu;
  if (neu === undefined || neu === null) return neu;
  let altNorm = normalisiere(altRoh);
  if (altNorm === null || altNorm === undefined) {
    altNorm = Array.isArray(altRoh) ? [] : istObjekt(altRoh) ? {} : undefined;
  }
  return abgleichen(neu, altRoh, altNorm, kennung);
}

// Setzt den Abschnitt `schluessel` im Einstellungs-Objekt des Behälters über
// unbekannteDurchreichen; ein leeres Ergebnis (null, undefined, leere Liste)
// entfernt ihn. Liefert den abgelegten Wert.
function abschnittSetzen(settings, schluessel, neu, normalisiere, optionen) {
  const wert = unbekannteDurchreichen(settings[schluessel], neu, normalisiere, optionen);
  if (wert === null || wert === undefined || (Array.isArray(wert) && wert.length === 0)) {
    delete settings[schluessel];
    return null;
  }
  settings[schluessel] = wert;
  return wert;
}

module.exports = { unbekannteDurchreichen, abschnittSetzen, inhaltsKennung };
