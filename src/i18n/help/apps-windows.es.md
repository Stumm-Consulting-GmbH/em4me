# Aplicaciones, ventanas y áreas

La app organiza el trabajo en tres niveles: **aplicaciones** (contextos de trabajo independientes), **ventanas** (tantas como se desee por aplicación) y **pestañas**. Esta página describe el inicio múltiple, la gestión de ventanas, la sistemática de títulos, las **áreas** (una carpeta como espacio de trabajo exclusivo de una aplicación) y los **espacios de trabajo** (aplicaciones con nombre, guardadas de forma permanente con todas sus ventanas).

## Aplicaciones

El programa se puede iniciar varias veces: cada inicio adicional del archivo del programa crea una nueva aplicación, un contexto de trabajo independiente con sus propias ventanas y su propia numeración. «Archivo → Nueva aplicación» hace lo mismo. Otra **ventana** de la misma aplicación, en cambio, surge de «Archivo → Nueva ventana»; la sección «Ventanas» distingue ambas cosas.

Todas las aplicaciones se ejecutan en un mismo proceso y comparten la configuración. La restauración de sesión (Ayuda → Restaurar sesión) reabre en el siguiente inicio todas las aplicaciones con sus ventanas y pestañas.

## Borradores sin guardar

Los documentos nuevos que nunca se han guardado (pestañas sin título con contenido) sobreviven al cierre de la aplicación: su contenido se almacena al cerrar y se vuelve a abrir como pestañas sin título en el siguiente inicio. Esto funciona con independencia de la restauración de sesión, por lo que también se aplica cuando esta está desactivada.

El almacenamiento solo actúa al cerrar la aplicación o una ventana, no al cerrar una sola pestaña (Ctrl+W); un borrador individual se descarta deliberadamente mediante el diálogo de guardado. Los archivos ya guardados no se ven afectados y conservan su diálogo de guardado al salir.

Desactivación en «Configuración → Comportamiento» con «Conservar los documentos nuevos sin guardar al salir» (predeterminado: activado).

## Archivos que no están en UTF-8

La aplicación edita archivos de texto en la codificación **UTF-8**, el estándar actual. Un archivo en otra codificación, por ejemplo Windows-1252 de un programa más antiguo, se abre en **solo lectura**: las letras acentuadas y otros caracteres especiales aparecen como caracteres de sustitución (�) y se perderían al escribir. La barra de estado indica el motivo al abrirlo.

Un archivo así permanece siempre sin cambios, aunque no esté abierto. Esto vale para guardar y para el guardado automático, para actualizar los enlaces al cambiar un nombre, para reemplazar en el área y para los workflows, las tareas, los eventos, los diarios y la base de datos. Si una operación modifica varios archivos, omite ese archivo y lo nombra en su mensaje. No obstante, la aplicación no reconoce en un archivo así un enlace cuyo destino lleve una letra acentuada en el nombre, y entonces tampoco nombra el archivo. A un documento dividido con un archivo de parte así no se le puede cambiar el nombre. Un workflow y un cambio en la base de datos se detienen. «Guardar como…» no reemplaza un archivo así ni escribe una copia de él, porque la copia contendría los caracteres de sustitución. Copiar en el panel del área y guardar el archivo como adjunto siguen siendo posibles, porque el archivo se copia byte a byte; las excepciones son las fichas de una base de datos y los documentos divididos.

**Cómo hacer editable el archivo:** ábralo en un programa que conozca su codificación, por ejemplo el Bloc de notas de Windows, y guárdelo allí con la codificación UTF-8. Después, la aplicación lo abre como cualquier otro. En un documento dividido basta un solo archivo de parte en otra codificación para que todo el documento se abra en solo lectura.

## Ventanas

Dentro de una aplicación se pueden abrir tantas ventanas como se desee: mediante el menú contextual de la pestaña («Mover a» / «Copiar a» → «Ventana nueva»), una pestaña pasa a una ventana nueva de la misma aplicación. Con varias ventanas abiertas, el submenú lista todas las demás ventanas como destino; en cuanto hay varias aplicaciones en ejecución, las entradas de destino llevan el contexto de aplicación.

**«Archivo → Nueva ventana» abre una segunda ventana vacía** de la misma aplicación, sin que haga falta tener antes un documento abierto. Hereda todo lo que pertenece a la aplicación: su vinculación a una carpeta, su espacio de trabajo y su sesión. Su título lleva el sufijo de ventana según la sistemática de más abajo, las pestañas se pueden mover entre ella y las demás ventanas de la aplicación, y vuelve con la restauración de sesión como cualquier otra ventana.

**La diferencia con «Nueva aplicación» es el contexto.** Una ventana nueva permanece en el contexto en curso y comparte su vinculación, su espacio de trabajo y su sesión; una aplicación nueva empieza uno propio, con su propia vinculación, su propia numeración de ventanas y su propio título. Quien solo busca una segunda superficie para el mismo trabajo toma «Nueva ventana»; por eso la entrada figura **antes** de «Nueva aplicación» en el menú Archivo.

La misma función está disponible como comando en la paleta de comandos y puede recibir un atajo en Configuración → Atajos de teclado; no hay asignación predeterminada.

## Posición de las pestañas nuevas

