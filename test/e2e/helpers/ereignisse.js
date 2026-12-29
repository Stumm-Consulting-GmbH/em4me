// 4T-003290 (Epic 3E-000504): Gemeinsame Helfer der Ablauf-Prüfdateien zu den
// Ereignissen (test/e2e/funktionen/ereignisse.spec.js,
// ereignisse-verknuepfungen.spec.js und ereignisse-bisheriges-verhalten.spec.js):
// die Selektoren der Verknüpfungs-Bedienung und der Weg über die
// Einstellungs-Seite «Ereignisse». Aus den Prüfdateien herausgelöst, damit
// keiner von ihnen zweimal steht.
'use strict';

const { expect } = require('@playwright/test');
const { oeffneEinstellungsSeite, EINSTELLUNGS_SEITE } = require('./eingabe');

// Verknüpfungs-Knopf der Bearbeitungszeile: art 'predecessor' | 'successor',
// weg 'add' (festlegen) | 'manage' (pflegen).
const VERKNUEPFUNGS_KNOPF = (art, weg) =>
  `.pev-link-edit[data-ev-link-kind="${art}"][data-ev-link-op="${weg}"]`;
const DIALOG = '.pev-linkdlg-modal .pev-linkdlg';

const NAV_EREIGNISSE =
  `${EINSTELLUNGS_SEITE} .settings-nav-group[data-nav-group="extensionsInternal"] ` +
  '.settings-nav-entry[data-section-id="events"]';

// Öffnet die Einstellungs-Seite «Ereignisse» und wartet auf den Schalter, den
// der Fall danach bedient.
async function oeffneSeiteEreignisse(page, schalter) {
  await oeffneEinstellungsSeite(page);
  await page.locator(NAV_EREIGNISSE).click();
  await expect(page.locator(schalter)).toBeVisible();
}

// OK schließt die Seite erst, wenn alle Bereiche angewandt und gespeichert sind
// (Muster confirmSettings in erweiterungen.spec.js).
async function bestaetigeEinstellungen(page) {
  await page.locator('#btn-settings-ok').click();
  await expect(page.locator(EINSTELLUNGS_SEITE)).toBeHidden();
}

module.exports = {
  VERKNUEPFUNGS_KNOPF,
  DIALOG,
  NAV_EREIGNISSE,
  oeffneSeiteEreignisse,
  bestaetigeEinstellungen,
};
