// 4T-003289 (Story 4S-000372, AK10): die eine Farb-Tafel der Ereignisse.
//
// Alle Darstellungen lesen von hier: Das Stilblatt
// src/renderer/styles/ereignis-farben.css ist aus eventColorsCss() erzeugt
// (Wächter: test/unit/ereignis-farben.test.js) und stellt die Farben als
// Variablen bereit, der Export «Portables Markdown» schreibt sie inline.
// Werte und Rollen folgen der Referenz-Analyse «Ereignisse», 7.1 und 7.8; die
// bisherigen Farben bleiben für den Schalter `colors` («Bisheriges Verhalten»).
'use strict';

// Spalten: Kennzeichnung Schrift und Hintergrund, Monats-Punkt, Wochen-Eintrag
// Hintergrund und Schrift, Balken Hintergrund und Schrift, Zeitachsen-Punkt,
// Statistik. Der leere Schlüssel ist «Keine» und die Vorgabe für unbekannte
// Werte.
const NEU = {
  light: {
    '': '#6b7280 #f3f4f6 #6b7280 #f3f4f6 #374151 #e5e7eb #374151 #6b7280 #9ca3af',
    geburtstag: '#be185d #fce7f3 #be185d #fce7f3 #9d174d #fbcfe8 #9d174d #db2777 #ec4899',
    todestag: '#1f2937 #e5e7eb #1f2937 #f3f4f6 #1f2937 #d1d5db #1f2937 #1f2937 #6b7280',
    jahrestag: '#dc2626 #fee2e2 #dc2626 #fee2e2 #991b1b #fecaca #991b1b #dc2626 #ef4444',
    jubilaeum: '#7c3aed #ede9fe #7c3aed #ede9fe #5b21b6 #ddd6fe #5b21b6 #7c3aed #8b5cf6',
    projekt: '#0369a1 #e0f2fe #0369a1 #e0f2fe #075985 #bae6fd #075985 #0284c7 #3b82f6',
    termin: '#b45309 #fef3c7 #b45309 #fef3c7 #92400e #fde68a #92400e #d97706 #f97316',
    erinnerung: '#047857 #d1fae5 #047857 #d1fae5 #065f46 #a7f3d0 #065f46 #059669 #22c55e',
    sonstiges: '#475569 #f1f5f9 #475569 #f1f5f9 #475569 #e2e8f0 #475569 #475569 #64748b',
  },
  // Die Statistik-Farbe ist in beiden Erscheinungsbildern dieselbe.
  dark: {
    '': '#9ca3af #1f2937 #9ca3af #1f2937 #9ca3af #374151 #9ca3af #9ca3af #9ca3af',
    geburtstag: '#f472b6 #4c1d4c #f472b6 #4c1d4c #f472b6 #831843 #f9a8d4 #f472b6 #ec4899',
    todestag: '#d1d5db #374151 #d1d5db #374151 #d1d5db #374151 #d1d5db #d1d5db #6b7280',
    jahrestag: '#f87171 #7f1d1d #f87171 #7f1d1d #f87171 #7f1d1d #fca5a5 #f87171 #ef4444',
    jubilaeum: '#a78bfa #3b2d6b #a78bfa #3b2d6b #a78bfa #4c1d95 #c4b5fd #a78bfa #8b5cf6',
    projekt: '#38bdf8 #0c3d5a #38bdf8 #0c3d5a #38bdf8 #0c4a6e #7dd3fc #38bdf8 #3b82f6',
    termin: '#fbbf24 #4a3412 #fbbf24 #4a3412 #fbbf24 #78350f #fcd34d #fbbf24 #f97316',
    erinnerung: '#34d399 #0a3d2e #34d399 #0a3d2e #34d399 #064e3b #6ee7b7 #34d399 #22c55e',
    sonstiges: '#94a3b8 #1e293b #94a3b8 #1e293b #94a3b8 #334155 #94a3b8 #94a3b8 #64748b',
  },
};

// Bisherige Farben: je Kategorie nur Schrift und Hintergrund, für jede Rolle
// dieselben.
const BISHER = {
  light: {
    '': '#616161 #f5f5f5',
    geburtstag: '#1b5e20 #e8f5e9',
    todestag: '#37474f #eceff1',
    jahrestag: '#0d47a1 #e3f2fd',
    jubilaeum: '#6a1b9a #f3e5f5',
    projekt: '#e65100 #fff3e0',
    termin: '#00695c #e0f2f1',
    erinnerung: '#8d6e0a #fffde7',
    sonstiges: '#616161 #f5f5f5',
  },
  dark: {
    '': '#bdbdbd #303030',
    geburtstag: '#a5d6a7 #1e3a22',
    todestag: '#b0bec5 #2e3438',
    jahrestag: '#90caf9 #1a2c42',
    jubilaeum: '#ce93d8 #332038',
    projekt: '#ffcc80 #3d2c17',
    termin: '#80cbc4 #15332f',
    erinnerung: '#fff59d #3a3413',
    sonstiges: '#bdbdbd #303030',
  },
};