Una pestaña creada **desde otra** se abre inmediatamente a su derecha. Esto vale para cada clic en el contenido de un documento — enlace wiki, resultado de consulta, fuente de un evento, navegación de diarios, enlace de diagrama — y también para el historial del documento, que aparece junto a la pestaña de su documento. La relación entre origen y destino permanece visible y el camino de vuelta es corto.

Si una acción abre varios archivos a la vez, se colocan detrás del origen en su propio orden. Si el archivo de destino ya está abierto, solo se activa su pestaña; el orden de la barra nunca cambia por ello.

Todas las aperturas **sin** origen siguen colocándose al final de la barra: diálogo de archivos, paleta de comandos, marcadores, paneles, lista de archivos del área, así como el manual y los ajustes.

Al cerrar el documento activo, vuelve a estar activo el documento de la misma columna que estaba activo antes que él; si entretanto también se ha cerrado, el que estaba activo antes, y solo cuando ninguno de ellos sigue abierto, el contiguo en la barra. Lo mismo vale para el manual y los ajustes: tras «OK» o «Cancelar», vuelve a estar activo el documento que lo estaba antes de ellos.

## Grupos de pestañas

Las pestañas pueden reunirse en grupos con nombre y color: los miembros permanecen juntos detrás de una **cabecera de grupo** coloreada en la barra de pestañas, y sus pestañas llevan un subrayado en el color del grupo.

- **Crear:** menú contextual de una pestaña → «Nuevo grupo con esta pestaña». El grupo recibe un nombre predeterminado y el siguiente color libre; el diálogo de renombrado con selección de color (paleta fija de ocho colores, ajustada a los temas claro y oscuro) se abre directamente.
- **Rellenar:** «Añadir al grupo» en el menú contextual de la pestaña, o arrastrar una pestaña sobre la cabecera del grupo o entre dos miembros. «Quitar del grupo» o arrastrar una pestaña fuera del bloque termina la pertenencia; los grupos permanecen siempre contiguos.
- **Mover en conjunto:** si hay varias pestañas seleccionadas (véase «Selección múltiple de pestañas»), las tres entradas de grupo del menú contextual actúan sobre toda la selección, y arrastrar una pestaña seleccionada sobre la cabecera hace que se una el conjunto entero. Se añade al final del bloque del grupo en su orden de la barra; al salir, queda justo detrás del bloque.
- **Archivos derivados:** cuando un clic en el contenido de un documento agrupado abre otro archivo (enlace wiki, resultado de consulta, fila de evento, navegación de diario), la nueva pestaña se une al mismo grupo, en su posición junto al origen (véase «Posición de las pestañas nuevas»). El bloque permanece contiguo. Las aperturas fuera del contenido del documento —lista de archivos, paneles, marcadores, paleta de comandos, diálogos— permanecen sin agrupar; los archivos de destino ya abiertos solo se activan.
- **Contraer:** un clic en la cabecera contrae el grupo — solo queda visible la cabecera con el número de miembros. Esto vale también cuando la pestaña activa está dentro del grupo: sigue activa, su contenido permanece en la ventana y la cabecera lleva la misma marca que una pestaña activa. El grupo solo se expande con un clic; una activación desde fuera (enlace wiki, paleta de comandos, cambio de pestaña con el teclado) lo deja contraído.
- **Pasar el ratón en lugar de expandir:** al pasar el ratón por la cabecera de un grupo contraído aparece, tras una breve pausa, la lista de sus pestañas; un clic en ella cambia a ese archivo sin expandir el grupo. La pestaña activa está marcada en la lista y los archivos sin guardar llevan su punto de modificación. En el borde derecho de cada entrada hay una cruz que cierra el archivo; con cambios sin guardar aparece la misma pregunta que al cerrar en la barra de pestañas. La lista permanece abierta y muestra los archivos restantes, de modo que se pueden cerrar varios seguidos; con el último desaparece el grupo.
- **Gestionar:** menú contextual de la cabecera — «Renombrar y color…», «Desagrupar» (las pestañas quedan abiertas) y «Cerrar el grupo» (todos los miembros con las preguntas de guardado habituales). Arrastrar la cabecera mueve el grupo entero por la barra.

Los grupos pertenecen a su barra de pestañas (una por lado en la vista dividida); una pestaña que cambia de barra abandona su grupo. El nombre, el color, los miembros y el estado contraído sobreviven a la restauración de la sesión. La función puede desactivarse como extensión «Grupos de pestañas»; los grupos se conservan y reaparecen sin cambios al reactivarla.

## Selección múltiple de pestañas

Se pueden seleccionar varias pestañas a la vez y moverlas después en un solo paso.

- **Seleccionar:** **Ctrl** y clic añade una pestaña a la selección y la vuelve a quitar, **Mayús** y clic selecciona el tramo desde la pestaña activa hasta la pulsada. Las pestañas seleccionadas quedan resaltadas; la selección se hace visible a partir de dos miembros.
- **Mover:** arrastrar una pestaña seleccionada mueve todo el conjunto, dentro de la barra y sobre una cabecera de grupo. En cambio, a través del límite de columna solo viaja la pestaña arrastrada.
- **Menú contextual:** las entradas de grupo actúan sobre la selección en cuanto la pestaña pulsada forma parte de ella. Las entradas que se refieren exactamente a un archivo —renombrar, marcador, mover o copiar a una ventana— siguen ligadas a la pestaña pulsada, igual que el clic central para cerrar.
- **Fin de la selección:** un clic sin tecla modificadora, el cambio de columna o el cierre de la sesión. La selección pertenece a una sola barra de pestañas y no se guarda.

