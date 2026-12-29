# Historial del documento

El historial del documento registra los cambios de un documento Markdown como **historial de revisiones**: quien mantiene un documento durante mucho tiempo ve qué cambios se hicieron y cuándo, puede comparar dos estados línea a línea y recuperar un estado anterior. El historial vive en un **archivo acompañante** junto al documento y viaja con él cuando ambos archivos se copian o mueven juntos.

## Archivos Markdown-Data (.mdd)

Al documento `Notas.md` le corresponde el archivo acompañante `Notas.mdd` («Markdown-Data») en la misma carpeta. Se crea con el primer guardado con el historial activo y contiene el historial completo: el estado inicial, todos los paquetes de cambios y, a intervalos, estados intermedios completos como puntos de anclaje. El formato es texto legible (JSON), deliberadamente transparente; un `.mdd` no puede abrirse como documento.

El mismo archivo acompañante aloja también, junto al historial, la [nota del documento](notes.md), en una sección propia. A diferencia del historial, la nota no tiene revisiones ni restauración.

Dos cosas conviene saber:

- Si el documento se **renombra o mueve** fuera de la aplicación, el archivo acompañante debe llevarse a mano; de lo contrario el historial pierde la conexión y empieza de nuevo.
- En carpetas que otros programas **sincronizan, respaldan o versionan**, los archivos `.mdd` viajan también. Es intencionado (el historial pertenece al documento), pero hay que saberlo: el historial completo de cambios de un documento viaja con el archivo acompañante.

## Activar: tres niveles

De fábrica el historial está **desactivado**. Se activa en tres niveles; gana el nivel más específico y los niveles no definidos heredan del siguiente más general:

| Nivel | Lugar | Efecto |
|---|---|---|
| Documento | propiedad YAML `history` en el frontmatter | prevalece sobre área y aplicación |
| Área | archivo de área `Area_Settings.mdda` en la carpeta raíz del área | prevalece sobre el ajuste de la aplicación, vale para todos los documentos del área |
| Aplicación | Configuración → Comportamiento → Historial del documento | ajuste base para todo lo demás |

El nivel de documento está en el frontmatter:

```yaml
---
history: true
---
```

`history: false` desactiva; una propiedad ausente hereda. Lo más sencillo es el menú del icono de la barra de estado (activar, desactivar, usar el valor heredado). El valor predeterminado del área se ajusta en la entrada de configuración «Historial del documento» del grupo de navegación «Área actual» (visible solo cuando hay un área abierta; con un libro abierto el grupo se llama **Libro actual**, con una estantería abierta **Estantería actual**); el archivo de área solo se crea al establecerlo por primera vez.

**Desactivar no borra nada.** El registro solo se pausa; el archivo acompañante se conserva. Al reactivarlo, el hueco se anota como un paquete agrupado y el historial sigue siendo trazable sin rupturas.

## Paquetes de cambios

Para que guardar con frecuencia (por ejemplo con el guardado automático) no inunde el historial de micro-pasos, la aplicación agrupa los guardados consecutivos en un **paquete de cambios**. Lo controlan dos ventanas de tiempo (Configuración → Comportamiento):

- **Duración máxima del paquete** (predeterminado 5 minutos): después comienza un paquete nuevo, aunque se trabaje sin pausa.
- **Cierre por inactividad** (predeterminado 2 minutos): tras una pausa sin cambios, el siguiente guardado abre un paquete nuevo.

Cada paquete lleva marcas de tiempo y el origen detectado: **Edición** (guardado en la aplicación) o **Externo** (el archivo fue cambiado por otro programa; la aplicación lo detecta al abrir y antes de cada guardado y anota la diferencia en lugar de dejar que el historial se rompa).

