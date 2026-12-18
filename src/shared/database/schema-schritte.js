// 4T-002540 (Epic 3E-000267, F10 A, F13 A): Die Schema-Schritte einer Tabelle —
// die Liste `schemaSteps` im Behälter `db-table`, in der die Anwendung jede
// geführte Schema-Änderung als nummerierten Schritt festhält.
//
// **Warum Schritte und kein Vergleich zweier Definitionen.** Felder tragen keine
// eigene Kennung; ein Vergleich kann ein Umbenennen nicht von «entfernen und neu
// anlegen» unterscheiden. Geordnete, nummerierte Schritte können es, und sie
// reisen mit der Tabelle, weil sie in ihrer Definition stehen (Weg durch die
// Ablage-Regel in F10 des Epics; die Ort-Tafel bleibt unverändert).
//
// **Gestalt eines Eintrags.** `n` ist die je Tabelle fortlaufende Nummer, lückenlos
// aufsteigend ab 1; `op` die Art mit denselben Namen wie die Arten des
// Schema-Auftrags; dazu die Angaben, die ein späteres Anwenden auf eine ältere
// Kopie braucht. Keine Angabe zu Benutzer, Rechner oder Zeitpunkt: Schritte
// reisen, Belege nicht (E10.12).
//
//   addField     field (der Feld-Eintrag, wie er geschrieben wurde), after (Name
//                des Vorgänger-Feldes, null am Anfang), fillDefault (true, wenn
//                der Vorgabewert in vorhandene Datensätze übernommen wurde;
//                fehlt sonst; 4T-002541, M5)
//   moveField    order (die neue Reihenfolge aller Feld-Namen)
//   renameField  from, to (alter und neuer Name)
//   changeType   field, from, to (alter und neuer Typ), dropped (entfallene
//                Angaben, fehlt bei keiner), target (Ziel-Tabelle eines
//                Datensatz-Verweises)
//   deleteField  field
//   setRequired  field
//
// **Schritte aus einem Paket** (4T-002773, E1): Ein Schritt, der beim Einlesen
// oder Aktualisieren aus einem Paket kommt, trägt zusätzlich `package` (die
// Kennung des Pakets, wie am Anker-Beleg) und `packageStep` (seine Nummer in der
// Zählung des Pakets, ganze Zahl ab 1). Beide stehen zusammen oder gar nicht;
// eigene Schritte des Empfängers tragen keine. Die Zählung `n` bleibt die des
// Empfängers. Fehlerhaft ist die Liste, wenn eine der beiden allein steht, eine
// nicht auslegbar ist oder dasselbe Paar zweimal vorkommt; eine Reihenfolge der
// Nummern des Pakets wird nicht verlangt, weil ein zunächst nicht übernommener
// Schritt später übernommen werden kann.
//
// **Der Schema-Stand ist die höchste Nummer;** ohne Liste gilt die Tabelle als
// Ausgangsstand 0. Eine fehlerhafte Liste wird als Hinweis der Tabellen-Definition
// gemeldet und gilt **als Ganzes** als unbrauchbar (Stand `null`), ohne die übrige
// Definition zu verwerfen: Ein Teil einer Folge von Schritten ist keine Folge, und
// ein späteres Anwenden darf sich nie auf eine Lücke stützen. Weitere Angaben eines
// Eintrags bleiben unangetastet und hinweisfrei (additiv nachrüstbar), dieselbe
// Zusage wie für unbekannte Angaben des Behälters.
//
// **Gelesen wird hier, gewirkt nie** (F13 A): Weder das Lesen noch der Index
// wenden einen Schritt an; das tut allein ein ausdrücklicher Handgriff.
//
// Prozess-neutral (kein Electron, kein DOM, kein Dateizugriff).
'use strict';

const DB_SCHEMA_STEPS_KEY = 'schemaSteps';

// 4T-002773 (E1): die beiden Angaben eines Schritts aus einem Paket.
const SCHRITT_PAKET_KEY = 'package';
const SCHRITT_PAKET_NR_KEY = 'packageStep';

// Die Arten, wie sie der Schema-Auftrag führt (`schema-auftrag-plan.js`,
// `SCHEMA_ARTEN`); ein Prüffall hält beide deckungsgleich.
const SCHRITT_ARTEN = Object.freeze([
  'addField',
  'moveField',
  'renameField',
  'changeType',
  'deleteField',
  'setRequired',
]);

