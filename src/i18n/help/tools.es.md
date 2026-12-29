# Herramientas

Doce ayudantes para el trabajo diario con el texto: linter, corrección ortográfica, búsqueda, buscar y reemplazar, editor de tablas, impresión, exportación a PDF, exportación a HTML, paleta de comandos, entrada de fecha y hora, reloj con alarmas, temporizador, cronómetro y calendario mensual, línea de título. Los accesos y atajos predeterminados figuran en la [tabla de funciones](functions.md).

## Linter Markdown

El linter marca discretamente diez defectos típicos en el editor (vistas Código, Dividida y En vivo); pasar el ratón sobre una marca muestra la explicación. Los ejemplos están en bloques de código para que esta página quede libre de marcas.

| Regla | Infracción | Corrección |
|---|---|---|
| URL desnuda | `Ver https://example.org al respecto.` | `Ver [el ejemplo](https://example.org) al respecto.` |
| Texto de enlace vacío | `[](https://example.org)` | `[Ejemplo](https://example.org)` |
| Texto alternativo ausente | `![](imagen.png)` | `![Boceto de arquitectura](imagen.png)` |
| Enlace o incrustación sin destino | `[[Nombre-erróneo]]`, `![[falta.png]]`, `[Texto](falta.md)` | `[[Plan de proyecto]]` (archivo existente) |
| Ancla rota | `[[Plan de proyecto#Falta]]`, `[Texto](<Plan de proyecto.md#falta>)` | `[[Plan de proyecto#Hitos]]` (ancla existente) |
| El nombre coincide con varios archivos | `[[Acta]]` (`Proyecto-A/Acta.md` y `Proyecto-B/Acta.md` en el área) | `[[Proyecto-A/Acta]]` (ruta en el enlace) |
| Nombre de registro ambiguo | `[[Personen#^Anna Muster]]` (dos registros con esta forma de visualización) | `[[Personen#^r-00042]]` (identificador del registro buscado) |
| Un ancla de bloque oculta un registro | `[[Personen#^Bert]]` (ancla de bloque `^Bert` en el archivo de tabla) | `[[Personen#^r-00002]]` (identificador del registro) |
| Tipo de callout desconocido | `> [!importante] Título` | `> [!warning] Título` (tipo de la lista blanca) |
| Marcador de comentario sin pareja | `Texto %% sin cierre` | `Texto %%privado%% sigue` o `\%%` para un `%%` literal |

## Corrección ortográfica

La corrección ortográfica marca las palabras mal escritas en el editor (vista de código fuente y vista en vivo). Está desactivada de fábrica y se activa en Configuración → Corrección ortográfica.

La comprobación usa el corrector del sistema operativo. La aplicación no incluye ningún diccionario propio ni descarga ninguno; sin conexión de red la comprobación funciona igual.

### Qué idioma se comprueba

Rige el idioma del sistema operativo, con independencia del idioma de la interfaz. Poner la interfaz en italiano mientras el sistema operativo está en portugués da una comprobación portuguesa. Por eso un texto en un idioma distinto al del sistema operativo queda marcado por completo; no es un fallo, sino la consecuencia de esta decisión. El idioma de comprobación se cambia en la configuración de idioma del sistema operativo.

Deliberadamente no hay selección de idioma dentro de la aplicación. Supondría descargar diccionarios de la red, y eso es justamente lo que debe evitarse.

### Corregir

Un clic derecho sobre una palabra marcada abre el menú contextual del editor con hasta cinco sugerencias en la parte superior. Un clic en una sugerencia sustituye la palabra. Debajo está «Añadir al diccionario»: la palabra pasa a considerarse correcta de forma permanente, también tras un reinicio. Si bajo el puntero no hay ninguna palabra marcada, esta parte del menú no aparece.

Las palabras añadidas así figuran en Configuración → Corrección ortográfica y pueden quitarse allí una a una.

En la [versión portátil](portable-version.md) no se ofrecen ni añadir ni quitar, porque ambas cosas escribirían en el diccionario del sistema operativo y, por tanto, fuera de su carpeta de datos; las sugerencias y la sustitución se mantienen.

### Límite