**Antes de cada guardado, la aplicación comprueba además si el archivo sigue tal como lo leyó por última vez**, tanto si el historial está activado como si no. Si el archivo se ha modificado entre tanto por otra vía, por ejemplo con otro programa o en otro equipo, el guardado no escribe nada y muestra el diálogo «Archivo modificado entretanto» con «Recargar desde el disco» y «Mantener mi versión». «Mantener mi versión» solo sobrescribe el estado que encontró el diálogo. Si el archivo se modificó mientras el diálogo estaba abierto y después se elige «Mantener mi versión», la aplicación no escribe, sino que muestra el diálogo otra vez con el aviso de que el archivo se ha vuelto a modificar entre tanto; no se escribe nada hasta la nueva respuesta. En todos los demás casos, el diálogo indica el motivo general. Antes de sobrescribir una versión modificada entre tanto o de escribir varios archivos de un [documento dividido](document-parts.md), la aplicación guarda la versión anterior en el historial, tanto si el historial está activado como si no. Si la versión anterior no se puede guardar, la aplicación no escribe y muestra el diálogo «No es posible la copia de seguridad» con el motivo y tres opciones: «Guardar como…», «Guardar sin copia de seguridad» y «Cancelar». El guardado automático tampoco escribe en este caso y lo indica en la barra de estado.

**La aplicación solo pregunta cuando el archivo lleva de verdad un estado ajeno.** Si la aplicación detecta que ha cambiado un archivo cuya pestaña contiene entradas sin guardar, primero lee el archivo. Si el archivo lleva el estado que la aplicación cargó por última vez, o exactamente el texto de la pestaña, el diálogo no aparece y las entradas se conservan. Quien ha elegido «Mantener mi versión» no recibe una segunda pregunta sobre el mismo estado ajeno; si más tarde el archivo vuelve a llevar el último estado cargado, el siguiente guardado escribe sin preguntar. También cuenta como ajeno lo que un [workflow](workflows.md) de la aplicación o la adición de las [propiedades del diario](journals.md) escribió en el archivo mientras empezaba una entrada en la pestaña; también en ese caso puede aparecer el diálogo. Si en ese momento el archivo no se puede leer, la pestaña muestra su nombre tachado como ausente, sin preguntar; las entradas se quedan en la pestaña.

Con «Guardar como» no existe este diálogo, porque la sustitución del archivo de destino ya está confirmada en el diálogo de guardado. Si el archivo de destino cambia justo en ese momento, la aplicación lo intenta de nuevo sin avisar, como máximo tres veces, y solo después informa en el diálogo de error de que no se ha escrito nada.

**En Windows**, el guardado también puede informar: «Otro equipo o un segundo EM4me en ejecución está guardando el documento en este momento.» Se refiere a otro equipo en la misma carpeta compartida de red o a una segunda instancia de la aplicación en ejecución, por ejemplo la versión portable junto a la instalada; este bloqueo no detiene a otros programas. El mensaje solo aparece después de que la aplicación haya esperado en vano ocho segundos, y entonces no se ha escrito nada. El documento sigue marcado como modificado, basta con volver a guardar, y al cerrar o salir se pregunta como de costumbre por los cambios sin guardar. El guardado automático omite el documento sin avisar en este caso y lo intenta de nuevo la próxima vez.

En Linux, solo la comprobación antes de escribir protege un documento al guardar. Si dos EM4me en ejecución guardan casi a la vez el mismo documento, por ejemplo en dos equipos Linux con una carpeta compartida de red, queda una breve ventana de tiempo, normalmente una fracción de segundo, con archivos grandes o carpetas de red lentas también algunos segundos, en la que uno de los dos cambios puede perderse. Lo mismo cabe suponer entre un equipo Windows y uno Linux en la misma carpeta compartida.

**Si un archivo no puede escribirse**, ya sea al guardar, con «Guardar como», al exportar como Markdown portable o al exportar una superficie Canvas a un formato de intercambio, el diálogo «Error al guardar» muestra la ruta y una frase en el idioma de la aplicación sobre el motivo, por ejemplo la falta de permiso de escritura o un disco lleno.

