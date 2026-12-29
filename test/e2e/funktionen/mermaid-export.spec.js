// 4T-001471 (Epic 3E-000178): E2E-Funktions-Specs des portablen Exports mit
// Diagrammen. Geprueft wird an der geschriebenen Datei UND an ihrer Anzeige
// nach dem erneuten Oeffnen — der zweite Teil ist der Kern: Die erste Fassung
// schrieb inline SVG, das in der Datei stand und beim Oeffnen spurlos
// verschwand, weil der Portable-Marker den Whitelist-Sanitizer scharf schaltet.
// Ein Test, der nur den Datei-INHALT liest, findet so etwas nie.
//
// Der native Save-Dialog ist per Playwright nicht bedienbar; die Specs ersetzen
// dialog.showSaveDialog im Main-Prozess durch einen Stub mit festem Zielpfad
// (Muster pdf-export.spec.js). Der Dialog selbst bleibt manueller Test.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { warteAufText } = require('../helpers/dateien');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const FIXTURE = path.resolve(__dirname, '..', '..', 'fixtures', 'funktionen', 'mermaid-export.md');
const BILD_KOPF = String.fromCharCode(60) + 'img alt=';
const BILD_TRENNER = 'src="data:image/svg+xml;base64,';

function makeWorkDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'scg-mermaid-export-'));
}

// Alle eingebrannten Bilder einer exportierten Datei, als decodierte SVG.
function eingebrannteBilder(inhalt) {
  const out = [];
  let pos = 0;
  for (;;) {
    const i = inhalt.indexOf(BILD_TRENNER, pos);
    if (i < 0) break;
    const ende = inhalt.indexOf(String.fromCharCode(34), i + BILD_TRENNER.length);
    out.push(Buffer.from(inhalt.slice(i + BILD_TRENNER.length, ende), 'base64').toString('utf8'));
    pos = ende;
  }
  return out;
}

// Mermaid vergibt je Lauf eine eigene Kennung und flicht sie in den Stil-Block
// ein. Verglichen wird ohne sie; was bleibt, ist die Palette.
function ohneKennungen(svg) {
  return svg
    .split('mermaid-')
    .map((teil, i) => (i === 0 ? teil : teil.replace(/^[0-9]+/, '')))
    .join('mermaid-');
}

async function stubSaveDialog(app, zielPfad) {
  await hauptSenden(
    app,
    ({ dialog }, ziel) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: ziel });
    },
    zielPfad,
  );
}

async function sendMenuChannel(app, channel, ...args) {
  await hauptSenden(
    app,
    ({ BrowserWindow }, payload) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win && !win.isDestroyed()) win.webContents.send(payload.channel, ...payload.args);
    },
    { channel, args },
  );
}

async function exportiere(app, page, zielPfad) {
  await expect(page.locator(SEL.tabs0).first()).toBeVisible();
  await stubSaveDialog(app, zielPfad);
  await sendMenuChannel(app, 'menu:exportPortable');
  await expect.poll(() => fs.existsSync(zielPfad), { timeout: 30000 }).toBe(true);
  await expect
    .poll(() => fs.readFileSync(zielPfad, 'utf8').includes('Schluss.'), { timeout: 30000 })
    .toBe(true);
  return fs.readFileSync(zielPfad, 'utf8');
}