La sintaxis Markdown, las rutas y el código se comprueban también, porque el corrector ve el texto palabra por palabra y desconoce el marcado. Esa es la razón por la que la comprobación está desactivada de fábrica.

### Extensión

La corrección ortográfica es una extensión conmutable (Configuración → Extensiones). En estado desactivado desaparecen las marcas, las sugerencias y el área de configuración; el estado del interruptor se conserva.

## Búsqueda de texto completo

La búsqueda (predeterminado `Ctrl+F`) encuentra en vivo al teclear; el ámbito de búsqueda sigue la vista (texto fuente o vista previa). Dos conmutadores la amplían: `.*` para expresiones regulares, `Aa` para mayúsculas/minúsculas. `F3` y `Mayús+F3` saltan entre resultados, en la barra de búsqueda también `Intro` / `Mayús+Intro`. El resultado al que se salta queda después aproximadamente en el centro de la zona visible, en la medida en que el contenido puede desplazarse hasta allí; esto vale en todas las vistas y también cuando antes hay que abrir un archivo, una página del manual o una sección de ajustes. Si el resultado está en un callout plegado, en la vista «Renderizado» o en una página del manual, el callout se despliega al llegar a él y sigue abierto.

El signo de interrogación de la barra abre una referencia rápida de regex; los patrones más importantes:

| Patrón | Significado |
|---|---|
| `.` | cualquier carácter |
| `*` / `+` / `?` | 0+, 1+ o 0–1 repeticiones |
| `^` / `$` | inicio / fin de línea |
| `\d` / `\w` / `\s` | dígito / carácter de palabra / espacio |
| `[abc]` / `[^abc]` | uno / ninguno de los caracteres |
| `a\|b` | a o b |

## Buscar y reemplazar

En modo edición (predeterminado `Ctrl+H`) se añade una fila de reemplazo. Con el conmutador regex activo funcionan las referencias hacia atrás en el texto de reemplazo: `$1`, `$2` para grupos capturados. «Reemplazar todo» es una sola transacción, un único `Ctrl+Z` lo deshace todo junto. En un área abierta la misma fila actúa sobre toda el área y no solo sobre el archivo abierto; véase «Dentro de un área».

```text
Buscar:     (\d{2})\.(\d{2})\.(\d{4})
Reemplazar: $3-$2-$1
Efecto:     12.06.2026 → 2026-06-12
```

## Dónde busca la búsqueda

El ámbito sigue a la pestaña en la que se abre la búsqueda; los ámbitos se excluyen entre sí. Si no hay ninguna pestaña abierta, decide el área vinculada:

| Pestaña activa | La búsqueda abarca |
|---|---|
| Archivo suelto | ese archivo, en código o en vista previa |
| Archivo de un área abierta | **todos** los archivos Markdown del área |
| Página del manual | **todas** las páginas del manual, también las no abiertas |
| Ajustes | **todas** las secciones de ajustes, también las nunca visitadas |
| Ninguna pestaña abierta, área vinculada | en **todos** los archivos Markdown del área |

El ámbito vigente se muestra a la izquierda en la barra de búsqueda. En la vista de mapa mental la búsqueda recorre el propio mapa, también en un área abierta; véase [Vista de mapa mental](mindmap.md).

Más allá del archivo suelto, las coincidencias aparecen en el panel **Resultados de búsqueda**, agrupadas por archivo, página o sección y con un recuento por grupo. Un clic abre el destino y resalta el lugar, que queda entonces aproximadamente en el centro, como al saltar; `F3` cruza el límite del grupo. Si en la vista **Renderizado** el lugar no forma parte del texto visible, por ejemplo en el destino de un enlace o en el frontmatter plegado, el clic muestra el punto más cercano y no resalta nada. En la lista, las teclas de flecha mueven la selección e `Intro` salta a la coincidencia seleccionada. La selección se conserva cuando la lista se reconstruye con la búsqueda sin cambios; solo una búsqueda nueva vuelve a empezar por la primera coincidencia.

### Dentro de un área

