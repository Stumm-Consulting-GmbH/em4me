// 4T-003290 (Epic 3E-000504, Stories 4S-000377 und 4S-001309): E2E-Funktions-
// Suite — Verknüpfungen im eingebetteten Ereignis-Block (Art 1) nach dem
// Vorbild: getrennte Zahlen unter dem Zeitpunkt, Liste mit Sprung an der Zahl,
// in der Bearbeitungszeile vier Knöpfe mit den Dialogen «festlegen» und
// «pflegen». Aus ereignisse.spec.js herausgeschnitten (Größen-Budget); die
// Verknüpfungen der Aggregation (EV-13) stehen weiter dort bei ihren Helfern.
//
// EV-12:  Festlegen, Zahlen, Liste mit Sprung, Pflegen, Rückgängig, Löschen.
// EV-12b: Schalter «Bisheriges Verhalten» bringt Ketten-Zeichen und
//         Auswahlfenster zurück.
// EV-12c: Live-Modus — die Bearbeitungszeile steht nach dem Schreiben am neu
//         gebauten Block.
//
// Kern, Markup und Dialoge prüfen test/unit/events-verknuepfungen.test.js und
// test/unit/renderer/ereignisse-verknuepfungen.test.js.
'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');
const {
  VERKNUEPFUNGS_KNOPF,
  DIALOG,
  oeffneSeiteEreignisse,
  bestaetigeEinstellungen,
} = require('../helpers/ereignisse');

const FIXTURE = path.resolve(__dirname, '..', '..', 'fixtures', 'funktionen', 'ereignisse.md');

async function waitForTab(page) {
  await expect(page.locator(SEL.tabs0).first()).toBeVisible();
}

// Geteilte Ansicht aktivieren und Block samt Quelltext-Pane liefern.
async function openSplit(page) {
  await page.locator(SEL.viewBtn('split')).click();
  const fence = page.locator(SEL.markdownBody0).locator('.perspective-events[data-ev-index="0"]');
  await expect(fence.locator('.pev-table')).toBeVisible();
  return { fence, editor: page.locator(SEL.editorContent0) };
}

