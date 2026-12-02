// 4T-000881: Menü-Zustand eines Fensters erfassen ({ label, enabled, checked } je
// Eintrag, flach über alle Untermenüs). Electron bietet keinen Getter für
// win.setMenu-Menüs; deshalb wird setMenu am Ziel-Fenster abgefangen und der
// nächste Neubau angestoßen (doppeltes Panel-Toggle lässt den Zustand
// unverändert, meldet den Menü-State aber neu — Muster armMenuCapture in
// buch.spec.js). Das Ziel-Fenster wird über einen Titel-Teil gewählt, nicht
// über getAllWindows()[0] (Z-Order, Stabilitätsregel 15).
//
// 4T-001813: Die drei Zugriffe auf den Hauptprozess laufen über
// haupt-zugriff.js — Abfang-Haken setzen und Neubau anstoßen sind Befehle
// (hauptSenden), das Abholen des erfassten Zustands ist eine Abfrage
// (hauptLesen). Begründung im Kopf jenes Helfers.
//
// 4T-002952: Vor dem Anstoß wird die gemerkte Erfassung des abgefragten
// Titel-Teils verworfen. Bis zum 2026-11-27 blieb sie stehen, und ein zweiter
// Aufruf nach einer Handlung gab sofort die Erfassung von VOR der Handlung
// zurück, weil die Abfrage schon beim ersten Durchlauf eine nicht leere Liste
// fand; ein Vergleich «unverändert gegenüber vorher» war damit immer grün
// (belegt an VZ-06 b in vor-und-zurück.spec.js). Verworfen statt gezählt, weil
// es ohne zweiten Zustand im Hauptprozess auskommt; wirksam sind beide Wege
// gleich. Grenze, die beide teilen: Ein Neubau, der vor dem Verwerfen
// angestoßen wurde und erst danach ankommt, gilt als frisch. Löst die Handlung
// ihn aus, zeigt er ihr Ergebnis. Vor der Handlung angestoßen sein können nur
// die Neubauten aus dem letzten Abfrage-Durchlauf eines früheren Aufrufs; ob
// einer davon je nach dem Verwerfen ankommt, ist nicht gemessen.
'use strict';

const { expect } = require('@playwright/test');
const { hauptSenden, hauptLesen } = require('./haupt-zugriff');

async function menuZustand(app, titelTeil) {
  await hauptSenden(
    app,
    ({ BrowserWindow }, teil) => {
      // Verwerfen vor dem Anstoß (4T-002952, Kopf-Kommentar): Erst eine
      // Erfassung nach diesem Punkt gilt.
      if (globalThis.__menuZustand) delete globalThis.__menuZustand[teil];
      const win = BrowserWindow.getAllWindows().find(
        (w) => !w.isDestroyed() && w.getTitle().includes(teil),
      );
      if (!win || win.__menuZustandArmed) return;
      win.__menuZustandArmed = true;
      const orig = win.setMenu.bind(win);
      win.setMenu = (menu) => {
        const collect = (items) => {
          const out = [];
          for (const it of items || []) {
            // 4T-000899: `checked` kommt hinzu, weil der Haken-Zustand die
            // eigentliche Kopplung traegt (Panel sichtbar <-> Haken gesetzt).
            // Rein additiv: Bestands-Aufrufer lesen nur `enabled`. Nicht-
            // ankreuzbare Eintraege liefern hier durchgaengig false.
            if (it.label)
              out.push({
                label: it.label,
                enabled: it.enabled !== false,
                checked: it.checked === true,
              });
            if (it.submenu) out.push(...collect(it.submenu.items));
          }
          return out;
        };
        globalThis.__menuZustand = globalThis.__menuZustand || {};
        globalThis.__menuZustand[teil] = collect(menu ? menu.items : []);
        return orig(menu);
      };
    },
    titelTeil,
  );

  let ergebnis = [];
  await expect
    .poll(async () => {
      await hauptSenden(
        app,
        ({ BrowserWindow }, teil) => {
          const win = BrowserWindow.getAllWindows().find(
            (w) => !w.isDestroyed() && w.getTitle().includes(teil),
          );
          if (win && !win.isDestroyed()) {
            win.webContents.send('menu:togglePanel', 'notes');
            win.webContents.send('menu:togglePanel', 'notes');
          }
        },
        titelTeil,
      );
      ergebnis = await hauptLesen(
        app,
        (_electron, teil) => (globalThis.__menuZustand || {})[teil] || [],
        titelTeil,
      );
      return ergebnis.length;
    })
    .toBeGreaterThan(0);
  return ergebnis;
}

// Ersten Menü-Eintrag mit exakt diesem Label liefern (oder null).
function menuEintrag(zustand, label) {
  return zustand.find((e) => e.label === label) || null;
}

module.exports = { menuZustand, menuEintrag };
