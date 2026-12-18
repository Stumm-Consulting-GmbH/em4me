// 4T-002773 (Epic 3E-000269, Entwurf E4 bis E8, E11): Lage und Einordnung einer
// Aktualisierung aus einer neuen Fassung des Pakets.
//
// Zuständigkeit in einem Satz: aus der gesehenen Merk-Datei, der neu gelieferten
// Fassung und der Definition des Empfängers je Tabelle bestimmen, welche
// Schritte des Pakets glatt gelten, welche zur Meldung werden und welche die
// Aktualisierung anhalten, und die Feld-Zuordnung fortschreiben.
//
// **Leitgedanke.** Die Zählung `n` des Empfängers bleibt lückenlos; Schritte des
// Pakets tragen zusätzlich Kennung und Nummer des Pakets. Welches Feld zu welchem
// gehört, sagt allein die Feld-Zuordnung der Merk-Datei (E3): Felder tragen keine
// eigene Kennung. Namen werden ohne Rücksicht auf Groß- und Kleinschreibung
// verglichen, «schon erfüllt» beim Namen genau.
//
// **Reihenfolge** (E4.4): erst die neuen Schritte des Pakets nach ihrer Nummer,
// jeder mit den Namen des Pakets zu seiner Zeit; dann die Meldungen an berührten
// Zeilen und die nicht übernommenen Änderungen, zusammengefasst je Zeile und
// Aspekt, gegen den Stand des Pakets nach allen neuen Schritten; zuletzt der
// Abschluss, der Aspekte aus `touched` nimmt, deren Stand wieder gleicht.
//
// **Die Planung der Art** kommt als Naht `pruefe` herein (E5.8, E6): Sie bekommt
// jeden anzuwendenden Schritt in den Namen des Empfängers, in der Reihenfolge
// des Anwendens, und darf ihren Bestand fortschreiben. Ohne Naht gilt jeder
// Schritt als anwendbar.
//
// Rein: kein Dateizugriff, kein Electron; Codes mit Angaben, keine Texte.
'use strict';

const { leseSchemaSchritte } = require('../../shared/database/schema-schritte.js');
const { stabil } = require('./definitions-schutz.js');
const { MIGRATION_CODES } = require('./schema-migration-plan.js');
const { ZEILEN_ZUSTAENDE: Z } = require('./paket-einlesen-herkunft.js');

const {
  AKTUALISIEREN_CODES,
  MELDUNGS_ARTEN,
  WAHLEN,
  BERICHT_ARTEN,
  ASPEKT_DER_ART,
  klein,
  gleich,
  kopie,
  typVon,
  halt,
  felderVon,
  finde,
  wendeAn,
  reihenfolgeMit,
} = require('./paket-aktualisieren-felder.js');

// Die Lage einer Tabelle während der Einordnung.
function lage(eingabe) {
  const { merk, empfaenger } = eingabe;
  return {
    tabelle: eingabe.tabelle,
    kennung: eingabe.kennung,
    zeilen: kopie(merk.fields),
    orderTouched: merk.orderTouched,
    declined: kopie(merk.declined),
    naechsteZeile: Math.max(0, ...merk.fields.map((z) => z.row)) + 1,
    beimEmpfaenger: felderVon({ fields: empfaenger.fields }).map((f) => ({
      ...f,
      origin: f.eintrag.origin,
    })),
    paketSeite: felderVon(merk.definition),
    offen: new Map(),
    schritte: [],
    herkunftEntfernen: [],
    meldungen: [],
    bericht: [],
    pruefe: eingabe.pruefe || (() => ({ ok: true })),
    wahl: eingabe.wahl || new Map(),
  };
}

const zeileZu = (l, name) =>
  l.zeilen.find((z) => gleich(z.package, name) && z.state !== Z.notArrived) ||
  l.zeilen.find((z) => gleich(z.package, name)) ||
  null;

const beruehre = (z, aspekt) => {
  if (aspekt !== 'exists' && aspekt !== 'order' && !z.touched.includes(aspekt))
    z.touched.push(aspekt);
};

