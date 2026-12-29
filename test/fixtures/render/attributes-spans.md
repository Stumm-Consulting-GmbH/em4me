# Überschrift mit eigener ID {#eigene-id}

## Überschrift mit Klasse {.gross}

Setext-Variante mit ID {#setext-id}
====

[Hinweis]{.mark-rot #fn-ziel} als Span mit Klasse und ID.

Verbotene Attribute werden gestrippt: [X]{onclick=evil style=color:red .ok}

Gegenproben:

Wiki-Link [[Ziel]] und Wiki-Embed ![[bild.png]] bleiben unverändert.

Fußnote[^fx] bleibt Fußnote.

[^fx]: Definition.

Markdown-Link [Text](ziel.md) bleibt Link; [Text] ohne Block bleibt Klartext.

Fließtext mit { geschweiften Klammern } bleibt unangetastet.

Klammer-Paar ohne erlaubtes Attribut am Absatzende bleibt Text: Menge {foo}

Ebenso mit Gleichheitszeichen: Menge {x=1}

Gültige Klasse am Absatzende wirkt: Klasse {.rot}

Dasselbe in Kopf- und Datenzelle einer Tabelle, daneben je eine gültige Klasse:

| Kopf {foo} | Kopf {.rot} |
| ---------- | ----------- |
| a {foo}    | b {.rot}    |

Und hinter einer Auszeichnung: Text *x*{foo} weiter, gültig: Text *y*{.rot} weiter.
