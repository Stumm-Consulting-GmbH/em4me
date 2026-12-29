# Perspective Datatable

La Perspective Datatable es una **tabla de datos tipada con funciones de cálculo**: las columnas tienen tipos de valores fijos, las celdas solo aceptan valores conformes al tipo, las filas de agregados calculan en vivo y las columnas calculadas evalúan expresiones por fila. La edición se realiza directamente en la cuadrícula renderizada; todos los datos permanecen como texto plano en el documento.

Delimitación: la [Perspective Table](perspective-table.md) apunta a contenidos de texto ricos (celdas de bloque multilínea, spans, resaltado de estado). La Datatable apunta a **datos estructurados y calculables**: conjuntos pequeños como gastos, registro de tiempos o inventarios. La tabla de datos pertenece a las [extensiones internas](extensions.md) y puede desactivarse allí; desactivada, el bloque sigue siendo un bloque de código normal.

Los valores de una tabla de datos se pueden mostrar como gráfico de líneas, de barras, circular o de anillo; la página [Gráficos de tablas](charts.md) describe cómo.

## Estructura del bloque

Un bloque de código con la etiqueta de lenguaje `perspective-datatable` contiene directivas de cabecera y filas de datos:

````markdown
```perspective-datatable
columns: Nombre:text, Fecha:date, Importe:number(2), Hecho:boolean
aggregate: Importe:sum+avg, Hecho:count
| Anna | 2026-07-08 | 12.50 | x |
| Bert | 2026-06-30 | -3 |  |
```
````

Renderizada, la cuadrícula aparece con fila de cabecera, símbolos de tipo y fila de agregados:

```perspective-datatable
columns: Nombre:text, Fecha:date, Importe:number(2), Hecho:boolean
aggregate: Importe:sum+avg, Hecho:count
| Anna | 2026-07-08 | 12.50 | x |
| Bert | 2026-06-30 | -3 |  |
```

- **`table:`** (opcional) da un nombre a la tabla, por ejemplo `table: Ventas`; con él un [gráfico](charts.md) nombra la tabla, y los enlaces, las incrustaciones y las [propiedades de bloque](block-properties.md) llegan a ella.
- **`columns:`** (obligatoria) declara las columnas como `Nombre:tipo`, separadas por comas. Los nombres de columna pueden contener espacios.
- **`aggregate:`** (opcional) asigna funciones de agregado a las columnas; varias por columna se combinan con `+`.
- **`types:`** (opcional) conmuta la indicación de tipo bajo los encabezados: `shown` o `hidden`. Sin esa línea aparece.
- **Las filas de datos** usan notación de barras (`| … | … |`), una línea por registro. Un `|` dentro del texto se escribe `\|`.


### Un encabezado propio por columna

El identificador de columna sirve también de encabezado. Ha de seguir siendo corto y sin separadores, porque los agregados y las columnas calculadas lo usan como nombre. Para un encabezado legible, escríbelo entre comillas dobles tras el identificador:

```
columns: Importe:number(2), Total "Total (bruto, en €)":number(2) = Importe * 2
```

El texto de presentación puede llevar cualquier carácter, incluidos espacios, comas, dos puntos y signos igual; unas comillas dentro se escriben dos veces. La columna se sigue direccionando solo por su identificador, que permanece accesible como información sobre el encabezado.

### El nombre de la tabla

La línea `table:` va entre las directivas de cabecera antes de las filas de datos y como mucho una vez en el bloque; al editar en la cuadrícula se conserva como primera línea. Para el nombre rigen las reglas de las [anclas de bloque](linking.md): letras (también con tilde y la ß), cifras, guion y guion bajo, sin espacios ni puntos; mayúsculas y minúsculas cuentan. `[[Documento#^Ventas]]` salta a la tabla, `![[Documento#^Ventas]]` la incrusta. Si dos bloques del documento llevan el mismo nombre, cuenta la primera aparición; la tabla no lo señala como error, y el panel [Propiedades de bloque](block-properties.md) indica el nombre repetido. Si la tabla de datos está desactivada, la línea queda como texto en el bloque de código, y el nombre sigue siendo destino de salto.

