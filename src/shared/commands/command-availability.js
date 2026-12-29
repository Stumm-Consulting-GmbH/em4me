// 4T-001635 (Epic 3E-000295): Verfuegbarkeits-Modell der Kommandos.
//
// Die eine Quelle der Frage «ist dieses Kommando gerade verfuegbar?». Bis
// hierher beantworten Menue (src/main/menu/menu.js, enabled-Ausdruecke je
// Eintrag) und Kommando-Palette (src/renderer/modules/command-palette.js,
// acht Kontext-Mengen plus Sonderfaelle) sie getrennt, mit eigenen Regeln und
// eigenem Zustands-Kontext; die Erhebung in 4T-000918 hat sechs auseinander
// laufende Antworten gemessen und, gewichtiger, den doppelt gebauten Zustand
// gefunden. Diese Datei traegt den Katalog der benannten Bedingungen und ihre
// Auswertung; Menue und Palette werden in 4T-001637 und 4T-001636 zu
// Verbrauchern.
//
// Bauform nach drei Vorbildern des Bestands statt neu erfunden:
//   - command-bindings.js (4T-000993): Nachbardatei der Registry, Import-
//     Richtung einseitig commands.js -> hierher, nie umgekehrt. Diese Datei
//     kennt die Kommando-Liste nicht und arbeitet nur auf uebergebenen Namen
//     und Kontext-Objekten.
//   - command-placement.js (4T-000520): Datenmodell neben der Registry mit
//     defensiver Normalisierung und einem Waechter-Test gegen den realen
//     Bestand.
//   - disabledCommandIdSet in extensions/extensions-core.js: Main und
//     Renderer lesen die EXISTENZ-Achse eines Kommandos bereits gemeinsam aus
//     src/shared/. Die VERFUEGBARKEITS-Achse ist die letzte, die es nicht
//     ist; dieser Vorgang zieht sie an dieselbe Stelle nach.
//
// Prozessneutral (CJS, ohne DOM und ohne Electron), damit Main und Renderer
// dasselbe Modul lesen.
//
// GRENZE, benannt statt verschwiegen (Zuschnitt 4T-000918, Schritt 2): Das
// Modell teilt die REGEL, nicht die QUELLE des Zustands. hasArea, hasBook,
// hasShelf und hasWorkspace sind main-seitige Wahrheit aus der App-Registry,
// hasTab, systemTab und manualTab renderer-seitige; der Renderer haelt von den
// ersten vier nur eine per Broadcast nachgezogene Kopie. Ein Waechter kann
// deshalb pruefen, dass beide Seiten dieselbe Regel auf dieselben Feldnamen
// anwenden, nicht dass beide denselben WERT sehen. Das Restrisiko eines
// ausbleibenden Broadcasts deckt 4T-001638 mit zwei E2E-Faellen ab.
'use strict';