// Spanne und Meilenstein in der Zeitdifferenz. Mit den bisherigen Farben ist
// keine Staffelungs-Zeile gefärbt (span fehlt), nur die Meilenstein-Marke.
const ZEITDIFFERENZ = {
  neu: {
    light: {
      span: { fg: '#1d4ed8', border: '#c7d2fe', bg: '#eef2ff' },
      milestone: { fg: '#065f46', border: '#86efac', bg: '#ecfdf5' },
    },
    dark: {
      span: { fg: '#93c5fd', border: '#1e3a8a', bg: '#0b1733' },
      milestone: { fg: '#10b981', border: '#065f46', bg: '#062d22' },
    },
  },
  bisher: {
    light: { span: null, milestone: { fg: '#7a5c00', border: 'transparent', bg: '#fff3cd' } },
    dark: { span: null, milestone: { fg: '#ffe082', border: 'transparent', bg: '#3a3413' } },
  },
};

function eventCategoryColors(category, { theme = 'light', legacy = false } = {}) {
  const tafel = (legacy ? BISHER : NEU)[theme];
  const key = Object.hasOwn(tafel, category) ? category : '';
  const [fg, bg, ...rest] = tafel[key].split(' ');
  const [dot, weekBg, weekFg, barBg, barFg, timelineDot, stat] = legacy
    ? [fg, bg, fg, bg, fg, fg, fg]
    : rest;
  return {
    badge: { fg, bg },
    dot,
    week: { bg: weekBg, fg: weekFg },
    bar: { bg: barBg, fg: barFg },
    timelineDot,
    stat,
  };
}

function eventDiffColors({ theme = 'light', legacy = false } = {}) {
  return ZEITDIFFERENZ[legacy ? 'bisher' : 'neu'][theme];
}

function categoryVars(category, opts) {
  const c = eventCategoryColors(category, opts);
  return [
    ['badge-fg', c.badge.fg],
    ['badge-bg', c.badge.bg],
    ['dot', c.dot],
    ['week-bg', c.week.bg],
    ['week-fg', c.week.fg],
    ['bar-bg', c.bar.bg],
    ['bar-fg', c.bar.fg],
    ['tl-dot', c.timelineDot],
    ['stat', c.stat],
  ];
}

function diffVars(opts) {
  const { span, milestone } = eventDiffColors(opts);
  const dreier = (name, f) => [
    [`${name}-fg`, f.fg],
    [`${name}-border`, f.border],
    [`${name}-bg`, f.bg],
  ];
  return [
    ...(span ? dreier('span', span) : []),
    ...dreier('ms', milestone),
    ['ms-row', MEILENSTEIN_ZEILE[opts.legacy ? 'bisher' : 'neu']],
  ];
}

// Hintergrund einer Tabellen-Zeile mit Meilenstein: ein Hauch der jeweiligen
// Meilenstein-Farbe.
const MEILENSTEIN_ZEILE = { neu: 'rgba(16, 185, 129, 0.07)', bisher: 'rgba(255, 200, 0, 0.07)' };

const BLATT_KOPF = `/* 4T-003289: Farben der Ereignisse als Variablen, hell und dunkel, neu und
   bisherig (Attribut data-ev-colors am Block, Schalter «Bisheriges Verhalten»).
   ERZEUGT aus der Farb-Tafel src/shared/events/events-colors.js, nicht von Hand
   ändern. Neu erzeugen (Git Bash):
   node -p "require('./src/shared/events/events-colors.js').eventColorsCss().trimEnd()" \\
     > src/renderer/styles/ereignis-farben.css
   Die Reihenfolge trägt: Die bisherigen Farben stehen nach den neuen. */
`;

// Das Stilblatt aus der Tafel. Die Variablen stehen am Block und an jedem
// Element mit Kategorie; welche Rolle ein Element liest, sagen die Stilblätter
// der Ereignisse.
function eventColorsCss() {
  // Umbruch überlanger Selektoren wie Prettier (100 Zeichen), damit das Blatt
  // dem Format-Gate standhält.
  const umbruch = (s) => (s.length + 2 > 100 ? s.split(' ').join('\n  ') : s);
  const regel = (selektor, vars) =>
    `${umbruch(selektor)} {\n${vars.map(([n, w]) => `  --ev-${n}: ${w};\n`).join('')}}\n`;
  const out = [BLATT_KOPF];
  for (const legacy of [false, true]) {
    for (const theme of ['light', 'dark']) {
      const opts = { theme, legacy };
      const block =
        (theme === 'dark' ? "[data-theme='dark'] " : '') +
        `.markdown-body .perspective-events${legacy ? "[data-ev-colors='legacy']" : ''}`;
      out.push(regel(block, [...categoryVars('', opts), ...diffVars(opts)]));
      for (const cat of Object.keys(NEU.light).filter(Boolean)) {
        out.push(regel(`${block} [data-ev-cat='${cat}']`, categoryVars(cat, opts)));
      }
    }
  }
  return out.join('');
}

module.exports = { eventCategoryColors, eventDiffColors, eventColorsCss };
