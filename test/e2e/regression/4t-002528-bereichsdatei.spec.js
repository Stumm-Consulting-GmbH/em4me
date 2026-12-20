// Nachstellen Fehler Nr. 6 (Aufgabe 4T-002528): Eine ältere Programmfassung
// löscht beim Schreiben der Bereichsdatei still Einträge einer neueren.
//
// **Zweck.** 4T-002528 (Bündel 3E-000494): Seit der Behebung prüfen beide Fälle
// das Soll, also dass das Unbekannte nach dem Schreiben erhalten bleibt; bis
// dahin stellten sie das gemeldete Fehlverhalten fest. Jeder Fall schreibt die
// beobachteten Abschnitte vor dem Start, nach dem Binden und nach dem Schreiben
// als Zeile «BELEG Nr. 6, Fall …» in die Ausgabe, und zwar vor seinen
// Erwartungen.
//
// **Vorbedingung von Fall a (geklärt am 2026-12-18).** Ein neues Lesezeichen
// öffnet das Lesezeichen-Panel nur, wenn sein Abschnitt vorher leer war
// (`wasEmpty` in `addBookmarkToSection`, src/renderer/modules/bookmarks/
// bookmarks-actions.js, so gewollt seit 4T-001641). Die Bereichsdatei dieses
// Falls trägt schon ein bekanntes Lesezeichen; das Panel blieb deshalb aus und
// die Gruppe der Bereichs-Lesezeichen verborgen, und der Fall brach im
// Ablauf-Lauf vom 2026-12-17 vor seiner Stelle ab. Der Fall schaltet das Panel
// deshalb über die Vorbelegung ein und legt es in eine eigene Gruppe der
// Seitenleiste, damit es neben dem Bereichs-Panel sichtbar ist (Vorgabe:
// beide im selben Reiter-Satz). Das sichtbare bekannte Lesezeichen belegt
// zugleich, dass die Oberfläche den Bereichs-Baum fertig geladen hat.
//
// **Nachstellung.** Die Bereichsdatei `Area_Settings.mdda` bekommt vor dem
// Öffnen in zwei der neun Abschnitte Einträge, die das Programm nicht kennt, so
// wie eine neuere Fassung sie schriebe: in `bookmarks` einen Knoten einer
// unbekannten Art und ein unbekanntes Feld an einem bekannten Knoten, in
// `propertyProfiles` ein unbekanntes Feld. Dazu kommt ein ganz unbekannter
// Abschnitt, den die Bereichsdatei nach der Story 4S-000255 erhalten muss; er
// wird nur beobachtet. Danach löst je Fall eine Bedienhandlung das Schreiben
// genau eines Abschnitts aus.
//
// **Erwartung nach dem Quelltext.** Beide Kanäle schreiben über den einen
// Schreiber `aendereBereichsEinstellungen` (src/main/area/area-config.js). Vor
// der Behebung setzten sie ihren Abschnitt allein aus dem normalisierten Stand
// der Oberfläche; seit 4T-002528 führt `abschnittSetzen`
// (src/shared/unbekannte-durchreichen.js) diesen Stand mit dem alten Roh-Stand
// des Abschnitts zusammen, sodass Unbekanntes erhalten bleibt. Die Kanäle:
// `bookmarks:setAreaConfig` in src/main/ipc/area-features.js mit
// `normalizeBookmarksTree` (src/shared/bookmark-tree.js, `sanitizeBookmarkNode`
// lässt nur `folder` und `file` mit bekannten Feldern zu),
// `profiles:setAreaConfig` in src/main/ipc/profiles.js mit
// `normalizeProfilesConfig` (src/shared/property-profiles-config.js, nur
// `folder`, `assignField`, `defaultProfile`, `bindings`). Die Oberfläche hält
// selbst nur den normalisierten Stand (`loadAreaBookmarks` in
// src/renderer/modules/bookmarks/bookmarks.js, `applyProfilesSection` in
// src/renderer/modules/settings/settings-profiles.js).
//
// **Vorbilder.** Bereich mit Profil-Ordner: `makeArea` aus
// test/e2e/helpers/profil-bereich.js, dazu die Datei `notiz.md` wie
// `makeAreaDir` in test/e2e/funktionen/bereichs-lesezeichen.spec.js. Lesezeichen
// anlegen: dort BL-02 (Kontextmenü der Datei-Zeile, `area-file-bookmark`).
// Einstellungen der Profile ändern und anwenden:
// test/e2e/funktionen/eigenschafts-profile.spec.js (Einstellungs-Seite über
// Strg+Komma, Abschnitt `propertyProfiles`, `#btn-settings-ok`).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { PANE0, makeArea, cleanupDir } = require('../helpers/profil-bereich');