// --- Kontext-Vertrag ---------------------------------------------------------
//
// Die Felder, auf denen der Katalog arbeitet. Jede Prozess-Seite baut ihn an
// GENAU EINER Stelle: der Renderer in der Palette (4T-001636), der Main aus
// dem normalisierten Menue-Zustand (4T-001637). Bis dahin ist der Vertrag hier
// nur beschrieben und geprueft, nicht befuellt.
//
// Die neun gemeinsamen Felder kennen beide Seiten; die zwei renderer-eigenen
// braucht nur, wer die drei menuefreien Bedingungen auswertet (tabelle,
// editorUndKalender) — im Menue gibt es zu ihnen keinen Eintrag, gegen den
// sie divergieren koennten.
const SHARED_CONTEXT_FIELDS = [
  'hasTab',
  'manualTab',
  'systemTab',
  'viewMode',
  'editMode',
  'hasArea',
  'hasBook',
  'hasShelf',
  'hasWorkspace',
  // 4T-001697 (Epic 3E-000287): Traegt das aktive Dokument eine
  // Canvas-Flaeche? Das zehnte gemeinsame Feld und das einzige, das eine
  // Eigenschaft des INHALTS meldet statt eine des Zustands; beide Seiten
  // ermitteln es aus derselben Quelle (istCanvasModusVerfuegbar in tabs.js),
  // der Main ueber den normalisierten Menue-Zustand, der Renderer direkt.
  'canvasTab',
  // 4T-001847 (Epic 3E-000110): Ist das aktive Dokument eine Tafel UND die
  // Erweiterung «Kanban» eingeschaltet? Das elfte gemeinsame Feld und das
  // zweite, das eine Eigenschaft des INHALTS meldet; beide Seiten ermitteln es
  // aus derselben Quelle (istTafelModusVerfuegbar), der Main ueber den
  // normalisierten Menue-Zustand, der Renderer direkt.
  'tafelTab',
  // 4T-002160 (Epic 3E-000149): Ist das aktive Dokument eine Praesentation UND
  // die Erweiterung «Praesentation» eingeschaltet? Im Zuschnitt von `tafelTab`
  // und aus derselben Art Quelle (istPraesentationsModusVerfuegbar), der Main
  // ueber den normalisierten Menue-Zustand, der Renderer direkt.
  'praesentationTab',
  // 4T-001852 (Epic 3E-000110): Ist das aktive Dokument leer, also ohne Inhalt
  // ausser Leerraum? Das zwoelfte gemeinsame Feld und das dritte, das eine
  // Eigenschaft des INHALTS meldet. Beide Seiten ermitteln es aus derselben
  // Quelle — `dokumentIstLeer` weiter unten in dieser Datei —, der Main ueber
  // den normalisierten Menue-Zustand, der Renderer direkt.
  //
  // **Es ist bewusst kein Kanban-Feld**, obwohl heute nur ein Kanban-Befehl es
  // liest: «Das Dokument ist leer» ist eine Eigenschaft des Dokuments und
  // keine der Tafel. Ein Feld namens `tafelUmwandelbar` haette dieselbe Frage
  // unter einem Namen versteckt, der beim naechsten Verbraucher nicht mehr
  // passt.
  'leeresDokument',
  // 4T-002024 (Epic 3E-000192): Die beiden Lagen des aktiven Editors, an denen
  // die Diagramm-Kommandos hängen. `inDatentabelle`: Die Schreibmarke steht in
  // einer Datentabelle, oder eine Datentabelle ist angeklickt (Rechtsklick,
  // Arbeit in einer Zelle). `diagrammGewaehlt`: Die Schreibmarke steht in
  // einem Diagramm-Block, oder ein Diagramm ist angeklickt. Beide Seiten
  // lesen sie aus derselben Quelle (lageFuer in
  // src/renderer/modules/charts/chart-lage.js), die Palette direkt, der Main
  // über den gemeldeten Menü-Zustand.
  //
  // **Erste Felder, die eine Lage IN der Ansicht melden** statt einer
  // Eigenschaft des Dokuments oder des Zustands. Der Katalog-Kommentar bei
  // `tafelKarte` hat das für die Kanban- und Canvas-Befehle bewusst
  // vermieden, weil jeder Klick über die Prozess-Brücke gemeldet werden
  // müsste; hier verlangt die Anforderung, dass beide Kommandos im Menü
  // «nicht wählbar» sind, statt einen Fehlgriff mit einer Meldung abzufangen.
  // Gemeldet wird deshalb nur bei einem Wechsel eines der beiden Werte,
  // entprellt.
  'inDatentabelle',
  'diagrammGewaehlt',
  // 4T-002642 (Epic 3E-000397): Ist im Verlauf der besuchten Orte des Fensters
  // ein Schritt zurück bzw. vor möglich? Weder Eigenschaft des Dokuments noch
  // des Zustands, sondern des Verlaufs; beide Seiten lesen sie aus derselben
  // Quelle (navigationsZustand in views/navigation-verlauf-bedienung.js), der
  // Main über den gemeldeten Menü-Zustand, die Palette direkt.
  'kannZurueck',
  'kannVor',
];
// 4T-002406 (Epic 3E-000266, F7 A): `karteikarteTab` — ist das aktive Dokument
// eine Karteikarte? Renderer-eigen wie die beiden anderen, weil die Antwort aus
// dem Überblick der Datenbank und dem Dateikopf des Reiters kommt, die der
// gemeldete Menü-Zustand nicht führt; sie trägt nur ein menüfreies Kommando.
const RENDERER_CONTEXT_FIELDS = ['inTable', 'hasCalendarConfig', 'karteikarteTab'];
const AVAILABILITY_CONTEXT_FIELDS = [...SHARED_CONTEXT_FIELDS, ...RENDERER_CONTEXT_FIELDS];