## Etiqueta de las pestañas

Una pestaña lleva el nombre del archivo **sin su extensión Markdown**: `Concepto.md` se convierte en `Concepto`. Markdown es el formato estándar de la aplicación, y repetir su extensión en cada pestaña cuesta espacio justo donde es escaso: con muchos documentos abiertos, la barra de pestañas acorta primero las etiquetas. Se recortan todas las extensiones tratadas como Markdown, no solo `.md`.

- **Los demás tipos de archivo conservan su extensión.** Si ha abierto un archivo con otra extensión, la pestaña lo muestra.
- **Solo se acorta la presentación.** El archivo, su ruta, guardar y renombrar siguen trabajando con el nombre completo, y la información emergente de la pestaña sigue mostrando la ruta entera: con dos archivos del mismo nombre en carpetas distintas, es lo que los diferencia.
- **La misma etiqueta en tres lugares.** La pestaña, la lista de miembros de un grupo plegado y el título de la ventana beben de la misma fuente y por eso siempre coinciden; la línea de título sobre el documento usa la misma forma.
- **Los paneles de la barra lateral siguen la misma forma.** En la lista de archivos del área, en los retroenlaces, en los marcadores, en los recordatorios y en la lista de archivos de una etiqueta, un archivo Markdown aparece sin su extensión, y en todas partes la información sobre herramientas indica la ruta completa.

## Forma de las pestañas

Las pestañas y las cabeceras de grupo tienen esquinas superiores rectas o redondeadas, a elección (Archivo → Configuración… → Apariencia). En modo redondeado, un espacio estrecho sustituye a la línea separadora vertical entre pestañas; la marca de la pestaña activa, las franjas de color de los grupos y la marca de la columna activa no cambian. El ajuste se aplica a toda la aplicación y surte efecto de inmediato en todas las ventanas abiertas.

## Sistemática de títulos

Delante del paréntesis está el nombre del documento activo, sin su extensión Markdown igual que en la pestaña. El título de la ventana muestra entre paréntesis a dónde pertenece una ventana, solo lo necesario:

| Situación | Sufijo del título |
|---|---|
| Una aplicación, una ventana | *(sin sufijo)* |
| Una aplicación, varias ventanas | `(Ventana 2)` |
| Varias aplicaciones, una ventana cada una | `(App 2)` |
| Varias aplicaciones y ventanas | `(App 2, Ventana 3)` |
| Aplicación de área | `(Área Notas)` o `(Área Notas, Ventana 2)` |
| Espacio de trabajo | `(Espacio de trabajo Alpha)` o combinado `(Espacio de trabajo Alpha, Área Notas, Ventana 2)` |

Los números se reordenan al cerrar: si se cierra la aplicación 1, la aplicación 2 pasa a ser el nuevo número 1; lo mismo ocurre con los números de ventana dentro de una aplicación. Las aplicaciones de área no llevan número; siempre muestran el nombre de su carpeta de área. Los espacios de trabajo muestran su nombre, combinado con el nombre del área cuando hay un área vinculada.

## Áreas

Un **área** vincula una aplicación a una carpeta: todo lo que hay en esa carpeta, subcarpetas incluidas, es el espacio de trabajo, nada más. «Archivo → Área → Abrir área…» elige la carpeta; «Archivo → Área → Cerrar área» termina el trabajo en el área y cierra todas las ventanas de **esta** aplicación del área (con las preguntas de guardado habituales); si la misma carpeta está abierta además en una segunda aplicación, esta permanece abierta con sus documentos. El vínculo es fijo: un área no se puede cambiar, solo cerrar.

Al abrir un área que todavía no está abierta se aplican dos reglas:

- Si la aplicación está vacía (sin archivo abierto), adopta el área.
- Si la aplicación ya tiene un archivo abierto, se crea una nueva aplicación para el área.

**Si el área ya está abierta**, depende de si la aplicación en ejecución tiene un espacio de trabajo (véase más abajo):

- **Sin espacio de trabajo**, el foco salta sin preguntar a una ventana de la aplicación del área. Esto vale también cuando la misma carpeta está abierta a la vez en un espacio de trabajo: el foco va entonces a la aplicación sin espacio de trabajo.
- **Con espacio de trabajo**, la aplicación pregunta qué hacer, siempre que la función «Espacios de trabajo» esté activada; si está desactivada, el foco salta como sin espacio de trabajo. «Cambiar a la ventana abierta» trae al frente la última ventana activa del espacio de trabajo. «Abrir además» abre el área por segunda vez, en una aplicación nueva con ventana y pestañas propias; no pertenece al espacio de trabajo. «Cancelar» lo deja todo como estaba.

La pregunta aparece en cada camino que abre un área, por ejemplo desde «Abrir área…» o «Áreas recientes». Dos aplicaciones sobre la misma carpeta trabajan de forma independiente, y los límites estrictos del área rigen en ambas. Se distinguen por el título de la ventana: una nombra el espacio de trabajo y la otra no. Con la restauración de sesión activada, ambas vuelven en el siguiente inicio como dos aplicaciones, y cada una recupera sus propios borradores sin guardar.