function istText(wert) {
  return typeof wert === 'string' && wert.trim() !== '';
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function textListe(wert) {
  return Array.isArray(wert) && wert.every(istText);
}

// 4T-002773 (E1): Die Angaben eines Schritts aus einem Paket; `{}` ohne beide,
// null, wenn eine allein steht oder nicht auslegbar ist.
function paketAngaben(roh) {
  const kennung = roh[SCHRITT_PAKET_KEY];
  const nummer = roh[SCHRITT_PAKET_NR_KEY];
  if (kennung === undefined && nummer === undefined) return {};
  if (!istText(kennung) || !Number.isInteger(nummer) || nummer < 1) return null;
  return { [SCHRITT_PAKET_KEY]: kennung, [SCHRITT_PAKET_NR_KEY]: nummer };
}

// Der normalisierte Eintrag samt den Angaben aus einem Paket, oder null.
function normalisiere(roh) {
  const paket = paketAngaben(roh);
  if (paket === null) return null;
  const eintrag = nachArt(roh);
  return eintrag === null ? null : { ...eintrag, ...paket };
}

// Die Pflicht-Angaben je Art; liefert den normalisierten Eintrag oder null.
function nachArt(roh) {
  const basis = { n: roh.n, op: roh.op };
  switch (roh.op) {
    case 'addField': {
      const f = roh.field;
      if (!istObjekt(f) || !istText(f.name) || !istText(f.type)) return null;
      if (!Object.prototype.hasOwnProperty.call(roh, 'after')) return null;
      if (roh.after !== null && !istText(roh.after)) return null;
      // 4T-002541 (M5): Die Vorgabewert-Übernahme reist mit; fehlt sie, bleibt das
      // Feld beim Anwenden leer. Eine Angabe, die kein Wahrheitswert ist, ist fehlerhaft.
      if (roh.fillDefault !== undefined && typeof roh.fillDefault !== 'boolean') return null;
      const eintrag = { ...basis, field: { ...f }, after: roh.after };
      if (roh.fillDefault === true) eintrag.fillDefault = true;
      return eintrag;
    }
    case 'moveField': {
      if (!textListe(roh.order) || roh.order.length === 0) return null;
      const klein = roh.order.map((n) => n.toLowerCase());
      if (new Set(klein).size !== klein.length) return null;
      return { ...basis, order: [...roh.order] };
    }
    case 'renameField':
      if (!istText(roh.from) || !istText(roh.to)) return null;
      return { ...basis, from: roh.from, to: roh.to };
    case 'changeType': {
      if (!istText(roh.field) || !istText(roh.from) || !istText(roh.to)) return null;
      const dropped = roh.dropped === undefined || roh.dropped === null ? [] : roh.dropped;
      if (!textListe(dropped)) return null;
      if (roh.target !== undefined && roh.target !== null && !istText(roh.target)) return null;
      const eintrag = { ...basis, field: roh.field, from: roh.from, to: roh.to, dropped };
      if (istText(roh.target)) eintrag.target = roh.target;
      return eintrag;
    }
    case 'deleteField':
    case 'setRequired':
      if (!istText(roh.field)) return null;
      return { ...basis, field: roh.field };
    default:
      return null;
  }
}

/**
 * Liest die Schema-Schritte aus dem Behälter `db-table`.
 *
 * @param {object} behaelter Der ausgelegte Behälter.
 * @returns {{vorhanden: boolean, schritte?: Array<object>, stand?: number|null,
 *   fehler?: Array<{position: number|null}>}} `vorhanden` false ohne Angabe
 *   (Ausgangsstand). Bei einer brauchbaren Liste `schritte` und `stand`; bei
 *   einer fehlerhaften `stand: null` und je fehlerhaftem Eintrag seine Position
 *   (1-basiert), `position: null`, wenn die Angabe keine Liste ist.
 */
function leseSchemaSchritte(behaelter) {
  const roh = istObjekt(behaelter) ? behaelter[DB_SCHEMA_STEPS_KEY] : undefined;
  if (roh === undefined || roh === null) return { vorhanden: false };
  if (!Array.isArray(roh)) return { vorhanden: true, stand: null, fehler: [{ position: null }] };
  const schritte = [];
  const fehler = [];
  const paare = new Set();
  roh.forEach((eintrag, i) => {
    const gelesen =
      istObjekt(eintrag) && eintrag.n === i + 1 && SCHRITT_ARTEN.includes(eintrag.op)
        ? normalisiere(eintrag)
        : null;
    // 4T-002773 (E1): Dasselbe Paar aus Kennung und Nummer des Pakets zweimal
    // ist fehlerhaft; gemeldet wird die Position des zweiten Vorkommens.
    const paar =
      gelesen && gelesen[SCHRITT_PAKET_KEY] !== undefined
        ? JSON.stringify([gelesen[SCHRITT_PAKET_KEY], gelesen[SCHRITT_PAKET_NR_KEY]])
        : null;
    if (gelesen === null || (paar !== null && paare.has(paar))) fehler.push({ position: i + 1 });
    else schritte.push(gelesen);
    if (paar !== null) paare.add(paar);
  });
  if (fehler.length > 0) return { vorhanden: true, stand: null, fehler };
  return { vorhanden: true, schritte, stand: schritte.length };
}

/**
 * Der Schema-Stand einer gelesenen Definition: die höchste Nummer, 0 ohne Liste,
 * null bei einer fehlerhaften.
 *
 * @param {{schemaStand?: number|null}} definition Ergebnis von `parseTableDefinition`.
 * @returns {number|null}
 */
function schemaStandVon(definition) {
  if (!definition || definition.schemaStand === undefined) return 0;
  return definition.schemaStand;
}

module.exports = {
  DB_SCHEMA_STEPS_KEY,
  SCHRITT_PAKET_KEY,
  SCHRITT_PAKET_NR_KEY,
  SCHRITT_ARTEN,
  leseSchemaSchritte,
  schemaStandVon,
};
