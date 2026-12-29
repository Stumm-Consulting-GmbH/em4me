# Vistas y presentación

El aspecto de un documento se decide en dos niveles. La **vista** pertenece a la pestaña: determina si el documento se muestra renderizado, como código fuente, dividido o en vivo. La **apariencia** vale para toda la aplicación: tema, zoom, ancho del contenido y fuentes. Esta página reúne ambos niveles y nombra el lugar de cada ajuste.

## Las ocho vistas

Cada pestaña está exactamente en una de las ocho vistas. El modo elegido vale por pestaña y no globalmente: un documento puede estar abierto renderizado mientras al lado se edita un segundo como código fuente.

| Vista            | Qué muestra                                        | Atajo predeterminado |
| ---------------- | -------------------------------------------------- | -------------------- |
| **Renderizado**  | solo el resultado con formato                      | `Ctrl+1`             |
| **Dividido**     | el código y el resultado uno junto al otro         | `Ctrl+2`             |
| **Código fuente** | solo el código Markdown                           | `Ctrl+3`             |
| **En vivo**      | el código, con formato allí donde se escribe       | `Ctrl+4`             |
| **Mapa mental**  | la estructura del documento como mapa en vez de texto | `Ctrl+5`          |
| **Lienzo**       | una superficie con tarjetas y conexiones del documento | `Ctrl+6`             |
| **Tablero**      | las tareas del documento como tablero Kanban        | `Ctrl+7`             |
| **Diapositivas** | las diapositivas de una presentación, una tras otra | `Ctrl+8`             |

El cambio se hace con los botones de la barra de estado o por la parte superior del menú Ver; el mapa mental está en el menú y en su atajo, no en la barra de estado, el botón del lienzo permanece atenuado mientras el documento no contenga una superficie Canvas, el botón del tablero igualmente mientras el documento no sea un tablero Kanban, y el de las diapositivas mientras no sea una presentación. Qué vista recibe una pestaña recién abierta se ajusta en la sección «Comportamiento» de la configuración.

### Modo en vivo

El modo en vivo renderiza el Markdown directamente en el editor: negrita y cursiva, enlaces, tablas, código, imágenes, fórmulas KaTeX y diagramas Mermaid aparecen tal como se ven en el resultado renderizado. Cuando el cursor está en una línea, justo esa línea muestra su fuente en bruto y sigue siendo editable. Así desaparece el ir y venir entre escribir y comprobar. En el estilo quedan algunas diferencias con la vista renderizada: aquí las citas y los comentarios HTML aparecen en cursiva, y el código en línea, así como las inserciones y eliminaciones de Critic Markup, no llevan fondo de color.

**Las tablas en sintaxis pipe están exentas de esta regla.** Permanecen compuestas aunque el cursor esté dentro: el clic acierta la celda, el tabulador y las flechas llevan de celda en celda, y lo que se escribe llega al lugar correcto de la fuente. Quien necesite la sintaxis en bruto de una tabla —la fila separadora con sus dos puntos de alineación, por ejemplo— cambia a la vista de código o a la vista dividida. Una [Perspective Table](perspective-table.md), en cambio, se abre como texto fuente al hacer clic en ella, con el cursor en la línea de la celda pulsada; esto ocurre también con la edición desactivada. Un clic en un enlace dentro de una celda abre, en cambio, su destino.

**Escribir en una celda.** El tabulador en la última celda de la última fila añade una fila nueva con el mismo número de columnas y coloca el cursor en su primera celda, igual que en la vista de código; Mayús+Tab no añade ninguna. Lo que se escribe en una celda se conserva sea cual sea la forma de salir de ella: con Intro, Tab o una flecha, con un clic en otra celda o en cualquier lugar fuera de la tabla, al guardar, al cambiar de documento o de vista y al cerrar el documento. Esc descarta lo escrito en la celda. Mientras una celda está abierta, Ctrl+Z deshace lo escrito en ella; el deshacer del documento actúa en cuanto se sale de la celda.

