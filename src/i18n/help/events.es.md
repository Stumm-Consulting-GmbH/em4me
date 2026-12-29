# Eventos

La gestión de eventos mantiene **las citas, los cumpleaños, los aniversarios y las fechas de proyecto** directamente en el documento: como bloque de eventos integrado con sus propias filas de datos o como agregación mediante las propiedades del frontmatter a partir de los archivos del área. Cada entrada muestra la **diferencia de tiempo respecto a hoy o, si hay un fin, el intervalo hasta el fin** en cuatro escalones, además de hitos, recurrencia anual, filtros, cinco vistas adicionales y vínculos entre eventos.

La función pertenece a las [extensiones internas](extensions.md) («Eventos») y requiere los [Perfiles de propiedades](property-profiles.md): mientras la gestión de eventos esté activada, esa extensión no se puede desactivar. Desactivado, el bloque sigue siendo un bloque de código normal.

## Estructura del bloque

Un bloque de código con la etiqueta de lenguaje `perspective-events` contiene directivas de cabecera opcionales y filas de datos; el comando «Insertar bloque de eventos» (mediante la paleta de comandos, se puede asignar un atajo en los ajustes) inserta un bloque vacío en la posición del cursor:

````markdown
```perspective-events
| 2020-01-01 | | Inicio del proyecto Alpha | projekt | Nota de inicio | | | | |
| 1990-03-10 | | Cumpleaños de Anna | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Fase del proyecto | projekt | | | | | |
```
````

Renderizada, la tabla de eventos aparece con distintivos de categoría y la columna «Diferencia hasta hoy o hasta el fin»:

```perspective-events
| 2020-01-01 | | Inicio del proyecto Alpha | projekt | Nota de inicio | | | | |
| 1990-03-10 | | Cumpleaños de Anna | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Fase del proyecto | projekt | | | | | |
```

Cada fila de datos lleva nueve celdas en un orden fijo:

| Celda | Campo | Contenido |
|---|---|---|
| 1 | Fecha | fecha `AAAA-MM-DD` |
| 2 | Fin | fecha opcional para intervalos de tiempo |
| 3 | Evento | el texto del evento (obligatorio) |
| 4 | Categoría | uno de los ocho valores de categoría |
| 5 | Notas | multilínea, salto de línea como `\n` |
| 6 | anual | `x` = recurrencia anual |
| 7 | Identificador | asignado automáticamente en cuanto se vincula la entrada |
| 8 | Predecesor | lista de identificadores, separados por comas |
| 9 | Sucesor | lista de identificadores, separados por comas |

Un `|` en el texto se escribe `\|`, una barra invertida `\\`. Los problemas de valor de entradas individuales (fecha ausente o no válida, fin antes del inicio, categoría desconocida) son **avisos leves**: la entrada permanece visible. Los errores de estructura del bloque (directiva desconocida, demasiadas celdas) bloquean la edición hasta que se corrija el código fuente.

## Modelo de campos: el perfil interno

Los campos de evento se definen como un **perfil de propiedades interno** fijo llamado `Ereignis`. Aparece automáticamente en la resolución de perfiles y en la lista de perfiles de los ajustes (marcado, no modificable) y actúa incluso sin una carpeta de perfiles configurada. Detalles sobre el mecanismo de perfiles en la página [Perfiles de propiedades](property-profiles.md).

| Campo | Tipo |
|---|---|
| `event-date` | Fecha |
| `event-end` | Fecha |
| `event-text` | Texto |
| `event-category` | selección entre los ocho valores de categoría |
| `event-notes` | texto multilínea |
| `event-recurring` | Booleano |
| `event-predecessors` | Lista |
| `event-successors` | Lista |

Los ocho valores de categoría son `geburtstag`, `todestag`, `jahrestag`, `jubilaeum`, `projekt`, `termin`, `erinnerung` y `sonstiges`: valores técnicos en el código fuente, que se muestran como nombres localizados en distintivos de colores. Cada categoría tiene su propio color, que también usan las vistas adicionales; una entrada sin categoría lleva el distintivo «Ninguna».

## Editar en la tabla

La tabla es directamente editable en la vista dividida, en el modo en vivo **y en la vista de lectura** (las páginas del manual y las incrustaciones permanecen en modo de solo lectura). Cada confirmación escribe de vuelta en el bloque de código, como un único paso de deshacer.

