# Construcciones en línea

Marcado dentro de una línea, más allá de negrita/cursiva. Sintaxis como bloque de código, resultado debajo.

## Resaltado

```markdown
Destacar ==lo importante==; \== queda como texto plano.
```

Destacar ==lo importante==; \== queda como texto plano.

## Subíndice y superíndice

Subíndice con `~…~`, superíndice con `^^…^^` (doble caret, porque el `^` simple está ocupado por notas al pie y anclas de bloque).

```markdown
H~2~O y x^^2^^
```

H~2~O y x^^2^^

## Subrayado

```markdown
++texto subrayado++
```

++texto subrayado++

## Spoiler

Texto oculto, se revela al pasar el ratón o con foco de teclado. En celdas de tablas pipe, escapar las barras como `\|`; de lo contrario la separación de celdas corta el spoiler.

```markdown
La respuesta: ||42||
```

La respuesta: ||42||

## Critic Markup

Seguimiento de cambios con cinco formas: inserción, eliminación, sustitución, resaltado, comentario. En el editor, el comando «Anotación (Critic Markup)» del menú contextual, en «Formato», encierra la selección en la forma de comentario `{>>…<<}`; solo está disponible con la extensión «Critic Markup» activada.

```markdown
{++insertado++} {--eliminado--} {~~antiguo~>nuevo~~} {==resaltado==} {>>comentario<<}
```

{++insertado++} {--eliminado--} {~~antiguo~>nuevo~~} {==resaltado==} {>>comentario<<}

## Comentarios

El texto entre marcadores `%%` es un comentario privado: se conserva en el código fuente, pero no aparece en ninguna vista renderizada ni en ninguna exportación. Los comentarios funcionan dentro de una línea y en varias líneas; un `%%` de apertura sin cierre actúa hasta el final del documento. En bloques de código, delimitados o con sangría, y en código en línea, `%%` queda como texto normal; `\%%` produce un `%%` literal en el texto corriente (cada marcador se escapa por separado). En una Perspective Datatable, un comentario actúa dentro de una celda y termina como muy tarde en su límite; un número con comentario sigue siendo un número, y el filtro y la ordenación trabajan con el texto visible. Si allí un comentario está fuera de una celda, por ejemplo en una línea propia dentro del bloque o al final de la línea `columns:`, la tabla se muestra con normalidad, pero solo se puede editar en el código fuente; un clic en una celda indica el motivo en la barra de estado ([Perspective Datatable](datatable.md), sección «Editar en la cuadrícula»). En las tarjetas de la vista de lienzo, un comentario también permanece oculto. Tampoco lo muestran las vistas junto al documento: el índice con sus números de esquema, los enlaces salientes, la vista de mapa mental, los títulos de columna de un tablero Kanban y la indicación de nota al pie en el modo En vivo. Un encabezado dentro de un comentario no aparece en el índice y no cuenta en la numeración. Un `%%` sin cierre en el título de una columna Kanban solo oculta el resto de esa línea de título; las columnas y tarjetas siguientes siguen visibles. Los comentarios también siguen siendo privados en los bloques con sintaxis propia, como una Perspective Table, un bloque de consulta, un bloque de gráfico, un bloque de panel o un diagrama Mermaid; allí un comentario termina como muy tarde al final del bloque, y en una celda de tabla al final de la celda. En un diagrama Mermaid, la directiva `%%{…}%%` y las líneas que empiezan por `%%` sin otro `%%` se mantienen como comentarios propios de Mermaid; por eso no empiece allí un comentario privado al principio de una línea. El bloque `workflow` es la excepción: allí un comentario `%%` sigue visible en la vista y en la exportación, porque Iniciar ejecuta el bloque tal como está en el archivo, y la vista debe mostrar exactamente eso. También es una excepción el frontmatter al inicio del archivo: allí `%%` no es un marcador, sino texto normal de un valor; sigue visible en la línea de frontmatter y en la barra Propiedades, y la «Búsqueda en el área» lo encuentra. Lo mismo vale para los campos de una ficha de la [base de datos](database.md), porque están en el frontmatter. Por eso las notas privadas van en el texto debajo del frontmatter. La búsqueda y las evaluaciones también omiten un comentario, incluida la «Búsqueda en el área»; «Sustituir en el área» cambia solo el texto que la búsqueda ha mostrado, y un comentario dentro de una coincidencia se conserva: las etiquetas, enlaces, encabezados y tareas que contiene no cuentan, un recordatorio que contiene no se activa, y las consultas de tareas, los retroenlaces y las notificaciones no muestran su texto. Todo lo descrito en esta sección vale en todos los modos de trabajo, también con la extensión «Comentarios» desactivada: el comentario sigue oculto y no cuenta. La extensión solo activa las ayudas en el editor, es decir, el discreto coloreado de las zonas de comentario (vistas código y en vivo) y el aviso del linter sobre un marcador sin pareja. El comentario Critic Markup visible `{>>…<<}` de la sección anterior es independiente de esto: sirve para la revisión y se renderiza, mientras que el comentario `%%` permanece privado.

