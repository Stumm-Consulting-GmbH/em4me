// 4T-002952 (Bündel 3E-000452): Prüffälle des Bausteins, der in den
// Ablauf-Prüfungen den Menü-Zustand eines Fensters erfasst
// (`test/e2e/helpers/menu-zustand.js`).
//
// Der Baustein fängt den Neubau des Menüs ab, merkt sich das Ergebnis im
// Hauptprozess und stößt den Neubau an. Bis zum 2026-11-27 verwarf er die
// gemerkte Erfassung vor dem Anstoß nicht; ein zweiter Aufruf nach einer
// Handlung gab dann die Erfassung von vor der Handlung zurück. Geprüft wird
// hier sein Verhalten an einem nachgebildeten Anwendungs-Objekt, ohne Electron,
// nach dem Vorbild von e2e-haupt-zugriff.test.js: Die Nachbildung baut das Menü
// wie die Anwendung erst nach dem Anstoß neu, und zwar asynchron, sodass eine
// veraltete Erfassung gelesen würde, bevor die neue ankommt.
//
// Eingabe dieser Prüfdatei: der Baustein selbst und der Zugriffs-Baustein
// test/e2e/helpers/haupt-zugriff.js, den er benutzt.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { menuZustand, menuEintrag } = require('../e2e/helpers/menu-zustand.js');

// Nachgebildetes Fenster: Sein Menü hängt an einem veränderlichen Zustand, und
// jede Nachricht «menu:togglePanel» baut es im nächsten Durchlauf der
// Ereignis-Schleife neu, wie die Anwendung über den Anzeige-Prozess.
function fenster(titel, zustand) {
  const win = {
    isDestroyed: () => false,
    getTitle: () => titel,
    setMenu: () => {},
    webContents: {
      send: (kanal) => {
        if (kanal !== 'menu:togglePanel') return;
        setImmediate(() =>
          win.setMenu({
            items: [{ label: 'Zurück', enabled: zustand.zurueck }],
          }),
        );
      },
    },
  };
  return win;
}

// Nachgebildetes Anwendungs-Objekt: evaluate führt den Rumpf mit dem
// Electron-Modul der Nachbildung aus, wie app.evaluate im Hauptprozess.
function anwendung(fensterListe) {
  const BrowserWindow = { getAllWindows: () => fensterListe };
  return { evaluate: async (rumpf, arg) => rumpf({ BrowserWindow }, arg) };
}

afterEach(() => {
  delete globalThis.__menuZustand;
});

describe('menuZustand: Erfassung nach einer Handlung (4T-002952)', () => {
  it('liefert nach einer Menü-Änderung die neue Erfassung, nicht die von vorher', async () => {
    const zustand = { zurueck: false };
    const app = anwendung([fenster('Notiz - EM4me', zustand)]);

    const vorher = await menuZustand(app, 'EM4me');
    expect(menuEintrag(vorher, 'Zurück')?.enabled).toBe(false);

    // Die Handlung ändert den Zustand; das Menü ist noch nicht neu gebaut.
    zustand.zurueck = true;
    const nachher = await menuZustand(app, 'EM4me');
    expect(menuEintrag(nachher, 'Zurück')?.enabled).toBe(true);
  });

  it('liefert ohne Änderung wieder denselben Zustand, aus einer neuen Erfassung', async () => {
    const zustand = { zurueck: true };
    const app = anwendung([fenster('Notiz - EM4me', zustand)]);

    const erste = await menuZustand(app, 'EM4me');
    const zweite = await menuZustand(app, 'EM4me');
    expect(zweite).toEqual(erste);
    // Neu erfasst, nicht dieselbe gemerkte Liste.
    expect(zweite).not.toBe(erste);
  });

  it('verwirft nur die Erfassung des abgefragten Titel-Teils', async () => {
    const links = { zurueck: true };
    const rechts = { zurueck: false };
    const app = anwendung([fenster('Buch Reise', links), fenster('Bereich Projekt', rechts)]);

    await menuZustand(app, 'Buch Reise');
    await menuZustand(app, 'Bereich Projekt');
    // Die noch laufenden Neubauten des zweiten Aufrufs abwarten und die
    // gemerkte Liste des anderen Fensters festhalten. Nach dem dritten Aufruf
    // muss es dieselbe Liste sein, nicht nur eine gleichen Inhalts: Der dritte
    // Aufruf stößt allein das abgefragte Fenster an, und verwürfe der Helfer
    // alle Erfassungen, fehlte die des anderen.
    await new Promise((fertig) => setImmediate(fertig));
    const gemerkt = globalThis.__menuZustand['Bereich Projekt'];
    expect(gemerkt).toEqual([{ label: 'Zurück', enabled: false, checked: false }]);
    links.zurueck = false;
    const buch = await menuZustand(app, 'Buch Reise');
    expect(menuEintrag(buch, 'Zurück')?.enabled).toBe(false);
    // Die Erfassung des anderen Fensters bleibt gemerkt.
    expect(globalThis.__menuZustand['Bereich Projekt']).toBe(gemerkt);
  });
});