- **Añadir**: fila de formulario bajo la tabla; el texto del evento es el campo obligatorio, el símbolo 📅 abre un selector de calendario para los campos de fecha. `Ctrl+Intro` añade la entrada, «Restablecer» vacía el formulario; solo la casilla «anual» conserva su estado.
- **Editar**: un doble clic en la fila o su acción de lápiz abre los campos de entrada; `Intro` confirma, `Esc` descarta.
- **Duplicar**: crea al final del bloque una copia de la entrada, deliberadamente sin vínculos.
- **Eliminar**: tras confirmación; los vínculos de otras entradas hacia la eliminada también se depuran.

El campo de notas admite varias líneas, `Intro` comienza allí una línea nueva. Un fin anterior a la fecha se rechaza al añadir y al editar («El fin debe ser posterior a la fecha.»); el mismo día está permitido. Si un fin así ya figura en el código fuente, queda en un aviso leve.

Si un bloque de eventos está dentro de una cita, de un callout (`> [!note]`), de un elemento de lista o de una lista de definición, un cambio en la visualización se rechaza con el mensaje «No se encontró el bloque de eventos de forma inequívoca en el código fuente, cambio descartado». Un bloque así se modifica en el código fuente. En un bloque contenedor (`::: note`, también como caja neutra) y en un bloque multicolumna sigue siendo utilizable.

### Diferencia de tiempo y recurrencia anual

La columna «Diferencia hasta hoy o hasta el fin» depende de si hay un fin:

- **Con fin** muestra el intervalo desde la fecha hasta el fin, sin indicar un sentido.
- **Sin fin** muestra la distancia hasta hoy con el sentido «pasado», «próximo» u «hoy». Lo mismo vale si el fin es anterior a la fecha.

Ambos aparecen en cuatro escalones, por años, meses, semanas y días, calculados con exactitud de calendario. Las partes con valor cero se omiten y las líneas idénticas aparecen una sola vez.

En caso de recurrencia anual, la columna «Fin» indica la próxima aparición con la edad que se alcanza entonces, por ejemplo «2027-03-10 (37)», y debajo la cuenta atrás en días, o «¡hoy!» el mismo día. Si un año de jubileo queda como máximo cinco años después de esa aparición, se añade un aviso como «40.º en 3 años». El 29 de febrero cae el 1 de marzo en los años no bisiestos.

### Hitos

Los eventos informan de distancias redondas como hitos: múltiplos de mil en días, múltiplos de cien en semanas, múltiplos de cien en meses, años completos así como los años de jubileo 10, 18, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90 y 100. Si hay un fin, cuenta el intervalo hasta el fin; si no, la distancia hasta hoy.

## Ordenar y filtrar

Un clic en la cabecera de columna ordena por fecha, fin, evento o categoría (un nuevo clic invierte el sentido; por defecto, fecha descendente, los valores vacíos se colocan al final).

Sobre la visualización hay siempre una fila con dos controles:

- **Búsqueda** («Buscar…»): busca en el texto, las notas, la fecha, el fin, así como en el nombre y el identificador de la categoría; las coincidencias en el texto y las notas se resaltan.
- «Ordenar por»: la selección «Fecha», «Fecha de fin», «Evento» o «Categoría» y un botón para el sentido. Ambos son la misma ordenación que la de la cabecera de columna y solo se pueden usar en la tabla.

El botón de filtro al final de la barra de vistas abre el panel «Filtros avanzados». Combina la selección de categoría, incluida «Ninguna», el periodo con preajustes como «Hoy», «Esta semana» o «Próximos 30 días», los filtros adicionales «solo con notas», «solo recurrentes» y «solo con duración» y los filtros guardados; «Restablecer todo» lo vacía todo, también la búsqueda.

- El **periodo** abarca toda entrada cuyo intervalo lo toca, ambos límites incluidos. Sin fin cuenta la fecha; en la recurrencia anual, la fecha de origen.
- Bajo la fila de búsqueda, tras «Filtros:», hay **una marca por filtro**, cuya cruz lo quita individualmente: una por categoría, una para el periodo y una por filtro adicional. La búsqueda no recibe marca.
- Plegar el panel solo oculta los controles, los filtros siguen actuando. El botón de filtro queda entonces resaltado y muestra el número de filtros, sin contar la búsqueda.
- **Bajo la visualización**, cada vista muestra el número de entradas, con un filtro o una búsqueda en la forma «3 de 12 entradas»; el Panel indica siempre el total.