El **archivo abierto va en primer lugar**, y con su estado sin guardar: lo que está en el editor se encuentra, incluso antes de guardarlo. Sus coincidencias siguen resaltadas en el texto como siempre, la lista se añade. Para los demás archivos vale el estado guardado en el disco.

La búsqueda abarca los archivos Markdown del área. Otros archivos y los archivos de acompañamiento de la aplicación quedan fuera. Un **archivo de tabla de la [base de datos](database.md)** entra en el texto completo sin el contenido de su bloque de registros; su texto explicativo sigue siendo consultable. Sus registros aparecen en cambio como resultados propios: detrás de los grupos de los documentos, un grupo por tabla con el añadido «Registros», cada fila con la forma de visualización del registro, el campo y su valor con la coincidencia resaltada, en una tabla abierta también a partir de su estado sin guardar. Un clic abre el registro en su formulario. Con la fila de reemplazo abierta se omiten estos grupos, porque el reemplazo no escribe en los registros. Los detalles están en la página «Base de datos», sección «Localizabilidad: búsqueda y enlaces»; quien abre el archivo de tabla y busca dentro de él encuentra sus registros sin cambio alguno. La búsqueda en el área no encuentra el texto de los **comentarios privados** entre dos marcadores `%%`, en ningún modo de trabajo, y la línea junto a un resultado no lo muestra. Solo el resaltado en el código fuente del archivo abierto lo sigue marcando, como la búsqueda en un único archivo. Lo mismo vale para los valores de campo de los registros de un archivo de tabla: un término que solo está en un comentario privado de un valor de campo no da ningún resultado de registro, y la línea del resultado no muestra texto de comentario. En el frontmatter de una ficha, en cambio, `%%` no es un comentario privado, sino texto del valor, y se encuentra.

Si **no hay ninguna pestaña abierta**, el área cuenta igualmente: buscar y sustituir alcanzan sus archivos sin que haya que abrir antes un documento. Dos cosas desaparecen entonces, porque sin archivo abierto no existen: la lista se ordena de forma puramente alfabética en lugar de anteponer un archivo, y no hay nada resaltado en ningún texto.

**Aquí reemplazar actúa sobre toda el área.** Al abrir la fila de reemplazo (`Ctrl+H`), la lista de resultados recibe una casilla delante de cada coincidencia y de cada archivo; al principio está todo seleccionado. La lista es así también la vista previa: lo que siga marcado se sustituye. «Reemplazar todo» ejecuta la pasada sobre las posiciones seleccionadas, también en archivos que no están abiertos. Después un informe nombra los archivos modificados, los omitidos con su motivo y los que han cambiado desde la búsqueda. Lo que la búsqueda no encuentra, la pasada tampoco lo reemplaza: el texto de los comentarios privados queda sin cambios. Quien renombra un término en toda el área conserva el antiguo en sus notas privadas.

**Cada archivo modificado deposita su estado anterior en el historial del documento, incluso con el historial desactivado.** No es una opción junto a la pasada, sino parte de la escritura: si el estado anterior no se puede asegurar, el archivo no se escribe. La vuelta atrás pasa por la vista de historial del archivo afectado; allí está la versión anterior a la pasada.

En modo regex las referencias `$1`, `$2` actúan igual que en un archivo suelto. Se escribe exclusivamente dentro del área. Un archivo abierto en una pestaña con cambios sin guardar se sustituye en esa pestaña y sigue sin guardarse: un `Ctrl+Z` deshace allí toda la pasada. Los documentos divididos quedan fuera y aparecen en el informe.

En un área muy grande, la línea de estado del panel avisa de que cada búsqueda vuelve a leer los archivos; la búsqueda responde entonces con más lentitud. Si la búsqueda tiene que leer primero el área, por ejemplo en la primera búsqueda, puede tardar un rato con muchos archivos o en una unidad de red. Mientras no haya llegado ningún resultado, la barra de búsqueda y la línea de estado del panel indican la lectura en lugar de «Sin resultados»; los resultados aparecen después por sí solos, sin volver a escribir.

### En el manual y en los ajustes

Cambiar de sección en los ajustes no guarda nada, un borrador empezado se conserva. Reemplazar está desactivado aquí porque ambos son de solo lectura. Con la fuente Markdown de una página del manual delante, es decir, la vista de código, la búsqueda vuelve a esa única página.