// viewMode ist das einzige nicht-boolsche Feld: 'source' | 'split' | 'live' |
// 'rendered' | 'mindmap' | 'canvas' | 'kanban' | 'presentation' | null. Alles
// Uebrige ist boolsch. ('canvas' seit 4T-001653, im Katalog gebraucht von
// 4T-001697; 'kanban' seit 4T-001847; 'presentation' seit 4T-002160.)
const VIEW_MODE_FIELD = 'viewMode';

// Defensive Normalisierung nach dem Muster normalizeCommandPlacement: ein
// fehlendes oder defektes Feld faellt auf den Wert zurueck, den ein frisch
// gestartetes Fenster ohne Reiter haette, statt undefined durch die Regeln zu
// tragen. Beide Verbraucher rufen sie einmal auf und geben das Ergebnis weiter.
//
// 4T-002642 (Epic 3E-000397): Der Kontext entsteht als Kopie einer fertigen
// Vorlage, nicht durch Anfügen Feld für Feld. Ein leeres Objekt, dem Felder
// über einen berechneten Namen angefügt werden, stellt die JavaScript-Maschine
// ab einer bestimmten Feldzahl auf die langsame Wörterbuch-Form um; gemessen
// kippte es zwischen 18 und 20 Feldern, also mit `kannZurueck` und `kannVor`.
// In dieser Form kostet jede Kopie `{ ...ctx }` rund das Achtzigfache, und die
// Aufzählungs-Prüfungen in test/unit/command-availability.test.js und
// test/unit/renderer/kommando-verfuegbarkeit-palette.test.js liefen rund
// hundertmal länger. Die Kopie per Spread ergibt dagegen die schnelle Form,
// unabhängig von der Feldzahl; das Zuweisen auf vorhandene Felder behält sie.
const KONTEXT_VORLAGE = (() => {
  const roh = {};
  for (const feld of AVAILABILITY_CONTEXT_FIELDS) {
    roh[feld] = feld === VIEW_MODE_FIELD ? null : false;
  }
  return { ...roh };
})();

function availabilityContext(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const ctx = { ...KONTEXT_VORLAGE };
  for (const feld of AVAILABILITY_CONTEXT_FIELDS) {
    if (feld === VIEW_MODE_FIELD) {
      ctx[feld] = typeof r[feld] === 'string' && r[feld] !== '' ? r[feld] : null;
    } else {
      ctx[feld] = !!r[feld];
    }
  }
  return ctx;
}

// --- Herleitung einzelner Vertrags-Felder ------------------------------------

/**
 * Ist dieser Dokument-Text leer, also ohne Inhalt ausser Leerraum?
 *
 * 4T-001852: Die eine Herleitung des Vertrags-Feldes `leeresDokument`. Sie
 * steht hier und nicht bei ihren beiden Aufrufern, weil die GRENZE zwischen
 * «leer» und «hat Inhalt» ueber die Freigabe eines Kommandos entscheidet: Ein
 * Dokument aus einem einzigen Zeilenumbruch muss auf beiden Prozess-Seiten
 * dieselbe Antwort bekommen, sonst zeigt das Menue etwas anderes als die
 * Kommando-Palette. Ein fehlender oder nicht textlicher Inhalt gilt als leer —
 * ein Reiter ohne Text hat keinen, den eine Umwandlung ueberschreiben koennte.
 *
 * @param {string} inhalt Dokument-Text.
 * @returns {boolean}
 */
function dokumentIstLeer(inhalt) {
  return typeof inhalt !== 'string' || inhalt.trim() === '';
}

// --- Abgeleitete Teil-Bedingungen --------------------------------------------

// Quelltext sichtbar. Heute zweimal gebildet: als sourceVisible in der Palette
// und als togglesEnabled in tabs.js, das der Renderer dem Main meldet. Beide
// Ausdruecke sind woertlich dieser hier; togglesEnabled entfaellt mit
// 4T-001637 als gemeldetes Feld.
function sourceVisible(ctx) {
  return ctx.viewMode === 'source' || ctx.viewMode === 'split' || ctx.viewMode === 'live';
}

// Editor-Kontext: bearbeitbarer Datei-Reiter mit sichtbarem Editor (Guard-
// Muster von edit.insertTimestamp in app-init.js).
function editorContext(ctx) {
  return (
    !!ctx.hasTab &&
    !ctx.manualTab &&
    !ctx.systemTab &&
    !!ctx.editMode &&
    ctx.viewMode !== 'rendered'
  );
}