**Demo-Area:** «Archivo → Área → Crear la Demo-Area…» copia una colección de ejemplos incluida en inglés —páginas Markdown junto con adjuntos de imagen y PDF que muestran las funciones más importantes— en una carpeta vacía y la abre directamente como área: un entorno de pruebas para experimentar sin riesgo. Las carpetas de destino no vacías se rechazan, y los archivos existentes nunca se sobrescriben. La función puede desactivarse como extensión «Demo-Area»; las carpetas de demostración ya creadas son áreas ordinarias y permanecen intactas.

**Lo que trae la colección:** Dos espacios de trabajo con nombre se crean como entradas en «Archivo → Espacios de trabajo», sin abrirse por sí solos. «Astronomy» contiene dos ventanas con los grupos de pestañas de color «Hierarchy» y «Scales»; «Getting Started», una ventana para empezar. El área temática de astronomía muestra al mismo tiempo una jerarquía de subpáginas de cuatro niveles, de la galaxia a la luna pasando por la estrella y el planeta, además de páginas sobre la velocidad de la luz, las distancias y las edades.

### Límites estrictos

Dentro de una aplicación de área, el área es el límite: el diálogo de apertura empieza en el área y rechaza una selección externa, «Recientes» solo muestra archivos del área, «Guardar como» solo acepta destinos dentro del área, y tampoco entra ningún archivo ajeno por arrastrar y soltar. La única excepción: si la carpeta del área falta o no está accesible, «Guardar como» acepta también un destino fuera de ella, para que no se pierda ningún texto. El archivo nuevo se abre en una aplicación sin área; en cuanto la carpeta vuelve, el límite rige de nuevo. Los archivos del gestor de archivos se abren siempre en una aplicación sin área.

Los enlaces cuyo destino está fuera del área se marcan con un subrayado de advertencia; la información sobre herramientas muestra la ruta completa del destino. Un clic no abre el destino, sino que informa del motivo en la barra de estado. También las imágenes incrustadas aparecen solo si su archivo está dentro del área; detalles en la página [Imágenes](images.md).

### Espacio de búsqueda e índice

En una aplicación de área, el espacio de búsqueda de los retroenlaces, las etiquetas, el autocompletado y el linter abarca **toda** el área en lugar de solo la carpeta del archivo activo. Para que el área esté lista con rapidez al abrirla, la aplicación crea el archivo **`Area_Cache.mdda`** en la carpeta raíz del área. Es una simple caché del índice y se puede eliminar sin riesgo; se reconstruye la próxima vez que se abre el área.

### Panel del área

El panel «Área» muestra el área como estructura de carpetas en la barra lateral (acoplable a la izquierda o a la derecha como cualquier panel; el conmutador es el icono de carpeta de la barra de estado o Ver → Barra lateral → Paneles → Área): el árbol de carpetas arriba y debajo los archivos Markdown de la carpeta seleccionada; otros tipos de archivo no aparecen. Una fila de archivo lleva su nombre sin la extensión Markdown, la misma forma que en la pestaña: `Concepto.md` se convierte en `Concepto`; dos archivos cuyos nombres solo difieren en la extensión Markdown se distinguen por la información sobre herramientas. Un clic en un archivo lo abre como pestaña, todas las entradas muestran la ruta completa como información sobre herramientas, y los cambios externos (archivo creado, borrado, renombrado) aparecen automáticamente; en una unidad de red, como tarde con la siguiente comparación periódica, a los 30 segundos en áreas pequeñas y más tarde en las muy grandes. El botón «+» en la cabecera de la lista crea un nuevo archivo Markdown en la carpeta seleccionada y lo abre. En una aplicación de área recién abierta y todavía vacía, el panel es visible automáticamente.

### Gestión de archivos en el panel del área

El clic derecho gestiona el conjunto de archivos sin salir de la aplicación. Una **fila de carpeta** ofrece dos entradas: **Nueva subcarpeta…** y **Nuevo archivo Markdown…**. Ambas piden el nombre in situ —el nombre de la carpeta en una fila bajo la carpeta sobre la que se ha hecho clic, el del archivo en la cabecera de la lista de archivos— y crean el elemento en la carpeta **sobre la que se ha hecho clic**, aunque en ese momento esté seleccionada otra. A un nombre de archivo sin extensión se le añade la extensión Markdown; el archivo nuevo se abre y pasa por la regla de carpeta de las plantillas como cualquier otra creación. Un nombre ya usado, un nombre que el sistema de archivos no permite y un nombre vacío se comunican antes de crear nada; Escape cancela y no deja nada. Si el conjunto de archivos cambia mientras la entrada está abierta, esta se mantiene con el nombre escrito y usted sigue escribiendo en el mismo punto; si su carpeta de destino ya no se muestra, por ejemplo porque entretanto se ha eliminado, la entrada se descarta con un aviso.

Una **fila de archivo** ofrece **Copiar**, **Cambiar el nombre…** y **Eliminar…** al final del menú, separados de las entradas superiores. Están ordenados por intervención creciente: copiar deja intacta la plantilla, cambiar el nombre modifica su nombre, eliminar la quita.