**Diferencia con la paleta de comandos:** la paleta encuentra **comandos** por su nombre y los ejecuta. Esta búsqueda encuentra **texto**. Quien sabe qué quiere hacer usa la paleta; quien quiere saber dónde está algo o cómo se llama usa la búsqueda.

**Diferencia con la consulta Perspective:** filtra archivos por sus propiedades y los lista dentro del documento. La búsqueda encuentra texto corrido, con independencia de cualquier propiedad.
## Editor de tablas

En tablas pipe, `Tab` salta a la celda siguiente y `Mayús+Tab` a la anterior. Al final de la última fila, `Tab` o `Intro` crean una nueva fila con el mismo número de columnas; dos `Intro` en una fila vacía salen de la tabla. También se reconocen tablas sin bordes (sin pipes exteriores). Las operaciones de estructura (mover, insertar y eliminar filas y columnas, alineación, transposición) las ofrece el submenú **Tabla** en el [Menú contextual del editor](context-menu.md).

## Tablas desde una hoja de cálculo

Un rango de celdas copiado en una hoja de cálculo se convierte en una tabla pipe con `Ctrl+V`, y también con **Pegar** en el [menú contextual del editor](context-menu.md). La primera fila del rango pasa a ser la fila de encabezado, y la barra de estado informa de la conversión.

La conversión se produce cuando el portapapeles contiene la forma de tabla de una hoja de cálculo y el rango tiene al menos dos filas y dos columnas con el mismo número de celdas en cada fila. Un salto de línea dentro de una celda se convierte en un espacio, una barra vertical se protege como `\|` para que no divida la celda, y una celda vacía sigue vacía. Si el cursor está en medio de una línea, la tabla se coloca en líneas propias, con una línea en blanco respecto al texto anterior y posterior; dentro de una cita o de un bloque de aviso, cada fila de la tabla lleva el prefijo de la línea en la que se pega. Dentro de áreas de código fuente, en el frontmatter, en una tabla existente y con varios cursores se pega el texto sin formato; una imagen de las celdas que aporte la hoja de cálculo no se guarda como [adjunto](attachments.md).

### Deshacer en dos pasos

El primer `Ctrl+Z` tras la conversión restaura el texto sin formato pegado, con tabuladores entre las celdas; el segundo lo retira también.

### Pegar como texto sin formato

`Ctrl+Mayús+V` y el comando **Pegar como texto sin formato** del menú contextual del editor y de la paleta de comandos insertan siempre el portapapeles sin cambios, sin tabla, enlace ni adjunto.

### Pegar como tabla

El comando **Pegar como tabla** del menú contextual del editor y de la paleta de comandos convierte también un texto que no procede de una hoja de cálculo: celdas separadas por tabuladores o punto y coma, un registro por línea. Como separador cuenta el más frecuente de los dos. También aquí se exigen al menos dos filas y dos columnas con el mismo número de celdas; además, ninguna línea puede empezar por el separador, para que el código fuente sangrado siga siendo texto. Si el portapapeles no lo cumple, la barra de estado lo indica y no se pega nada. Deshacer funciona en dos pasos, como arriba.

```text
Artículo;Cantidad;Precio
Café;2;8,00
Té;1;3,50
```

### Extensión

La conversión pertenece a la extensión conmutable «Herramientas de tabla» (Configuración → Extensiones). Si se desactiva, `Ctrl+V` pega un rango de celdas copiado como texto sin formato, y **Pegar como tabla** desaparece del menú contextual y de la paleta de comandos; **Pegar como texto sin formato** se mantiene.

## Impresión

«Archivo → Más funciones de archivo → Imprimir…» (predeterminado `Ctrl+P`) imprime el contenido de la pestaña activa directamente en una impresora, sin el rodeo de un archivo PDF que después habría que abrir en un segundo programa. Se abre el diálogo de impresión del sistema operativo: impresora, intervalo de páginas, número de copias, dúplex y todo lo demás se eligen allí, en la interfaz que conoce de cualquier otro programa. El tamaño de página, la orientación y los márgenes vienen rellenados desde la sección «Exportación» de la configuración.