// --- Der Bedingungs-Katalog --------------------------------------------------
//
// Sechzehn Namen, dreizehn davon heute im Menue belegt, drei nur in der
// Palette. Keiner ist erfunden: Sie sind die Namen der heutigen Palette-Mengen
// (dort bereits benannt), auf die die Erhebung die Menue-Seite abgebildet hat.
//
// Gewachsen ist der Katalog seither um die drei Canvas-Bedingungen (zwei mit
// 4T-001697, die dritte mit 4T-001805); die Zahl oben nennt den Stand der
// Erhebung, an dem die Namen belegt sind, und wird deshalb nicht fortgezaehlt.
//
// `felder` nennt die gelesenen Kontext-Felder. Es ist Dokumentation UND
// Pruefgegenstand: Der Waechter stellt jede Bedingung gegen einen Kontext, in
// dem nur diese Felder gesetzt sind, und faellt auf, wenn eine Regel still ein
// weiteres Feld liest.
//
// Namens-Hinweis: `viewMode` ist zugleich ein Bedingungs-Name und ein
// Kontext-Feld. Das ist bewusst so belassen — der Name stammt aus der Messung
// und aus VIEW_MODE_COMMANDS der Palette, und ein hier erfundener zweiter Name
// haette die Rueckverfolgbarkeit zur Erhebung gekostet.
const AVAILABILITY_CATALOG = [
  { name: 'immer', felder: [], pruefe: () => true },
  { name: 'anyTab', felder: ['hasTab'], pruefe: (c) => !!c.hasTab },
  {
    name: 'contentTab',
    felder: ['hasTab', 'systemTab'],
    pruefe: (c) => !!c.hasTab && !c.systemTab,
  },
  {
    name: 'fileTab',
    felder: ['hasTab', 'manualTab', 'systemTab'],
    pruefe: (c) => !!c.hasTab && !c.manualTab && !c.systemTab,
  },
  { name: 'viewMode', felder: ['systemTab'], pruefe: (c) => !c.systemTab },
  // 4T-001765 (Epic 3E-000186, E6): Die Bedingung der drei Editor-Schalter
  // (Umbruch, Zeilennummern, Gliederung) traegt seit diesem Vorgang die
  // STRENGERE Regel, die die Statusleiste bis dahin zusaetzlich zum Modell
  // selbst mitbrachte: ein geoeffnetes Dokument, das keine System-Seite ist
  // (`hasTab` und `!systemTab`, tabs.js `!sourceVisible || !tab` mit
  // `sourceVisible = !systemTab && …`). Sie wandert hierher und nicht
  // umgekehrt, weil sie das richtigere Verhalten ist: Ein Schalter fuer den
  // Umbruch des Quelltexts hat ohne Quelltext nichts zu schalten. Fuer die
  // LEISTE aendert sich dadurch nichts (AK2/AK4 von 4T-001765); im MENUE
  // stehen die drei Eintraege jetzt auch auf einer System-Seite blass da,
  // deren gespeicherter Ansichts-Modus zufaellig ein Quelltext-Modus ist —
  // genau die Gleichstellung beider Bedienorte, die E6 bezweckt.
  {
    name: 'sourceToggle',
    felder: ['hasTab', 'systemTab', 'viewMode'],
    pruefe: (c) => !!c.hasTab && !c.systemTab && sourceVisible(c),
  },
  { name: 'area', felder: ['hasArea'], pruefe: (c) => !!c.hasArea },
  {
    name: 'areaOhneBuchUndRegal',
    felder: ['hasArea', 'hasBook', 'hasShelf'],
    pruefe: (c) => !!c.hasArea && !c.hasBook && !c.hasShelf,
  },
  {
    name: 'areaOrTab',
    felder: ['hasArea', 'hasTab'],
    pruefe: (c) => !!c.hasArea || !!c.hasTab,
  },
  { name: 'buch', felder: ['hasBook'], pruefe: (c) => !!c.hasBook },
  { name: 'regal', felder: ['hasShelf'], pruefe: (c) => !!c.hasShelf },
  { name: 'workspaceMit', felder: ['hasWorkspace'], pruefe: (c) => !!c.hasWorkspace },
  { name: 'workspaceOhne', felder: ['hasWorkspace'], pruefe: (c) => !c.hasWorkspace },
  // 4T-001697 (Epic 3E-000287): Die beiden Canvas-Bedingungen. Ihre Ausdruecke
  // stammen WOERTLICH aus den enabled-Zeilen von menu.js und sind hier nicht
  // neu erfunden; der Vorgang verschiebt den Ort der Regel und aendert ihr
  // Ergebnis nicht. Der Ansichts-Modus ist der einzige dokument-abhaengige der
  // sechs (Anordnung des Product Owners nach der Abnahme, AK9/AK10 der Story
  // 4S-000916), und die Karten-Anlage wirkt zusaetzlich nur in der offenen
  // Flaeche.
  {
    name: 'canvasAnsicht',
    felder: ['systemTab', 'canvasTab'],
    pruefe: (c) => !c.systemTab && !!c.canvasTab,
  },
  {
    name: 'canvasKarte',
    felder: ['systemTab', 'canvasTab', 'viewMode'],
    pruefe: (c) => !c.systemTab && !!c.canvasTab && c.viewMode === 'canvas',
  },
  // 4T-001805 (Epic 3E-000292): Die dritte Canvas-Bedingung. Sie gilt fuer
  // Befehle, die eine OFFENE Flaeche brauchen und unter einem Menue-Punkt mit
  // eigener Freigabe-Regel haengen — heute die Ausgabe im offenen Format JSON
  // Canvas im Untermenue «Exportieren».
  //
  // **Warum `hasTab` ausdruecklich dasteht.** Der Inhalt ist der von
  // `canvasKarte`, und im laufenden Programm setzt `canvasTab` einen aktiven
  // Reiter ohnehin voraus (es entsteht aus ihm, ueber
  // istCanvasModusVerfuegbar). Der Untermenue-Punkt «Exportieren» traegt aber
  // die eigene Regel `hasTab && !systemTab`, und der Durchlauf-Waechter aus
  // 4T-001637 prueft jede Kind-Bedingung gegen ALLE Kontext-Belegungen — auch
  // gegen die im Programm unmoegliche Lage «Flaeche ohne Reiter». Die
  // ausgeschriebene Voraussetzung ist dort nicht nur die gruene, sondern die
  // ehrlichere Form: Sie sagt, was der Befehl wirklich braucht, statt es aus
  // einem anderen Feld zu folgern.
  //
  // **Eine eigene Bedingung statt einer Aenderung an den beiden vorhandenen**
  // (Ausfuehrungs-Entscheidung der Sitzung vom 2026-09-19): `canvasAnsicht` und
  // `canvasKarte` tragen fremde Befehle, und ihr Vermerk, die Ausdruecke
  // stammten woertlich aus den enabled-Zeilen von menu.js, soll wahr bleiben.
  {
    name: 'canvasFlaecheOffen',
    felder: ['hasTab', 'systemTab', 'canvasTab', 'viewMode'],
    pruefe: (c) => !!c.hasTab && !c.systemTab && !!c.canvasTab && c.viewMode === 'canvas',
  },
  // 4T-001847 (Epic 3E-000110): Die Bedingung des Tafel-Ansichts-Modus, im
  // Zuschnitt von `canvasAnsicht` und aus demselben Grund: Der Modus ist
  // dokument-abhaengig, und ohne Tafel im Dokument gibt es nichts zu zeigen.
  // Eine eigene Bedingung statt einer Wiederverwendung von `canvasAnsicht`,
  // weil beide verschiedene Dokument-Eigenschaften meinen — ein Dokument kann
  // eine Flaeche tragen, ohne eine Tafel zu sein, und umgekehrt.
  {
    name: 'tafelAnsicht',
    felder: ['systemTab', 'tafelTab'],
    pruefe: (c) => !c.systemTab && !!c.tafelTab,
  },
  // 4T-002160 (Epic 3E-000149): Die Bedingung des Praesentations-Ansichts-Modus,
  // im Zuschnitt von `tafelAnsicht`. Eine eigene Bedingung, weil sie eine
  // eigene Dokument-Eigenschaft meint — ein Dokument kann eine Praesentation
  // sein, ohne eine Tafel zu sein, und umgekehrt.
  {
    name: 'praesentationsAnsicht',
    felder: ['systemTab', 'praesentationTab'],
    pruefe: (c) => !c.systemTab && !!c.praesentationTab,
  },
  // 4T-002162 (Epic 3E-000149): Die Bedingung der Vorfuehrung, im Zuschnitt von
  // `tafelKarte`: Die Vorfuehrung startet aus der GEZEIGTEN Praesentations-
  // Ansicht und nirgends sonst. Kein neues Feld — `praesentationTab` und
  // `viewMode` tragen sie bereits.
  {
    name: 'praesentationsAnsichtAktiv',
    felder: ['systemTab', 'praesentationTab', 'viewMode'],
    pruefe: (c) => !c.systemTab && !!c.praesentationTab && c.viewMode === 'presentation',
  },
  // 4T-002163 (Epic 3E-000149): Die Bedingung der beiden Ausgaben des
  // Foliensatzes (PDF, HTML-Seiten), im Zuschnitt von `canvasFlaecheOffen` und
  // aus demselben Grund: Beide haengen im Untermenue «Exportieren», dessen
  // eigene Regel `hasTab && !systemTab` lautet, und der Durchlauf-Waechter
  // prueft jede Kind-Bedingung gegen alle Kontext-Belegungen. Der Inhalt ist
  // der von `praesentationsAnsicht` mit ausgeschriebenem `hasTab`; eine
  // Ausgabe braucht die Praesentation, nicht ihre gezeigte Ansicht (Stories
  // 4S-001054 und 4S-001057, AK1). Eine eigene Bedingung statt einer Aenderung
  // an `praesentationsAnsicht`, weil jene den Ansichts-Modus traegt.
  {
    name: 'praesentationsDokument',
    felder: ['hasTab', 'systemTab', 'praesentationTab'],
    pruefe: (c) => !!c.hasTab && !c.systemTab && !!c.praesentationTab,
  },
  // 4T-002282 (Epic 3E-000348): Die Bedingung des Dialogs «Gestaltung dieser
  // Präsentation…», der in den Dateikopf schreibt: eine Präsentation, die
  // geschrieben werden darf — weder Handbuch- noch System-Seite und im
  // Änderungs-Modus. `editMode` steht hier im Katalog (wie bei
  // `tafelAenderbar`), weil die Story die Verfügbarkeit nur in einer änderbaren
  // Präsentation zusagt; der Main übernimmt das Feld aus dem gemeldeten
  // Zustand (wie bei `datentabelleAenderbar`). Die Ansicht spielt keine Rolle:
  // Der Kopf ist in jeder Ansicht derselbe.
  {
    name: 'praesentationAenderbar',
    felder: ['hasTab', 'manualTab', 'systemTab', 'editMode', 'praesentationTab'],
    pruefe: (c) =>
      !!c.hasTab && !c.manualTab && !c.systemTab && !!c.editMode && !!c.praesentationTab,
  },
  // 4T-001849 (Epic 3E-000110): Die Bedingung der Tafel-Befehle, im Zuschnitt
  // von `canvasKarte` und aus demselben Grund: Die Karte entsteht in der
  // gezeigten Tafel, und die gibt es nur in dieser Ansicht.
  //
  // Seit 4T-002843 tragen sie allein die beiden Anzeige-Schalter der Tafel:
  // Sie ändern das Dokument nicht und wirken auch im Lese-Zustand. Die
  // schreibenden Befehle tragen `tafelAenderbar` darunter.
  //
  // Dass eine Karte GEWÄHLT ist, steht bewusst nicht im Katalog, mit derselben
  // Begründung wie bei den Flächen-Befehlen: Das ist ein Zustand der Ansicht,
  // den der Kontext des Modells nicht kennt und der bei jedem Klick über die
  // Prozess-Brücke gemeldet werden müsste. Den Fall fängt der Guard der
  // Einbettung mit einem gesagten Fehlschlag ab.
  {
    name: 'tafelKarte',
    felder: ['systemTab', 'tafelTab', 'viewMode'],
    pruefe: (c) => !c.systemTab && !!c.tafelTab && c.viewMode === 'kanban',
  },
  // 4T-002843 (Epic 3E-000499): Die Bedingung der schreibenden Tafel-Befehle:
  // `tafelKarte` an einem Dokument, das geschrieben werden darf, im Zuschnitt
  // von `praesentationAenderbar`. Bis dahin waren sie im Lese-Zustand wählbar,
  // bewirkten nichts und sagten es erst nach dem Anwählen. `editMode` wechselt
  // nicht mit jedem Klick und wird ohnehin gemeldet. Der Guard der Einbettung
  // bleibt: Ein selbst belegtes Tastenkürzel fragt diese Bedingung nicht.
  {
    name: 'tafelAenderbar',
    felder: ['hasTab', 'manualTab', 'systemTab', 'editMode', 'viewMode', 'tafelTab'],
    pruefe: (c) =>
      !!c.hasTab &&
      !c.manualTab &&
      !c.systemTab &&
      !!c.editMode &&
      !!c.tafelTab &&
      c.viewMode === 'kanban',
  },
  // 4T-001852 (Epic 3E-000110): Die Bedingung des Umwandelns. Sie verlangt ein
  // geoeffnetes Dokument, das geschrieben werden darf (weder Handbuch- noch
  // System-Seite), das leer ist und das noch keine Tafel ist.
  //
  // **Warum `tafelTab` ausdruecklich dasteht**, obwohl ein Tafel-Dokument
  // schon wegen seines Kopf-Kennzeichens nie leer sein kann: dieselbe
  // Ueberlegung wie bei `canvasFlaecheOffen`. Die Zusage der Story lautet, dass
  // das Umwandeln an einer Tafel sichtbar deaktiviert ist; sie ausgeschrieben
  // hinzuschreiben sagt, was der Befehl wirklich braucht, statt es aus einem
  // anderen Feld zu folgern.
  //
  // **Dass das Dokument im Aenderungs-Modus steht, gehoert bewusst nicht in
  // den Katalog**, anders als bei `tafelAenderbar` darüber: 4T-002843 hat
  // allein die Befehle der offenen Tafel umgestellt. Der Guard des Kommandos
  // fängt den Fall mit einem gesagten Fehlschlag ab.
  {
    name: 'leeresDokumentOhneTafel',
    felder: ['hasTab', 'manualTab', 'systemTab', 'tafelTab', 'leeresDokument'],
    pruefe: (c) => !!c.hasTab && !c.manualTab && !c.systemTab && !c.tafelTab && !!c.leeresDokument,
  },
  // 4T-002024 (Epic 3E-000192): Die Bedingungen der beiden Diagramm-Kommandos.
  // Ein änderbares Dokument im Editor-Kontext (dieselbe Regel wie `editor`),
  // eine Ansicht mit Quelltext oder Live-Modus (`sourceVisible` hält Canvas-,
  // Tafel- und Mindmap-Ansicht heraus, in denen die Lage nichts bedeutet) und
  // die jeweilige Lage. Die Lese-Ansicht fällt schon über `editorContext`
  // heraus. Anders als `editor` tragen beide einen Menü-Eintrag; der Main
  // übernimmt `editMode` deshalb seither aus dem gemeldeten Zustand. Welche
  // weiteren Menü-Einträge `editMode` lesen dürfen (heute die von
  // `praesentationAenderbar` und `tafelAenderbar`), hält der Wächter
  // diagramm-menue-ort.test.js fest.
  {
    name: 'datentabelleAenderbar',
    felder: ['hasTab', 'manualTab', 'systemTab', 'editMode', 'viewMode', 'inDatentabelle'],
    pruefe: (c) => editorContext(c) && sourceVisible(c) && !!c.inDatentabelle,
  },
  {
    name: 'diagrammAenderbar',
    felder: ['hasTab', 'manualTab', 'systemTab', 'editMode', 'viewMode', 'diagrammGewaehlt'],
    pruefe: (c) => editorContext(c) && sourceVisible(c) && !!c.diagrammGewaehlt,
  },
  {
    name: 'editor',
    felder: ['hasTab', 'manualTab', 'systemTab', 'editMode', 'viewMode'],
    pruefe: (c) => editorContext(c),
  },
  {
    name: 'tabelle',
    felder: ['hasTab', 'manualTab', 'systemTab', 'editMode', 'viewMode', 'inTable'],
    pruefe: (c) => editorContext(c) && !!c.inTable,
  },
  {
    name: 'editorUndKalender',
    felder: [
      'hasTab',
      'manualTab',
      'systemTab',
      'editMode',
      'viewMode',
      'hasArea',
      'hasCalendarConfig',
    ],
    pruefe: (c) => editorContext(c) && !!c.hasArea && !!c.hasCalendarConfig,
  },
  // 4T-001874 (Epic 3E-000323): Die Bedingung des Dialogs «Datum umrechnen»:
  // ein Bereich ist geöffnet und trägt mindestens eine Zeitrechnung. Bewusst
  // OHNE die Editor-Bedingung von `editorUndKalender`, weil der Dialog nichts
  // schreibt und auch in der Lese-Ansicht und ohne geöffnetes Dokument seinen
  // Zweck erfüllt; die Vorbelegung aus dem Cursor entfällt dann. Sie liest das
  // renderer-eigene Feld `hasCalendarConfig` und steht deshalb wie jene ohne
  // Menü-Eintrag.
  {
    name: 'bereichUndKalender',
    felder: ['hasArea', 'hasCalendarConfig'],
    pruefe: (c) => !!c.hasArea && !!c.hasCalendarConfig,
  },
  // 4T-002406 (Epic 3E-000266, F7 A): Die Bedingung von «In der Maske öffnen»:
  // das aktive Dokument ist eine Karteikarte. Das Feld setzt einen Dokument-
  // Reiter voraus und ist im Aus-Zustand der Erweiterung «Datenbank» falsch; es
  // ist renderer-eigen, die Bedingung deshalb menüfrei.
  { name: 'karteikarte', felder: ['karteikarteTab'], pruefe: (c) => !!c.karteikarteTab },
  // 4T-002642 (Epic 3E-000397): «Zurück» und «Vor» zwischen besuchten Orten.
  // Je ein Feld, sonst nichts: Der Verlauf gilt in jeder Ansicht und auch ohne
  // offenes Dokument (ein geschlossenes öffnet wieder).
  { name: 'navZurueck', felder: ['kannZurueck'], pruefe: (c) => !!c.kannZurueck },
  { name: 'navVor', felder: ['kannVor'], pruefe: (c) => !!c.kannVor },
];