// Fragt die Naht, ob ein Schritt anwendbar ist. `probe` fragt nur, ohne dass die
// Naht ihren Bestand fortschreibt (für die Wahl «übernehmen», E6). Beim
// Typ-Wechsel darf nichts entfallen, was das Paket nicht auch entfallen ließ.
function frage(l, schritt, erlaubt, probe) {
  const geprueft = l.pruefe({ ...schritt }, { probe });
  if (geprueft && geprueft.halt) return { halt: true, code: geprueft.code };
  if (!geprueft || !geprueft.ok) return { ok: false, grund: geprueft && geprueft.grund };
  const entfallen = Array.isArray(geprueft.entfallen) ? geprueft.entfallen : [];
  if (schritt.op === 'changeType' && !entfallen.every((a) => erlaubt.includes(a)))
    return { ok: false, art: MELDUNGS_ARTEN.angabenEntfielen, entfallen };
  return { ok: true, entfallen };
}

// Ein Schritt des Pakets wird angewandt, wenn die Naht ihn trägt; sonst wird
// er zur Meldung (E5.8, E6) oder hält (Gegenprobe der Naht).
function wendeAnBeimEmpfaenger(l, schritt, quelle) {
  const a = frage(l, schritt, quelle.dropped || [], false);
  if (a.halt) return halt(a.code, { schritt: quelle.n });
  if (!a.ok) return a;
  // E7: im Ziel steht, was beim Empfänger tatsächlich entfiel.
  if (schritt.op === 'changeType') schritt.dropped = a.entfallen;
  l.schritte.push({ ...schritt, package: l.kennung, packageStep: quelle.n });
  l.beimEmpfaenger = wendeAn(l.beimEmpfaenger, schritt);
  if (schritt.op === 'addField') finde(l.beimEmpfaenger, schritt.field.name).origin = 'package';
  return { ok: true };
}

// Eine offene Meldung je Zeile und Aspekt; ein späterer Schritt ersetzt den
// früheren (E5.4, E8).
function merkeOffen(l, z, aspekt, art, schritt, dropped) {
  const schluessel = `${z ? z.row : null}|${aspekt}`;
  const vorher = l.offen.get(schluessel);
  l.offen.set(schluessel, {
    row: z ? z.row : null,
    aspect: aspekt,
    kind: art,
    step: schritt,
    dropped: [...new Set([...(vorher ? vorher.dropped : []), ...(dropped || [])])],
    grund: undefined,
  });
}

// Der Name des Feldes einer Meldung, wie der Empfänger ihn sieht; ohne eigenen
// Namen (gelöscht, nicht gekommen) der Name im Paket (4T-002775).
function feldNameDer(z) {
  return z ? z.local || z.package || null : null;
}

function meldeSofort(l, z, aspekt, art, schritt, grund) {
  l.meldungen.push({
    tabelle: l.tabelle,
    row: z ? z.row : null,
    feld: feldNameDer(z),
    aspekt,
    art,
    schritt,
    wahlen: [WAHLEN.nicht],
    vorgabe: WAHLEN.nicht,
    ...(grund ? { grund } : {}),
  });
}

// Löschen des Pakets (E5.6).
function loescheZeile(l, z) {
  l.zeilen = l.zeilen.filter((x) => x !== z);
  l.declined = l.declined.filter((d) => d.row !== z.row);
  for (const k of [...l.offen.keys()]) if (k.startsWith(`${z.row}|`)) l.offen.delete(k);
  if (z.state === Z.linked) {
    l.herkunftEntfernen.push(z.local);
    const f = finde(l.beimEmpfaenger, z.local);
    if (f) f.origin = undefined;
  }
  if (z.state === Z.linked || z.state === Z.changedWithoutStep)
    l.bericht.push({ art: BERICHT_ARTEN.vomErstellerEntfernt, feld: z.local, row: z.row });
}

// Der Vorgänger eines neuen Feldes beim Empfänger nach E5.7: das nächste
// vorhergehende Feld der Reihenfolge des Pakets, das beim Empfänger verbunden ist.
function vorgaengerBeimEmpfaenger(l, paketFelder, name) {
  const k = paketFelder.findIndex((f) => gleich(f.name, name));
  for (let j = k - 1; j >= 0; j--) {
    const z = zeileZu(l, paketFelder[j].name);
    if (z && z.state === Z.linked) return z.local;
  }
  return null;
}

