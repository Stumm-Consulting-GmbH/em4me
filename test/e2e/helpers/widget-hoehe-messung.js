// 4T-001801 (Epic 3E-000498): Gemeinsame Mess-Hilfe für die Höhen-Meldung der
// Live-Block-Widgets.
//
// **Herkunft.** Übernommen aus dem Prüffall FM-04 der Frontmatter-Spezifikation
// (4T-001722, `test/e2e/funktionen/frontmatter-anzeige.spec.js`), in dem der
// Versatz von Auswahl-Hervorhebung, Schreibmarke und Zeilennummer nach einer
// Höhenänderung der Metadaten-Zeile zuerst gemessen wurde. Hier steht die
// Messung einmal und mit dem Widget-Selektor als Parameter, damit FM-04 und die
// Mess-Datei der übrigen Widgets (`test/e2e/funktionen/live-block-hoehen.spec.js`)
// dieselbe Rechnung benutzen.
//
// **Der zusätzliche Messwert ohne Auswahl.** `modellAbstand` ist die Lage der
// Markierungs-Zeile im DOM gegen die Lage, die der Editor in seinem Höhen-Modell
// für sie führt (`view.documentTop + view.lineBlockAt(pos).top`). Er braucht
// weder Auswahl noch Fokus und zeigt den Fehler unmittelbar: Hat der Editor die
// neue Höhe eines Widgets nicht übernommen, liegt die Zeile im DOM woanders, als
// er glaubt, und alles, was er daraus zeichnet, steht an der alten Stelle.
//
// Kein `eval` und kein `new Function` (die Inhalts-Sicherheits-Regel der
// Anwendung verbietet beides): Playwright überträgt die Funktionen selbst.
'use strict';

const { expect } = require('@playwright/test');

// Sollwerte und Toleranz aus FM-04 (gemessen am 2026-09-18): Auswahl-Rechteck
// und Textzeile beginnen um 2,00 px versetzt (Zeilen-Innenabstand der
// Auswahl-Ebene), die Zeilennummer liegt bei 0,00. Die Toleranz von 1,5 px liegt
// unter dem Fehlbetrag, den der Fehler erzeugte (113,95 px), und über der
// Rundung des Layouts.
const SOLL_AUSWAHL = 2.0;
const TOLERANZ = 1.5;

/**
 * Legt die Mess-Funktionen im Fenster ab.
 * @param {import('@playwright/test').Page} page
 * @param {string} paneSelektor  Selektor der Quelltext-Fläche (z. B. SEL.paneSource0)
 * @param {string} widgetSelektor  Selektor des Widgets, dessen Höhe gemessen wird
 */
async function installiereWidgetMessung(page, paneSelektor, widgetSelektor) {
  await page.evaluate(
    ([P, W]) => {
      window.__fmView = () => {
        const el = document.querySelector(P + ' .cm-content');
        if (!el || !el.cmTile) return null;
        let tile = el.cmTile;
        while (tile.parent) tile = tile.parent;
        return (tile && tile.view) || null;
      };
      window.__fmHoehe = () => {
        const w = document.querySelector(P + ' ' + W);
        return w ? Math.round(w.getBoundingClientRect().height * 100) / 100 : null;
      };
      window.__fmMess = (markerText, zeilenNummer) => {
        const oben = (el) => (el ? Math.round(el.getBoundingClientRect().top * 100) / 100 : null);
        let zeile = null;
        for (const l of document.querySelectorAll(P + ' .cm-line')) {
          if (!zeile && l.textContent.includes(markerText)) zeile = l;
        }
        let gutter = null;
        for (const g of document.querySelectorAll(P + ' .cm-lineNumbers .cm-gutterElement')) {
          if (g.textContent.trim() === String(zeilenNummer)) {
            gutter = g;
            break;
          }
        }
        const auswahl = [];
        for (const s of document.querySelectorAll(
          P + ' .cm-selectionLayer .cm-selectionBackground',
        )) {
          auswahl.push(oben(s));
        }
        const marke = document.querySelector(P + ' .cm-cursorLayer .cm-cursor');
        const view = window.__fmView();
        const zeileTop = oben(zeile);
        const abstand = (wert) =>
          wert === null || zeileTop === null ? null : Math.round((wert - zeileTop) * 100) / 100;
        // Lage der Zeile laut Höhen-Modell des Editors; ohne Auswahl messbar.
        let modellAbstand = null;
        if (view && zeileTop !== null && zeilenNummer > 0 && zeilenNummer <= view.state.doc.lines) {
          const pos = view.state.doc.line(zeilenNummer).from;
          const modellTop = view.documentTop + view.lineBlockAt(pos).top;
          modellAbstand = Math.round((zeileTop - modellTop) * 100) / 100;
        }
        return {
          zeileTop,
          auswahlAnzahl: auswahl.length,
          auswahlAbstand: auswahl.length ? abstand(Math.min(...auswahl)) : null,
          markeAbstand: abstand(oben(marke)),
          nummerAbstand: abstand(oben(gutter)),
          modellAbstand,
          widgetHoehe: window.__fmHoehe(),
          inhaltsHoehe: view ? Math.round(view.contentHeight * 100) / 100 : null,
        };
      };
      // Zeitreihe je Bild des Übergangs. Liefert Höhe und Abstände zusammen,
      // damit sich hinterher unterscheiden lässt, ob ein Abstand während einer
      // Bewegung oder im Stillstand gemessen wurde.
      window.__fmReihe = (markerText, zeilenNummer, dauerMs) =>
        new Promise((fertig) => {
          const proben = [];
          const start = performance.now();
          const bild = () => {
            const jetzt = performance.now();
            const p = window.__fmMess(markerText, zeilenNummer);
            p.dt = Math.round(jetzt - start);
            proben.push(p);
            if (jetzt - start < dauerMs) requestAnimationFrame(bild);
            else fertig(proben);
          };
          requestAnimationFrame(bild);
        });
    },
    [paneSelektor, widgetSelektor],
  );
}

// Wartet ohne Schlaf-Pause auf zwei gleiche Widget-Höhen in Folge. `bedingung`
// grenzt die erwartete Richtung ein, damit die Wartezeit vor einem verzögerten
// Übergang nicht schon als Stillstand durchgeht (die Gestaltungs-Regel setzt
// beim Zuklappen der Metadaten-Zeile 0,3 s Verzögerung, in denen die Höhe
// unverändert steht).
async function warteHoeheStabil(page, bedingung = () => true) {
  let vorige = null;
  let letzte = null;
  await expect
    .poll(
      async () => {
        const h = await page.evaluate(() => window.__fmHoehe());
        const stabil = vorige !== null && h !== null && Math.abs(h - vorige) < 0.01 && bedingung(h);
        vorige = h;
        letzte = h;
        return stabil;
      },
      { timeout: 15000, intervals: new Array(60).fill(50) },
    )
    .toBe(true);
  return letzte;
}

/** Misst die Lage der Marker-Zeile samt Auswahl, Schreibmarke und Zeilennummer. */
function messeWidgetLage(page, markerText, zeilenNummer) {
  return page.evaluate(([m, n]) => window.__fmMess(m, n), [markerText, zeilenNummer]);
}

module.exports = {
  SOLL_AUSWAHL,
  TOLERANZ,
  installiereWidgetMessung,
  warteHoeheStabil,
  messeWidgetLage,
};