En el editor, el comando «Comentario» del menú contextual, en «Formato», encierra la selección en un par de marcadores, en todos los modos de trabajo; al invocarlo de nuevo, el comentario se deshace, y también con «Quitar formato» si está seleccionado exactamente ese comentario o todo su contenido. En código, en el frontmatter y en un lugar que ya está dentro de un comentario, el comando no inserta nada.

```markdown
Texto visible %%comentario privado%% y sigue la frase.

%%
Comentario de varias líneas: todo hasta el
marcador de cierre permanece privado.
%%
```

Esta línea demuestra el comportamiento en vivo; entre «aquí» y «allí» hay un comentario: aquí %%invisible para los lectores%% allí.

## Spans y atributos de encabezado

Spans en línea con atributos: `[texto]{.clase #id}`; solo se permiten `id` y `class`. Los encabezados reciben un ancla propia con `{#mi-id}`, que gana al ancla automática (útil para enlaces estables cuando cambian los títulos, ver [Enlaces](linking.md)).

```markdown
Una [sección marcada]{#span-demo} en el texto corriente.

### Encabezado con ID fija {#id-fija}
```

Una [sección marcada]{#span-demo} en el texto corriente.

### Encabezado con ID fija {#id-fija}

## Abreviaturas

Línea de definición `*[sigla]: texto largo`; cada aparición de la sigla recibe un subrayado punteado con el texto largo como tooltip (pasar el ratón sobre la sigla).

```markdown
*[HTML]: Hyper Text Markup Language

La aplicación genera HTML al renderizar.
```

*[HTML]: Hyper Text Markup Language

La aplicación genera HTML al renderizar.

## Cálculos en línea

Expresiones de cálculo entre `{=` y `=}` en cualquier lugar del texto corriente: la vista renderizada, el modo en vivo y las exportaciones muestran el **resultado**, el código fuente conserva la expresión; la expresión en bruto aparece como tooltip (pasar el ratón sobre el resultado). En modo en vivo, la línea del cursor muestra la expresión en bruto para editarla; un clic en el resultado coloca el cursor dentro. El cálculo usa el lenguaje de expresiones de la [Consulta Perspective](frontmatter-query.md): números, paréntesis, cadenas, valores de fecha y duración así como el catálogo de funciones. Los accesos a campos (p. ej. `file.name`) no están disponibles en los cálculos en línea.

```markdown
Suma {= 2+3*4 =}, Fecha {= date(2026-01-01) + dur(30d) =}, Texto {= upper('abc') =}
```

Suma {= 2+3*4 =}, Fecha {= date(2026-01-01) + dur(30d) =}, Texto {= upper('abc') =}

Reglas y particularidades:

- **Operadores**: `+`, `-`, `*`, `/` con la precedencia habitual y paréntesis; las comparaciones `=`, `!=`, `<`, `<=`, `>`, `>=` así como `AND`, `OR`, `NOT` dan `true`/`false`. Entre números, el menos necesita un espacio (`4 - 1`, no `4-1` — esto último lo lee el lenguaje de expresiones como un nombre de campo).
- **Fecha y duración**: `date(...)` y `dur(...)` como en el lenguaje de consulta; fecha ± duración da una fecha, fecha − fecha una duración.
- **Funciones**: el catálogo de funciones del lenguaje de consulta (`number`, `string`, `lower`, `upper`, `length`, `startswith`, `endswith`, `contains`, `icontains`, `default`, `choice`, `dateformat`, `days`, `numberformat`, `currencyformat`, `sum`, `min`, `max`, `average`, `count`, `bold`) junto con las funciones matemáticas básicas `exp`, `ln`, `log10`, `pow`, `sqrt`, `round`, `abs`, `floor`, `ceil` y `mod` y las constantes `pi()`, `e()`, `phi()` y `sqrt2()`, que calculan en cada modo de trabajo, por ejemplo {= round(pi() * 2, 2) =}. `bold` muestra aquí el valor sin resaltar. Las funciones que necesitan una referencia de archivo, como `infolder`, no surten efecto aquí: no hay ningún documento al que referirse. Las fórmulas de la [biblioteca de fórmulas](formula-library.md), por ejemplo `humidity.dewpoint(20, 50)`, calculan aquí igualmente, mientras la extensión «Biblioteca de fórmulas» esté activada.
- **Error**: una expresión no evaluable muestra un discreto ⚠︎ con el aviso de error en el tooltip; el código fuente permanece sin cambios. En una fórmula de la biblioteca de fórmulas, el tooltip nombra el mensaje de la fórmula, por ejemplo el rango de validez de un dato, y «Biblioteca de fórmulas desactivada» cuando la extensión está desactivada.
- **Escape**: `\{=` produce un `{=` literal en el texto corriente.

```markdown
Comparación {= 10/4 >= 2 =}, Condición {= choice(1 = 2, 'sí', 'no') =}, Error {= 2+ =}
```

Comparación {= 10/4 >= 2 =}, Condición {= choice(1 = 2, 'sí', 'no') =}, Error {= 2+ =}