**Clic derecho en una celda.** Coloca el cursor en la celda pulsada y abre allí el [menú contextual](context-menu.md); sus funciones, como las del submenú **Tabla**, actúan en ese lugar. Lo que se esté escribiendo se conserva.

**Sugerencias en una celda.** Tras `[[` y `#` aparece junto a la celda la misma [lista de sugerencias](linking.md) que en el texto, con las mismas entradas en el mismo orden. Las flechas arriba y abajo eligen, Intro acepta, Esc cierra solo la lista y deja la celda abierta; mientras la lista está abierta, las flechas e Intro no llevan a otra celda. En una celda no se sugieren marcadores de tarea, porque una fila de tabla no es una línea de tarea. La misma lista aparece en una celda de texto de la [Perspective Datatable](datatable.md), allí también en la vista dividida.

**Los enlaces en el texto corrido están marcados de forma permanente.** Llevan su subrayado en todo momento, sin que el ratón tenga que estar encima: tanto los enlaces wiki como los de Markdown, tanto hacia un documento como hacia una dirección externa. La vista renderizada sigue subrayando un enlace solo al pasar el ratón; en la vista en la que se escribe, en cambio, debe verse sin esfuerzo que detrás de un texto hay un enlace. En la línea del cursor aparece la sintaxis en bruto como de costumbre.

### Mapa mental

El mapa mental muestra los títulos y las listas del documento como un árbol, y el texto corrido como nota en el nodo. Pertenece a la extensión del mismo nombre y desaparece con ella; estructura, manejo, la búsqueda en el mapa, las cinco posiciones de la raíz y el valor por documento se describen en la página [Vista de mapa mental](mindmap.md).

### Lienzo

El lienzo muestra una superficie con tarjetas y conexiones que se encuentra en el propio documento. Pertenece a la extensión del mismo nombre y desaparece con ella; además depende del documento y solo puede elegirse si este contiene una superficie Canvas. Estructura, manejo, varias superficies y el formato de almacenamiento se describen en la página [Superficie Canvas](canvas.md).

### Tablero

El tablero muestra las tareas del documento como tablero Kanban: las listas con nombre del documento como columnas y las líneas de tarea que contienen como tarjetas. Pertenece a la extensión «Kanban» y desaparece con ella; como el lienzo, depende del documento y solo puede elegirse si este lleva la marca de encabezado de un tablero. Crear y convertir, manejar tarjetas y columnas, mover con el ratón, fechas, etiquetas, límite, archivo y filtro, la configuración del tablero, la unión entre tarjeta y nota, así como el formato de almacenamiento, se describen en la página [Tablero Kanban](kanban.md).

### Diapositivas

La vista Diapositivas muestra una presentación diapositiva a diapositiva, con contador y paso de diapositivas; desde ella se inician la vista general de diapositivas, la proyección a pantalla completa o en una ventana aparte y la vista del moderador. Pertenece a la extensión «Vista de presentación» y desaparece con ella; como el lienzo y el tablero, depende del documento y solo puede elegirse si este lleva el indicador `presentation: true` en su encabezado. La regla de separación, las claves de control, las indicaciones por diapositiva, los temas incluidos los temas propios, las notas del orador, la proyección, la vista del moderador y las exportaciones de las diapositivas como PDF, páginas HTML, archivo PowerPoint e imágenes se describen en la página [Presentación](presentation.md).

### Editar