// Hinzufügen des Pakets (E5.5, E5.7). Ein gleichnamiges Feld beim Empfänger ist
// immer ein anderes Feld: Die Wirkung eines Hinzufügens ist ein neues Feld.
function hinzufuegen(l, s) {
  const nachher = wendeAn(l.paketSeite, s);
  const name = s.field.name;
  if (finde(l.beimEmpfaenger, name)) {
    // Namens-Gleichheit (E5.5): eine Zeile «nicht gekommen».
    const neu = {
      row: l.naechsteZeile++,
      package: name,
      local: null,
      state: Z.notArrived,
      touched: [],
    };
    l.zeilen.push(neu);
    merkeOffen(l, neu, 'exists', MELDUNGS_ARTEN.gleicherName, s.n);
    l.offen.get(`${neu.row}|exists`).frisch = true;
    return null;
  }
  const { origin: _o, ...eintrag } = s.field;
  const schritt = {
    op: 'addField',
    field: eintrag,
    after: vorgaengerBeimEmpfaenger(l, nachher, name),
    ...(s.fillDefault === true ? { fillDefault: true } : {}),
  };
  const zeile = {
    row: l.naechsteZeile++,
    package: name,
    local: name,
    state: Z.linked,
    touched: [],
  };
  const a = wendeAnBeimEmpfaenger(l, schritt, s);
  if (a.code) return a;
  if (a.ok) l.zeilen.push(zeile);
  else {
    l.zeilen.push({ ...zeile, local: null, state: Z.notArrived });
    merkeOffen(l, l.zeilen[l.zeilen.length - 1], 'exists', MELDUNGS_ARTEN.nichtAnwendbar, s.n);
    Object.assign(l.offen.get(`${zeile.row}|exists`), { frisch: true, grund: a.grund });
  }
  return null;
}

// Der Schritt in den Namen des Empfängers, für eine glatte Anwendung.
function uebersetzt(l, s, z) {
  if (s.op === 'renameField') return { op: s.op, from: z.local, to: s.to };
  if (s.op === 'changeType') {
    const f = finde(l.beimEmpfaenger, z.local);
    return {
      op: s.op,
      field: z.local,
      from: typVon(f),
      to: s.to,
      dropped: [],
      ...(s.target ? { target: s.target } : {}),
    };
  }
  return { op: s.op, field: z.local };
}

function schonErfuellt(l, s, z) {
  const f = z && z.state === Z.linked ? finde(l.beimEmpfaenger, z.local) : null;
  if (!f) return false;
  if (s.op === 'renameField') return f.name === s.to;
  if (s.op === 'changeType') return f.type === s.to;
  if (s.op === 'setRequired') return f.required;
  return false;
}

// Ein Schritt des Pakets an einer Zeile (E5.1 bis E5.8).
function ordneFeldSchrittEin(l, s, z) {
  const aspekt = ASPEKT_DER_ART[s.op];
  if (s.op === 'deleteField') return loescheZeile(l, z);
  if (s.op === 'renameField' && z.state !== Z.linked) z.package = s.to;
  if (z.state === Z.notArrived) return null;
  if (z.state === Z.changedWithoutStep || z.state === Z.deletedByRecipient) {
    const art =
      z.state === Z.deletedByRecipient ? MELDUNGS_ARTEN.geloescht : MELDUNGS_ARTEN.ohneSchritt;
    return meldeSofort(l, z, aspekt, art, s.n);
  }
  if (schonErfuellt(l, s, z)) {
    if (s.op === 'renameField') z.package = s.to;
    return null;
  }
  if (s.op === 'renameField') {
    const anderes = finde(l.beimEmpfaenger, s.to);
    if (anderes && !gleich(anderes.name, z.local)) {
      z.package = s.to;
      beruehre(z, 'name');
      merkeOffen(l, z, 'name', MELDUNGS_ARTEN.gleicherName, s.n);
      l.offen.get(`${z.row}|name`).frisch = true;
      return null;
    }
  }
  if (z.touched.length > 0) {
    if (s.op === 'renameField') z.package = s.to;
    return merkeOffen(l, z, aspekt, MELDUNGS_ARTEN.beruehrt, s.n, s.dropped);
  }
  const a = wendeAnBeimEmpfaenger(l, uebersetzt(l, s, z), s);
  if (a.code) return a;
  if (s.op === 'renameField') {
    z.package = s.to;
    if (a.ok) z.local = s.to;
  }
  if (!a.ok) {
    beruehre(z, aspekt);
    merkeOffen(l, z, aspekt, a.art || MELDUNGS_ARTEN.nichtAnwendbar, s.n, s.dropped);
    Object.assign(l.offen.get(`${z.row}|${aspekt}`), {
      frisch: true,
      grund: a.grund,
      entfallen: a.entfallen,
    });
  }
  return null;
}

