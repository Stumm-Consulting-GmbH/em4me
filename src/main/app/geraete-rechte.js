// 4T-002890 (Epic 3E-000454): Die Regel des Programms für Berechtigungs-
// Anfragen seiner Fenster (Kamera, Mikrofon, Benachrichtigungen, Standort,
// Zwischenablage, Geräte-Zugriffe, Bildschirm-Aufnahme und alle übrigen Arten
// der Browser-Schnittstelle).
//
// **Warum.** Ohne eigene Regel meldete die Plattform im Hauptfenster und im
// Publikums-Fenster der Präsentation jede der achtzehn gemessenen
// Berechtigungen als gewährt (Messung vom 2026-11-26 auf Linux und Windows).
// Gelänge es fremdem Inhalt, im Fenster Code auszuführen, erreichte er die
// Geräte des Rechners ohne Rückfrage.
//
// **Was gilt (Entscheidung P1 der Steuerung vom 2026-11-26).** Genau eine Regel
// an der Standard-Sitzung, abweisend im Zweifel. Gewährt wird allein das
// Schreiben in die Zwischenablage (`clipboard-sanitized-write`), das die
// Schaltfläche «Kopieren» an Code-Blöcken braucht, und nur, wenn vier
// Bedingungen zugleich gelten: Die Art ist gewährt, die Anfrage kommt aus dem
// obersten Rahmen, das Fenster ist ein eingetragenes Fenster des Programms mit
// eigener Seite (Hauptfenster oder Publikums-Fenster, eingetragen über die
// Absender-Prüfung `ipc/channel-sender.js`), und die Adresse des Rahmens ist
// genau die eingetragene eigene Seite dieses Fensters, nach demselben Vergleich
// wie bei den Kanälen (`isOwnPage`; Review Runde 1, Nr. 3). Die eigenen Seiten
// lädt das Programm mit `loadFile`; eine Adresse ohne Herkunft `file:` scheidet
// deshalb schon vor dem Vergleich aus. Alles andere wird abgewiesen,
// auch eine Art, die die Dokumentation der Plattform nicht führt (gemessen:
// `background-sync` beim Öffnen jedes Fensters), und jede künftige Art.
//
// **Wo sie greift.** Vier Haken der Sitzung: Anfragen
// (`setPermissionRequestHandler`), Prüfungen (`setPermissionCheckHandler`),
// gespeicherte Geräte-Rechte für HID, seriell und USB
// (`setDevicePermissionHandler`) und Bildschirm-Aufnahme über
// `getDisplayMedia` (`setDisplayMediaRequestHandler`, ohne Strom). Alle drei
// Fenster-Arten des Programms teilen die Standard-Sitzung; eine eigene Sitzung
// gibt es im Bestand nicht. Gesetzt wird die Regel in `main.js` im Rückruf von
// `whenReady`, bevor der Start-Ablauf das erste Fenster baut. Ein Wächter
// (`test/unit/geraete-rechte.test.js`) hält beides fest: die Reihenfolge und
// dass keine zweite Sitzung ohne diese Regel entsteht.
//
// **Protokoll.** Eine Abweisung schreibt eine Warnung mit Weg, Art und
// Fenster-Art, ohne Adresse, Pfad und Inhalt, und je Art höchstens einmal je
// Programmlauf: Die Prüfung `background-sync` fällt bei jedem Fenster an, und
// die Prüfungen laufen auf einem häufig durchlaufenen Weg.
//
// Electron-frei; die Sitzung und die Auskunft über die Fenster-Art kommen von
// außen.
'use strict';

/** Die Arten, die das Programm gewährt; jede andere wird abgewiesen. */
const GEWAEHRTE_ARTEN = Object.freeze(['clipboard-sanitized-write']);

/**
 * Die Fenster-Arten mit eigener Seite (siehe `ipc/channel-sender.js`). Das
 * Fenster der Folien-Bilder hat weder Skript noch Seite und bekommt nichts.
 */
const EIGENE_FENSTER_ARTEN = Object.freeze(['main', 'audience']);

/** Höchstlänge einer protokollierten Art; Arten sind kurze feste Namen. */
const ART_LAENGE = 64;

/**
 * Ob eine Adresse die eigene Herkunft des Programms hat. Das Programm lädt
 * seine Seiten mit `loadFile`, ihre Herkunft ist `file:`. Eine fehlende oder
 * unlesbare Adresse zählt als fremd.
 *
 * @param {unknown} adresse Adresse oder Herkunft des anfragenden Rahmens.
 * @returns {boolean}
 */
function istEigeneHerkunft(adresse) {
  if (typeof adresse !== 'string' || adresse === '') return false;
  try {
    return new URL(adresse).protocol === 'file:';
  } catch {
    // Unlesbare Adresse: keine eigene Herkunft.
    return false;
  }
}

/**
 * Die reine Entscheidung über eine Berechtigung. Gewährt wird nur, wenn alle
 * vier Bedingungen gelten; jede fehlende oder unbekannte Angabe weist ab.
 *
 * @param {object} anfrage
 * @param {unknown} anfrage.art Name der Berechtigung aus der Plattform.
 * @param {unknown} anfrage.fensterArt eingetragene Fenster-Art oder `null`.
 * @param {unknown} anfrage.hauptRahmen ob der oberste Rahmen anfragt.
 * @param {unknown} anfrage.adresse Adresse oder Herkunft des Rahmens.
 * @param {unknown} anfrage.eigeneSeite ob die Adresse genau die eingetragene
 *   eigene Seite des Fensters ist (`isOwnPage` der Absender-Prüfung).
 * @returns {boolean} `true` allein für eine gewährte Art aus eigener Seite.
 */