El modo de edición activa el editor y actúa en la vista de código, la dividida y la de en vivo (predeterminado `Ctrl+E`, lápiz en la barra de estado, Ver → Editar). Un clic en el lápiz de la vista de solo lectura cambia por sí mismo a una vista de edición y activa allí el editor. Cuál de ellas la determina el ajuste «Vista al cambiar al modo de edición» (Archivo → Configuración… → Comportamiento; se ofrecen Dividido, Código fuente y En vivo, Dividido de forma predeterminada). Si la vista ya es una de las tres, se mantiene: allí el lápiz solo activa el editor. La vista de solo lectura muestra el modo de edición desactivado. Pasar por ella, sin embargo, no lo cambia: si estaba activado antes, vuelve a estarlo al regresar a la vista de código, la dividida o la de en vivo; si estaba desactivado, sigue desactivado. Con qué se da formato en el modo de edición lo describen las páginas [Menú contextual del editor](context-menu.md) y [Barra de formato](toolbar.md).

## Presentación del editor

El submenú Ver → Presentación del editor agrupa los cinco interruptores que afectan al editor mismo. Los mismos interruptores están como iconos en la barra de estado.

- **Plegado** muestra el margen de plegado en el borde izquierdo: encabezados, listas y bloques se pliegan allí, y la jerarquía queda visible como rastro.
- **Números de línea** muestra la columna de números.
- **Ajuste de línea** corta las líneas largas en el borde de la ventana en lugar de desplazarse en horizontal. La continuación de una línea partida empieza a la altura de la sangría de su contenido: en una entrada de lista tras la marca, en una numerada tras el número, en una tarea tras la casilla, esté numerada o no, en una línea sangrada en su propia sangría. Un párrafo sin sangría permanece alineado a la izquierda.
- **Sincronización de desplazamiento** acopla ambas mitades en la vista dividida: al desplazar el código, el resultado sigue por contenido, y a la inversa. El interruptor vale por pestaña.
- **Desplazamiento máquina de escribir** mantiene la línea del cursor centrada en vertical en cuanto el cursor se mueve. Solo actúa en el modo de edición.

Los tres primeros interruptores están **ligados al documento**: su valor pasa al frontmatter del archivo (`fold-gutter`, `line-numbers`, `word-wrap`) y viaja con él. El cambio escribe allí el nuevo valor y marca el archivo como modificado; un documento sin indicación propia sigue el ajuste predeterminado en Archivo → Configuración… → Apariencia. El orden de resolución se describe en la página [Frontmatter y propiedades](frontmatter.md).

Dónde aparecen las líneas de las listas se ajusta en Archivo → Configuración… → Apariencia → Líneas de jerarquía de las listas. Con «en el borde izquierdo», el valor por defecto, los indicadores de plegado y las líneas de conexión de una lista con viñetas o numerada están en el margen de plegado, como los de los encabezados. Con «dentro de la estructura de la lista» se sangran a la altura del nivel de la lista y quedan justo delante de la viñeta o del número del elemento que pliegan; la línea que une los subelementos de un mismo elemento sigue la misma sangría. Los encabezados y los demás bloques plegables conservan su línea en el borde izquierdo en ambos casos, y lo que se puede plegar no cambia. La elección vale allí donde aparece la línea, es decir, en la vista de código, la dividida y la de en vivo, y surte efecto al instante en todas las ventanas sin desplegar ninguna zona plegada. Es un ajuste de la aplicación y no una propiedad del archivo; si el plegado está oculto en un documento, tampoco aparece ninguna línea dentro de la estructura de la lista.

## Apariencia

### Claro, oscuro y sistema

La aplicación funciona en un tema claro u oscuro; el valor predeterminado sigue el tema del sistema operativo. El cambio se hace con el icono de tema de la barra de estado o con Ver → Apariencia → Claro/Oscuro/Sistema. Qué colores usa cada tema se determina libremente mediante los esquemas de color, véase [Esquemas de color](color-schemes.md).

En Linux el valor predeterminado del sistema depende del entorno de escritorio: si no comunica ninguna preferencia de claro u oscuro, se mantiene el tema claro. El cambio manual funciona allí sin restricciones.

### Modo concentración

