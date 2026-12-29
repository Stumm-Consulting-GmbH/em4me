// 4T-003254 (Epic 3E-000498): Der Markdown-Dialekt des Editors an einer Stelle.
// Haupt-Editor, Notiz-Feld und die Prüffälle der Ansicht «Live» lesen dieselbe
// Liste, damit keiner von ihnen ein Konstrukt anders zerlegt.
'use strict';

import { Strikethrough, Table, parser } from '@lezer/markdown';

import { TabelleImZitat } from './tabelle-im-zitat.js';

export const EDITOR_DIALEKT = [Table, TabelleImZitat, Strikethrough];

// Die gerenderte Ansicht gibt HTML als Text aus und liest die Auszeichnung
// darin; für den Zerleger des Editors ist ein HTML-Block dagegen ein Stück ohne
// Inhalt. Dieser Zerleger liest ihn wie die Anzeige, als gewöhnlichen Absatz.
export const htmlAlsTextParser = parser.configure([Strikethrough, { remove: ['HTMLBlock'] }]);
