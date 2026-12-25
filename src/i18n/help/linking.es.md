# Enlaces

Los enlaces wiki, las anclas, las incrustaciones y las etiquetas conectan los archivos Markdown en una red. Los ejemplos de esta página muestran la sintaxis; sus destinos no existen en el manual, en tus propios archivos los enlaces abren el archivo de destino como pestaña.

**El aspecto de un enlace depende de la vista.** En el modo en vivo está subrayado de forma permanente, para que al escribir se vea sin pasar el ratón que detrás de un texto hay un enlace; la vista renderizada lo subraya solo al pasar el ratón. Los detalles están en la página [Vistas y presentación](views-display.md).

## Enlaces wiki

`[[Destino]]` enlaza un archivo por su nombre, sin ruta y sin extensión; en un área abierta la búsqueda cubre toda el área; sin área, la carpeta del archivo y hasta dos niveles de subcarpetas. La extensión `.md` puede omitirse o escribirse.

```markdown
[[Plan de proyecto]] abre plan de proyecto.md del ámbito de búsqueda.
[[Plan de proyecto|el plan]] muestra texto propio.
```

Si el nombre no acierta directamente con un archivo, se aplican dos alternativas: el acierto del índice sobre el ámbito de búsqueda y la [resolución de alias](frontmatter.md) mediante el campo de frontmatter `aliases:`; con varios candidatos pregunta un diálogo de selección. Un enlace a una imagen, un PDF u otro adjunto lo abre como adjunto, también escrito sin extensión como `[[imagen]]`; si el destino no existe, lo dice la barra de estado. El clic en la vista de lectura y en la vista en vivo y el panel de enlaces salientes juzgan igual. En celdas de tablas pipe, escapar la barra del texto mostrado como `\|`.

**Los enlaces del frontmatter también cuentan.** Un enlace wiki que figura como valor de una propiedad en el [frontmatter](frontmatter.md), solo o como elemento de una lista, cuenta igual que un enlace en el texto: aparece en los retroenlaces del destino, en la [vista de grafo](graph.md) y en los campos de enlace `file.inlinks` y `file.outlinks` de la [consulta Perspective](frontmatter-query.md), y al renombrar el archivo de destino, la actualización de enlaces lo ajusta. El valor va entre comillas porque, sin ellas, los dobles corchetes se leerían como una lista anidada:

```markdown
---
proyecto: "[[Proyecto A]]"
participantes:
  - "[[Anna]]"
  - "[[Ben Krause|Ben]]"
---
```

Solo se evalúan las propiedades del nivel superior y las listas que dependen directamente de ellas; los enlaces wiki dentro de propiedades anidadas no se tienen en cuenta.

## Anclas de encabezado y de bloque

Los enlaces pueden apuntar a un encabezado o a un bloque dentro del archivo de destino:

```markdown
[[Plan de proyecto#Hitos]]        salta al encabezado
[[Plan de proyecto#^decision-1]]  salta al ancla de bloque
[[#Enlaces wiki]]                 ancla en el mismo documento
```

Las anclas de bloque se colocan con `^id` al final de la línea y anclan el bloque envolvente (párrafo, elemento de lista, fila de tabla, bloque de código):

```markdown
Esta decisión es vinculante. ^decision-1
```

Bajo un bloque de código o un gráfico, el identificador va en una línea propia justo debajo del bloque. También allí no se ve en la vista renderizada, y un vínculo como `[[Plan de proyecto#^tipo-interes]]` salta al bloque:

````markdown
```js
const tipoInteres = 0.04;
```
^tipo-interes
````

Una [tabla de datos](datatable.md) lleva su identificador en su bloque, como línea `table: Ventas` antes de las filas de datos; `[[Informe#^Ventas]]` salta a ella.

También bajo una tabla el identificador va en una línea propia, con una línea en blanco antes y después; entonces designa la tabla entera. Al final de una fila de tabla designa solo esa fila.