const AVAILABILITY_NAMES = AVAILABILITY_CATALOG.map((b) => b.name);
const AVAILABILITY_BY_NAME = new Map(AVAILABILITY_CATALOG.map((b) => [b.name, b]));

// Die drei Bedingungen ohne jeden Menue-Eintrag. Gegengeprueft an der
// vollstaendigen Liste der 55 Menue-Kommandos (Erhebung 4T-000918): kein
// table.*- und kein editorScoped-Kommando hat einen Menue-Eintrag. Sie stehen
// im Katalog, damit die Palette auch ihre Regel aus derselben Quelle liest wie
// alle uebrigen; der Durchlauf-Waechter des Menues (4T-001637) nimmt sie
// bewusst aus.
// 4T-001874 (Epic 3E-000323): `bereichUndKalender` als vierte, aus demselben
// Grund — sie liest das renderer-eigene Feld `hasCalendarConfig`, das der Main
// nicht kennt.
// 4T-002406: `karteikarte` als fünfte, weil sie das renderer-eigene Feld
// `karteikarteTab` liest.
const AVAILABILITY_NAMES_OHNE_MENUE = [
  'editor',
  'tabelle',
  'editorUndKalender',
  'bereichUndKalender',
  'karteikarte',
];

function isAvailabilityName(name) {
  return AVAILABILITY_BY_NAME.has(name);
}