// Die Folge der verbundenen Felder beim Empfänger in den Namen des Empfängers,
// geordnet wie die Feld-Folge `paketFelder`.
function verbundeneFolge(l, paketFelder) {
  return paketFelder
    .map((f) => zeileZu(l, f.name))
    .filter((z) => z && z.state === Z.linked)
    .map((z) => z.local);
}

const folgeGleich = (l, paketFelder) => {
  const soll = verbundeneFolge(l, paketFelder);
  const ist = l.beimEmpfaenger.map((f) => f.name).filter((n) => soll.some((s) => gleich(s, n)));
  return stabil(ist.map(klein)) === stabil(soll.map(klein));
};

function verschieben(l, s) {
  const nachher = wendeAn(l.paketSeite, s);
  if (folgeGleich(l, nachher)) return null;
  if (l.orderTouched) return merkeOffen(l, null, 'order', MELDUNGS_ARTEN.beruehrt, s.n);
  const order = reihenfolgeMit(l.beimEmpfaenger, verbundeneFolge(l, nachher));
  const a = wendeAnBeimEmpfaenger(l, { op: 'moveField', order }, s);
  if (a.code) return a;
  if (!a.ok) {
    l.orderTouched = true;
    merkeOffen(l, null, 'order', MELDUNGS_ARTEN.nichtAnwendbar, s.n);
    Object.assign(l.offen.get('null|order'), { frisch: true, grund: a.grund });
  }
  return null;
}

// Stand des Empfängers gegen den Stand des Pakets nach allen neuen Schritten.
function standGleich(l, eintrag, ziel) {
  if (eintrag.aspect === 'order') return folgeGleich(l, ziel);
  const z = l.zeilen.find((x) => x.row === eintrag.row);
  const soll = z ? finde(ziel, z.package) : null;
  if (!z || !soll || z.state !== Z.linked) return false;
  const f = finde(l.beimEmpfaenger, z.local);
  if (!f) return false;
  if (eintrag.aspect === 'name') return f.name === soll.name;
  if (eintrag.aspect === 'type') return f.type === soll.type;
  if (eintrag.aspect === 'required') return f.required === soll.required;
  return false;
}

// Der Schritt eines «übernehmen» vom Stand des Empfängers zum Ziel (E5.4, E8).
function schrittZumZiel(l, eintrag, ziel, paketSchritte) {
  if (eintrag.aspect === 'order')
    return { op: 'moveField', order: reihenfolgeMit(l.beimEmpfaenger, verbundeneFolge(l, ziel)) };
  const z = l.zeilen.find((x) => x.row === eintrag.row);
  const soll = finde(ziel, z.package);
  if (eintrag.aspect === 'exists') {
    if (finde(l.beimEmpfaenger, soll.name)) return null;
    const brachte = paketSchritte[eintrag.step - 1];
    const { origin: _o, ...feld } = soll.eintrag;
    return {
      op: 'addField',
      field: feld,
      after: vorgaengerBeimEmpfaenger(l, ziel, soll.name),
      ...(brachte && brachte.fillDefault === true ? { fillDefault: true } : {}),
    };
  }
  if (eintrag.aspect === 'name') {
    const anderes = finde(l.beimEmpfaenger, soll.name);
    if (anderes && !gleich(anderes.name, z.local)) return null;
    return { op: 'renameField', from: z.local, to: soll.name };
  }
  if (eintrag.aspect === 'type') {
    const f = finde(l.beimEmpfaenger, z.local);
    const schritt = { op: 'changeType', field: z.local, from: f.type, to: soll.type, dropped: [] };
    const optionen = soll.eintrag.options;
    if (optionen && typeof optionen.table === 'string') schritt.target = optionen.table;
    return schritt;
  }
  return soll.required ? { op: 'setRequired', field: z.local } : null;
}