**Si falta la carpeta del área** o no está accesible, por ejemplo tras borrarla en el gestor de archivos, con el comando de flujo de trabajo `delete` con `allow-root` o con una unidad de red desconectada, el guardado no escribe nada. Un diálogo indica que la carpeta falta o no está accesible y que el documento no se ha guardado, y ofrece tres caminos: «Reintentar» guarda en el lugar anterior en cuanto la carpeta vuelve. «Guardar como…» acepta un lugar fuera del área; el archivo nuevo se abre en una aplicación sin área, y el documento de aquí cuenta como guardado. «Cancelar» deja el texto en el editor y el documento marcado como modificado. El guardado automático solo muestra en este caso un aviso en la barra de estado.

**Las vías que escriben en un archivo sin preguntar**, como marcar una tarea en una consulta de tareas, la edición de eventos, el reemplazo en el área, la actualización de enlaces al cambiar un nombre o la reunión de las partes de un documento dividido, no muestran ningún diálogo ante una colisión así. Vuelven a leer el archivo, aplican su cambio al nuevo estado y lo intentan de nuevo sin avisar, como máximo tres veces. Solo después informan de que no se ha escrito nada, por ejemplo con «No se ha escrito: el archivo se modificó desde otro lugar varias veces seguidas. No se ha sobrescrito nada, inténtalo de nuevo.» Si su cambio ya no encaja con el nuevo estado, lo informan de inmediato. Un paso de workflow, en cambio, no lo intenta de nuevo: no escribe nada, y la ejecución se cancela con el motivo (página [Workflows](workflows.md)).

## Origen de un cambio

Cada paquete de cambios registra además **con qué nombre de inicio de sesión** y **en qué equipo** se originó. La vista del historial muestra ambos en dos columnas propias, de modo que la distinción entre persona y dispositivo siga siendo visible. Quien trabaja en varios equipos ve así dónde surgió un cambio; en cuanto un conjunto se comparte, también por quién.

El dato es una **constatación en el momento del cambio**, no una cuenta de usuario gestionada. Se lee, no se asigna, y nunca se reescribe después: si más tarde se cambia el nombre de inicio de sesión, las entradas existentes permanecen igual. Si alguno de los dos valores no puede determinarse, la columna queda vacía en lugar de inventar un sustituto.

Las entradas anteriores a esta función no llevan origen, y no puede añadirse después porque no es reconstruible. Un cambio realizado **fuera** de la aplicación tampoco lo lleva: la aplicación solo lo advierte y no sabe quién lo hizo.

**Al transmitir un documento, el dato viaja con él.** Quien comparte el archivo acompañante junto al documento comparte también los nombres de inicio de sesión que contiene. No existe una vía propia para retirarlos antes; quien no lo desee, desactiva el historial (véanse los tres niveles arriba). Sin historial tampoco hay origen.

## Barra de estado

El icono de reloj en la barra de estado muestra el estado del documento activo:

- **Activo** (relleno): los cambios se registran.
- **En pausa** (contorno): el historial está efectivamente desactivado, existe un archivo acompañante.
- **Inactivo**: el historial está desactivado, no hay archivo acompañante.

La descripción emergente indica además qué nivel determina el ajuste (archivo, área o aplicación). Un clic abre el menú con la vista del historial y los interruptores del nivel de documento.

## Vista del historial

«Ver → Historial del documento» (o el menú de la barra de estado) abre la lista de revisiones del documento activo como pestaña de solo lectura: la revisión más reciente arriba, debajo todos los paquetes con fecha, origen y alcance (+líneas insertadas/−eliminadas), y abajo del todo el estado inicial. La pestaña se sitúa inmediatamente a la derecha de la pestaña del documento. Por ventana existe exactamente una vista de historial; abrirla para otro documento traslada esa misma pestaña junto a la pestaña de este.

- **Ver** muestra el estado completo de una revisión debajo de la lista.
- **Comparar** contrasta dos estados seleccionados línea a línea (columnas «De» y «A», opcionalmente también contra el estado actual): líneas eliminadas en rojo, insertadas en verde, con marcas de omisión para los pasajes sin cambios.
- **Restaurar** carga el estado elegido en la pestaña de edición del documento. El documento cuenta entonces como modificado; solo al guardar la restauración se hace efectiva y se crea con ello una revisión **nueva**. Las revisiones anteriores nunca se borran ni se sobrescriben.