## Tipos de columna y formatos

| Tipo | Forma de almacenamiento | Ejemplo |
|---|---|---|
| `text` | texto libre | `Anna` |
| `number` | decimal con punto | `12.5`, `-3` |
| `date` | `AAAA-MM-DD` | `2026-07-08` |
| `time` | `HH:MM` | `09:30` |
| `boolean` | `x` (verdadero) o vacío (falso) | `x` |

`number` admite un formato de visualización opcional: `Importe:number(2)` muestra dos decimales. Visualización y forma de almacenamiento permanecen deliberadamente legibles por igual (sin reformateo regional); las celdas vacías son válidas en todos los tipos. Un valor que no coincide con el tipo de columna se marca como **celda de error**: el texto se conserva, una descripción emergente explica el formato esperado y el valor no entra en los agregados.

## Enlaces y etiquetas en celdas de texto

En una columna de tipo `text`, los enlaces y las etiquetas funcionan como en el resto del documento:

````markdown
```perspective-datatable
columns: Partida:text, Importe:number(2)
| Alquiler de [[Piso]] #fijo | 850 |
| Billete de tren, ver [[Viaje 2026\|Plan de viaje]] | 120 |
| Tasa del curso, [Inscripción](https://example.org) | 60 |
```
````

- **Qué funciona**: `[[Destino]]`, `[[Destino#Ancla]]` y el enlace con alias, que en la celda se escribe `[[Destino\|Alias]]`, porque todo `|` en una celda se escribe `\|`; además el enlace Markdown `[Texto](Destino)`, también con dirección web, y `#etiqueta`. Una incrustación `![[Destino]]` aparece como enlace, no como contenido incrustado.
- **Visualización y clic**: en la vista de lectura, la vista dividida y el modo en vivo aparecen como enlace o como etiqueta. Un clic en un enlace abre su destino; un clic en una etiqueta filtra la barra lateral de etiquetas como en el texto.
- **Red de enlaces**: el destino muestra el documento entre sus **Retroenlaces**, y los **Enlaces salientes** y la [Vista de grafo](graph.md) muestran la conexión. Si el destino se renombra o se mueve, el enlace de la celda lo sigue; el alias y la tabla quedan intactos.
- **Las etiquetas cuentan**: una etiqueta de una celda cuenta en la barra lateral de etiquetas, en el orden de las sugerencias y en las consultas, y el [cambio de nombre de una etiqueta](linking.md) abarca también las celdas.
- **Qué sigue siendo texto**: negrita, cursiva, fórmulas y demás marcado aparecen tal como están escritos, porque una celda de texto contiene valores y no prosa. Entre comillas invertidas, también `[[…]]` queda literal y no es un enlace. Las columnas de número, fecha, hora y booleano, las columnas calculadas y las líneas de cabecera del bloque no forman enlaces; ordenar, filtrar y los agregados trabajan sobre el texto escrito.
- **Desactivada**: si la tabla de datos está desactivada, el bloque aparece como bloque de código sin enlaces clicables; los retroenlaces y la actualización al renombrar se mantienen de todos modos. Si los enlaces wiki o las etiquetas están desactivados, el texto de la celda sigue siendo texto sin formato.

## Agregados

Funciones disponibles según el tipo de columna:

| Función | Significado | Permitida en |
|---|---|---|
| `sum` | suma | `number` |
| `avg` | promedio (redondeado al formato de la columna) | `number` |
| `min` / `max` | valor mínimo/máximo | `number`, `date`, `time` |
| `count` | número de celdas no vacías (una celda de texto vacía no cuenta; en `boolean`: número de verdaderas) | todos los tipos |

Las celdas vacías o con error quedan excluidas. La fila de agregados aparece bajo los datos y recalcula con cada cambio; con vista filtrada calcula sobre las filas visibles.

## Columnas calculadas

Una columna con `= expresión` tras el tipo calcula su valor por fila a partir de otras columnas:

```perspective-datatable
columns: Articulo:text, Precio:number(2), Cant:number, Total:number(2) = Precio * Cant
aggregate: Total:sum
| Boli | 1.20 | 10 |
| Bloc | 3.50 | 4 |
```