El ancla se presenta de forma distinta según la vista. La vista renderizada no la muestra en absoluto: allí el bloque es solo un destino de salto. El **modo en vivo** la sustituye por una marca discreta al final de la línea: al pasar el puntero se indica el identificador y, al hacer clic, el cursor se sitúa al final de la línea y se despliega el texto original para editarlo. Si el cursor ya está en esa línea, el ancla permanece visible como siempre. Que el modo en vivo muestre más que la vista renderizada es intencionado: un ancla es una dirección a la que apuntan otros documentos, y al reorganizar un documento conviene ver que existe. Si el mismo bloque tiene [propiedades](block-properties.md), su marca aparece al lado.

Los destinos de ancla rotos los marca el [linter Markdown](tools.md) en el editor.

En un archivo de tabla de la [base de datos](database.md), `#^` señala además el identificador de un registro concreto: `[[Personen#^r-00042]]`. Un enlace así vale si la tabla lleva ese registro; un ancla de bloque del mismo nombre conserva la preferencia.

## Atrás y adelante

Como en un navegador, «Atrás» lleva al lugar donde estaba antes, y «Adelante» vuelve a avanzar. Así regresa a su punto de partida después de seguir un enlace, sin tener que buscarlo.

**Uso:**

- `Alt+←` y `Alt+→`; los atajos se cambian en Archivo → Configuración… → Atajos de teclado.
- Los botones laterales del ratón.
- Ver → Atrás y Ver → Adelante.
- Los comandos «Atrás» y «Adelante» de la paleta de comandos.
- Los dos botones de flecha de la barra de estado. Aparecen atenuados mientras no sea posible ningún paso en su dirección y se pueden ocultar como cualquier botón predeterminado, véase [Colocación de comandos](command-placement.md).

En la vista de código y en el modo en vivo, `Alt+←` y `Alt+→` no mueven el cursor, sino que también retroceden y avanzan. Solo en el índice de un libro, con una fila de capítulo enfocada, desanidan y anidan el capítulo, `Alt+←` desanida y `Alt+→` anida; `Alt+↑` y `Alt+↓` lo mueven dentro de su nivel, véase [Libros](books.md).

**Qué cuenta como visita.** Cada cambio del documento mostrado, ya sea mediante una pestaña, `Ctrl+Tab`, un enlace o la apertura de un documento. Además, los saltos dentro de un documento: un enlace a un encabezado o a un bloque, un clic en el panel «Índice» o en un bloque de índice, una entrada del panel «Retroenlaces» y un salto desde la lista de resultados de la búsqueda. Buscar el siguiente resultado en la barra de búsqueda y desplazarse no cuentan. Si dos lugares del mismo documento distan menos de diez líneas, cuentan como uno solo.

**Historial.** Si retrocede y desde allí salta a un lugar nuevo, desaparece la parte a la que habría llevado «Adelante». Cada ventana tiene su propio historial con 100 entradas como máximo; empieza vacío con la ventana y termina con ella. Si hay dos columnas abiertas, el paso también vuelve a la columna en la que estaba.

**Documentos cerrados y eliminados.** «Atrás» vuelve a abrir un documento cerrado entretanto, en el lugar donde lo dejó. Un documento que ya no existe se omite, salvo que siga abierto en una pestaña, y la barra de estado indica cuántos lugares se han omitido. Si ya no es posible ningún paso, muestra «No hay ningún lugar anterior» o «No hay ningún lugar posterior».

Dónde se sitúa un documento al abrirlo sin un destino concreto se describe en la sección «Posición de lectura» de la página [Aplicaciones, ventanas y áreas](apps-windows.md).

## Enlaces Markdown a archivos