El modo concentración oculta la barra de pestañas, la barra de estado y la barra lateral y deja solo el documento (Ver → Apariencia → Modo concentración, predeterminado `Ctrl+Mayús+F`). La barra de menús sigue accesible con `Alt`. `Esc` abandona el modo, salvo que haya justo un diálogo o un menú abierto. Un estado contraído de la barra lateral no se ve afectado y sigue valiendo tras la salida.

### Línea activa

La línea del cursor recibe un fondo discreto en el modo de edición, tanto en la vista de código como en la de en vivo e incluida la columna de números de línea. En la vista de solo lectura queda sin marcar, porque allí no hay cursor. El tono es semitransparente y se posa así sobre cualquier esquema de color; la selección, los resultados de búsqueda y las marcas del linter siguen visibles por encima. Interruptor: Archivo → Configuración… → Apariencia.

### Zoom

El contenido de cada pestaña se amplía y se reduce de forma independiente en pasos de diez por ciento (predeterminado `Ctrl + +`, `Ctrl + −`, `Ctrl + 0`, además de `Ctrl` con la rueda del ratón). Si el factor se aparta del cien por cien, la barra de estado lo muestra; un clic encima lo restablece. El zoom es volátil y no sobrevive al cierre de la ventana.

### Ancho del contenido

El ancho del contenido determina como porcentaje cuánto espacio usa la presentación renderizada (20 a 100, predeterminado 80). Los valores más estrechos quedan centrados. Vale para la vista renderizada y la dividida; la exportación a PDF usa con independencia todo el ancho de impresión. Ajuste: Archivo → Configuración… → Apariencia.

### Fuente y tamaño

La fuente y el tamaño se eligen por separado para la superficie de edición y para la vista renderizada; el tamaño está entre 8 y 32. Los valores valen para todos los documentos y surten efecto de inmediato en todas las ventanas abiertas. Ajuste: Archivo → Configuración… → Apariencia.

## Estado de la ventana

La posición, el tamaño y el estado maximizado de una ventana se recuerdan al salir y se restauran en el siguiente arranque. Para ello no hay nada que ajustar. Lo que además devuelve una sesión completa con sus pestañas se describe en la página [Aplicaciones, ventanas y áreas](apps-windows.md). La aplicación recuerda para cada documento dónde lo leyó por última vez; se describe en la sección «Posición de lectura» de la página [Aplicaciones, ventanas y áreas](apps-windows.md).

## Barra de estado

La barra de estado en el borde inferior de la ventana es el punto de manejo que permanece visible en todas las vistas. Si su ancho no basta para todos los elementos, se pliega: en su borde izquierdo y en su borde derecho aparece un menú que recoge los elementos que ya no caben. Una entrada del menú muestra su rótulo y su estado y actúa igual que el botón de la barra; cuando la ventana vuelve a ensancharse, los elementos regresan y un menú que quedaría vacío desaparece. La zona de los mensajes breves sigue visible con cualquier ancho, y los conmutadores del centro se pliegan en último lugar. Un mensaje aparece encima de la barra; uno breve ocupa una sola línea, uno largo se reparte en tres líneas como máximo. Lo que aun así no cabe aparece completo en la información emergente en cuanto el puntero del ratón está sobre el mensaje, y el mensaje permanece mientras siga ahí.

Cuándo se pliega lo determina el ajuste «Plegado» (Archivo → Configuración… → Barra de estado). «Automáticamente cuando falta espacio» es la opción predeterminada y guarda solo lo que ya no cabe; «Siempre plegada» mantiene los botones en los dos menús con independencia del ancho de la ventana y deja la barra permanentemente sobria. La misma sección lleva también los botones de comando propios de la barra y la lista de los botones predeterminados ocultos, véase [Colocación de comandos](command-placement.md).