- El lenguaje de expresiones es el mismo que en la [Consulta Perspective](frontmatter-query.md): aritmética, comparaciones, `choice(…)`, `default(…)`, funciones de texto y más. Incluye `count(x)`; en una fórmula cuenta los valores del campo nombrado en la fila en cuestión y no es la función de agregado `count` de la fila de agregados, que cuenta sobre todas las filas; una celda de texto vacía no cuenta en ninguna de las dos.
- Las funciones disponibles incluyen también las funciones matemáticas básicas como `round`, `pow` y `sqrt`, las constantes como `pi()` y las fórmulas de la [biblioteca de fórmulas](formula-library.md), por ejemplo `IMC:number(1) = health.bmi(Masa, Estatura)`. Con la extensión «Biblioteca de fórmulas» desactivada, cada celda de una columna con tal fórmula muestra un guion «—» con el aviso «Biblioteca de fórmulas desactivada» al pasar el ratón; un dato fuera del rango de validez de una fórmula muestra el guion con el mensaje de la fórmula en su celda. Ninguno de los dos es un error de estructura: las demás columnas siguen calculando y la tabla sigue siendo editable.
- Los nombres de columna en la expresión se refieren a los valores de la fila correspondiente; también pueden usarse otras columnas calculadas en cualquier orden de declaración (la evaluación resuelve las dependencias). Las referencias circulares se notifican como errores de estructura.
- El resultado debe coincidir con el tipo de columna declarado; de lo contrario, la celda muestra un error.
- Los valores calculados **nunca se guardan en el código fuente**: siempre se calculan de nuevo y por eso no tienen celda de datos en las filas de barras. Los agregados sobre columnas calculadas calculan sobre los valores calculados.

## Editar en la cuadrícula

En la **vista dividida** y en el **modo en vivo** la cuadrícula es directamente editable mientras **Ver › Editar** esté activado; si está desactivado, allí la cuadrícula solo se puede ver, ordenar y filtrar, como en la vista de lectura. La vista de lectura y las páginas del manual la muestran en modo de solo lectura. Cada confirmación escribe de vuelta en el bloque de código del código fuente: el documento queda sin guardar como de costumbre y deshacer/rehacer funcionan con normalidad.

- **Editar una celda**: un clic en la celda (o `Intro`/`F2` con la celda enfocada) abre un campo de entrada adecuado al tipo. `Intro` o perder el foco confirma, `Esc` descarta, `Tab`/`Mayús+Tab` confirma y salta a la celda siguiente o anterior.
- **Enlaces en la celda**: un clic en un enlace o una etiqueta de una celda de texto lo sigue y no abre la celda. Un clic en la parte libre de la celda, `Intro` o `F2` la abren con el texto escrito. Si el propio enlace tiene el foco del teclado, `Intro` lo sigue y `F2` abre la celda.
- **Sugerencias**: en una celda de texto aparece tras `[[` y `#` la misma [lista de sugerencias](linking.md) que en el texto, también en una celda vacía; `Ctrl+Espacio` la abre de forma explícita. Mientras está abierta, las flechas eligen, `Intro` acepta la sugerencia en el campo y `Esc` cierra solo la lista; un segundo `Intro` confirma la celda. `Tab` no acepta ninguna sugerencia: cierra la lista, confirma la celda y salta a la siguiente. En las celdas de número, fecha y hora no aparece ninguna lista, y en la celda no sugiere marcadores de tarea.
- **Restricción de tipo**: un valor que no coincide con el tipo de columna se rechaza (aviso en la barra de estado); la celda permanece abierta para corregir.
- **Boolean**: un clic en la celda (o la barra espaciadora) conmuta el valor directamente.
- **Filas**: el botón bajo la tabla añade una fila al final de los datos; el símbolo × al inicio de la fila la elimina.
- Las celdas de columnas calculadas no son editables; las entradas en sus columnas de origen las actualizan de inmediato.
- Una tabla con errores de estructura (véase más abajo) no es editable en la cuadrícula hasta corregir el error en el código fuente. Lo mismo vale para una tabla con un comentario privado fuera de una celda, por ejemplo en una línea propia dentro del bloque o al final de la línea `columns:` ([Construcciones en línea](inline.md), sección «Comentarios»); se muestra con normalidad, pero solo es editable en el código fuente. La barra de estado indica el motivo: con un error de estructura, tras un clic en una celda; con un comentario privado, tras un clic en una celda, `Intro` o `F2` sobre una celda, o un clic en los botones de las filas.
- Una tabla dentro de una cita, de un callout (`> [!note]`), de un elemento de lista o de una lista de definición no es editable en la cuadrícula: un cambio se rechaza con el mensaje «No se encontró la tabla de datos de forma inequívoca en el código fuente, cambio descartado». Una tabla así se modifica en el código fuente. En un bloque contenedor (`::: note`, también como caja neutra) y en un bloque multicolumna sigue siendo editable.