La impresión sigue la vista activa, igual que la exportación a PDF de más abajo: la vista de código fuente imprime el Markdown en bruto con resaltado de sintaxis; Renderizada, Dividida y En vivo imprimen el documento formateado. La impresión siempre es clara, aunque la aplicación funcione con el tema oscuro; para ello los diagramas Mermaid y los [gráficos de tablas](charts.md) se redibujan en claro. La pestaña de configuración no se puede imprimir, las del manual sí. Si cancela el diálogo del sistema, no ocurre nada.

## Exportación a PDF

«Archivo → Más funciones de archivo → Exportar → Exportar como PDF…» (predeterminado `Ctrl+Mayús+P`) imprime el contenido de la pestaña activa en un archivo PDF. La exportación sigue la vista activa: la vista de código fuente imprime el Markdown en bruto con resaltado de sintaxis, incluidos los números de línea si están activados en la pestaña; los modos renderizado, dividido y en vivo imprimen el documento formateado (dividido y en vivo cambian internamente a la vista renderizada para imprimir y después restauran la vista). El PDF es siempre claro, incluso si la aplicación usa el tema oscuro; los diagramas Mermaid se redibujan en colores claros y siguen siendo gráficos vectoriales, y los gráficos de tablas también se dibujan en claro. Fórmulas, resaltado de código, avisos y tablas perspective aparecen como en la vista previa. Los comentarios privados no aparecen en el PDF, tampoco al exportar desde la vista de código fuente: su texto se omite, pero las líneas se mantienen, de modo que ningún número de línea se desplaza; la impresión se comporta igual. Esto vale también con la extensión «Comentarios» desactivada.

El tamaño de página, la orientación y los márgenes se configuran en la sección «Exportación» de la configuración (Archivo → Configuración…); el valor predeterminado es A4 vertical con márgenes normales. Al fluir el contenido entre páginas, los bloques de código, tablas, diagramas, fórmulas y avisos se mantienen juntos en lo posible; los encabezados no quedan solos al final de una página.

Las diapositivas de una presentación se exportan con una orden propia, una diapositiva por página; otras dos órdenes propias las exportan como archivo PowerPoint y como imágenes; véase [Presentación](presentation.md).

## Exportación a HTML

«Archivo → Más funciones de archivo → Exportar → Exportar como HTML…» guarda el contenido de la pestaña activa como un único archivo HTML que cualquier navegador abre, sin la aplicación, sin más archivos al lado y sin conexión de red. No hay un atajo predeterminado; puede asignar uno en la configuración, y la paleta de comandos también encuentra el comando. Para un documento guardado, el diálogo de guardado propone su nombre con la extensión `.html` en la misma carpeta. Si cancela el diálogo, no se crea ningún archivo. La pestaña de configuración no se puede exportar, las del manual sí.

La exportación sigue la vista activa, igual que la exportación a PDF: la vista de código fuente da el Markdown en bruto con resaltado de sintaxis; los modos renderizado, dividido y en vivo dan el documento formateado. El archivo es siempre claro, incluso si la aplicación usa el tema oscuro. Las imágenes, los diagramas Mermaid, los [gráficos de tablas](charts.md) y las fórmulas van incrustados en el archivo; fórmulas, resaltado de código, avisos y tablas perspective aparecen como en la vista previa.

El archivo muestra el estado visible en el momento de la exportación y no contiene código de programa. Los elementos de control, como los botones de copiar, los tiradores de ordenación, las barras de filtro y las filas de entrada, se omiten; las casillas de las tareas siguen visibles con su marca, pero no se pueden cambiar. Los destinos de salto dentro del documento, los enlaces web y las direcciones de correo electrónico siguen siendo clicables. Un enlace a otro documento, a un adjunto o a una etiqueta no tiene destino en el archivo único: se conserva como texto con subrayado punteado que indica su destino original al pasar el ratón por encima. Una imagen que no se puede incrustar —por ejemplo, porque su archivo está fuera del área— aparece en el archivo como su texto alternativo dentro de un marco discontinuo.

