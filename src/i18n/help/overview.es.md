# Manual

![EM4me](../assets/em4me-logo.svg)

_extended memory for me_

Bienvenido al manual de EM4me. Esta página de resumen es el punto de entrada; cada sección se abre en su propia pestaña y se comporta como cualquier otra: muévela, colócala en la segunda columna o mantenla abierta junto a tu propio trabajo.

**¿Primera vez aquí?** La visita guiada recorre once estaciones en el programa en marcha: muestra qué distingue a esta aplicación y señala cada vez el elemento de interfaz en cuestión. Se inicia por sí sola en el primer arranque; después, «Ayuda → Visita guiada» la vuelve a lanzar, y puede interrumpirse en cualquier momento. El manual responde a las preguntas concretas que vienen después.

## Referencia

- [Utilidad y formas de trabajar](benefits.md) — para qué sirve la aplicación: las formas de trabajar, de la pestaña a la estantería, y la amplitud del lenguaje Markdown.
- [Funciones](functions.md) — todas las funciones de la aplicación en una tabla: qué hacen y cómo se accede a ellas.
- [Atajos de teclado](shortcuts.md) — los atajos actualmente activos, incluidas tus propias reasignaciones.

## Escribir Markdown

- [Bases de Markdown](markdown-basics.md) — el núcleo Markdown: encabezados, énfasis, listas, tablas, enlaces, más particularidades de CommonMark.
- [Menú contextual del editor](context-menu.md) — dar formato con clic derecho: estructura del menú, semántica de selección, alternadores con marcas, solo lectura y modo live.
- [Barra de formato](toolbar.md) — dar formato con botón: visibilidad en modo edición, indicación de estado, menú de encabezado, cuadrícula de tabla, asignación personalizada.
- [Construcciones de bloque](blocks.md) — callouts, contenedores personalizados, listas de definición, bloques de líneas, notas al pie, bloque de índice.
- [Construcciones en línea](inline.md) — resaltado, subíndice/superíndice, subrayado, spoiler, Critic Markup, spans y abreviaturas.
- [Imágenes](images.md) — sintaxis de imágenes, tamaños, figuras implícitas, ampliar una imagen.
- [Adjuntos](attachments.md) — pegar y arrastrar archivos: ubicación y configuración, nombres, apertura en el programa predeterminado.
- [Matemáticas y diagramas](math-diagrams.md) — fórmulas KaTeX, diagramas Mermaid, bloques de código con resaltado de sintaxis.
- [Emoji](emoji.md) — funcionamiento de los códigos y selección curada.
- [Perspective Table](perspective-table.md) — tablas con celdas-bloque multilínea: sintaxis, ejemplos, ordenación, exportación.

## Tareas, citas y tiempo

- [Listas de tareas](tasks.md) — listas de tareas con estados estándar y ampliados.
- [Recordatorios](reminders.md) — momentos de aviso en tareas con ⏰: diálogo de notificación y de recuperación en todas las ventanas con su origen, lista de recordatorios; el aviso solo funciona con la aplicación en ejecución.
- [Eventos](events.md) — citas, cumpleaños y aniversarios en el documento: bloque de eventos con diferencias de tiempo escalonadas, hitos, filtros y cuatro vistas, agregación mediante frontmatter, vínculos.
- [Sistemas de calendario](custom-calendars.md) — cronologías libremente definibles por área: bloques con calendarios paralelos, niveles con cinco tipos de relación, épocas, conversión, plantillas incluidas, sintaxis de valores en el documento y selector.

## Metadatos, datos y consultas