test.describe('ME-01: Diagramme werden eingebrannt', () => {
  test('zwei Bilder, das fehlerhafte bleibt Quelltext, fremde Bloecke unberuehrt (AK1, AK4, AK5)', async () => {
    const ziel = path.join(makeWorkDir(), 'export.md');
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      const inhalt = await exportiere(app, page, ziel);
      const bilder = eingebrannteBilder(inhalt);
      expect(bilder).toHaveLength(2);
      for (const svg of bilder) expect(svg.startsWith('<svg')).toBe(true);
      expect(inhalt).not.toContain('graph TD;');
      expect(inhalt).not.toContain('graph LR;');
      // Kein rohes HTML: Die Bildsyntax laeuft nicht durch den Sanitizer.
      // Kein inline SVG: Es steht base64-kodiert in der Bild-Adresse.
      expect(inhalt).not.toContain('<svg ');
      expect(inhalt).not.toContain('mermaid-export');
      // AK4: das fehlerhafte Diagramm behaelt seinen Fence.
      expect(inhalt).toContain('kaputtdiagramm');
      // AK8: der fremde Code-Block bleibt, wie er ist.
      expect(inhalt).toContain('const a = 1;');
      expect(inhalt).toContain('Schluss.');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('ME-02: Unabhaengig vom Ansichts-Modus', () => {
  test('auch aus der Quelltext-Ansicht entstehen Bilder (AK2)', async () => {
    const ziel = path.join(makeWorkDir(), 'export.md');
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await expect(page.locator(SEL.tabs0).first()).toBeVisible();
      await sendMenuChannel(app, 'menu:viewChange', 'source');
      await expect(page.locator(SEL.editorContent0 + ' .mermaid-block')).toHaveCount(0);
      const inhalt = await exportiere(app, page, ziel);
      expect(eingebrannteBilder(inhalt)).toHaveLength(2);
      expect(inhalt).not.toContain('graph TD;');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('ME-03: Unabhaengig vom Farbschema', () => {
  test('der dunkel exportierte Stand gleicht dem hell exportierten (AK3)', async () => {
    const arbeit = makeWorkDir();
    const hell = path.join(arbeit, 'hell.md');
    const dunkel = path.join(arbeit, 'dunkel.md');

    const ersteSitzung = await launchApp({ args: [FIXTURE] });
    let inhaltHell;
    try {
      inhaltHell = await exportiere(ersteSitzung.app, ersteSitzung.page, hell);
    } finally {
      await closeApp(ersteSitzung.app, ersteSitzung.userData, { force: true });
    }

    const zweiteSitzung = await launchApp({ args: [FIXTURE] });
    let inhaltDunkel;
    try {
      await expect(zweiteSitzung.page.locator(SEL.tabs0).first()).toBeVisible();
      await zweiteSitzung.page.evaluate(() =>
        document.documentElement.setAttribute('data-theme', 'dark'),
      );
      inhaltDunkel = await exportiere(zweiteSitzung.app, zweiteSitzung.page, dunkel);
    } finally {
      await closeApp(zweiteSitzung.app, zweiteSitzung.userData, { force: true });
    }

    const h = eingebrannteBilder(inhaltHell).map(ohneKennungen);
    const d = eingebrannteBilder(inhaltDunkel).map(ohneKennungen);
    expect(h).toHaveLength(2);
    expect(d).toEqual(h);
  });
});

test.describe('ME-04: Aus-Zustand der Erweiterung', () => {
  test('ohne die Diagramm-Erweiterung bleibt jeder Fence stehen (AK7)', async () => {
    const ziel = path.join(makeWorkDir(), 'export.md');
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await expect(page.locator(SEL.tabs0).first()).toBeVisible();
      await page.evaluate(() => window.api.setSetting('extensions.disabled', ['mermaid']));
      const inhalt = await exportiere(app, page, ziel);
      expect(eingebrannteBilder(inhalt)).toHaveLength(0);
      expect(inhalt).toContain('graph TD;');
      expect(inhalt).toContain('graph LR;');
    } finally {
      await page.evaluate(() => window.api.setSetting('extensions.disabled', []));
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('ME-05: Die exportierte Datei zeigt ihre Diagramme', () => {
  // Der Fall, der in der ersten Fassung gefehlt hat. Geprueft wird nicht der
  // Datei-Inhalt, sondern was ein Betrachter davon SIEHT: Die Datei traegt den
  // Portable-Marker, der den Whitelist-Sanitizer scharf schaltet — inline SVG
  // verschwand dort spurlos, und der Datei-Inhalt sah trotzdem richtig aus.
  //
  // 4T-001556 (Epic 3E-000298): Derselbe Fall traegt jetzt die Tabellen-Probe
  // mit. Das `scope`-Attribut der Kopfzellen hatte dieselbe Bauart — erzeugt,
  // geschrieben, geprueft und beim Lesen entfernt —, und es ist an genau
  // diesem Lese-Ende zu pruefen, nicht am Datei-Inhalt. Die Fixture traegt
  // dafuer eine perspective-table mit Spalten- und Zeilenkoepfen.
  test('beim erneuten Oeffnen erscheinen die Bilder in der Anzeige (AK1)', async () => {
    const ziel = path.join(makeWorkDir(), 'export.md');

    const ersteSitzung = await launchApp({ args: [FIXTURE] });
    try {
      const inhalt = await exportiere(ersteSitzung.app, ersteSitzung.page, ziel);
      expect(inhalt).toContain(BILD_KOPF);
      // 4T-001556: das Erzeugungs-Ende der Tabellen-Probe — die Anzeige-Seite
      // steht unten, und genau zwischen beiden lag der Befund.
      expect(inhalt).toContain('scope="col"');
      expect(inhalt).toContain('scope="row"');
    } finally {
      await closeApp(ersteSitzung.app, ersteSitzung.userData, { force: true });
    }

    const zweiteSitzung = await launchApp({ args: [ziel] });
    try {
      const { app, page } = zweiteSitzung;
      await expect(page.locator(SEL.tabs0).first()).toBeVisible();
      await sendMenuChannel(app, 'menu:viewChange', 'rendered');
      const bilder = page.locator(SEL.markdownBody0 + ' img');
      await expect(bilder).toHaveCount(2);
      for (let i = 0; i < 2; i++) {
        const quelle = await bilder.nth(i).getAttribute('src');
        expect(quelle.startsWith('data:image/svg+xml;base64,')).toBe(true);
        // Wirklich geladen, nicht nur im DOM: naturalWidth ist 0 bei einem
        // Bild, das der Betrachter nicht darstellen kann.
        await expect
          .poll(() => bilder.nth(i).evaluate((el) => el.complete && el.naturalWidth > 0), {
            timeout: 15000,
          })
          .toBe(true);
      }
      // 4T-001556: Die Kopfzellen der exportierten Tabelle behalten ihre
      // Zuordnung bis in die Anzeige. Ohne `scope` liest ein Vorlese-Programm
      // die Tabelle als Zahlenfolge, und zu sehen ist der Verlust nicht.
      await expect(page.locator(SEL.markdownBody0 + ' th[scope="col"]')).toHaveCount(2);
      await expect(page.locator(SEL.markdownBody0 + ' th[scope="row"]')).toHaveCount(1);
    } finally {
      await closeApp(zweiteSitzung.app, zweiteSitzung.userData, { force: true });
    }
  });
});

// 4T-003239 (Epic 3E-000498): Ein Diagramm entsteht in der Mess-Fläche und
// nicht in der Ansicht. Die Attrappe der Unit-Prüfung kennt keine Textmaße;
// ob die Mess-Fläche mit dem echten Mermaid richtig misst, zeigt nur dieser
// Fall. Das dunkle Schema sorgt dafür, dass der Zwischenspeicher der Anzeige
// dem Export nichts liefert: Er zeichnet jedes Bild selbst.
const DIAGRAMM_ARTEN = {
  flowchart: ['graph LR', '  A[Anfang] -->|weiter| B{Entscheidung}', '  B -->|nein| C[Ende]'],
  sequence: ['sequenceDiagram', '  Anna->>Ben: Frage', '  Ben-->>Anna: Antwort'],
  class: [
    'classDiagram',
    '  class Tier {',
    '    +String name',
    '    +laufen()',
    '  }',
    '  Tier <|-- Hund : ist',
  ],
  state: [
    'stateDiagram-v2',
    '  [*] --> Offen',
    '  Offen --> Fertig : erledigt',
    '  Fertig --> [*]',
  ],
  gantt: [
    'gantt',
    '  dateFormat YYYY-MM-DD',
    '  section Bau',
    '  Entwurf :a1, 2026-01-01, 10d',
    '  Umsetzung :after a1, 20d',
  ],
  pie: ['pie title Anteile', '  "Eins" : 40', '  "Zwei" : 60'],
};
const OHNE_MASSE =
  /\s(?:transform|d|x|y|width|height|viewBox|points)="[^"]*(?:NaN|undefined)[^"]*"/;

test.describe('ME-06: Diagramme entstehen mit ihren Maßen', () => {
  test('bei leerem Zwischenspeicher ist jede Diagramm-Art im Export unverzerrt', async () => {
    const arbeit = makeWorkDir();
    const quelle = path.join(arbeit, 'arten.md');
    const zaun = '```';
    const bloecke = Object.values(DIAGRAMM_ARTEN).map((z) =>
      [zaun + 'mermaid', ...z, zaun, ''].join('\n'),
    );
    fs.writeFileSync(quelle, ['# Arten', '', ...bloecke, 'Schluss.', ''].join('\n'));
    const { app, page, userData } = await launchApp({ args: [quelle] });
    try {
      await expect(page.locator(SEL.tabs0).first()).toBeVisible();
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await sendMenuChannel(app, 'menu:viewChange', 'rendered');
      const inhalt = await exportiere(app, page, path.join(arbeit, 'export.md'));
      const bilder = eingebrannteBilder(inhalt);
      expect(bilder).toHaveLength(Object.keys(DIAGRAMM_ARTEN).length);
      Object.keys(DIAGRAMM_ARTEN).forEach((art, i) => {
        expect(OHNE_MASSE.exec(bilder[i]), art).toBeNull();
        const kasten = /viewBox="([^"]+)"/.exec(bilder[i]);
        expect(kasten, art).not.toBeNull();
        const [, , breite, hoehe] = kasten[1].split(/\s+/).map(Number);
        expect(breite, `${art}: Breite`).toBeGreaterThan(60);
        expect(hoehe, `${art}: Höhe`).toBeGreaterThan(40);
      });
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

// 4T-003239: Der HTML-Export geht durch die Druck-Vorbereitung. Sie zeichnet
// die Diagramme im hellen Schema neu, während die Druck-Regel alles außer dem
// Pane-Container verbirgt, auch den Ort der Mess-Fläche. Die Sitzung startet
// dunkel: Der Zwischenspeicher kennt damit kein helles Bild, und jedes Bild
// der Datei ist im Druck-Zustand entstanden.
test.describe('ME-07: Diagramme entstehen auch im Druck-Zustand mit ihren Maßen', () => {
  test('aus dem dunklen Schema ist jede Diagramm-Art im HTML-Export hell und unverzerrt', async () => {
    const arten = Object.keys(DIAGRAMM_ARTEN);
    const arbeit = makeWorkDir();
    const quelle = path.join(arbeit, 'arten.md');
    const ziel = path.join(arbeit, 'export.html');
    const zaun = '```';
    const bloecke = Object.values(DIAGRAMM_ARTEN).map((z) =>
      [zaun + 'mermaid', ...z, zaun, ''].join('\n'),
    );
    fs.writeFileSync(quelle, ['# Arten', '', ...bloecke, 'Schluss.', ''].join('\n'));
    const { app, page, userData } = await launchApp({
      args: [quelle],
      settings: { language: 'de', themePref: 'dark' },
    });
    // Die Textfarbe des Bildes: die erste Füllung in seinem Stil-Block.
    const textfarbe = (svg) => (/<style[^>]*>[^{]*\{[^}]*?fill:([^;}]+)/.exec(svg) || [])[1];
    try {
      await expect(page.locator(SEL.tabs0).first()).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await sendMenuChannel(app, 'menu:viewChange', 'rendered');
      const anzeige = page.locator(SEL.markdownBody0 + ' .mermaid-block > svg');
      await expect(anzeige).toHaveCount(arten.length, { timeout: 30000 });
      const dunkel = await anzeige.first().evaluate((el) => el.outerHTML);
      await stubSaveDialog(app, ziel);
      await sendMenuChannel(app, 'menu:exportHtml');
      const inhalt = await warteAufText(ziel, '</html>', { timeout: 30000 });
      const bilder = [
        ...inhalt.matchAll(/class="[^"]*mermaid-block[^"]*"[^>]*>\s*(<svg[\s\S]*?<\/svg>)/g),
      ].map((m) => m[1]);
      expect(bilder).toHaveLength(arten.length);
      expect(textfarbe(dunkel)).toBeTruthy();
      expect(textfarbe(bilder[0])).toBeTruthy();
      expect(textfarbe(bilder[0])).not.toBe(textfarbe(dunkel));
      arten.forEach((art, i) => {
        expect(OHNE_MASSE.exec(bilder[i]), art).toBeNull();
        const kasten = /viewBox="([^"]+)"/.exec(bilder[i]);
        expect(kasten, art).not.toBeNull();
        const [, , breite, hoehe] = kasten[1].split(/\s+/).map(Number);
        expect(breite, `${art}: Breite`).toBeGreaterThan(60);
        expect(hoehe, `${art}: Höhe`).toBeGreaterThan(40);
      });
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});