Tras la exportación, la barra de estado indica «Exportado como HTML». Si se ha omitido algo, el mensaje indica el número de enlaces sin destino, de imágenes no incrustadas y de diagramas no dibujados.

Las diapositivas de una presentación se exportan con una orden propia, como carpeta con una página por diapositiva; véase [Presentación](presentation.md).

## Paleta de comandos

«Ver → Paleta de comandos» (predeterminado `Ctrl+K`) abre una ventana emergente filtrable con todos los comandos de la aplicación. Al teclear se filtra la lista por subcadena sobre los nombres de comando; las teclas de flecha mueven la selección, `Intro` o un clic ejecuta el comando y cierra la ventana, `Esc` cancela. A la derecha de cada comando figura el atajo de teclado actualmente activo, incluidas tus propias reasignaciones de la sección de configuración «Atajos de teclado». Los comandos no disponibles en el contexto actual (por ejemplo, comandos de área sin un área abierta) aparecen atenuados y no se pueden ejecutar.

La paleta es el acceso fugaz por teclado al registro de comandos; para accesos propios permanentes — botones de la barra de estado, entradas de menú contextual y macros — véase la página [Colocación de comandos](command-placement.md).

## Abrir archivo por nombre

«Archivo → Abrir archivo por nombre…» (predeterminado `Ctrl+T`) abre la misma ventana que la paleta de comandos, pero con los archivos en lugar de los comandos. Al escribir se filtra la lista por subcadena sobre los nombres; las teclas de flecha mueven la selección, `Intro` o un clic abre el archivo en el panel activo y cierra la ventana, `Esc` cancela. A la derecha de cada nombre aparece su procedencia: en un archivo su carpeta, en un nombre secundario el archivo al que apunta.

La búsqueda abarca los nombres de archivo **y** los nombres secundarios del frontmatter, nunca el contenido: para eso está la búsqueda de texto completo. Sin entrada aparece arriba el archivo editado más recientemente; en cuanto se escribe algo, encabezan los nombres que empiezan por ello y la fecha de modificación ordena el resto. El espacio de búsqueda es el mismo que el de la compleción de enlaces internos: el área abierta y, si no la hay, la vecindad del archivo activo. Si dos carpetas contienen un archivo con el mismo nombre, una selección pregunta cuál se quiere.

## Entrada de fecha y hora

Una ventana emergente de calendario inserta una fecha y una hora en la posición del cursor, también en el campo de nota. Tres comandos la abren: predeterminado `Ctrl+Alt+T` para fecha y hora, predeterminado `Ctrl+Alt+D` para solo fecha, predeterminado `Ctrl+Alt+U` para solo hora. Los formatos insertados son `2026-07-10`, `14:30` o combinado `2026-07-10 14:30`.

### Manejar la ventana

A la izquierda hay un calendario mensual con una columna de semanas y el lunes como inicio de semana; las flechas pasan los meses, `Hoy` salta al día actual. A la derecha, la hora se presenta como cuatro dígitos ajustables por separado (decenas y unidades de las horas, decenas y unidades de los minutos) con dos puntos en medio; `Ahora` fija la hora actual. La fecha y la hora se activan por separado, permaneciendo activa al menos una parte.

El teclado maneja el calendario: las flechas mueven un día (izquierda, derecha) o una semana (arriba, abajo), `Re Pág` y `Av Pág` un mes, `Intro` confirma, `Esc` cancela. Un clic fuera de la ventana también cancela.

En la hora, un clic selecciona uno de los cuatro dígitos: los botones de flecha ▲/▼ y las teclas de flecha arriba/abajo ajustan el dígito activo con vuelta completa, izquierda/derecha cambian de dígito, y las teclas numéricas lo fijan directamente y avanzan al siguiente. Así no se pueden introducir horas no válidas.

### Disparador de escritura

Dos puntos y coma `;;` en el editor abren el selector combinado en ese punto. La confirmación reemplaza los dos caracteres por el valor elegido, `Esc` los deja en su sitio. En código, fórmulas y frontmatter la secuencia no dispara nada; en las celdas de una tabla Perspective sí funciona, porque allí la secuencia es contenido y no código.