test.describe('EV-12: Verknüpfungen im Fence (Art 1)', () => {
  test('Festlegen vergibt Kennungen bidirektional; Zahlen, Liste und Sprung; Pflegen entfernt; Löschen bereinigt', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await waitForTab(page);
      await hauptSenden(app, ({ ipcMain }) => {
        ipcMain.removeHandler('events:confirmDelete');
        ipcMain.handle('events:confirmDelete', () => true);
      });
      const { fence, editor } = await openSplit(page);
      const block = page
        .locator(SEL.markdownBody0)
        .locator('.perspective-events[data-ev-index="0"]');
      // Ohne Verknüpfung steht keine Zahl, und das Ketten-Zeichen gibt es nicht.
      await expect(fence.locator('.pev-link-num, .pev-link-ind, .pev-link-btn')).toHaveCount(0);
      const row0 = fence.locator('tr[data-ev-row="0"]');
      await row0.hover();
      await row0.locator('.pev-edit-btn').click();
      const offen = block.locator('tr.pev-editing');
      await expect(offen).toHaveCount(1);
      await expect(offen.locator('.pev-link-edit')).toHaveCount(4);
      // Eine ungespeicherte Eingabe, die das Verknüpfen überleben muss.
      await offen.locator('.pev-edit-notes').fill('Notiz in Arbeit');
      // Anna als Nachfolger von Projektstart festlegen.
      await offen.locator(VERKNUEPFUNGS_KNOPF('successor', 'add')).click();
      const dialog = page.locator(DIALOG);
      await expect(dialog).toBeVisible();
      await expect(dialog.locator('.pev-linkdlg-title')).toHaveText('Nachfolger festlegen');
      // Der eigene Eintrag steht nicht zur Wahl.
      await expect(dialog.locator('label.pev-linkdlg-row')).toHaveCount(1);
      await dialog.locator('.pev-linkdlg-search').fill('anna');
      await dialog.locator('label.pev-linkdlg-row', { hasText: 'Geburtstag Anna' }).click();
      await dialog.locator('.pev-linkdlg-add').click();
      await expect(page.locator('.pev-linkdlg-modal')).toHaveCount(0);
      // Kennungen und beide Listen stehen im Quelltext.
      await expect(editor).toContainText(/\| e1 \|/);
      await expect(editor).toContainText(/\| e2 \|/);
      // Die Bearbeitungszeile steht weiter offen, mit Eingabe und neuer Anzahl.
      await expect(offen).toHaveCount(1);
      await expect(offen.locator('.pev-edit-notes')).toHaveValue('Notiz in Arbeit');
      await expect(offen.locator(VERKNUEPFUNGS_KNOPF('successor', 'manage'))).toHaveText('→ 1');
      await expect(editor).not.toContainText('Notiz in Arbeit');
      // Esc schließt nur den Dialog, nicht die Bearbeitungszeile.
      await offen.locator(VERKNUEPFUNGS_KNOPF('successor', 'manage')).click();
      await expect(dialog.locator('.pev-linkdlg-title')).toHaveText('Nachfolger pflegen (1)');
      await page.keyboard.press('Escape');
      await expect(page.locator('.pev-linkdlg-modal')).toHaveCount(0);
      await expect(offen).toHaveCount(1);
      await offen.locator('.pev-cancel-btn').click();
      await expect(offen).toHaveCount(0);
      // Getrennte Zahlen unter dem Zeitpunkt beider Zeilen, mit Hinweistext.
      const nachfolger = block.locator(
        'tr[data-ev-row="0"] td.pev-date .pev-link-num[data-ev-link="successor"]',
      );
      const vorgaenger = block.locator(
        'tr[data-ev-row="1"] td.pev-date .pev-link-num[data-ev-link="predecessor"]',
      );
      await expect(nachfolger).toHaveText('→ 1');
      await expect(nachfolger).toHaveAttribute(
        'title',
        /^Nachfolger:\n• 1990-03-10: Geburtstag Anna$/,
      );
      await expect(vorgaenger).toHaveText('← 1');
      await expect(block.locator('.pev-link-num')).toHaveCount(2);
      // Klick auf die Zahl öffnet die Liste; der Eintrag springt zur Zeile.
      await vorgaenger.click();
      const liste = page.locator('.pev-link-numlist');
      await expect(liste).toBeVisible();
      await expect(liste.locator('.pev-link-head')).toHaveText('Vorgänger:');
      await liste.locator('.pev-link-jump', { hasText: 'Projektstart' }).click();
      await expect(page.locator('.pev-link-numlist')).toHaveCount(0);
      await expect(block.locator('tr[data-ev-row="0"]')).toHaveClass(/pev-jump-flash/);
      // Pflegen: Entfernen löst beide Seiten in einem Schritt.
      const row1 = block.locator('tr[data-ev-row="1"]');
      await row1.hover();
      await row1.locator('.pev-edit-btn').click();
      await offen.locator(VERKNUEPFUNGS_KNOPF('predecessor', 'manage')).click();
      await expect(dialog.locator('.pev-linkdlg-title')).toHaveText('Vorgänger pflegen (1)');
      await dialog.locator('.pev-linkdlg-remove').click();
      await expect(dialog.locator('.pev-linkdlg-title')).toHaveText('Vorgänger pflegen (0)');
      await expect(dialog.locator('.pev-linkdlg-empty')).toBeVisible();
      await dialog.locator('.pev-linkdlg-close').click();
      await offen.locator('.pev-cancel-btn').click();
      await expect(block.locator('.pev-link-num')).toHaveCount(0);
      await expect(editor).not.toContainText(/\| e2 \| e1 \|/);
      // Ein Rückgängig-Schritt stellt die Verknüpfung auf beiden Seiten wieder
      // her (Muster EV-02: im Quelltext, danach zurück in die geteilte Ansicht).
      await page.locator(SEL.btnEdit).click();
      await page.locator(SEL.editorContent0).click();
      await page.keyboard.press('Control+z');
      await expect(editor).toContainText(/\| e2 \| e1 \|/);
      await expect(editor).toContainText(/\| e1 \|\s+\| e2 \|/);
      await page.locator(SEL.viewBtn('split')).click();
      await expect(block.locator('.pev-link-num')).toHaveCount(2);
      // Löschen des verknüpften Eintrags bereinigt die Gegenseite.
      const annaRow = block.locator('tr[data-ev-row="1"]');
      await annaRow.hover();
      await annaRow.locator('.pev-del-btn').click();
      await expect(editor).not.toContainText('e2');
      await expect(page.locator(SEL.markdownBody0).locator('.pev-link-num')).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

// 4T-003290 (Story 4S-001309, Schalter 9): Mit «Bisheriges Verhalten» für die
// Verknüpfungen stehen Ketten-Zeichen, Knopf «Verknüpfen» und Auswahlfenster
// wie vor der Angleichung; die vier Knöpfe der Bearbeitungszeile entfallen.
test.describe('EV-12b: Verknüpfungen mit dem Schalter «Bisheriges Verhalten»', () => {
  test('Ketten-Zeichen und Auswahlfenster wie bisher; ohne Schalter wieder getrennte Zahlen', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    const schalter = '#settings-eventsLegacy-links';
    const stelle = async (an) => {
      await oeffneSeiteEreignisse(page, schalter);
      await page.locator(schalter).setChecked(an);
      await bestaetigeEinstellungen(page);
    };
    try {
      await waitForTab(page);
      await stelle(true);
      const { fence, editor } = await openSplit(page);
      const row0 = fence.locator('tr[data-ev-row="0"]');
      await row0.hover();
      await row0.locator('.pev-link-btn').click();
      const popup = page.locator('.pev-link-popup');
      await expect(popup).toBeVisible();
      // Anna als Nachfolger von Projektstart verknüpfen.
      const annaItem = popup.locator('.pev-link-item', { hasText: 'Geburtstag Anna' });
      await annaItem.locator('.pev-link-kind', { hasText: 'Nachfolger' }).click();
      await expect(editor).toContainText(/\| e1 \|/);
      await expect(editor).toContainText(/\| e2 \|/);
      await popup.locator('.pev-link-search').press('Escape');
      await expect(page.locator('.pev-link-popup')).toHaveCount(0);
      // Indikator ⛓1 an beiden Zeilen, keine getrennten Zahlen; Aufklappen und Springen.
      const block = page
        .locator(SEL.markdownBody0)
        .locator('.perspective-events[data-ev-index="0"]');
      await expect(block.locator('.pev-link-ind')).toHaveCount(2);
      await expect(block.locator('.pev-link-num')).toHaveCount(0);
      await block.locator('tr[data-ev-row="1"] .pev-link-ind').click();
      await expect(page.locator('.pev-link-popup')).toBeVisible();
      await page.locator('.pev-link-popup .pev-link-jump', { hasText: 'Projektstart' }).click();
      await expect(page.locator('.pev-link-popup')).toHaveCount(0);
      // Die Bearbeitungszeile trägt die vier Knöpfe nicht.
      await block.locator('tr[data-ev-row="0"]').hover();
      await block.locator('tr[data-ev-row="0"] .pev-edit-btn').click();
      await expect(block.locator('tr.pev-editing')).toHaveCount(1);
      await expect(block.locator('.pev-link-edit')).toHaveCount(0);
      await block.locator('tr.pev-editing .pev-cancel-btn').click();
      // Schalter aus: dieselben Verknüpfungen als getrennte Zahlen.
      await stelle(false);
      await expect(block.locator('.pev-link-ind, .pev-link-btn')).toHaveCount(0);
      await expect(block.locator('.pev-link-num')).toHaveCount(2);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

// 4T-003290: Im Live-Modus baut der Editor das Block-Widget nach jedem
// Schreiben neu. Die offene Bearbeitungszeile muss am neuen Widget mit ihren
// Eingaben wieder stehen; das zeigt nur die gestartete Anwendung.
test.describe('EV-12c: Verknüpfungen im Live-Modus', () => {
  test('Festlegen aus der Bearbeitungszeile schreibt, die Zeile steht mit ihrer Eingabe am neuen Widget', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await waitForTab(page);
      await page.locator(SEL.viewBtn('live')).click();
      const block = page.locator(`${SEL.editorContent0} .perspective-events`).first();
      await expect(block.locator('.pev-table')).toBeVisible({ timeout: 15000 });
      const row0 = block.locator('tr[data-ev-row="0"]');
      await row0.hover();
      await row0.locator('.pev-edit-btn').click();
      const offen = block.locator('tr.pev-editing');
      await expect(offen).toHaveCount(1);
      await offen.locator('.pev-edit-notes').fill('Notiz in Arbeit');
      await offen.locator(VERKNUEPFUNGS_KNOPF('successor', 'add')).click();
      const dialog = page.locator(DIALOG);
      await expect(dialog).toBeVisible();
      await dialog.locator('label.pev-linkdlg-row', { hasText: 'Geburtstag Anna' }).click();
      await dialog.locator('.pev-linkdlg-add').click();
      await expect(page.locator('.pev-linkdlg-modal')).toHaveCount(0);
      await expect(page.locator(SEL.dirtyTab0)).toHaveCount(1);
      await expect(offen).toHaveCount(1);
      await expect(offen.locator('.pev-edit-notes')).toHaveValue('Notiz in Arbeit');
      await expect(offen.locator(VERKNUEPFUNGS_KNOPF('successor', 'manage'))).toHaveText('→ 1');
      // Gleich danach entfernt «pflegen» die Verknüpfung am neuen Widget wieder.
      await offen.locator(VERKNUEPFUNGS_KNOPF('successor', 'manage')).click();
      await dialog.locator('.pev-linkdlg-remove').click();
      await expect(dialog.locator('.pev-linkdlg-title')).toHaveText('Nachfolger pflegen (0)');
      await dialog.locator('.pev-linkdlg-close').click();
      await expect(offen.locator(VERKNUEPFUNGS_KNOPF('successor', 'manage'))).toHaveText('→ 0');
      await offen.locator('.pev-cancel-btn').click();
      await expect(block.locator('.pev-link-num')).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});