También los enlaces Markdown clásicos abren destinos `.md` como pestaña; las anclas funcionan igual. Los enlaces de ancla internos saltan dentro de la página — en vivo aquí: [al capítulo Etiquetas](#etiquetas).

```markdown
[Plan](subcarpeta/plan-de-proyecto.md#hitos)
```

## Nombres de archivo con espacios

Si un nombre de archivo contiene espacios, la notación depende del tipo de enlace. Los enlaces wiki llevan el espacio directamente:

```markdown
[[Mi nota]]
```

Los enlaces Markdown y de imagen colocan el destino entre corchetes angulares o codifican el espacio como `%20`:

```markdown
[Texto](<Mi nota.md>)
![Alt](<Imagen 01.png>)
[Texto](Mi%20nota.md)
```

Un espacio sin corchetes angulares termina el destino, de modo que el enlace no se reconoce (CommonMark). Al renombrar un archivo, la actualización de enlaces escribe los destinos con espacios en la forma `<…>`; los destinos ya codificados con `%` conservan su forma.

## Incrustaciones wiki

`![[Destino]]` incrusta contenido en lugar de enlazar:

```markdown
![[imagen.png]]            imagen, opcionalmente con ancho: ![[imagen.png|300]]
![[notas.md]]              archivo Markdown como bloque renderizado
![[manual.pdf]]            PDF en el visor interactivo
![[notas.md#Capítulo]]     solo la sección bajo el encabezado
![[notas.md#^bloque]]      solo el bloque anclado
```

Con anclas de bloque se incrusta el bloque envolvente completo (elemento de lista con sublistas, bloque de código, fila de tabla, cita), con un identificador en una línea propia bajo una tabla y con el nombre de una tabla de datos la tabla entera. Un ancla dentro de un ejemplo de código no cuenta. El Markdown incrustado se renderiza con su propia fuente como base; los enlaces internos se resuelven contra el archivo incrustado.

**Dónde se busca el destino.** La aplicación busca en tres pasos, igual para cada tipo de archivo: primero la ruta relativa a su propio archivo, después la escritura de las subpáginas y por último el simple **nombre** en toda el área. Así `![[imagen.png]]` encuentra el archivo aunque esté en otra carpeta: no hace falta acertar la ruta. La búsqueda termina en la raíz del área: lo que quede fuera no se incrusta. Sin un área vinculada, el límite sigue siendo la carpeta del propio archivo. El mismo límite rige para el clic en un enlace: sin un área abierta, solo abre lo que está en la carpeta del propio archivo o por debajo. Un destino en una carpeta superior, en otra unidad o en otro equipo de la red no se abre; la barra de estado indica el motivo y la salida, abrir como área una carpeta que contenga ambos con «Abrir área…». Si en el tercer paso no coincide ningún nombre de archivo, la aplicación también encuentra el archivo por su alias del campo de frontmatter `aliases:`.

**Cuando el destino no aparece.** Si la aplicación no encuentra el destino, en el lugar de la incrustación aparece un aviso con el nombre del destino, igual en la vista de lectura, el modo en vivo y la vista dividida. Si el nombre coincide con varios archivos, aparece allí el aviso «No se puede incrustar» con los candidatos en lugar de uno cualquiera de ellos; una ruta en el enlace hace que el destino sea único.

Si un archivo Markdown lleva el mismo nombre que un adjunto, gana el archivo Markdown; escrito con su extensión (`![[imagen.png]]`) el caso es inequívoco. Las imágenes Markdown corrientes `![](ruta.png)` no se ven afectadas: su escritura significa una ruta, no un nombre.

La incrustación pertenece a la [extensión interna](extensions.md) «Incrustaciones wiki», que está activada a partir del modo de trabajo **Avanzado**. Si está desactivada, en su lugar aparece un enlace al archivo; las imágenes escritas como `![Texto](imagen.png)` aparecen en todos los modos.

## Vínculos entre áreas

Dos áreas pueden vincularse para que una referencia cruce el límite del área. Se configura en **Configuración → Área actual → Vínculos entre áreas** (con un libro abierto el bloque se llama **Libro actual**, con una estantería abierta **Estantería actual**): allí se indican la carpeta de la otra área y un **prefijo** con el que se designará esa área.

El prefijo vale **solo en esta área y solo en este sentido**. Cómo se refiere la otra área a esta se define allí y puede ser distinto. Se permiten letras, dígitos, guion y guion bajo; las mayúsculas y minúsculas no importan.

En el texto el prefijo precede al destino:

```markdown
[[@zt:Nota]]             archivo «Nota» en el área vinculada «zt»
[[@zt:Carpeta/Nota]]     destino por su ruta en el área vinculada
[[@zt:Nota#Capítulo]]    con ancla, como en cualquier vínculo wiki
[[@zt:Nota|Etiqueta]]    con un texto mostrado distinto
```

El destino se busca primero en la ruta indicada y, si allí no hay nada, por su nombre en toda el área vinculada, igual que un vínculo wiki dentro de la propia área. Al hacer clic, el destino se abre en la misma ventana.

**Incrustar** desde un área vinculada no es posible: `![[@zt:Nota]]` muestra en su lugar un aviso que lo dice exactamente, estén activados o no los vínculos entre áreas. El vínculo `[[@zt:Nota]]` al mismo destino lo abre como se describe.

**Las plantillas del área vinculada** pueden ofrecerse junto a las propias; hay un interruptor por vínculo. La selección de plantillas muestra entonces ambos conjuntos, y cada entrada ajena indica su procedencia. Sin ese interruptor, un vínculo no cambia el conjunto de plantillas. Si la extensión «Plantillas» está desactivada, el interruptor no aparece; la elección guardada se conserva y vuelve a aplicarse en cuanto se activa la extensión.

**Los workflows del área vinculada** pueden ofrecerse del mismo modo, con un interruptor «Workflows» propio por vínculo. Aparecen en el menú, en la paleta de comandos y en la página de ejecuciones de workflows con el prefijo del vínculo, solo se inician a mano y actúan en el área propia; en el área vinculada no se escribe nada. Si la extensión «Workflows» está desactivada, tampoco aparece este interruptor, y su elección guardada se conserva. Detalles en la página [Workflows](workflows.md).

### Cuando un área vinculada no se encuentra

Al abrirse, un área comprueba sus vínculos, y un hallazgo nunca impide la apertura:

- **La carpeta se ha movido**: su ubicación superior es accesible, la carpeta no. Un aviso pide la nueva ruta. Mientras falte, las referencias con ese prefijo se consideran no válidas y se marcan en el editor.
- **La ubicación de almacenamiento no está disponible**, por ejemplo porque una unidad está desconectada. Entonces solo aparece un aviso: el vínculo se mantiene y **nada** se marca como no válido. Una unidad desconectada nunca destruye un vínculo.

La nueva ruta se introduce en el mismo lugar donde está definido el vínculo.

### Qué no cruza el límite

Un vínculo entre áreas lleva **hacia allá**, no de vuelta. Deliberadamente no cruzan el límite:

- los **retroenlaces**: solo muestran referencias dentro de la propia área,
- el indicador **«archivos sin referencias entrantes»** de las estadísticas del área,
- la **vista de grafo**,
- la **búsqueda en toda el área**,
- y la **actualización de vínculos al renombrar**: al renombrar un archivo, las referencias desde un área vinculada quedan sin cambios. El editor las marca después como no válidas; esa es la red que las hace visibles.

Los vínculos entre áreas son una [extensión](extensions.md) y pueden desactivarse. Una referencia con prefijo queda entonces sin resolver, la comprobación al abrir no se realiza y ya no se lee nada de un área vinculada, ni siquiera tras un reinicio. Los documentos de un área vinculada que estén abiertos al desactivarlos se cierran; si alguno tiene cambios sin guardar, antes aparece la pregunta habitual. Los vínculos introducidos se conservan: lo que se desactiva es el efecto, no la entrada.

## Etiquetas

`#etiqueta` en el texto y el campo `tags:` del [frontmatter](frontmatter.md) se reconocen como etiquetas; las barras crean jerarquías como `#proyecto/markdown`. Las etiquetas son clicables en la vista Lectura y el modo En vivo y filtran la barra lateral de etiquetas. Los códigos de color hexadecimales, los números puros, los enlaces de ancla y las almohadillas dentro de una dirección web quedan excluidos del reconocimiento: en `https://example.org/#capitulo`, `#capitulo` forma parte de la dirección y no es una etiqueta.

```markdown
Estado: #proyecto/markdown #review
```

### Renombrar una etiqueta

Un clic derecho en una entrada de la barra lateral de etiquetas renombra la etiqueta en todas sus apariciones del área: tanto en el texto como en el campo `tags:`, en todos los archivos, incluidos los que no están abiertos.

**Las subetiquetas se mueven con ella.** Si `#proyecto` pasa a ser `#trabajo`, entonces `#proyecto/markdown` pasa a ser `#trabajo/markdown`. Es intencionado y no un efecto secundario: las consultas tratan una etiqueta como prefijo de sus hijas, y renombrarla sin ellas rompería precisamente esas consultas. Una etiqueta que solo empieza por la misma palabra queda intacta: `#proyectil` no es hija de `#proyecto`, le falta la barra.

**La vista previa precede a toda escritura.** Enumera cada coincidencia con su línea, señala las subetiquetas que se mueven con ella y permite descartar coincidencias sueltas. Solo la confirmación en la barra sobre la lista escribe algo; cancelar lo deja todo como estaba.

La escritura se mantiene dentro del límite del área, y el estado anterior de cada archivo modificado queda en el [historial de versiones](history.md), esté o no activado el historial. Un archivo con cambios sin guardar recibe el cambio en su pestaña en lugar de en el disco; un informe final nombra cada archivo y, donde algo no funcionó, el motivo.

## Autocompletado

Al escribir en modo edición se abre un menú de sugerencias:

- `[[` sugiere nombres de archivo y alias,
- `[[Archivo#` anclas de encabezado, `[[Archivo#^` IDs de bloque,
- `#` en el texto etiquetas conocidas.

Las flechas navegan, Intro selecciona, Esc cierra.

Mientras no se escriba nada tras `[[`, los archivos del área modificados más recientemente aparecen arriba, el más reciente primero. En cuanto se filtra, vuelve a mandar la calidad de coincidencia; la fecha de modificación solo decide entonces entre sugerencias del mismo rango.

Tras `#`, las etiquetas más usadas en el área aparecen arriba, la más frecuente primero; también aquí manda la calidad de coincidencia en cuanto se escribe algo, y entonces la frecuencia decide entre iguales. El número tras cada sugerencia la indica.

Al aceptar una sugerencia de archivo o de alias se escriben también los corchetes de cierre y el cursor queda detrás. Si ya están, no aparece un segundo par.

En una celda de tabla del modo en vivo aparece la misma lista junto a la celda, con las mismas entradas y el mismo manejo; detalles en [Vistas y presentación](views-display.md). Del mismo modo aparece en una celda de texto de la [Perspective Datatable](datatable.md), allí en el modo en vivo y en la vista dividida. Allí no sugiere marcadores de tarea, porque una fila de tabla no es una línea de tarea; lo mismo vale en la vista de código.

## Barras laterales de la red

Tres secciones de la barra lateral muestran la red del archivo activo: **Retroenlaces** (enlaces entrantes, incluido «vía alias»), **Enlaces salientes** (todas las referencias salientes en orden de documento) y **Etiquetas** (todas las etiquetas del ámbito de búsqueda con su frecuencia). Los accesos figuran en la [tabla de funciones](functions.md). Los retroenlaces y las etiquetas nombran sus archivos sin la extensión Markdown e indican la ruta completa en la información sobre herramientas; los enlaces salientes muestran la referencia tal como está escrita en el documento.

## Insertar una dirección en una selección

Cuando hay texto seleccionado y el portapapeles contiene una sola dirección, al pegar se crea un enlace a partir de ambos en lugar de reemplazar la selección. La selección `Página del proyecto` junto con la dirección `https://example.org` da como resultado:

```markdown
[Página del proyecto](https://example.org)
```

Si la dirección contiene espacios o paréntesis, el destino se escribe entre corchetes angulares; una dirección `www.` recibe el prefijo `https://`:

```markdown
[Entrada](<https://example.org/Titulo_(Extra)>)
```

Sin selección, con un contenido del portapapeles que no se reconoce como una sola dirección y dentro de áreas de código fuente se aplica el pegado normal. Un solo paso de deshacer revierte la conversión por completo. El acceso y el interruptor figuran en la [tabla de funciones](functions.md).