- [Frontmatter y propiedades](frontmatter.md) — metadatos YAML y la barra Propiedades.
- [Perfiles de propiedades](property-profiles.md) — definiciones de campos centralizadas con tipo, rango de valores y valor predeterminado: archivos de perfil, asignación por campo, etiqueta y carpeta, perfil estándar, herencia entre perfiles, repertorios de valores por nota y consulta, símbolo del perfil en el documento, efecto en ambos editores de propiedades.
- [Propiedades de bloque](block-properties.md) — propiedades tipadas por ancla de bloque: panel que sigue al cursor, datos huérfanos, renombrado de anclas, indicador en el bloque.
- [Consulta Perspective](frontmatter-query.md) — listas y tablas dinámicas de archivos, bloques, tareas y registros: lenguaje de cláusulas, fuentes con la exclusión de las plantillas, campos de archivo, el nivel de registro con la vinculación mediante campos de referencia y las jerarquías, funciones, ordenación, agrupación y agregación con `GROUP BY` y `HAVING`, multicolumna, forma de presentación con el árbol y los gráficos, exportación.
- [Paneles](dashboards.md) — mosaicos con resultados de consultas en filas: filtros en la cabecera con marcadores de posición en las consultas, cifra clave, lista, tabla, barras, circular y texto, anchos en doceavos, mosaico con archivo de consulta, líneas de comentario, notas y mosaicos de error, vistas, impresión y exportación, diferencia con la vista «Panel» de los eventos.
- [Perspective Datatable](datatable.md) — tabla de datos tipada con funciones de cálculo: tipos de columna, agregados, columnas calculadas, edición en cuadrícula, ordenación y filtrado.
- [Biblioteca de fórmulas](formula-library.md) — fórmulas listas para cada lugar que calcula: humedad y punto de rocío, matemáticas financieras, porcentajes, conversión de unidades, índice de masa corporal y constantes físicas, cada una con datos, unidades, ejemplo, fuente y rango de validez, además de las funciones básicas y constantes del núcleo y el interruptor de la extensión.
- [Gráficos de tablas](charts.md) — los valores de una tabla de datos como gráfico de líneas, de barras, circular o de anillo: nombre de la tabla, indicaciones del bloque, series de datos a partir de columnas o filas, tabla en otro documento, avisos, colores, impresión y exportación.
- [Base de datos](database.md) — tablas con archivo propio: definición en el frontmatter, ocho tipos de columna con indicaciones propias del tipo, etiquetas en varios idiomas, identificador de registro con clave funcional, las relaciones entre tablas con protección contra la eliminación, las reglas de comprobación y la edición condicionada, la ficha de la base de datos, los registros en el bloque de datos junto con su visualización, su localizabilidad mediante la búsqueda, los enlaces y las consultas, el archivo de consulta como consulta con nombre, el formulario para crear, modificar y eliminar registros concretos junto con el formulario como archivo, el formulario de lista para mantener muchos registros en una cuadrícula y los permisos mediante roles en la ficha, el guardado por la aplicación, los justificantes de cambio y los bloqueos, la comprobación de coherencia de todos los datos y el uso de tablas y registros, el reparto de grandes conjuntos entre varios archivos, la forma de fichero con un documento propio por registro, el área como base de datos con su resumen y su sección de consultas, la desactivación de la base de datos, el cambio de campos a posteriori junto con el nivel del esquema, la exportación y la importación como archivo CSV, el camino de la tabla de datos a la tabla de base de datos, el cambio de la forma de almacenamiento y la entrega como paquete con la importación y la actualización.
- [Bloques de script](scripts.md) — JavaScript en el documento: sandbox aislado, modelo de confianza desactivado por defecto, API pq de solo lectura con funciones de datos, salida y ayuda, ejemplos.

## Conectar y organizar

- [Enlaces](linking.md) — enlaces wiki, anclas, incrustaciones, etiquetas y autocompletado.
- [Subpáginas](subpages.md) — jerarquía de páginas mediante nombres de archivo: separador ∕ (U+2215), enlaces relativos, ruta de navegación y renombrado en cascada.
- [División de documentos grandes](document-parts.md) — los documentos muy grandes residen en varios archivos y se tratan como uno solo: umbral, corte en encabezados, nomenclatura con • (U+2022), partes que faltan y reunión.
- [Vista de grafo](graph.md) — relaciones de enlaces como grafo interactivo: grafo del área como pestaña, grafo del archivo como panel con profundidad y dirección.
- [Marcadores](bookmarks.md) — guardar archivos en dos secciones: marcadores generales y del área con rutas relativas, creación, conversión, orden.
- [Plantillas](templates.md) — aplicar plantillas Markdown: carpeta de plantillas con anulación por área, exclusión de las plantillas de las consultas, marcadores con diálogos, destino del cursor, reglas de carpeta.
- [Diarios](journals.md) — documentos periódicos por área: estanterías y granularidades, esquemas de carpeta y nombre, panel de calendario, bloque de navegación, propiedades de fecha automáticas.
- [Libros](books.md) — varios archivos como un libro con orden de lectura declarado: carpeta del libro con archivo complementario, índice con mantenimiento de la estructura, lectura más allá de los límites de capítulo, mover con actualización, reparar capítulos faltantes, configuración del libro y de la estantería con sus datos propios.
- [Aplicaciones, ventanas y áreas](apps-windows.md) — inicio múltiple, gestión de ventanas y sistemática de títulos.
- [My Extended Memory](my-extended-memory.md) — una vista común de los espacios de trabajo, áreas, libros y estanterías añadidos por usted: añadir desde una propuesta o un diálogo de carpeta, cifras clave con su estado, vista de detalle por tipo de contenedor, acceso a exportar e importar la configuración propia.
- [Historial del documento](history.md) — registrar cambios: archivo acompañante Markdown-Data, interruptores en tres niveles, comparar y restaurar revisiones.
- [Notas del documento](notes.md) — una nota por documento: panel de barra lateral con vista previa conmutable, guardado automático en el archivo acompañante, distinción del historial.

## Interfaz, herramientas y extensiones