**Copiar** crea de inmediato una copia en la misma carpeta, sin consulta y sin diálogo de nombre; por eso la entrada no lleva puntos suspensivos. El nombre es el de la plantilla, ampliado con un guion y un número corriente **delante** de la extensión: `Konzept.md` pasa a `Konzept-1.md` y la vez siguiente a `Konzept-2.md`. Se toma siempre el siguiente número **libre** para que no se sobrescriba ningún archivo existente; si la plantilla ya lleva número, este se añade en lugar de incrementarse: `Konzept-1.md` pasa a `Konzept-1-1.md` y no a `Konzept-2.md`. Para darle otro nombre a la copia, cámbieselo con la entrada situada debajo.

**Las propiedades de bloque de la plantilla y su nota de documento viajan con ella, su historial de cambios no.** Así la copia está completa en contenido y comienza nueva en historia: no cuenta una trayectoria que no es la suya. Aparece de inmediato en la lista de archivos en su posición de orden y **no** se abre; usted la abre cuando la necesita. La copia va siempre a la carpeta de la plantilla y permanece por tanto dentro del área. Un **documento dividido** no se copia; un mensaje lo indica, porque una copia de su archivo de cabecera reclamaría las mismas partes siguientes que el original. Si la copia falla, aparece un mensaje y no queda ninguna copia a medias.

**Cambiar el nombre** es el mismo camino que a través del menú, con la misma adaptación de los enlaces internos y la misma vista previa de los lugares afectados. La única diferencia está en aquello sobre lo que actúa: aquí cualquier archivo del área, también uno que no esté abierto, y no solo el abierto. Si el archivo está abierto y modificado, se guarda primero; su pestaña muestra después el nombre nuevo. Si el archivo lleva justificantes de cambio, como ocurre en una tabla de base de datos, estos lo acompañan. Si eso no sale bien, o si bajo el nombre nuevo ya hay justificantes de cambio, el archivo no cambia de nombre; conserva el nombre anterior y no ha ocurrido nada.

**Eliminar mueve el archivo a la papelera del sistema operativo** en lugar de borrarlo definitivamente. Antes aparece una consulta que indica el nombre del archivo. **La restauración se realiza en la papelera del sistema operativo, no en la aplicación**: la aplicación no lleva una papelera propia. Si no hay papelera disponible o el movimiento falla por otro motivo, se comunica y el archivo permanece intacto; nunca se borra definitivamente como sustituto.

**Los justificantes de cambio de una tabla de base de datos van también a la papelera**, y la consulta lo dice expresamente. Desde la papelera recupera ambos juntos. Si, excepcionalmente, los justificantes no se pueden llevar, el archivo de tabla queda en la papelera mientras el archivo de los justificantes permanece en la carpeta; la aplicación indica entonces su nombre.

Si el archivo está abierto, su pestaña se cierra; los cambios sin guardar pasan antes por la consulta de guardado habitual. **Cancelar esa consulta cancela también la eliminación**: entonces no ha ocurrido nada.

**Los enlaces que apuntan a un archivo eliminado no se adaptan.** A diferencia del cambio de nombre, no hay destino de reemplazo; los enlaces permanecen y se convierten en enlaces rotos. Es intencionado y no un fallo: un enlace roto muestra que allí había algo y puede resolverse de forma consciente.

Cambiar el nombre, eliminar y copiar **carpetas**, así como mover archivos, no forman parte todavía del alcance; para eso sigue estando el gestor de archivos del sistema operativo.

### Estadísticas del área

«Ver → Estadísticas del área» abre una página de indicadores del área abierta como pestaña propia; el mismo punto de entrada está en el menú contextual del panel del área. La página es de solo lectura y muestra seis secciones: **Archivos y almacenamiento** (archivos Markdown y no Markdown repartidos en imágenes, PDF y otros, número de carpetas, almacenamiento ocupado con sus partes), **Propiedades** y **Etiquetas** (el número de archivos por entrada, ordenable por nombre o por número), **Archivos complementarios** (el `.mdd` de cada documento, los archivos del área `.mdda` y los justificantes de cambio `.mddl` de las tablas de base de datos), **Contenido** (tareas por estado, enlaces wiki y Markdown, alias, archivos sin enlace entrante, enlaces sin destino) y **Archivos destacados** (los más grandes, los modificados más recientemente, los más enlazados y los archivos sin enlace entrante, además de los enlaces sin destino). Un clic en un nombre de archivo de estas cinco listas abre el archivo; en la lista de enlaces sin destino, lo abre en la línea del enlace.

Se cuentan **archivos, no apariciones**: si la etiqueta `#proyecto` muestra 180, entonces 180 archivos llevan esa etiqueta; con qué frecuencia aparece en su texto no se indica. Las listas largas empiezan con 25 filas y se pueden desplegar por completo.

La lista «Sin enlaces entrantes» es la contraprueba del indicador del mismo nombre en la sección «Contenido»: nombra cada archivo al que nada enlaza dentro del área. A diferencia de las tres listas anteriores, está **completa** en lugar de limitada a diez entradas: a la pregunta de qué queda suelto, una respuesta recortada no sería una respuesta. El valor del indicador se puede pulsar y salta a la lista; con el teclado, el tabulador llega hasta él e Intro activa el salto. Si el área no tiene ningún archivo así, la lista queda vacía y el valor sin efecto.

**La página de inicio del área no se cuenta aquí.** Si hay una página de inicio definida (véase la sección siguiente), no aparece ni en la lista ni en el indicador: es el punto de entrada del área y no necesita un enlace que apunte hacia ella. **Por eso el indicador es una unidad menor que en versiones anteriores**: es la corrección de un recuento, no la pérdida de un archivo. En todas las demás cifras la página de inicio sigue siendo un archivo como cualquier otro. Un enlace desde un área vinculada sigue sin contar; el recuento termina en el límite del área.