## Ordenar y filtrar (vista)

Ordenar y filtrar actúan **solo sobre la vista**: el código fuente permanece sin cambios, nada se guarda ni se exporta; al reabrir el archivo la vista es neutra.

- **Ordenar**: un clic en la cabecera de columna ordena según el tipo de forma ascendente, un segundo clic descendente y un tercero quita la ordenación. Los valores ausentes se colocan al final.
- **Filtrar**: el conmutador en el borde derecho de la tabla muestra la fila de filtros: las columnas de texto filtran por búsqueda de contenido, las booleanas mediante un conmutador de tres estados (todos/sí/no). Una nota muestra «n de m filas»; la fila de agregados calcula sobre las filas visibles.
- La edición sigue siendo posible en vista ordenada o filtrada y siempre alcanza la fila correcta del código fuente.

## Errores

- **Los errores de estructura** (tipo desconocido, nombres de columna duplicados, número de celdas divergente, expresiones no válidas, un nombre vacío o no válido en la línea `table:`, una segunda línea `table:` en el bloque) aparecen como lista sobre la cuadrícula con el número de línea dentro del bloque.
- **Los errores de celda** (valor no conforme al tipo) marcan solo la celda afectada; el texto se conserva.

## Exportación

La exportación portable y la exportación a PDF generan la tabla como tabla estática en el orden del documento: con todas las filas, los valores calculados de las columnas calculadas y la fila de agregados, sin interactividad. Los enlaces y las etiquetas de las celdas de texto aparecen allí como los enlaces y las etiquetas del resto del documento. Si la tabla lleva un nombre, en la exportación portable la sigue una línea `^Nombre`, para que los enlaces del documento exportado conserven su destino.

El comando **«Exportar tabla de datos como CSV…»** de la paleta de comandos exporta la tabla de datos en la que está el cursor como archivo CSV: una línea de encabezado con los identificadores de columna y después una línea por fila de la tabla con los valores tal como están en el bloque. Faltan las columnas calculadas y la fila de agregados; la confirmación en la barra de estado nombra las columnas calculadas omitidas. Un diálogo pregunta por el separador y por la casilla «Protección contra fórmulas», que pone un apóstrofo delante de cada nombre de columna de la línea de encabezado, de cada celda de una columna de texto y de cada valor no válido de otra columna si empieza por `=`, `+`, `-` o `@`, un tabulador o un retorno de carro; los números válidos como `-5`, las fechas, las horas y los valores lógicos no cambian; como nombre de archivo, la ventana de guardado propone el nombre de la tabla de la línea `table:` y, si no lo hay, el nombre del documento. Se exporta el estado del editor, aunque no esté guardado. Si el archivo CSV superara los 5 MB, el comando indica que la tabla de datos es demasiado grande para un archivo CSV y no escribe nada. Si el cursor no está en una tabla de datos, el comando lo indica y no escribe nada. El comando pertenece a la tabla de datos y funciona también con la [base de datos](database.md) desactivada. Cómo llega el archivo a una tabla de base de datos lo describe allí la sección «De la tabla de datos a la tabla de base de datos».

## Límites

Con más de 1000 filas de datos, la cuadrícula muestra solo la cabecera y los agregados con una nota; los agregados siguen calculando sobre todas las filas. Los conjuntos de datos muy grandes pertenecen a una herramienta de datos dedicada.