function availabilityCondition(name) {
  return AVAILABILITY_BY_NAME.get(name) || null;
}

// Auswertung eines Bedingungs-Namens gegen einen Kontext.
//
// Ein unbekannter Name liefert `true`, also verfuegbar. Das ist bewusst NICHT
// fail-closed, und der Grund liegt in der Fehler-Richtung: Der Waechter dieses
// Vorgangs faengt jeden unbekannten Namen im Gate ab, also bevor ein Bau
// entsteht; was in der ausgelieferten Anwendung dennoch ankaeme, waere durch
// `false` ein still verschwundenes Kommando — ein Funktions-Verlust beim
// Anwender — und durch `true` hoechstens ein Kommando, dessen eigener Handler
// den Fall abfaengt. Es ist zugleich der heutige Endpunkt der Palette
// (`return true`), womit die Umstellung an dieser Stelle nichts aendert.
function isAvailable(name, ctx) {
  const bedingung = AVAILABILITY_BY_NAME.get(name);
  if (!bedingung) return true;
  return !!bedingung.pruefe(ctx || availabilityContext(null));
}

module.exports = {
  AVAILABILITY_CATALOG,
  AVAILABILITY_NAMES,
  AVAILABILITY_NAMES_OHNE_MENUE,
  AVAILABILITY_CONTEXT_FIELDS,
  SHARED_CONTEXT_FIELDS,
  RENDERER_CONTEXT_FIELDS,
  availabilityContext,
  availabilityCondition,
  dokumentIstLeer,
  isAvailabilityName,
  isAvailable,
};