La lista **«Enlaces sin destino»** nombra cada enlace cuyo destino no existe, con documento, línea, enlace y motivo, ordenada por documento y línea. Comprueba los enlaces wiki y las incrustaciones wiki, también en el frontmatter, los enlaces Markdown a documentos Markdown, los enlaces a un título o a un ancla de bloque, también dentro del mismo documento, y los enlaces de las tarjetas de un lienzo, de los gráficos de tablas y de los mosaicos de un panel. En cuanto a los documentos, la lista juzga igual que la marca de enlaces no válidos en el editor; una imagen o un archivo adjunto que falta solo se marca en el editor. La lista indica el motivo: «Falta el documento» si el destino no existe en el área; «Falta el título» o «Falta el ancla de bloque» si el documento existe, pero el punto indicado no; «Fuera del área» si la ruta de un enlace sale del área y la aplicación, por tanto, no lo abre.

Un enlace a un [área vinculada](linking.md) se juzga según el contenido de esa área: si allí falta el documento, el motivo es «No encontrado en el área vinculada»; si el prefijo es desconocido o el área se ha movido, el motivo es «Prefijo de área no utilizable». Si un área vinculada no está disponible en ese momento, sus enlaces no se juzgan, y una línea bajo la lista indica cuántos son.

Los enlaces a un destino existente no aparecen en la lista, tanto si lo alcanzan por el nombre como por un alias, por una ruta o como subpágina; un nombre que existe dos veces en el área también tiene destino. Un enlace a un registro de una tabla de base de datos cuenta como existente según las mismas reglas que en el editor. Tampoco aparecen las direcciones web, los enlaces en bloques de código y en código en línea, ni los enlaces cuyo destino contiene un marcador de plantilla entre dobles llaves: su destino solo surge al aplicar la plantilla.

A diferencia del resto de esta página, aquí se cuenta **por enlace**, no por archivo: el mismo enlace roto en tres lugares da tres filas. También esta lista está **completa** y no recortada. El indicador «Enlaces sin destino» de la sección «Contenido» da su número; su valor salta a la lista, con el teclado igual que el indicador de los archivos sin enlace entrante. Un clic en una fila abre el documento en la línea del enlace; con el teclado, el tabulador llega al nombre del documento e Intro lo abre. Si no hay ningún enlace así, la lista muestra «Ninguno» y el valor del indicador queda sin efecto. La lista solo abre: no crea ningún documento que falte ni modifica ningún enlace.

**No son objeto de la lista** los enlaces a imágenes y otros adjuntos, los títulos y anclas de bloque de un área vinculada y los enlaces que solo surgen en tiempo de ejecución, por ejemplo a partir de consultas. Una [extensión](extensions.md) desactivada saca sus enlaces de la comprobación: si «Enlaces wiki» está desactivada, los enlaces entre dobles corchetes son texto normal y no aparecen, mientras que los enlaces Markdown se siguen comprobando. Sin «Vista de lienzo», «Panel» o «Gráfico de una tabla de datos», sus tarjetas, mosaicos e indicaciones de gráfico quedan sin juzgar; sin «Perspective Datatable», todos los enlaces de las celdas de una tabla de datos. Si «Base de datos» está desactivada, un enlace a un registro no se señala; si «Vínculos entre áreas» está desactivada, no se juzga ningún enlace a un área vinculada.

Las cifras llevan arriba una marca de tiempo y se calculan **a petición**, no de forma continua: el botón «Actualizar» las vuelve a calcular, igual que una nueva llamada de la entrada de menú. Si el área aún se está leyendo al abrir la página, esta obtiene las cifras una vez por sí misma en cuanto termina la lectura. Muestran el estado **guardado**: lo que se ha escrito en un documento abierto pero aún no se ha guardado no entra en las cifras. La página lo indica encima de ellas y señala cuántos documentos abiertos tienen cambios sin guardar en ese momento. Sin un área abierta no hay un conjunto de archivos delimitado; la entrada aparece entonces atenuada. La función se puede desactivar como extensión «Estadísticas del área».

Esta página se refiere siempre a **un** área, la abierta. Una vista escueta de cifras clave sobre **varios** contenedores uno junto a otro — también sobre áreas, libros y estanterías que en ese momento no están abiertos — está en la página [My Extended Memory](my-extended-memory.md); desde allí un camino lleva de vuelta a estas estadísticas detalladas.

### Áreas recientes

«Archivo → Área → Áreas recientes» lista las áreas abiertas recientemente por su nombre de carpeta. Un clic abre el área con las reglas habituales. Las áreas se restauran con la sesión; si falta una carpeta de área al iniciar, la aplicación correspondiente no se restaura y se muestra un aviso. Una ventana sin área que ocupa su lugar se abre con la posición, el tamaño y el estado maximizado de la primera ventana de esa aplicación; las pestañas y el área no se trasladan.

### Página de inicio de un área

Un área puede designar uno de sus archivos como **página de inicio**: se abre por sí sola al abrir el área, como un libro se abre por su primera página. Se define y se quita desde el menú contextual de un archivo en el panel de área; allí el archivo designado se reconoce por un símbolo delante y una letra seminegrita.