Los filtros con nombre pueden guardarse, junto con el texto de búsqueda, como directiva `filter:` en el bloque y volver a aplicarse desde el panel:

````markdown
```perspective-events
filter: Recurrentes := recurring=x
filter: Cumpleaños := categories=geburtstag; from=2026-01-01
| 1990-03-10 | | Cumpleaños de Anna | geburtstag | | x | | | |
```
````

La directiva lleva pares `Nombre := Clave=Valor`, separados por `;`: `text`, `categories` (separados por comas, `none` = sin categoría), `from`, `to` y los indicadores `notes`, `recurring` y `timespan` (`x` = activado). Un `;` en el valor se escribe `\;`.

### Atajos en el bloque

Tres atajos se aplican mientras el foco está en el bloque de eventos, por ejemplo tras un clic en el bloque:

| Teclas | Efecto |
|---|---|
| `Ctrl+F` | lleva el foco a la búsqueda del bloque |
| `Ctrl+Mayús+F` | abre el panel «Filtros avanzados» con el foco en el inicio del periodo |
| `Esc` | en el campo de búsqueda o con el panel abierto, restablece todos los filtros junto con la búsqueda y cierra el panel |

Mientras se edita una fila y en los diálogos, `Esc` solo se aplica allí. Fuera del bloque, `Ctrl+F` abre la búsqueda de la aplicación y `Ctrl+Mayús+F` activa o desactiva el modo concentración. Los tres atajos del bloque son fijos y no siguen una reasignación en la configuración. En las páginas del manual se puede filtrar y buscar; los filtros con nombre no se pueden guardar ni eliminar allí.

## Vistas

El conmutador sobre el bloque alterna entre **Tabla, Panel, calendario mensual, calendario semanal, Cronología y Gantt**; la elección se escribe en el bloque como directiva `view:` (`table`, `dashboard`, `month`, `week`, `timeline`, `gantt`). Los ajustes de búsqueda y filtro actúan en todas las vistas excepto el Panel.

Las entradas de recurrencia anual sin fin aparecen en los dos calendarios y en la Cronología en cada repetición del periodo mostrado, nunca antes de su año de origen. Al cambiar de vista, estas tres vistas conservan su posición.

### Panel

```perspective-events
view: dashboard
| 1990-03-10 | | Cumpleaños de Anna | geburtstag | | x | | | |
| 2026-07-20 | | Taller | termin | | | | | |
| 2026-08-30 | | Fiesta de verano | jahrestag | | x | | | |
```

El Panel resume todas las entradas del bloque en cuatro mosaicos; la búsqueda y los filtros no actúan aquí:

- «Próximos»: los eventos desde hoy hasta dentro de 30 días, agrupados en «Hoy», «Esta semana», «Este mes» y «Más adelante».
- «Pasados recientemente»: los eventos de los últimos siete días, primero el más reciente.
- «Hitos»: como máximo diez valores redondos de los próximos diez años, a saber, aniversarios redondos en la recurrencia anual y números redondos de días en todas las entradas.
- «Estadísticas»: total, número por categoría, así como el evento más antiguo y el siguiente.

Un clic en una fila cambia a la tabla y abre allí la edición de la entrada. Si el bloque es de solo lectura o se está editando otra fila, el clic solo salta a la fila de la tabla.

### Calendario mensual y semanal

En el **mes**, cada entrada es un punto del color de su categoría, y el texto aparece como indicación sobre el punto. Hay como máximo tres puntos por día, «+n» cuenta los demás. Un intervalo lleva un punto en cada uno de sus días. En los días del mes mostrado se resaltan el fin de semana y el día de hoy.

Un clic en un día abre la **ventana del día** con todas las entradas de ese día: categoría, texto, notas, intervalo y, en la recurrencia anual, la fecha de origen. «Editar» salta a la fila de la tabla. La ventana se cierra con la cruz, el botón, un clic fuera de ella o `Esc`. Muestra solo las entradas que cumplen los filtros definidos.

La **semana** indica en el título la semana del año con su periodo y muestra todas las entradas de cada día con su texto; las de recurrencia anual llevan la edad, por ejemplo «(37)». Un clic en una entrada salta a la fila de la tabla, un clic en el rótulo del día abre la ventana del día.

### Cronología