function entscheide(anfrage) {
  const { art, fensterArt, hauptRahmen, adresse, eigeneSeite } = anfrage || {};
  if (!GEWAEHRTE_ARTEN.includes(art)) return false;
  if (hauptRahmen !== true) return false;
  if (!EIGENE_FENSTER_ARTEN.includes(fensterArt)) return false;
  if (eigeneSeite !== true) return false;
  return istEigeneHerkunft(adresse);
}

/**
 * Setzt die Regel an einer Sitzung. Aufzurufen einmal nach `ready` und vor dem
 * ersten Fenster, an jeder Sitzung, in der ein Fenster des Programms lebt.
 *
 * @param {object} sitzung die Sitzung, in der Regel `session.defaultSession`.
 * @param {object} deps
 * @param {(webContents: unknown) => (string|null)} deps.kindOf Auskunft über
 *   die eingetragene Fenster-Art (`senderCheck.kindOf`).
 * @param {(webContents: unknown, adresse: unknown) => boolean} deps.istEigeneSeite
 *   ob die Adresse genau die eingetragene eigene Seite des Fensters ist
 *   (`senderCheck.isOwnPage`).
 * @param {(...args: unknown[]) => void} [deps.warn] Protokoll-Weg.
 * @returns {{gemeldet: () => string[]}} die bisher protokollierten Arten.
 */
function setzeGeraeteRechte(sitzung, deps) {
  const { kindOf, istEigeneSeite, warn = console.warn } = deps || {};
  if (typeof kindOf !== 'function' || typeof istEigeneSeite !== 'function') {
    throw new TypeError('Geräte-Rechte: kindOf und istEigeneSeite als Funktion erforderlich.');
  }
  const haken = [
    'setPermissionRequestHandler',
    'setPermissionCheckHandler',
    'setDevicePermissionHandler',
    'setDisplayMediaRequestHandler',
  ];
  if (!sitzung || haken.some((name) => typeof sitzung[name] !== 'function')) {
    throw new TypeError('Geräte-Rechte: Sitzung mit allen vier Haken erforderlich.');
  }

  const gemeldeteArten = new Set();

  // Je Art höchstens eine Warnung je Programmlauf; nur Weg, Art und
  // Fenster-Art, nie Adresse, Pfad oder Inhalt.
  function melde(weg, art, fensterArt) {
    const name = String(art).slice(0, ART_LAENGE);
    if (gemeldeteArten.has(name)) return;
    gemeldeteArten.add(name);
    warn(
      `Geräte-Recht abgewiesen: ${name}`,
      `Weg ${weg}`,
      `Fenster-Art ${fensterArt || 'unbekannt'}`,
    );
  }

  // Die Fenster-Art eines webContents; ein Fehler beim Lesen zählt als
  // unbekanntes Fenster.
  function fensterArtVon(webContents) {
    try {
      return webContents ? kindOf(webContents) : null;
    } catch {
      return null;
    }
  }

  // Ob die Adresse die eigene Seite des Fensters ist; ein Fehler beim Fragen
  // zählt als fremde Seite.
  function seiteVon(webContents, adresse) {
    try {
      return webContents ? istEigeneSeite(webContents, adresse) === true : false;
    } catch {
      return false;
    }
  }

  sitzung.setPermissionRequestHandler((webContents, art, callback, details) => {
    const fensterArt = fensterArtVon(webContents);
    const d = details || {};
    const erlaubt = entscheide({
      art,
      fensterArt,
      hauptRahmen: d.isMainFrame,
      adresse: d.requestingUrl,
      eigeneSeite: seiteVon(webContents, d.requestingUrl),
    });
    if (!erlaubt) melde('Anfrage', art, fensterArt);
    callback(erlaubt);
  });

  sitzung.setPermissionCheckHandler((webContents, art, herkunft, details) => {
    const fensterArt = fensterArtVon(webContents);
    const d = details || {};
    // Maßgeblich ist die Adresse des Rahmens wie bei der Anfrage. Sie fehlt
    // nach der Dokumentation nur bei fremden Unter-Rahmen; dann gilt die
    // Herkunft, und die Anfrage scheitert ohnehin: am obersten Rahmen und daran,
    // dass eine bloße Herkunft nie die eigene Seite ist.
    const adresse = d.requestingUrl !== undefined ? d.requestingUrl : herkunft;
    const erlaubt = entscheide({
      art,
      fensterArt,
      hauptRahmen: d.isMainFrame,
      adresse,
      eigeneSeite: seiteVon(webContents, adresse),
    });
    if (!erlaubt) melde('Prüfung', art, fensterArt);
    return erlaubt;
  });

  // Gespeicherte Geräte-Rechte (HID, seriell, USB): nie.
  sitzung.setDevicePermissionHandler((details) => {
    const art = details && details.deviceType ? details.deviceType : 'device';
    melde('Gerät', art, null);
    return false;
  });

  // Bildschirm-Aufnahme: kein Strom. Ein leerer Strom-Satz beantwortet die
  // Anfrage ohne Video und ohne Ton.
  sitzung.setDisplayMediaRequestHandler((_anfrage, callback) => {
    melde('Bildschirm', 'display-capture', null);
    callback({});
  });

  return { gemeldet: () => [...gemeldeteArten] };
}

module.exports = {
  GEWAEHRTE_ARTEN,
  EIGENE_FENSTER_ARTEN,
  istEigeneHerkunft,
  entscheide,
  setzeGeraeteRechte,
};