**La restauración de sesión tiene prioridad**: si al iniciar el programa una aplicación de área vuelve con los documentos que tenía abiertos, la página de inicio permanece cerrada: usted sigue donde lo dejó. Se abre cuando no hay nada que restaurar: al abrir un área con el programa en marcha y al iniciar una aplicación de área sin documentos guardados. Saltar a un área que ya está en ejecución, también el cambio a través de la pregunta, no la vuelve a abrir y deja intacta la página de inicio; «Abrir además», en cambio, la abre como la primera vez, con página de inicio incluida.

La designación pertenece al área y viaja con su carpeta. Si el archivo se renombra o se mueve dentro de la aplicación, la designación lo sigue; si el archivo sale del área, se descarta. Si no apunta a nada, el área se abre sin cambios y la aplicación lo indica: un área sin página de inicio se comporta como antes.

## Espacios de trabajo

Un **espacio de trabajo** es una aplicación con nombre, guardada de forma permanente: comprende todas sus ventanas con paneles, pestañas con sus ajustes de vista, grupos de pestañas, una posible vinculación de área y los borradores sin guardar. Un espacio de trabajo abierto mantiene su estado al día **automáticamente**, sin paso manual de guardado; al reabrirlo, el trabajo continúa exactamente en el último estado. Acceso: el submenú «Archivo → Espacios de trabajo» con la lista de todos los espacios de trabajo (el punto de color muestra también el estado: relleno = abierto, anillo = cerrado) y las cuatro acciones debajo; las mismas acciones están disponibles como comandos en la paleta de comandos.

**La lista nombra la carpeta vinculada.** Si un espacio de trabajo está vinculado a una carpeta, su entrada se lee en una sola línea: «Nombre — nombre de la carpeta». Se indica solo el nombre de la carpeta, no la ruta entera: una etiqueta de menú ocupa una línea, y una ruta completa reventaría cualquier anchura de menú utilizable; la muestra la gestión. Un espacio de trabajo **sin** vinculación lleva solo su nombre, sin separador y sin marca de relleno. Las partes muy largas se recortan parte por parte, para que un nombre largo no quite el sitio al nombre de la carpeta. La vinculación solo se muestra; no se puede establecer ni deshacer, ni aquí ni en la gestión.

**Área y espacio de trabajo son dos cosas distintas:** un *área* vincula una aplicación a una **carpeta** y delimita su espacio de trabajo (véase arriba). Un *espacio de trabajo* es una **colección de ventanas** con nombre y reabrible, es decir, un estado de trabajo guardado. Ambos se pueden combinar: un espacio de trabajo cuya aplicación tiene un área vinculada lleva esa vinculación consigo en su registro.

**Color de la barra de título:** las ventanas de un espacio de trabajo abierto llevan su color en la barra de título de la ventana —una variante intensa en el tema claro, una variante pastel de la paleta en el tema oscuro, cada una con un color de texto de título acorde—. La coloración sigue el ciclo de vida: aparece al abrir, cambia de inmediato con el color en la gestión, desaparece al cerrar o eliminar, y se suprime al desactivar la extensión «Espacios de trabajo». Requiere Windows 11 y por tanto no se aplica en Linux; sin esta compatibilidad permanece la barra de título estándar y la aplicación no se ve afectada. El propio espacio de trabajo, su punto de color en el menú y en la gestión, y el título de la ventana permanecen inalterados en cada plataforma.

### Ciclo de vida

- **Crear:** «Guardar como espacio de trabajo…» da nombre a la aplicación en curso con todas sus ventanas (el diálogo pide nombre y color; los colores proceden de la paleta de ocho colores de los grupos de pestañas). «Nuevo espacio de trabajo…» crea un espacio de trabajo vacío y abre de inmediato su primera ventana.
- **Abrir:** un clic en una entrada de la lista restaura todas las ventanas en su último estado. El mismo espacio de trabajo nunca está abierto dos veces; si ya está abierto, el foco pasa a su ventana activa más reciente.
- **Cerrar:** «Cerrar el espacio de trabajo» (o cerrar la última ventana) congela el estado y cierra todas las ventanas del espacio de trabajo. Los cambios sin guardar de archivos con nombre pasan por las preguntas de guardado habituales; cancelar detiene el cierre. Las pestañas sin título con contenido pasan al registro sin preguntar y vuelven la próxima vez que se abra el espacio de trabajo.
- **Renombrar y color:** en cualquier momento mediante «Gestionar los espacios de trabajo…»; el título de la ventana se actualiza de inmediato.
- **Eliminar:** tras una confirmación, quita solo el registro guardado, nunca archivos Markdown. Un espacio de trabajo abierto en ese momento no se cierra; continúa como aplicación ordinaria sin nombre, y sus borradores aún guardados pasan al almacén general de borradores.

### Gestión

«Gestionar los espacios de trabajo…» abre la página **«Espacios de trabajo»** en una pestaña propia. Muestra una fila por espacio de trabajo: a la izquierda el punto de color, que indica también el estado; al lado, el nombre en negrita; en un espacio de trabajo vinculado a una carpeta, debajo, la **ruta completa** de esta; y al final el estado (abierto o cerrado) y el momento de la última apertura. El nombre y la ruta aparecen siempre completos; lo que no cabe en una línea pasa a la siguiente. A la derecha están las acciones **Abrir**, **Renombrar y color…** y **Eliminar**; si la página es estrecha, por ejemplo en una ventana estrecha o junto a una barra lateral abierta, pasan debajo de los datos. Con muchos espacios de trabajo la página se desplaza en vertical; sin ningún espacio de trabajo muestra, en lugar de la lista, un aviso de que todavía no se ha creado ninguno. La página no nombra el libro ni la estantería de un espacio de trabajo; figuran, con todas las demás indicaciones, en la página [My Extended Memory](my-extended-memory.md).