const BEREICHSDATEI = 'Area_Settings.mdda';
const SETTINGS_PAGE = `${PANE0} .pane-system .settings-page`;
const WARTE_MS = 20000;

// Fall a: Lesezeichen-Panel eingeschaltet und in eigener Gruppe neben dem
// Bereichs-Panel (Muster der Vorbelegung: bereichs-lesezeichen.spec.js, Fall
// mit Rechtsklick in die freie Fläche).
const VORBELEGUNG_LESEZEICHEN = {
  language: 'de',
  sidebar: {
    layout: {
      left: [
        { panels: ['bookmarks'], active: 'bookmarks' },
        { panels: ['area'], active: 'area' },
      ],
      right: [],
    },
  },
  bookmarks: { visibleColumn0: true },
};

// Die Einträge, die eine neuere Fassung schriebe und diese nicht kennt.
const UNBEKANNTER_KNOTEN = {
  type: 'zukunftKnoten',
  id: 'bm-zukunft',
  ziel: 'aus-neuerer-fassung',
};
const UNBEKANNTES_FELD_LESEZEICHEN = 'zukunftFarbe';
const UNBEKANNTES_FELD_PROFILE = 'zukunftFeld';
const UNBEKANNTER_ABSCHNITT = 'zukunftAbschnitt';

// Bereich nach `makeArea` (Profil-Ordner «Profile» mit «All» und «Projekt»),
// dazu zwei Dateien und die vorbereitete Bereichsdatei.
function baueBereich() {
  const wurzel = makeArea();
  fs.writeFileSync(path.join(wurzel, 'notiz.md'), '# Notiz\n\nInhalt.\n', 'utf8');
  fs.writeFileSync(path.join(wurzel, 'bekannt.md'), '# Bekannt\n\nInhalt.\n', 'utf8');
  const behaelter = {
    schemaVersion: 1,
    settings: {
      propertyProfiles: {
        folder: 'Profile',
        assignField: 'class',
        defaultProfile: 'All',
        [UNBEKANNTES_FELD_PROFILE]: 'aus-neuerer-fassung',
      },
      bookmarks: [
        {
          type: 'file',
          id: 'bm-bekannt',
          filePath: 'bekannt.md',
          [UNBEKANNTES_FELD_LESEZEICHEN]: 'rot',
        },
        UNBEKANNTER_KNOTEN,
      ],
      [UNBEKANNTER_ABSCHNITT]: { wert: 1 },
    },
  };
  fs.writeFileSync(
    path.join(wurzel, BEREICHSDATEI),
    JSON.stringify(behaelter, null, 2) + '\n',
    'utf8',
  );
  return wurzel;
}

function liesAbschnitte(wurzel) {
  try {
    const behaelter = JSON.parse(fs.readFileSync(path.join(wurzel, BEREICHSDATEI), 'utf8'));
    return behaelter && behaelter.settings ? behaelter.settings : null;
  } catch {
    return null;
  }
}

// Bereich an das leere Startfenster binden (Muster eigenschafts-profile.spec.js).
async function bindeBereich(page, wurzel) {
  await expect
    .poll(async () => {
      const ergebnis = await page.evaluate((p) => window.api.openAreaPath(p), wurzel);
      return !!(ergebnis && ergebnis.ok !== false);
    })
    .toBe(true);
  await expect.poll(() => page.title()).toContain('(Bereich');
}