### Valores clicables en el editor

En el editor, tanto en modo código como en vivo, la aplicación reconoce los valores en los tres formatos y los subraya con un discreto punteado. Un clic abre el selector precargado con el valor, los conmutadores según su forma; la confirmación lo reemplaza en el sitio. No son clicables los valores

- en código, fórmulas y frontmatter,
- en destinos de enlace wiki,
- detrás de los marcadores de fecha de las [listas de tareas](tasks.md), que allí aparecen como insignia.

En la línea en la que está el cursor rige una particularidad: allí el clic simple sigue colocando el cursor —también en medio del valor— y el selector se abre con **Ctrl-clic**. Mientras la tecla no esté pulsada, el valor permanece sin subrayado; al mantener Ctrl aparece y señala que el clic abrirá ahora el selector. En las vistas de solo lectura no hay valores clicables.

El reconocimiento capta a propósito también los valores escritos a mano: así toda fecha y hora en estos formatos se vuelve editable.

### Extensión

Esta función pertenece a la extensión conmutable «Entrada de fecha y hora» (Configuración → Extensiones). Si se desactiva, desaparecen los comandos, el disparador de escritura y la decoración al hacer clic; los valores siguen siendo texto normal. Los formatos coinciden con los marcadores de fecha de las listas de tareas, de modo que ambas funciones comparten la misma notación.

## Reloj, alarmas, temporizador, cronómetro y calendario

Un panel lateral muestra la hora como reloj analógico, como indicación digital y con una línea de fecha; tamaño, tipo de esfera, segundero, formato horario y de fecha así como la semana natural se eligen en los ajustes. Una barra en la parte superior del panel alterna entre cinco vistas: reloj, alarma, temporizador, cronómetro y calendario. La elección vale por columna de la barra lateral y sobrevive a un reinicio.

### Tamaño

Tres niveles dimensionan esfera y texto conjuntamente, de modo que el panel forme una sola imagen. El ajuste está en el bloque «Visualización» de los ajustes y vale también cuando la esfera está desactivada y solo funciona la indicación digital. Hora, línea de fecha y semana natural crecen juntas y mantienen sus proporciones.

El nivel pequeño está pensado para columnas estrechas, el grande para una columna ensanchada. Si una línea no cabe en la columna, no se parte en dos líneas sino que se recorta a izquierda y derecha; el centro sigue siendo legible. Para verla entera, ensanchar la columna o elegir un nivel más pequeño.

### Alarmas

El modo alarma admite tantas alarmas como se quiera. Al crear una se eligen la hora, un nombre y el patrón de repetición: una vez, a diario o en días concretos de la semana. La hora pasa por un control de dígitos, de modo que una entrada inválida no es posible. Cada alarma se activa por separado sin borrarla; una alarma única se desactiva tras sonar.

Una alarma vencida muestra un aviso que se puede confirmar o posponer una duración configurable (Configuración → Reloj). Si ninguna ventana de la aplicación está en primer plano se añade una notificación del sistema; al pulsarla la aplicación pasa al frente.

### Temporizador y cronómetro

El modo temporizador lista los temporizadores con tiempo restante y barra de progreso. Tres botones inician duraciones habituales de inmediato, las duraciones propias pasan por un control de horas, minutos y segundos. Iniciar, pausar y reiniciar actúan por temporizador. El tiempo restante se calcula a partir de marcas de tiempo en lugar de descontarse: un temporizador sigue por tanto correctamente aunque la ventana estuviera en segundo plano o la aplicación se cerrara entretanto. Un temporizador finalizado muestra un aviso y se puede confirmar o iniciar de nuevo.

El cronómetro cuenta hacia delante, con centésimas. Además de iniciar, pausar y reiniciar registra tiempos de vuelta; la vuelta más reciente está arriba.

### Avisos en todas las ventanas