- [Vistas y presentación](views-display.md) — vistas por pestaña y apariencia de la aplicación: las ocho vistas incluido el modo en vivo, presentación del editor, tema y modo concentración, zoom, ancho del contenido y fuentes, barra de estado, configuración, idioma y barra de menús.
- [Vista de mapa mental](mindmap.md) — los títulos y las listas de un documento como mapa: posición de la raíz en cinco direcciones, plegado, zoom, notas en el nodo, salto al origen, búsqueda en el mapa, valor por documento.
- [Superficie Canvas](canvas.md) — tarjetas y conexiones colocadas libremente en una superficie dentro del documento: crear una superficie, la vista de lienzo, las pestañas de varias superficies, manejar tarjetas y conexiones, el bloque fuera de la vista, el formato de almacenamiento.
- [Tablero Kanban](kanban.md) — las tareas de un documento como tablero: crear y convertir un tablero, manejar columnas y tarjetas, mover con el ratón, la columna que marca como hecho, fechas y etiquetas en la tarjeta, el límite por columna, el archivo, el filtro de tarjetas, la configuración del tablero, la nota a partir de una tarjeta, los datos de la nota enlazada, los enlaces y la fecha en la tarjeta, el formato de almacenamiento, la distinción frente a la consulta de tareas.
- [Presentación](presentation.md) — un documento como serie de diapositivas: indicador y regla de separación, claves de control en el encabezado, tres temas y valores propios, imagen de fondo y división en dos, número de página, cabecera y pie, indicaciones por diapositiva y separación en los títulos, temas propios y el diálogo de diseño, notas del orador, la vista Diapositivas, vista general de diapositivas, proyección a pantalla completa, listas que se descubren punto por punto, proyección en una ventana aparte y vista del moderador, exportación como PDF y como páginas HTML con notas opcionales, como archivo PowerPoint siempre con las notas y como imágenes, compatibilidad con otras herramientas.
- [Barra lateral](sidebar.md) — organizar paneles: lado, orden, grupos de pestañas, anchuras.
- [Esquemas de color](color-schemes.md) — colores mediante ranuras con nombre: asignación por modo, esquemas propios como copia, vista previa en vivo, límites.
- [Herramientas](tools.md) — linter Markdown, búsqueda con regex, buscar y reemplazar, editor de tablas.
- [Colocación de comandos](command-placement.md) — comandos como accesos propios permanentes: botones de la barra de estado, lista de ocultación, entradas de menú contextual, macros.
- [Workflows](workflows.md) — gestiones recurrentes como archivo Markdown con comandos fijos: estructura y líneas de comando, comprobación antes de ejecutar, los comandos para archivos, contenido y aplicación, comandos de mantenimiento, fuentes y marcadores de posición, vías de inicio, condiciones y repeticiones, paso de script, comandos de base de datos, comandos de texto y archivos de la base de datos, programación y activación, eventos, carpeta de workflows y menú, workflows de áreas vinculadas, estado de ejecución con registro y la página Ejecuciones de workflows, límites.
- [Extensiones](extensions.md) — activar o desactivar funciones individualmente: categorías, modos de trabajo incluidos los propios, dependencias, efecto del estado desactivado.
- [Exportar e importar la configuración](setup-exchange.md) — llevarse la instalación propia: elección de los tipos de datos hasta bloques de calendario individuales, estructura del archivo de intercambio, vista previa antes de aplicar, fusión con los valores existentes, compatibilidad de versiones.
- [Idioma de interfaz propio](custom-locale.md) — traducir uno mismo la interfaz: descargar la plantilla, traducirla en el propio editor, cargarla y comprobarla, elegirla, recurso al inglés, actualización y eliminación, depósito del archivo de idioma.
- [Versión instalada](installed-version.md) — EM4me con el asistente de instalación: las páginas del asistente, la asociación de archivos como elección antes de la instalación, instalar sobre una versión anterior, cambiar la asociación más adelante en Windows, eliminación.
- [Versión portátil](portable-version.md) — EM4me sin instalación: iniciar el archivo del programa, la carpeta de datos a su lado y cómo llevársela, ubicación de los datos en «Ayuda → Acerca de…», primer inicio y cómo llevarse la configuración propia, comportamiento en una ubicación sin permiso de escritura, lo que queda en el ordenador, diferencias con la versión instalada.
- [Crear extensiones](extensions-dev.md) — desarrollar extensiones externas propias: manifiesto, API de extensiones, ejemplo de referencia, avisos de seguridad.

## Consejos de uso

- Todas las páginas del manual son de solo lectura; las vistas (Renderizado, Dividido, Código, En vivo y Mapa mental) se pueden elegir libremente.
- La **vista dividida** muestra el código Markdown y el resultado renderizado uno junto al otro — ideal para comparar los ejemplos de sintaxis de las páginas temáticas con su resultado.
- El **índice** de la barra lateral navega dentro de una página; la **búsqueda de texto completo** (predeterminado `Ctrl+F`) la recorre.
- Al cambiar el idioma en la barra de estado, las páginas del manual abiertas cambian inmediatamente.
- Las novedades, la hoja de ruta y la versión actual están en el sitio web del producto [em4me.ch](https://em4me.ch/es/). El enlace se abre en el navegador predeterminado.