test.describe('Fehler Nr. 6: Schreiben der Bereichsdatei erhält unbekannte Einträge', () => {
  test('Fall a: Bereichs-Lesezeichen anlegen erhält den unbekannten Knoten und das unbekannte Feld', async () => {
    const wurzel = baueBereich();
    const vorher = liesAbschnitte(wurzel);
    const { app, page, userData } = await launchApp({ settings: VORBELEGUNG_LESEZEICHEN });
    try {
      await bindeBereich(page, wurzel);
      const nachBinden = liesAbschnitte(wurzel);

      // Die Oberfläche lädt den Bereichs-Baum nach dem Binden nebenläufig
      // (`void loadAreaBookmarks()` in app-broadcasts.js). Gewartet wird auf
      // das bekannte Lesezeichen im eingeschalteten Panel: Erst dann kennt die
      // Oberfläche den Baum, und die Handlung legt das neue Lesezeichen daneben.
      const bereichsBaum = page.locator(`${PANE0} .bookmarks-area-tree`);
      await expect(bereichsBaum).toContainText('bekannt');

      // Bedienhandlung wie BL-02: Kontextmenü der Datei-Zeile, «Lesezeichen».
      const zeile = page.locator(`${PANE0} .area-file-row`, { hasText: /^notiz$/ });
      await expect(zeile).toBeVisible();
      await zeile.click({ button: 'right' });
      await page.locator('#context-menu [data-menu-id="area-file-bookmark"]').click();
      await expect(page.locator(`${PANE0} .bookmarks-group-area`)).toBeVisible();
      await expect(bereichsBaum).toContainText('notiz');

      // Gewartet wird auf den geschriebenen Inhalt, nicht auf eine Pause.
      await expect
        .poll(
          () => {
            const abschnitte = liesAbschnitte(wurzel);
            const liste = abschnitte && abschnitte.bookmarks;
            return (
              Array.isArray(liste) &&
              liste.some(
                (k) => k && typeof k.filePath === 'string' && /notiz\.md$/.test(k.filePath),
              )
            );
          },
          { timeout: WARTE_MS },
        )
        .toBe(true);
      const nachher = liesAbschnitte(wurzel);

      console.log(
        'BELEG Nr. 6, Fall a:',
        JSON.stringify({
          abschnitt: 'bookmarks',
          vorher: vorher.bookmarks,
          nachBinden: nachBinden ? nachBinden.bookmarks : null,
          nachher: nachher.bookmarks,
          unbekannterAbschnittNachher: nachher[UNBEKANNTER_ABSCHNITT],
          propertyProfilesNachher: nachher.propertyProfiles,
        }),
      );

      const knoten = nachher.bookmarks;
      const bekannt = knoten.find((k) => k && k.id === 'bm-bekannt');
      // Gegenprobe: Der bekannte Knoten bleibt erhalten.
      expect(bekannt).toBeTruthy();
      expect(bekannt.filePath).toBe('bekannt.md');
      // Soll: Der Knoten unbekannter Art steht nach dem Schreiben unverändert
      // da, das unbekannte Feld am bekannten Knoten ebenso, und der unbekannte
      // Abschnitt bleibt erhalten.
      expect(knoten).toContainEqual(UNBEKANNTER_KNOTEN);
      expect(bekannt).toHaveProperty(UNBEKANNTES_FELD_LESEZEICHEN, 'rot');
      expect(nachher[UNBEKANNTER_ABSCHNITT]).toEqual({ wert: 1 });
    } finally {
      await closeApp(app, userData, { force: true });
      cleanupDir(wurzel);
    }
  });

  test('Fall b: Eigenschafts-Profile anwenden erhält das unbekannte Feld des Abschnitts', async () => {
    const wurzel = baueBereich();
    const vorher = liesAbschnitte(wurzel);
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const nachBinden = liesAbschnitte(wurzel);

      // Bedienhandlung wie in eigenschafts-profile.spec.js: Einstellungs-Seite,
      // Abschnitt der Profile, eine bekannte Angabe ändern, «OK».
      await expect
        .poll(async () => {
          if (!(await page.locator(SETTINGS_PAGE).isVisible())) {
            await page.keyboard.press('Control+,');
          }
          return page.locator(SETTINGS_PAGE).isVisible();
        })
        .toBe(true);
      await page.locator('.settings-nav-entry[data-section-id="propertyProfiles"]').click();
      await expect(page.locator('#settings-profiles-folder')).toBeVisible();
      await expect(page.locator('#settings-profiles-assign-field')).toHaveValue('class');
      await page.locator('#settings-profiles-assign-field').fill('klasse');
      await page.locator('#btn-settings-ok').click();
      await expect(page.locator(SETTINGS_PAGE)).toBeHidden();

      await expect
        .poll(
          () => {
            const abschnitte = liesAbschnitte(wurzel);
            return abschnitte && abschnitte.propertyProfiles
              ? abschnitte.propertyProfiles.assignField
              : null;
          },
          { timeout: WARTE_MS },
        )
        .toBe('klasse');
      const nachher = liesAbschnitte(wurzel);

      console.log(
        'BELEG Nr. 6, Fall b:',
        JSON.stringify({
          abschnitt: 'propertyProfiles',
          vorher: vorher.propertyProfiles,
          nachBinden: nachBinden ? nachBinden.propertyProfiles : null,
          nachher: nachher.propertyProfiles,
          unbekannterAbschnittNachher: nachher[UNBEKANNTER_ABSCHNITT],
          bookmarksNachher: nachher.bookmarks,
        }),
      );

      const profile = nachher.propertyProfiles;
      // Gegenprobe: Die bekannten Angaben bleiben erhalten.
      expect(profile.folder).toBe('Profile');
      expect(profile.defaultProfile).toBe('All');
      // Soll: Das unbekannte Feld bleibt nach dem Schreiben erhalten, der
      // unbekannte Abschnitt ebenso.
      expect(profile).toHaveProperty(UNBEKANNTES_FELD_PROFILE, 'aus-neuerer-fassung');
      expect(nachher[UNBEKANNTER_ABSCHNITT]).toEqual({ wert: 1 });
    } finally {
      await closeApp(app, userData, { force: true });
      cleanupDir(wurzel);
    }
  });
});