La Cronología coloca las entradas sobre un eje temporal con columnas de meses; el mes en curso está resaltado. Las fechas sueltas y las repeticiones anuales aparecen como **puntos**, los intervalos como **barras**, y una línea marca el día de hoy. El periodo mostrado abarca 3, 6 o 12 meses; las flechas «Anterior» y «Posterior» avanzan o retroceden esa duración, «Hoy» vuelve al día actual. Un clic en un punto abre la ventana del día, un clic en una barra salta a la fila de la tabla.

### Gantt

La vista Gantt coloca los eventos como barras sobre un eje temporal común, una fila por entrada, ordenadas por fecha; el color procede de la categoría. Una entrada con fin se convierte en una barra a lo largo de su duración. Una entrada pasada sin fin es una **barra abierta** hasta la línea de hoy: allí se desvanece sin redondeo y en su indicación figura «desde AAAA-MM-DD». Una entrada sin fin a partir de hoy es un rombo en su fecha. Líneas discontinuas unen predecesores y sucesores, y una línea vertical marca el día de hoy.

```perspective-events
view: gantt
| 2026-07-06 | 2026-07-31 | Fase de concepto | projekt | | | e1 | | e2 |
| 2026-08-03 | 2026-09-11 | Ejecución | projekt | | | e2 | e1 | |
| 2026-08-01 | | Aprobación | termin | | | | | |
```

La granularidad del eje resulta del intervalo: los intervalos cortos muestran días, los medios semanas y los largos meses. El eje llega al menos hasta hoy. Para una resolución más fina, acote el periodo con el filtro. Los eventos de recurrencia anual se sitúan en su **fecha de origen** y llevan el signo ↻. Junto al nombre, ★ indica un hito alcanzado; una flecha a la izquierda indica el número de predecesores y una flecha a la derecha el de sucesores. Un clic en una barra o un rombo salta a la fila de la tabla. Las entradas sin fecha válida aparecen solo en la tabla. Las barras no se arrastran; las fechas se cambian en la vista de tabla.

## Agregación mediante frontmatter

En lugar de sus propias filas de datos, el bloque puede recopilar los eventos **a partir de los archivos del área**: una directiva `query:` marca la agregación, entonces no se permiten filas de datos. El conjunto base son todos los archivos del área cuyo campo de asignación nombra el perfil `Ereignis`; los datos de evento provienen de sus campos de frontmatter (`event-date`, `event-text`, …).

````markdown
```perspective-events
query: WHERE event-category = 'geburtstag'
```
````

El texto de consulta usa el lenguaje de cláusulas de la [Consulta Perspective](frontmatter-query.md) (`FROM`, `WHERE`, comparaciones, funciones); una consulta vacía recopila todos los archivos con el perfil `Ereignis`. Quedan excluidos los archivos de la [carpeta de plantillas](templates.md); la agregación solo los recopila si `FROM` nombra la carpeta expresamente, por ejemplo `FROM "Plantillas"`. Los valores de texto van entre comillas (`'geburtstag'`): una palabra desnuda sería una referencia de campo.

- **Clic en una fila** abre el archivo de origen; la procedencia de cada entrada permanece visible.
- **La edición escribe de vuelta**: las modificaciones en la tabla agregada llegan al frontmatter del archivo de origen, aunque no esté abierto. Si el archivo de origen está abierto con cambios sin guardar, un aviso remite allí; si se modificó entre tanto en el disco, no se escribe nada (aviso de conflicto). Si otra vía modifica el archivo justo mientras se escribe, la aplicación lo vuelve a leer y lo intenta de nuevo sin avisar, como máximo tres veces, antes de que aparezca el mismo aviso.
- **Límites**: en la agregación no existen añadir ni eliminar: los nuevos archivos de evento surgen como documentos normales con el perfil `Ereignis`. La agregación necesita un área abierta con índice.

## Vínculos

Los eventos pueden encadenarse como **predecesores y sucesores**: en el bloque mediante identificadores asignados automáticamente (celdas 7 a 9), en la agregación mediante los campos de lista `event-predecessors`/`event-successors` con referencias de archivo. Ambos lados se mantienen siempre juntos.