Cómo trata la barra los botones que en este momento no pueden hacer nada lo determina el ajuste «Botones no utilizables» (Archivo → Configuración… → Barra de estado). Afectados están los selectores de vista y los tres conmutadores de editor del centro, así como Editar, la sincronización del desplazamiento y el historial del documento de la derecha: por ejemplo mientras una página del sistema como los ajustes está delante, o mientras no haya ningún documento abierto. «Mostrar atenuados» es la opción predeterminada: el botón permanece en su sitio, se ve claramente desactivado y no reacciona. «Ocultar» lo retira de la barra mientras no pueda hacer nada, y también de los dos menús de los bordes de la barra plegada; en cuanto vuelve a poder actuar, regresa a su sitio. Los conmutadores de paneles de la izquierda, los botones de comando propios, la selección de idioma y el conmutador claro/oscuro no conocen este estado y nunca se ven afectados por la elección; el menú Ver permanece igualmente sin cambios y sigue mostrando atenuadas las entradas no disponibles.

Los dos botones de flecha «Atrás» y «Adelante» aparecen atenuados mientras no sea posible ningún paso en su dirección. Incluso con «Ocultar» permanecen en su sitio para que la barra no salte con cada paso; véase la sección «Atrás y adelante» de la página [Enlaces](linking.md).

Un botón puede faltar en la barra, por tanto, por tres razones distintas, y solo la tercera depende de este ajuste: está desmarcado en la lista de botones predeterminados ocultos y queda ausente de forma permanente — esa lista actúa antes de la elección, véase [Colocación de comandos](command-placement.md); pertenece a una extensión desactivada, y entonces la función no existe, véase [Extensiones](extensions.md); o no puede hacer nada en este momento y la elección está en «Ocultar», y entonces vuelve por sí solo.

## Estadística de palabras

La barra de estado muestra palabras, caracteres y el tiempo de lectura estimado del archivo activo. Si hay algo seleccionado en el editor, la indicación cambia a la selección. Un clic abre un diálogo de detalle con párrafos, oraciones y el número de encabezados por nivel. El frontmatter, los bloques de código y las fórmulas KaTeX no se cuentan.

## Configuración

La configuración se abre como pestaña propia (Archivo → Configuración…, predeterminado `Ctrl+,`). Su navegación se divide en cuatro bloques:

- **General** — todo lo que vale para la aplicación entera, por ejemplo apariencia, comportamiento, atajos de teclado y exportación.
- **Área actual** — los ajustes del área abierta. El bloque solo aparece mientras haya un área abierta. Con un libro abierto se llama **Libro actual**, con una estantería abierta **Estantería actual**; en primer lugar está entonces la sección **Datos propios** con el título, el autor, la descripción y la imagen de portada, y en la estantería además la presentación. Las demás secciones del bloque son las mismas en los tres casos, véase [Libros](books.md).
- **Extensiones (internas)** — el modo de trabajo que las cambia en bloque, y activar y desactivar las extensiones incluidas, con sus propias secciones.
- **Extensiones (externas)** — la gestión de paquetes de extensión instalados por uno mismo.

Los cambios actúan primero como borrador con vista previa en vivo de la apariencia. Aplicar y OK guardan; ambos solo se resaltan cuando hay cambios sin guardar, sin cambios Aplicar queda atenuado. Cancelar o cerrar la pestaña descarta el borrador. Los valores guardados valen de inmediato en todas las ventanas abiertas. Más sobre los dos bloques de extensiones está en la página [Extensiones](extensions.md).

## Idioma

La interfaz existe en alemán, inglés, francés, español e italiano. El cambio se hace con el selector de idioma de la barra de estado; las páginas del manual abiertas cambian de inmediato con él.

## Barra de menús

La barra de menús lleva los tres menús Archivo, Ver y Ayuda. `Alt` activa el manejo por teclado, y las letras subrayadas llevan directamente al menú correspondiente, por ejemplo `Alt+A` para Archivo. Los atajos actualmente activos de todos los comandos se listan en la página [Atajos de teclado](shortcuts.md).

Al final del menú Ver están las herramientas de desarrollo. Están fijadas a propósito en `F12` y no son reasignables: son una herramienta de diagnóstico y no parte del trabajo diario.