Una alarma vencida y un temporizador finalizado muestran su aviso en cada ventana abierta de la aplicación, también en ventanas de otra área, en ventanas sin área y en ventanas de libro y de estantería. Ambos pertenecen a toda la aplicación y a ninguna área, por lo que sus avisos no indican origen. El aviso se atiende en cualquier ventana, y la acción surte efecto una sola vez: el aviso desaparece después de todas las ventanas, y una segunda acción casi simultánea en otra ventana queda sin efecto. Si vencen a la vez varias alarmas o temporizadores, cada ventana los reúne en un solo diálogo. Una ventana abierta más tarde muestra también un aviso aún no atendido.

La notificación del sistema solo aparece cuando ninguna ventana de la aplicación está en primer plano, y una sola vez por aviso, aunque haya varias ventanas abiertas. La muestra el sistema operativo; sin su servicio de notificaciones solo queda el aviso dentro de la aplicación.

### Calendario mensual

El modo calendario muestra un mes como una cuadrícula: los días de la semana en el encabezado, el lunes primero, el día actual resaltado y los días de los meses vecinos atenuados. La columna de semanas de la izquierda se puede desactivar y volver a activar en los ajustes, en «Calendario».

La navegación está sobre la tabla. Las flechas simples pasan un mes, las dobles un año; «Hoy» vuelve al mes actual. Un clic en el nombre del mes abre la entrada del año: cuatro posiciones de dígitos que se ajustan con las teclas de flecha, se cambian con izquierda y derecha y se fijan escribiendo un dígito. Un año no válido no se puede introducir, y la tecla Intro o la marca de verificación lo aplica.

Los días son solo visualización. El calendario sirve para consultar, por ejemplo para saber en qué día de la semana cae una fecha lejana; no lleva a los diarios ni a las citas. Para eso está el panel de calendario de los diarios.

### Límite

Las alarmas y los temporizadores solo suenan con la aplicación en marcha. Con la aplicación cerrada no hay aviso, y una hora de alarma transcurrida entretanto no se recupera en el siguiente inicio. Un temporizador en marcha, en cambio, sigue contando correctamente y suena en cuanto se agota el tiempo restante.

### Extensión

El reloj pertenece a la extensión conmutable «Reloj» (Configuración → Extensiones). Desactivada, desaparecen el panel, el botón de la barra de estado, la entrada de menú y el área de ajustes; tampoco se vigilan alarmas ni temporizadores.

## Línea de título

Encima del documento aparece el nombre de archivo sin extensión como una línea de título compacta, con aspecto de encabezado — sin número de línea, fija al desplazarse y en las cuatro vistas (en la vista dividida una sola vez, encima de la columna del texto fuente). Las subpáginas muestran su nombre lógico completo en notación con barras, con la parte superior atenuada; los documentos sin nombre muestran el marcador de posición «Sin título». Las páginas del manual y del sistema no tienen línea de título.

### Cambiar nombre directamente

Un clic en el título (o `Intro` o `F2` en la línea con el foco) lo hace editable; `Intro` o un clic fuera confirma, `Esc` descarta, un texto sin cambios termina en silencio. La confirmación renombra el archivo mediante el mecanismo de cambio de nombre normal: los enlaces al archivo se actualizan según la opción «Actualizar los enlaces en otros archivos», el archivo acompañante se traslada con él, una página con subpáginas se lleva todo su árbol de subpáginas. Los cambios sin guardar se guardan antes. En una **subpágina** solo es editable su propio segmento de nombre; la parte superior lo precede sin poder modificarse, y ahí se rechaza una barra. En una página sin página superior, en cambio, una barra la convierte en subpágina. El diálogo de cambio de nombre (Archivo → Más funciones de archivo → Cambiar nombre…) permanece como vía con vista previa e informe de resultados y es además el lugar donde puede cambiarse el nombre completo de una subpágina.

Una indicación directamente debajo del título muestra los nombres no válidos (vacíos, caracteres no permitidos) y las colisiones de nombres; el archivo permanece entonces sin cambios. En los documentos sin nombre, confirmar un nombre activa «Guardar como» con ese nombre precargado.

### Extensión

La línea de título pertenece a la extensión conmutable «Línea de título» (Configuración → Extensiones). Si se desactiva, la línea desaparece por completo; el nombre de archivo sigue visible mediante el título de la pestaña y el título de la ventana, y el cambio de nombre sigue accesible a través del diálogo.