- **Visualización**: bajo la fecha hay una flecha hacia la izquierda con el número de predecesores y una flecha hacia la derecha con el número de sucesores, cada una solo si los hay. La indicación enumera las entradas vinculadas con fecha y texto.
- **Salto**: un clic en un número abre una pequeña lista de las entradas vinculadas, un clic en ella salta a la entrada.
- **Edición**: al editar una fila hay cuatro botones bajo la fecha: «← +» para «Definir predecesor», «← n» para «Gestionar predecesores (n)», «→ +» para «Definir sucesor» y «→ n» para «Gestionar sucesores (n)»; n es el número actual y el texto de ayuda indica la función. Al definir, un diálogo con campo de filtro selecciona exactamente una entrada y «Añadir» la aplica. Al gestionar, «Quitar» elimina un vínculo sin preguntar. `Esc`, el aspa y «Cancelar» o «Cerrar» cierran el diálogo; un clic fuera del diálogo no lo cierra.
- Una entrada no se puede vincular consigo misma ni dos veces en la misma dirección. Los cambios sin guardar de la fila en edición se conservan al vincular. En la agregación se aplican la misma visualización y los mismos diálogos.
- Los identificadores solo surgen con el primer vínculo; la duplicación no reproduce ningún vínculo, la eliminación depura ambos lados.
- Los vínculos solo conectan entradas del mismo mundo: entradas de bloque entre sí o archivos entre sí, no a través de la frontera.
- Las referencias huérfanas (destino eliminado o renombrado) aparecen en la lista de entradas vinculadas con un aviso leve.

## Comportamiento anterior

La página de configuración «Eventos» (Archivo → Configuración… → Eventos, en el grupo «Extensiones (internas)») contiene la sección «Comportamiento anterior» con diez interruptores. De forma predeterminada todos están desactivados y vale la descripción de esta página. Un interruptor activado cambia exactamente un punto, de inmediato y en todas las ventanas y documentos; los documentos en sí no cambian. La página de configuración solo aparece mientras la extensión «Eventos» está activada.

| N.º | Interruptor | Efecto cuando está activado |
|---|---|---|
| 1 | Diferencia de tiempo anterior: calcular hasta hoy aunque haya un fin | La columna se llama «Diferencia de tiempo» y calcula hasta hoy aunque haya un fin, igual que los hitos; la duración aparece además en la columna «Fin». |
| 2 | Formato anterior de la diferencia de tiempo: mostrar también las partes con valor cero | Los escalones indican también las partes con valor cero. |
| 3 | Aniversario anterior de un 29 de febrero: el 28 de febrero en los años no bisiestos | La repetición de un 29 de febrero cae el 28 de febrero en los años no bisiestos. |
| 4 | Cronología anterior: mostrar los eventos como lista por año y mes | En lugar del eje temporal, la Cronología muestra una lista agrupada por año y mes; una entrada de recurrencia anual aparece allí una vez, en su próxima repetición. |
| 5 | Panel anterior: mostrar los próximos diez eventos, aplicar los filtros y saltar a la fila con un clic | El Panel muestra los próximos diez eventos, los hitos y la distribución por categoría; la búsqueda y los filtros actúan, un clic salta a la fila de la tabla. |
| 6 | Calendario anterior: mostrar entradas con texto en el mes y limitar el número de entradas en la semana | El mes muestra hasta tres entradas con texto por día, la semana hasta ocho; un clic en una entrada salta a la fila de la tabla, y en los calendarios no hay ventana del día. |
| 7 | Comprobación anterior de un fin previo al inicio: solo avisar, se puede guardar igualmente | Un fin anterior a la fecha se puede guardar y lleva un aviso leve. |
| 8 | Colores de categoría anteriores: usar los colores de EM4me | Los distintivos y las vistas usan los colores de EM4me; el distintivo «Ninguna» se omite. |
| 9 | Vínculos anteriores: mostrar un número total con ventana de selección | En lugar de los números separados hay un signo de cadena con el total; un clic en él abre una ventana de selección con búsqueda y conmutadores de predecesor y sucesor. |
| 10 | Vista Gantt anterior: mostrar los eventos sin fin como rombo y los recurrentes en su próxima fecha | Toda entrada sin fin es un rombo, las de recurrencia anual se sitúan en su próxima repetición y el eje termina con la última entrada. |

## Exportación

La exportación portable convierte los bloques de eventos integrados en tablas estáticas con textos ya generados en el idioma de exportación (sin fin, la columna «Diferencia hasta hoy o hasta el fin» calcula en el momento de la exportación); los bloques de agregación permanecen como bloque de código, porque su contenido depende del área.