// Phase 2 (E4.4, E8): offene Meldungen und frühere Ablehnungen gegen den Stand
// des Pakets nach allen neuen Schritten.
function ordneAbgelehnteEin(l, ziel, paketSchritte) {
  // Früher nicht übernommen; die Meldung trägt das für die Vorschau (4T-002775).
  const frueher = new Set(l.declined.map((d) => `${d.row}|${d.aspect}`));
  for (const d of l.declined) {
    const schluessel = `${d.row}|${d.aspect}`;
    if (!l.offen.has(schluessel)) {
      const brachte = paketSchritte[d.step - 1];
      l.offen.set(schluessel, { ...d, dropped: (brachte && brachte.dropped) || [] });
    }
  }
  const declined = [];
  for (const e of l.offen.values()) {
    const z = e.row === null ? null : l.zeilen.find((x) => x.row === e.row);
    if (e.row !== null && !z) continue;
    if (standGleich(l, e, ziel)) {
      if (z) z.touched = z.touched.filter((a) => a !== e.aspect);
      continue;
    }
    // «Übernehmen» nur ohne Verlust (E6): nicht im selben Lauf wie eine Namens-
    // Gleichheit, eine abgewiesene Planung oder entfallende Angaben, und nur,
    // wenn die Naht den Schritt auf Probe trägt.
    const schritt = e.frisch ? null : schrittZumZiel(l, e, ziel, paketSchritte);
    const probe = schritt === null ? null : frage(l, schritt, e.dropped, true);
    const offenFuerWahl = probe !== null && probe.ok === true;
    const wahlen = offenFuerWahl ? [WAHLEN.nicht, WAHLEN.uebernehmen] : [WAHLEN.nicht];
    const gewaehlt = l.wahl.get(`${l.tabelle}|${e.row}|${e.aspect}`);
    const meldung = {
      tabelle: l.tabelle,
      row: e.row,
      feld: feldNameDer(z),
      aspekt: e.aspect,
      art: e.kind,
      schritt: e.step,
      wahlen,
      vorgabe: WAHLEN.nicht,
      ...(e.grund ? { grund: e.grund } : {}),
      ...(e.entfallen ? { entfallen: e.entfallen } : {}),
      ...(frueher.has(`${e.row}|${e.aspect}`) ? { erneutGemeldet: true } : {}),
    };
    l.meldungen.push(meldung);
    if (offenFuerWahl && gewaehlt === WAHLEN.uebernehmen) {
      const a = wendeAnBeimEmpfaenger(l, schritt, { n: e.step, dropped: e.dropped });
      if (a.code) return a;
      if (a.ok) {
        meldung.gewaehlt = WAHLEN.uebernehmen;
        if (e.aspect === 'exists') Object.assign(z, { state: Z.linked, local: z.package });
        if (e.aspect === 'name') z.local = schritt.to;
        if (z) z.touched = z.touched.filter((x) => x !== e.aspect);
        if (e.aspect === 'order') l.orderTouched = false;
        continue;
      }
    }
    if (e.aspect === 'exists' && z.state === Z.notArrived)
      l.bericht.push({ art: BERICHT_ARTEN.nichtGekommen, feld: z.package, row: z.row });
    if (z) beruehre(z, e.aspect);
    if (e.aspect === 'order') l.orderTouched = true;
    declined.push({ row: e.row, aspect: e.aspect, kind: e.kind, step: e.step });
  }
  l.declined = declined;
  return null;
}

// Eigene Schritte seit dem letzten Lauf auf die Zuordnung (E4.2).
function eigeneSchritte(l, eigene) {
  for (const s of eigene) {
    if (s.package !== undefined) return halt(AKTUALISIEREN_CODES.schrittFremd, { schritt: s.n });
    const name = s.op === 'renameField' ? s.from : s.field;
    const z = l.zeilen.find((x) => x.local !== null && gleich(x.local, name));
    if (s.op === 'moveField') l.orderTouched = true;
    if (!z) continue;
    if (s.op === 'renameField') {
      z.local = s.to;
      beruehre(z, 'name');
    } else if (s.op === 'changeType') beruehre(z, 'type');
    else if (s.op === 'setRequired') beruehre(z, 'required');
    else if (s.op === 'deleteField') {
      Object.assign(z, { state: Z.deletedByRecipient, local: null });
      l.declined = l.declined.filter((d) => d.row !== z.row);
    }
  }
  return null;
}