**Cada acción surte efecto de inmediato.** La página no tiene ningún paso para aplicar o descartar ni botones para ello; se cierra mediante su pestaña. «Renombrar y color…» abre la pequeña ventana de nombre y color sobre la página, y «Eliminar» pide confirmación antes. Si un espacio de trabajo cambia mientras la página está abierta, incluso desde otra ventana, la página muestra el nuevo estado sin que tenga que volver a abrirla.

**Aquí se fija también el orden.** Cada fila lleva dos botones de flecha, «Mover arriba» y «Mover abajo»; cada clic mueve la entrada una posición. El nuevo orden rige **de inmediato** e igualmente en el submenú «Archivo → Espacios de trabajo», se guarda al instante y sobrevive al cierre de la página igual que al reinicio de la aplicación: no hay paso de confirmación. En la primera entrada «arriba» está atenuado, en la última «abajo»; los botones se quedan en su sitio, para que un segundo clic en el mismo punto de la pantalla siga significando lo mismo. Ambos caminos se alcanzan con el teclado, y tras el movimiento el foco permanece en la entrada desplazada, de modo que un espacio de trabajo recorre la lista en varias pulsaciones. Arrastrar con el ratón no está previsto.

Un espacio de trabajo recién creado se añade al **final**. No hay ordenación por nombre, estado o última apertura: hay exactamente un orden, y es el que usted ha fijado.

**La página aparece como máximo una vez por ventana.** Elegir de nuevo «Gestionar los espacios de trabajo…» trae al frente la página ya abierta en lugar de abrir una segunda. Como la configuración y My Extended Memory, **no** vuelve con la sesión: tras un reinicio, ábrala de nuevo cuando la necesite con el elemento de menú o la paleta de comandos.

**Si la extensión «Espacios de trabajo» se desactiva mientras la página está abierta,** la página permanece abierta y muestra un aviso en lugar de la lista; entonces no se puede usar ninguna acción. Los espacios de trabajo siguen guardados y, tras reactivar la extensión, la lista vuelve a estar ahí sin que tenga que volver a abrir la página.

### Restauración de sesión y casos límite

Con la restauración de sesión activa, el siguiente inicio recupera las aplicaciones sin nombre **y** todos los espacios de trabajo abiertos al cerrar. Si la restauración está desactivada, se inicia como siempre una ventana vacía; los registros se conservan íntegros y pueden abrirse en cualquier momento desde el submenú. Si al abrir falta la carpeta de área vinculada de un espacio de trabajo, aparece un aviso y la apertura no se realiza; el registro queda sin cambios.

La función puede desactivarse como extensión «Espacios de trabajo»: desaparecen el submenú y los comandos, la página «Espacios de trabajo» ya no puede abrirse y una página ya abierta muestra un aviso en lugar de la lista (véase «Gestión»), mientras que los registros y los espacios de trabajo abiertos quedan intactos; al reactivarla, todo vuelve sin cambios.

## Posición de lectura

Cada documento se abre en el lugar donde lo dejó por última vez. Se recuerdan la primera línea visible y el cursor. Es el mismo lugar en todas las vistas: si cambia de la vista renderizada a la vista de código o al modo en vivo, arriba está la misma línea, y lo mismo ocurre al volver. Si cambia entre documentos abiertos, también el cursor vuelve a su sitio. No hay nada que configurar.

El lugar se recuerda en cuanto hace una breve pausa y, a más tardar, al cerrar la pestaña, la ventana o la aplicación. Sobrevive a un reinicio: también las pestañas restauradas al iniciar se abren en su lugar, y si la restauración de sesión está desactivada, un documento se abre en su lugar la próxima vez que lo abra. Un marcador abre un documento cerrado en su lugar; si el documento ya está abierto, pasa al frente y se queda donde está.

**Un destino buscado tiene prioridad.** Si abre un documento con un destino concreto, se abre en el destino y no en el lugar recordado: mediante un enlace a un encabezado o a un bloque, un resultado de búsqueda, una entrada del panel «Retroenlaces», un recordatorio o un resultado de tarea con línea.

**Límites:**

- Si un documento se ha vuelto más corto entretanto, se abre por el final.
- Se recuerdan los 500 documentos leídos más recientemente; uno que lleva tiempo sin leerse vuelve a empezar arriba.
- Si cambia el nombre de un documento dentro de la aplicación, también junto con sus subpáginas, conserva su lugar; lo mismo ocurre cuando la propia aplicación mueve un archivo. Si se renombra o se mueve fuera de la aplicación, vuelve a empezar arriba.
- Los documentos sin título, las páginas del manual y las páginas del sistema como la configuración no tienen posición de lectura.
- La aplicación guarda los lugares en sus propios datos, no en el documento; los documentos en sí no cambian.

Cómo volver al lugar anterior después de un salto se describe en la sección «Atrás y adelante» de la página [Enlaces](linking.md).
