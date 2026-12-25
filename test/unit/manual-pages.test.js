// 4T-000215 (Epic 3E-000042): Vollstaendigkeits-Waechter der Handbuch-Seiten.
//
// Jede gebuendelte Seite der Registry (src/shared/manual/manual-pages.js) braucht
// alle fuenf Sprachfassungen unter src/i18n/help/<id>.<lang>.md, und jeder
// titleKey existiert in allen fuenf Sprachdateien. Eine neue Seite ohne
// vollstaendige Uebersetzungen laesst `npm test` fehlschlagen — analog zum
// i18n-Waechter (scripts/check-i18n.js); technische Absicherung der
// Handbuch-Pflege-Konvention (4T-000218).
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANUAL_PAGES } from '../../src/shared/manual/manual-pages.js';
import { BESTAND_ZEITLIMIT } from '../zeitlimits.js';
// 4T-000391 (Epic 3E-000129): Sprachliste aus der einen Quelle.
import { LOCALE_CODES } from '../../src/shared/locales.js';

// 4T-001632: Diese Pruefung liest einen Baum des Repositoriums im Rumpf
// ihrer Prueffaelle und faellt damit unter testTimeout. Gemessen am
// 2026-09-09 vom Lese-Ort-Waechter (scripts/lese-ort-regel.js); die Regel
// steht in test/README.md, Abschnitt "Bestands-Lesungen gehoeren in den
// Modulkopf".
vi.setConfig({ testTimeout: BESTAND_ZEITLIMIT });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const HELP_DIR = path.join(ROOT, 'src', 'i18n', 'help');
const LANGS = LOCALE_CODES;

const dicts = Object.fromEntries(
  LANGS.map((lang) => [
    lang,
    JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'i18n', `${lang}.json`), 'utf8')),
  ]),
);

describe('Handbuch-Seiten-Registry (4T-000215)', () => {
  it('jede gebuendelte Seite hat alle fuenf Sprachfassungen', () => {
    const fehlend = [];
    for (const page of MANUAL_PAGES) {
      if (page.source !== 'bundled') continue;
      for (const lang of LANGS) {
        const file = path.join(HELP_DIR, `${page.id}.${lang}.md`);
        if (!fs.existsSync(file)) fehlend.push(`${page.id}.${lang}.md`);
      }
    }
    expect(fehlend, `Fehlende Handbuch-Fassungen: ${fehlend.join(', ')}`).toEqual([]);
  });

  it('jeder Seiten-Titel-Key existiert in allen fuenf Sprachdateien', () => {
    const fehlend = [];
    for (const page of MANUAL_PAGES) {
      for (const lang of LANGS) {
        if (typeof dicts[lang][page.titleKey] !== 'string' || dicts[lang][page.titleKey] === '') {
          fehlend.push(`${lang}: ${page.titleKey}`);
        }
      }
    }
    expect(fehlend, `Fehlende Titel-Keys: ${fehlend.join(', ')}`).toEqual([]);
  });

  it('keine verwaisten Seiten-Dateien ohne Registry-Eintrag', () => {
    const bundledIds = new Set(MANUAL_PAGES.filter((p) => p.source === 'bundled').map((p) => p.id));
    const verwaist = fs
      .readdirSync(HELP_DIR)
      .filter((f) => /\.(de|en|fr|es|it)\.md$/.test(f))
      .filter((f) => !bundledIds.has(f.replace(/\.(de|en|fr|es|it)\.md$/, '')));
    expect(verwaist, `Dateien ohne Registry-Eintrag: ${verwaist.join(', ')}`).toEqual([]);
  });
});

// 4T-003191 (Epic 3E-000493): Im Arbeitsmodus «Einsteiger» sind Wiki-Embeds aus.
// Ohne den Hinweis im Handbuch hielte der Leser das für einen Fehler. Die Namen
// kommen aus den Sprachdateien, damit eine Umbenennung hier auffällt.
describe('Handbuch nennt den Arbeitsmodus der Wiki-Embeds (4T-003191)', () => {
  const lies = (id, lang) => fs.readFileSync(path.join(HELP_DIR, `${id}.${lang}.md`), 'utf8');

  it.each(LANGS)('%s: Kapitel der Einbettungen nennt Erweiterung und Arbeitsmodus', (lang) => {
    const modus = dicts[lang]['settings.extensions.mode.name.advanced'];
    const name = dicts[lang]['help.featureName.wikiEmbeds'];

    const kapitel = lies('linking', lang)
      .split(/^## /m)
      .find((teil) => teil.includes('![[') && teil.includes('.pdf]]'));
    const hinweis = (kapitel || '').split('\n').find((zeile) => zeile.includes('](extensions.md)'));
    expect(hinweis, 'Hinweis mit Verweis auf die Seite «Erweiterungen»').toBeTruthy();
    expect(hinweis).toContain(`**${modus}**`);
    expect(hinweis).toContain(name);
  });

  it.each(LANGS)('%s: Seite «Erweiterungen» führt das Einbetten beim Arbeitsmodus auf', (lang) => {
    const modus = dicts[lang]['settings.extensions.mode.name.advanced'];
    const aufzaehlung = lies('extensions', lang)
      .split('\n')
      .find((zeile) => zeile.startsWith(`- **${modus}**`));
    expect(aufzaehlung, 'Aufzählung zum Arbeitsmodus').toBeTruthy();
    expect(aufzaehlung).toContain('![[');
  });
});

// 4T-003192 (Epic 3E-000493): Die Rückfrage kommt erst beim Übernehmen, nicht
// beim Setzen des Häkchens. Der Satz vor dem Dialog-Titel muss deshalb beide
// Knöpfe der Einstellungs-Seite nennen.
describe('Handbuch nennt den Zeitpunkt der Skript-Rückfrage (4T-003192)', () => {
  it.each(LANGS)('%s: «Anwenden» und «OK» vor der Rückfrage, «Abbrechen» danach', (lang) => {
    const text = (key) => dicts[lang][key];
    const titel = text('settings.runScriptBlocks.confirmTitle');
    const absatz = fs
      .readFileSync(path.join(HELP_DIR, `scripts.${lang}.md`), 'utf8')
      .split('\n')
      .find((zeile) => zeile.includes(titel));
    expect(absatz, 'Absatz mit dem Titel der Rückfrage').toBeTruthy();
    const [davor, danach] = absatz.split(titel);
    expect(davor).toContain(text('settings.apply'));
    expect(davor).toContain(text('settings.ok'));
    expect(danach).toContain(text('settings.runScriptBlocks.confirmCancel'));
  });
});