// Abgleich mit dem Bestand (E4.3).
function gleicheMitBestand(l, gesehen) {
  for (const z of l.zeilen.filter((x) => x.state === Z.linked)) {
    const f = finde(l.beimEmpfaenger, z.local);
    const paket = finde(gesehen, z.package);
    const typOk = z.touched.includes('type') || (f && paket && f.type === paket.type);
    if (!f || f.origin !== 'package' || !typOk) z.state = Z.changedWithoutStep;
  }
  // Wie beim Löschen mit Schritt: Was an einer solchen Zeile abgelehnt wurde,
  // ist schon gemeldet und lässt sich nicht mehr übernehmen. Bliebe es offen,
  // käme es bei jeder Aktualisierung wieder, und ein Typ-Wechsel suchte ein
  // Feld, das es nicht mehr gibt.
  const ohneSchritt = new Set(
    l.zeilen.filter((z) => z.state === Z.changedWithoutStep).map((z) => z.row),
  );
  l.declined = l.declined.filter((d) => !ohneSchritt.has(d.row));
  for (const f of l.beimEmpfaenger)
    if (
      f.origin === 'package' &&
      !l.zeilen.some((z) => z.state === Z.linked && gleich(z.local, f.name))
    )
      l.bericht.push({ art: BERICHT_ARTEN.ohneZeile, feld: f.name });
}

/**
 * Ordnet die Aktualisierung einer Tabelle ein (E4 bis E8).
 *
 * @param {{tabelle: string, kennung: string, merk: object, geliefert: object,
 *   empfaenger: object, wahl?: Map<string, string>, pruefe?: Function}} eingabe
 *   `merk` die Zuordnung der Tabelle aus der gesehenen Merk-Datei, `geliefert`
 *   der neu gelieferte Behälter, `empfaenger` die gelesene Definition des
 *   Empfängers (`fields`, `schemaSteps`, `schemaStand`).
 * @returns {object} `{ok: true, schritte, herkunftEntfernen, meldungen, bericht,
 *   zuordnung}` oder ein Halt `{ok: false, code, schritt?}`.
 */
function ordneTabelleEin(eingabe) {
  const { merk, geliefert, empfaenger } = eingabe;
  const neu = leseSchemaSchritte(geliefert);
  if (neu.stand === null) return halt(MIGRATION_CODES.quelleUnlesbar);
  const gesehen = leseSchemaSchritte(merk.definition);
  if (gesehen.stand === null) return halt(MIGRATION_CODES.quelleUnlesbar);
  if (empfaenger.schemaStand === null) return halt(MIGRATION_CODES.zielUnlesbar);
  const paketSchritte = neu.vorhanden ? neu.schritte : [];
  const alt = gesehen.vorhanden ? gesehen.schritte : [];
  if (paketSchritte.length < alt.length) return halt(AKTUALISIEREN_CODES.paketKuerzer);
  for (let i = 0; i < alt.length; i++)
    if (stabil(alt[i]) !== stabil(paketSchritte[i]))
      return halt(AKTUALISIEREN_CODES.geschichteAbweichend, { schritt: i + 1 });

  const l = lage(eingabe);
  const eigeneListe = (empfaenger.schemaSteps || []).filter((s) => s.n > merk.localStep);
  const fremd = eigeneSchritte(l, eigeneListe);
  if (fremd) return fremd;
  gleicheMitBestand(l, l.paketSeite);

  for (const s of paketSchritte.slice(alt.length)) {
    let ergebnis = null;
    if (s.op === 'addField') ergebnis = hinzufuegen(l, s);
    else if (s.op === 'moveField') ergebnis = verschieben(l, s);
    else {
      const z = zeileZu(l, s.op === 'renameField' ? s.from : s.field);
      if (z) ergebnis = ordneFeldSchrittEin(l, s, z);
    }
    if (ergebnis && ergebnis.ok === false) return ergebnis;
    l.paketSeite = wendeAn(l.paketSeite, s);
  }
  const ziel = felderVon(geliefert);
  const abgelehnt = ordneAbgelehnteEin(l, ziel, paketSchritte);
  if (abgelehnt) return abgelehnt;

  // Abschluss (E4.5).
  for (const z of l.zeilen.filter((x) => x.state === Z.linked))
    z.touched = z.touched.filter(
      (a) =>
        l.declined.some((d) => d.row === z.row && d.aspect === a) ||
        !standGleich(l, { row: z.row, aspect: a }, ziel),
    );
  if (l.orderTouched && !l.declined.some((d) => d.aspect === 'order') && folgeGleich(l, ziel))
    l.orderTouched = false;

  return {
    ok: true,
    schritte: l.schritte,
    herkunftEntfernen: l.herkunftEntfernen,
    meldungen: l.meldungen,
    bericht: l.bericht,
    zuordnung: {
      localStep: (empfaenger.schemaStand || 0) + l.schritte.length,
      fields: l.zeilen,
      orderTouched: l.orderTouched,
      declined: l.declined,
    },
  };
}

/**
 * Lage und Einordnung der ganzen Aktualisierung (E4.1, E10).
 *
 * @param {{merk: object, paket: {kennung: string, stand: number}, tabellen:
 *   Object<string, {storage: string, behaelter: object}>, empfaenger:
 *   Object<string, {storage: string, definition: object}|null>, wahl?:
 *   Array<{tabelle: string, row: number|null, aspekt: string, wahl: string}>,
 *   pruefe?: (tabelle: string) => Function}} eingabe `merk` ist das Ergebnis von
 *   `leseMerkStand`.
 * @returns {object} `{ok: true, tabellen, meldungen, neueTabellen,
 *   entfernteTabellen, fehlendeTabellen}` oder eine Abweisung.
 */
function planeAktualisierung(eingabe) {
  const { merk, paket } = eingabe;
  if (!merk || !merk.zuordnung) return halt(AKTUALISIEREN_CODES.ohneZuordnung);
  if (merk.inhalt.package.id !== paket.kennung) return halt(AKTUALISIEREN_CODES.fremdesPaket);
  if (!(paket.stand > merk.paket.revision)) return halt(AKTUALISIEREN_CODES.nichtNeuer);
  const wahl = new Map(
    (eingabe.wahl || []).map((w) => [`${w.tabelle}|${w.row}|${w.aspekt}`, w.wahl]),
  );
  const gesehen = Object.keys(merk.zuordnung);
  const geliefert = Object.keys(eingabe.tabellen);
  const ergebnis = {
    ok: true,
    tabellen: {},
    meldungen: [],
    neueTabellen: geliefert.filter((n) => !gesehen.includes(n)),
    entfernteTabellen: gesehen.filter((n) => !geliefert.includes(n)),
    fehlendeTabellen: [],
  };
  for (const name of gesehen.filter((n) => geliefert.includes(n))) {
    const empfaenger = eingabe.empfaenger[name];
    if (!empfaenger) {
      ergebnis.fehlendeTabellen.push(name);
      continue;
    }
    const t = ordneTabelleEin({
      tabelle: name,
      kennung: paket.kennung,
      merk: merk.zuordnung[name],
      geliefert: eingabe.tabellen[name].behaelter,
      empfaenger: empfaenger.definition,
      wahl,
      pruefe: eingabe.pruefe ? eingabe.pruefe(name) : undefined,
    });
    if (!t.ok) return { ...t, tabelle: name };
    if (empfaenger.storage !== eingabe.tabellen[name].storage)
      t.bericht.push({
        art: BERICHT_ARTEN.ablageAbweichend,
        empfaenger: empfaenger.storage,
        paket: eingabe.tabellen[name].storage,
      });
    ergebnis.tabellen[name] = t;
    ergebnis.meldungen.push(...t.meldungen);
  }
  return ergebnis;
}

module.exports = {
  AKTUALISIEREN_CODES,
  MELDUNGS_ARTEN,
  WAHLEN,
  BERICHT_ARTEN,
  ordneTabelleEin,
  planeAktualisierung,
};
