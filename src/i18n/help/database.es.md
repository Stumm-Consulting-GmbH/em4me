# Base de datos

Un archivo Markdown puede declarar que es una **tabla de base de datos** y nombrar los campos que tiene esa tabla. La definición está en el frontmatter del mismo archivo que también lleva los registros; así la tabla queda completa en un solo archivo y sobrevive a cualquier operación de archivo, incluidos el renombrado y el traslado fuera de la aplicación.

Distinción: la [Perspective Datatable](datatable.md) es una tabla tipada **dentro de un documento**, pensada para conjuntos pequeños y calculables, mientras que la tabla de base de datos es una tabla con nombre **y archivo propio**, a cuyos registros se hace referencia desde otros archivos.

El formato de definición es el mismo que en los [Perfiles de propiedades](property-profiles.md): las mismas indicaciones por campo, la misma línea indulgente ante los errores. Aun así, una definición de tabla **no** es un perfil de propiedades, y un archivo de tabla no aparece en la lista de perfiles de los ajustes.

## El archivo de tabla

El contenedor `db-table` en el frontmatter señala el archivo como tabla y lleva bajo `fields` una entrada por columna:

```yaml
---
db-table:
  fields:
    - name: título
      type: string
      label: Título
      required: true
      options:
        maxLength: 120
    - name: páginas
      type: number
      options:
        decimals: 0
    - name: estado
      type: string
      values: [disponible, prestado, desaparecido]
      default: disponible
    - name: autor
      type: record
      options:
        table: Autores
  key: título
  display: título
  lastId: 42
---
```

Ya la mera **presencia** de la clave convierte el archivo en una tabla, con independencia de que su contenido sea utilizable. Una tabla con una errata en la definición no desaparece, pues, en silencio de la base de datos, sino que sigue siendo una tabla que señala un error.

## Indicaciones por columna

| Indicación | Significado |
| --- | --- |
| `name` | **Obligatorio.** El nombre técnico de la columna. Se mantiene neutral respecto al idioma, porque figura en las referencias y en el orden de los registros |
| `type` | uno de los ocho tipos de columna de más abajo; sin indicación rige `string` |
| `label` | la etiqueta para la visualización, como texto o como correspondencia de idioma a texto |
| `required` | `true` si la columna exige un valor |
| `values` | rango de valores fijo en forma de lista |
| `default` | valor predeterminado de la columna |
| `options` | indicaciones propias del tipo, véase más abajo |

El nombre es la **única indicación obligatoria**; cualquier otra indicación se puede omitir por separado.

## Tipos de columna

| Tipo | Significado |
| --- | --- |
| `string` | texto, el tipo predeterminado |
| `multiline` | texto de varias líneas |
| `number` | número |
| `boolean` | verdadero/falso |
| `date` | fecha |
| `time` | hora |
| `link` | enlace a un **archivo** |
| `record` | enlace a un **registro** de otra tabla |

El enlace a un registro es el tipo con el que dos tablas entran en relación: un `link` apunta a un archivo, pero un registro no es un archivo, sino una fila de una tabla.

**Un estado intermedio vale para ambos tipos de enlace.** La visualización muestra el valor de una columna de tipo `link` o `record` como texto y no resuelve el enlace; allí no se puede pulsar. La resolución llegará con una etapa posterior. El enlace a un registro concreto no se ve afectado: se escribe en el texto corrido y tiene más abajo una sección propia.

**Tres cosas quedan excluidas en una columna de tabla**, y el aviso nombra en cada caso el motivo y no solo el hecho:

- **los campos calculados** (`formula`, `lookup`) — una tabla no lleva columnas calculadas; el cálculo ocurre en consultas sobre los datos.
- **los valores estructurados** (`object`, `objectlist`) — lo que un objeto expresa en una celda se expresa, si no, mediante una tabla dependiente a través de una relación.
- **las columnas de varios valores** (`multistring` como tipo, `multiple: true` en otro tipo) — una columna múltiple es una relación disfrazada de columna.

Como indicaciones de un **campo de documento**, las tres siguen admitidas sin cambios; solo quedan excluidas en una columna de tabla.

## Indicaciones propias del tipo

El subobjeto `options` lleva las indicaciones que solo rigen para un tipo determinado. Son las mismas que en los [Perfiles de propiedades](property-profiles.md), ampliadas con una indicación que solo existe en una columna:

| Tipo | Indicación | Significado |
| --- | --- | --- |
| `string` | `maxLength` | longitud máxima en caracteres. Un valor más largo se señala y **no se recorta** |
| `number` | `decimals` | decimales esperados, de cero a diez. Un valor con más decimales se señala y **no se redondea** |
| `record` | `table` | nombre de la tabla a la que apunta el enlace al registro |

La longitud máxima y los decimales pertenecen al fondo común de indicaciones y rigen por eso igualmente para las propiedades corrientes de un documento. Ambas son un **aviso en el campo** y nunca cambian el valor guardado.

## Relaciones entre tablas

Una columna de tipo `record` es una **columna de enlace**. Su indicación `table` nombra la tabla de destino por el nombre de su archivo sin extensión, sin distinguir mayúsculas y minúsculas, y cada celda de la columna apunta a un registro de esa tabla:

```yaml
- name: autor
  type: record
  options:
    table: Autores
```

En la celda puede figurar una de dos cosas:

- el **identificador** del destino, también en su forma corta: `r-00007` y `r-7` apuntan al mismo registro;
- el **valor de la clave funcional** del destino, si esa clave consta de un solo campo, por ejemplo `Umberto Eco`. Se compara carácter por carácter, como la propia clave.

Un texto con la forma de un identificador se lee siempre como identificador. La escritura `[[Autores#^r-00007]]` de un enlace en el texto corrido no tiene cabida en la celda; allí cuenta como un valor de clave corriente. Una celda vacía no es un enlace y no se comprueba; si debe estar rellena lo dice `required`.

**En el guardado por la aplicación, cada enlace se comprueba y se escribe como identificador.** La tabla de destino tiene que existir en el área, y el contenido de la celda tiene que dar con exactamente un registro que exista después del cambio; un registro creado en el mismo cambio cuenta, uno eliminado en él no. Si no da con ninguno o da con varios, el cambio se rechaza. La resolución mediante el valor de clave solo funciona si la tabla de destino tiene una clave funcional de un solo elemento; con una clave de varios elementos, el identificador es el único camino. Lo que se ha resuelto, la aplicación lo escribe en la celda como identificador completado, tanto si allí figuraba el valor de clave como la forma corta; si el valor de clave del destino cambia más tarde, el enlace sigue siendo válido. Un registro también puede remitir a sí mismo.

**Un registro al que todavía se remite no se puede eliminar.** Esto vale para cada columna de enlace del área que apunta a su tabla, también para una de la misma tabla, y para los enlaces mediante el identificador igual que mediante el valor de una clave de un solo elemento. El aviso nombra la tabla que remite, sus columnas de enlace, el número de registros que remiten y el primero de ellos. La aplicación no elimina nada junto con él ni vacía ningún enlace. Quien quiera eliminar una cabecera con sus líneas elimina ambas en **un solo** cambio; del mismo modo, un enlace deja de contar si el mismo cambio lo dirige a otro destino o lo vacía. Un enlace en el texto corrido, por ejemplo `[[Autores#^r-00007]]`, en cambio no protege: puede romperse como un enlace a un archivo eliminado.

Ambas comprobaciones necesitan la vista general de las tablas del área. Si las tablas aún no se han leído por completo, la aplicación rechaza un cambio que establece un enlace o elimina un registro, y el aviso pide volver a intentarlo en un momento.

Las relaciones se evalúan con una consulta de registros: una ruta como `autor.nombre` lee el campo del registro referenciado, una condición sobre el campo de referencia encuentra la dirección contraria, y `ancestors(…)` y `descendants(…)` siguen los enlaces a lo largo de cualquier número de niveles. Cuántos registros apuntan a un registro lo cuenta una consulta agrupada como `TABLE RECORDS count() FROM "Préstamos" GROUP BY libro`. La página [Consulta Perspective](frontmatter-query.md) describe ambas cosas en las secciones «Nivel de registro» y «Agrupación y agregación».

## Etiquetas en varios idiomas

La etiqueta está en la clave `label`, ya sea como texto simple o como correspondencia de idioma a texto:

```yaml
- name: título
  label:
    de: Titel
    en: Title
    fr: Titre
```

El **nombre** del campo no se ve afectado por ello: si fuera traducible, una base de datos transmitida se desharía en el primer cambio de idioma. Si una correspondencia es defectuosa en sí misma, se omite la etiqueta entera y la visualización recae en el nombre técnico, en lugar de mostrar algunos idiomas y dejar que otros desaparezcan en silencio.

## Identificador de registro, clave funcional y forma de visualización

Cada registro lleva un **identificador interno** de la forma `r-00042`: la marca `r-` de record y un número de al menos cinco cifras. La anchura es una anchura mínima y no un límite; tras `r-99999` viene `r-100000`. Se leen ambas escrituras, `r-42` y `r-00042` designan el mismo registro.

Un enlace a un registro nombra la tabla y el identificador, escrito como un ancla de bloque: `[[Personen#^r-00042]]`. Lo que produce un enlace así y cuándo vale se describe más abajo, en la sección sobre la localizabilidad.

Tres indicaciones de la definición forman parte de esto:

| Indicación | Significado |
| --- | --- |
| `lastId` | nivel de crecida: el número más alto jamás asignado por la tabla. El siguiente identificador queda por encima de él y por encima del identificador más alto de los registros existentes, para que el número de un registro borrado no se asigne una segunda vez y ningún identificador se asigne dos veces, ni siquiera sin nivel de crecida o con uno demasiado bajo |
| `key` | la clave funcional: un nombre de campo o una lista de nombres de campo. Opcional, porque una tabla de movimientos o de mediciones no tiene una clave legible por personas que resulte útil |
| `display` | el campo con el que se designa un registro. Sin indicación rige una clave funcional de un solo elemento, sin ninguna de las dos, el identificador interno |

Si la clave funcional nombra un campo que la definición no conoce, se omite la clave **entera**: media clave sería una falsa promesa de unicidad.

**En el guardado por la aplicación, la clave funcional sigue siendo única.** La aplicación la comprueba frente a todos los registros de la tabla, también los de sus archivos siguientes, y rechaza un cambio tras el cual dos registros llevarían la misma clave; entonces no se escribe nada. El aviso distingue tres situaciones:

- La misma clave figura **dos veces en el mismo cambio**.
- La clave **ya está asignada a un registro**. El aviso lo nombra con su identificador y su forma de visualización.
- La clave **ya está asignada varias veces en los registros existentes**. Entonces hay que corregir primero los registros existentes; el aviso nombra los registros que la llevan.

Una clave de varios elementos solo cuenta como duplicada si coinciden todos sus elementos. Si un elemento está vacío, la clave no se comprueba; si el campo debe estar relleno lo dice la indicación `required`. Se compara carácter por carácter: `Müller` y `MÜLLER` son dos claves distintas, y un espacio inicial cuenta. Un cambio que deja sin modificar la clave de un registro no la comprueba; un registro que forma parte de un duplicado existente sigue así pudiendo modificarse en sus demás campos. Eliminar y volver a crear la misma clave en un solo cambio está permitido, igual que intercambiar las claves de dos registros.

## Los registros en el archivo

Los registros están en el cuerpo del mismo archivo, en un bloque propio:

````markdown
```perspective-records
|- id="r-00001"
| El nombre de la rosa
| 640
| disponible
|- id="r-00002"
| El péndulo de Foucault
| 880
| prestado
```
````

Las reglas son breves a propósito, porque el archivo es almacenamiento técnico:

- Una línea que empieza por `|-` en la **columna 0** abre un registro. A continuación va su identificador interno.
- Una línea que empieza por `| ` en la columna 0 abre una celda. Toda línea siguiente pertenece a la celda en curso, de modo que un valor puede ocupar varias líneas.
- No hay **fila de encabezado**. Las celdas corresponden a los campos de la definición, en orden; ese orden es el contrato. Por eso, añadir, reordenar y eliminar un campo arrastran las celdas a través de la sección «Campos» del resumen (sección «Cambiar campos a posteriori»).
- Solo cuenta la columna 0. Una línea con sangría es siempre contenido, aunque parezca un marcador.
- Si una línea debe empezar ella misma por `|` o `!`, se le antepone una barra invertida: `\| así empieza un valor con una barra`.
- Un valor puede llevar un comentario privado entre marcadores `%%` (página [Construcciones en línea](inline.md), sección «Comentarios»). Los formularios, las consultas y los paneles muestran y evalúan el valor sin él: un número con comentario sigue siendo un número, y un campo obligatorio que solo contiene un comentario cuenta como vacío. En el archivo el comentario permanece.

**Nunca se pierde un carácter.** Si un registro tiene demasiadas pocas celdas, los campos restantes quedan vacíos; si tiene demasiadas, las sobrantes permanecen intactas. Ambos casos se informan, pero nada se escribe en silencio — ese es el único fallo que un almacén de datos no debe cometer.

Un workflow no cambia estas líneas con sus comandos de texto, sino solo con los comandos de base de datos; la estructura de la tabla no la cambia nunca (página [Workflows](workflows.md), sección «Comandos de texto y archivos de la base de datos»).

En lugar de en este bloque, una tabla también puede guardar cada uno de sus registros en un documento propio, con los campos en el frontmatter y texto libre debajo. La sección «Forma de fichero» describe esta segunda forma y cuándo conviene.

## Reglas de comprobación

Una regla de comprobación fija qué valores acepta una tabla. Figura en la definición, en uno de dos lugares según su alcance:

- **`check` en la entrada de una columna** comprueba el único valor de esa columna.
- **`checks` en el nivel superior del contenedor** es una lista de condiciones sobre varios campos de un registro.

```yaml
db-table:
  fields:
    - name: cp
      check: '/^\d{4}$/'
    - name: cantidad
      type: number
      check:
        - value > 0
        - rule: value <= 100
          message: Como máximo 100 piezas por línea.
    - name: inicio
      type: date
    - name: fin
      type: date
  checks:
    - rule: fin >= inicio
      message: El fin es anterior al inicio.
```

Una regla es un texto o un objeto `{ rule, message }` con un aviso propio; en un campo se admite también una lista de ambas formas. El texto de una regla de campo adopta una de tres formas:

- Una **expresión regular** va entre barras, seguida opcionalmente de indicadores, por ejemplo `/^\d{4}$/` o `/^[a-z]+$/i`. Los indicadores `g` e `y` quedan excluidos. Una barra dentro del patrón no necesita barra invertida, porque el patrón llega hasta la última barra.
- Una **palabra suelta** es el nombre de una regla incluida. La aplicación todavía no conoce ninguna; un nombre desconocido se omite con un aviso.
- **Cualquier otro texto** es una condición del lenguaje de consulta en la que el valor propio se llama `value`, por ejemplo `value > 0 AND value <= 100`. No debe nombrar otro campo; una condición sobre varios campos va bajo `checks`.

Una regla bajo `checks` es siempre una condición del lenguaje de consulta. Nombra los campos por su nombre, sin distinguir mayúsculas y minúsculas.

Se compara como en cualquier consulta: un número como número, una fecha y una hora cronológicamente, también frente a una fecha de la forma `date(2026-01-01)`, un texto sin distinguir mayúsculas y minúsculas.

**Hay que conocer una trampa.** El lenguaje de consulta no conoce las palabras `true`, `false` y `null`; las lee como nombres de campo, y la regla se omite con un aviso. Un valor verdadero/falso se comprueba con `value` solo o con `NOT value`, bajo `checks` con el nombre del campo solo o precedido de `NOT`. Si un campo está relleno lo dice `required`, no una regla de comprobación.

**Ninguna regla de campo comprueba un valor vacío**, ni tampoco un valor que no encaja con su tipo; ese lo señala ya la comprobación del tipo. La excepción es el valor verdadero/falso: su celda vacía significa «no», y `value` exige por eso una casilla marcada. Una regla bajo `checks`, en cambio, se comprueba siempre; una comparación con un campo vacío no se cumple entonces. Una regla que no se puede evaluar, por ejemplo por una división por cero o porque una fórmula de la [biblioteca de fórmulas](formula-library.md) señala un dato fuera de su rango de validez, cuenta como incumplida.

**En el guardado por la aplicación, las reglas actúan de forma estricta.** Se comprueba el registro tal como quedaría después del cambio, con todos sus campos y no solo los modificados. Si incumple una regla, el cambio se rechaza. En una regla de campo el aviso nombra el campo, el valor y la regla, en una regla bajo `checks` el registro y la regla, y añade el aviso propio de la regla si lo tiene. La eliminación no comprueba ninguna regla.

**Al leer, actúan de forma indulgente.** Un valor que incumple una regla de campo se señala en la visualización como un valor que no encaja con su tipo; la celda muestra su texto sin cambios, el registro sigue visible y en el archivo no cambia nada. Del mismo modo se señala una celda vacía de un campo con `required`. En consultas, sumas y otros valores agregados, un valor así cuenta como ausente; el registro sigue en la lista de coincidencias. La comprobación de coherencia nombra todos los valores que incumplen una regla. Las reglas bajo `checks` no actúan al leer, porque no tienen una celda concreta que se pueda señalar.

## Edición condicionada

La indicación `editable` en el nivel superior del contenedor fija bajo qué condición un registro puede seguir editándose, por ejemplo para que una factura contabilizada quede sin cambios:

```yaml
db-table:
  fields:
    - name: estado
      values: [abierta, contabilizada]
  editable:
    rule: estado != "contabilizada"
    message: Una factura contabilizada ya no se modifica.
```

La condición es una expresión del lenguaje de consulta sobre los nombres de campo de la tabla, como texto o como objeto `{ rule, message }` con un aviso propio. Una tabla tiene exactamente una condición; quien necesite varias las combina en la expresión.

En el guardado por la aplicación rige lo siguiente:

- La condición vale para **modificar y eliminar** un registro. **Crear** sigue siendo siempre libre.
- Se mide con el estado **guardado** del registro antes del cambio, no con los valores nuevos. Quien restablece el estado en el mismo cambio sigue por eso bloqueado.
- Si la condición no se cumple, el cambio se rechaza. El aviso nombra el registro y la condición y añade el aviso propio.
- Una condición que no se puede evaluar bloquea.
- Una indicación inservible se omite con un aviso, y la tabla sigue siendo editable.

Sin esta indicación, todo registro es editable.

**La misma indicación en un campo.** Un campo concreto lleva `editable` en su propia entrada y entonces solo se puede modificar bajo esa condición; el registro sigue visible y editable en sus demás campos:

```yaml
db-table:
  fields:
    - name: libro
      type: record
      editable: false
    - name: vence
      type: date
      editable: NOT devuelto
    - name: devuelto
      type: boolean
```

- La condición tiene la misma forma que en la tabla, como texto o como objeto `{ rule, message }`, y puede nombrar cualquier campo de la tabla. `false` bloquea el campo de forma fija, `true` lo libera expresamente; ambas palabras valen solo en un campo, no en la tabla.
- Vale solo para **modificar**. Al crear un registro todo campo es libre, y la eliminación no se ve afectada. Como en la tabla, se mide con el estado guardado antes del cambio.
- Si un guardado cambia el valor de un campo bloqueado, se rechaza; el aviso nombra campo, registro y regla, en el bloqueo fijo la regla «false». Un valor sin cambiar en un campo bloqueado no es un error. Si el registro ya está bloqueado según la condición de su tabla, figura solo ese aviso.
- Al editar en el formulario y en una fila del formulario de lista, un campo bloqueado queda en modo de lectura, y una información emergente indica que, según la condición de la definición, por ahora no se puede modificar. En cuanto la condición se cumple tras un guardado, el campo queda libre en la siguiente edición.
- Una condición inservible se omite con un aviso, y el campo sigue siendo editable.

Edición condicionada y permisos actúan juntos y aun así son dos cosas distintas: `editable` depende del registro y vale para todos, los permisos dependen del rol (sección «Permisos»).

## Visualización de los registros

En la vista de lectura y en el modo de edición el bloque aparece como una tabla con las columnas de la definición. Cada valor se representa según el tipo de su columna: números alineados a la derecha y con los decimales declarados, valores de verdad como marca de verificación, valores de varias líneas con sus saltos. Si un valor no encaja con su tipo, la celda muestra su texto original y se señala con color en lugar de sustituirse.

A partir de **2000 registros** la vista muestra un extracto e indica debajo de qué lo es. Es una ventana y no un recorte silencioso: usted ve que hay más. El límite se ha medido, no decretado — hasta ahí la tabla aparece sin espera perceptible.

En la **exportación portátil**, en cambio, la tabla está completa, sin ventana. Un archivo que usted entrega no debe ocultar nada: el destinatario no tiene la aplicación y no vería que falta algo.

Los registros no se editan en esta vista, sino en su **formulario**, que describe la sección siguiente; el botón al comienzo de cada fila lo abre. El archivo de tabla es almacenamiento técnico — sigue siendo legible a mano y, en caso de emergencia, corregible a mano, pero en el funcionamiento normal usted no trabaja dentro de él.

## Editar registros en el formulario

Cada registro tiene un **formulario**: una página propia que muestra sus campos uno debajo de otro, en el orden de la definición, cada uno con su etiqueta. La aplicación lo genera a partir de la definición de la tabla; no hay nada que construir. En el formulario usted crea registros, los modifica y los elimina.

### Abrir y crear

Un registro existente se abre con el botón **«Abrir registro»** al comienzo de su fila, delante del botón de los justificantes de cambio, tanto en la vista de lectura como en el modo En vivo. Con el teclado, la flecha izquierda lleva a él desde el botón de los justificantes.

Desde el resultado de una consulta de registros, un clic en un registro o en un enlace abre igualmente el formulario (página [Consulta Perspective](frontmatter-query.md)). Este muestra el estado guardado, aunque la consulta muestre uno sin guardar. En un formulario de lista, el clic abre el formulario que nombra la lista (sección «Formulario de lista»). Un enlace a un registro en el texto de un documento (sección «Enlace a un registro concreto») y un resultado de registro de la búsqueda sobre el área (sección «Localizabilidad: búsqueda y enlaces») abren igualmente el formulario. Si el registro pertenece a una tabla en forma de fichero, estos clics abren el documento de la ficha en lugar del formulario; la fila de un formulario de lista sigue siendo el camino al formulario (sección «Forma de fichero»).

Tres caminos crean un registro nuevo:

- el botón **«Nuevo registro»** debajo de cada tabla, también debajo de una vacía,
- el botón **«Nuevo registro»** en la fila de cada tabla del resumen de la base de datos,
- el comando **«Nuevo registro en la tabla activa»** de la paleta de comandos. Actúa sobre el archivo de tabla de la pestaña activa; si allí no hay ninguno abierto, la barra de estado lo indica.

El formulario se abre como pestaña propia cuyo título nombra el archivo y el registro. Hay uno por ventana: si usted abre otro registro, la misma pestaña lo muestra. Si la edición en curso aún no está guardada, el formulario pregunta antes si debe descartarse.

Un registro nuevo recibe su identificador interno ya al abrirse el formulario: figura en la cabecera, y el nivel de crecida `lastId` de la tabla ya está actualizado. Los campos aparecen vacíos, y el registro solo llega al archivo con el primer guardado.

### Leer y editar

El formulario se abre **en modo de lectura**. Los valores aparecen como texto, un valor de verdad como marca de verificación, y un campo obligatorio está señalado como tal. La cabecera lleva las acciones **«Editar»**, **«Eliminar»** y **«Justificantes»**; la última abre los justificantes de cambio del registro.

Detrás de ellas está la acción **«Mostrar en el documento de tabla»**. Abre el archivo de tabla y pone a la vista la fila del registro, también cuando el registro está en un archivo siguiente: en la vista de lectura la visualización se desplaza hasta su fila, siempre que esté entre los 2000 registros que muestra; en las vistas En vivo y Código el cursor queda en esa fila. En un registro nuevo falta la acción, porque el registro todavía no está en el archivo.

**«Editar»** convierte cada campo en una entrada con la forma de su tipo:

| Tipo | Entrada |
| --- | --- |
| `string`, `link`, `record` | entrada de texto de una línea, en `record` con ayuda de valores |
| `multiline` | entrada de texto de varias líneas |
| `number`, `date`, `time` | entrada de un número, una fecha o una hora |
| `boolean` | casilla de verificación |

Un valor que no encaja con su tipo recibe en su lugar la entrada de texto simple, para que usted vea y corrija lo que figura en el archivo; una entrada numérica lo descartaría si no en silencio.

En lectura, el formulario muestra un valor sin su comentario privado. Al editar, la entrada lo contiene junto con el comentario para que se conserve; un número, una fecha o una hora con comentario recibe para ello la entrada de texto simple. La casilla de verificación conserva el comentario al cambiarla.

**«Guardar»** escribe el cambio y vuelve a la lectura, **«Descartar»** vuelve sin escribir nada al estado leído. Solo se escriben los campos que usted ha cambiado. Si no ha cambiado nada, no hay nada que guardar, y la barra de estado lo indica.

Si un registro no se puede editar según la condición de su tabla, faltan **«Editar»** y **«Eliminar»**, y una frase en el formulario indica el motivo, con el texto de aviso de la condición si lo tiene. Si su rol no permite modificar, falta «Editar» y la frase nombra el rol; si no permite eliminar, falta «Eliminar» (sección «Permisos»).

### Campos de referencia y ayuda de valores

Un campo de tipo `record` muestra al leer la forma de visualización de su destino y su identificador, por ejemplo `Umberto Eco (r-00007)`, aunque en el archivo figure la forma corta `r-7`. Si el valor no da con exactamente un registro de la tabla de destino, un aviso en el campo lo indica.

Al editar, el campo ofrece una **ayuda de valores**: una lista de los registros de la tabla de destino, cada uno con su forma de visualización y su identificador. Escribir acota la lista, una selección introduce el identificador, y la tecla Esc cierra la lista. Si coinciden más de cincuenta entradas, la lista indica cuántas más hay.

No es obligatorio elegir. Una forma corta del identificador o un valor de la clave funcional de un solo elemento introducido a mano se mantiene, y al guardar la aplicación escribe en su lugar el identificador completado, como describe la sección «Relaciones entre tablas». Si la definición no nombra ninguna tabla de destino o esta no existe, el campo es de solo lectura.

### Avisos y cambios de otros

Si la aplicación rechaza un cambio, no se escribe nada; el formulario sigue en edición, y lo que usted ha introducido se mantiene. Cada aviso está donde le corresponde. Si afecta a un campo, figura en ese campo, el campo queda señalado, y el primer campo afectado recibe el foco. Una regla incumplida bajo `checks` señala todos sus campos y figura en la cabecera del formulario, al igual que todo aviso que no pertenece a ningún campo, por ejemplo el de la protección contra la eliminación.

Ya al leer, el formulario señala con un aviso en el campo un valor que no encaja con su tipo, que incumple una regla de campo o que falta siendo obligatorio.

Si alguien ha modificado el registro desde que el formulario lo leyó, por ejemplo a mano en el archivo de tabla, la aplicación no guarda por el momento. El formulario muestra entonces el bloque **«El registro se ha modificado entretanto»** con dos caminos:

- **«Volver a cargar»** descarta su edición y muestra el estado encontrado.
- **«Guardar de todos modos»** escribe su versión. Un justificante del tipo **Modificado desde fuera** retiene la diferencia encontrada, de modo que nada desaparece sin que se note.

También el segundo camino comprueba todas las reglas de la tabla; con él no se puede eludir ninguna regla.

### Eliminar

**«Eliminar»** pregunta primero: **«¿Eliminar este registro?»** Con **«Sí, eliminar»** el registro se elimina y el formulario se cierra; **«No»** lo deja todo como está. Un registro al que todavía apunta una columna de enlace tampoco se puede eliminar aquí. Qué registros remiten a él lo muestra de antemano el uso descrito más abajo. Un workflow elimina un registro con `db-delete`, solo en un inicio a mano y tras una confirmación (página [Workflows](workflows.md), sección «Comandos de base de datos»).

### El formulario como archivo

El formulario generado se puede diseñar. La acción **«Guardar formulario como archivo»** en la cabecera del formulario lo escribe como documento corriente junto al archivo de tabla, con el nombre de este seguido de ` Form`, para `Clientes.md` por tanto `Clientes Form.md`. Un archivo existente con ese nombre nunca se sobrescribe. El archivo nuevo empieza con la versión generada:

```markdown
---
title: Clientes Form
db-form:
  table: Clientes
---

# Clientes

**Nombre:** {{field:nombre}}

**Cantidad:** {{field:cantidad}}
```

El contenedor `db-form` nombra la tabla, y para cada campo figura en el texto un **marcador de campo** `{{field:<nombre>}}`. Alrededor de los marcadores todo es Markdown corriente: un título entre dos campos o una frase explicativa aparece en el formulario tal como figura en el archivo. Una barra invertida delante de las llaves convierte un marcador en texto corriente.

**Dos significados de `table`.** En el frontmatter de la base de datos, en el contenedor `db-form` como en la indicación `options.table` de una columna de referencia, `table` nombra una tabla de la base de datos. En un bloque de la [Perspective Datatable](datatable.md), en cambio, la línea `table:` da un nombre a esa misma datatable, con el que la alcanzan los diagramas y los enlaces. Solo la palabra es la misma: una datatable no es una tabla de la base de datos.

La próxima vez que se abre, el formulario muestra el texto del archivo. La cabecera indica entonces de qué archivo procede el formulario, y la acción deja de ofrecerse; el resumen de la base de datos nombra el archivo en la columna **«Formulario»**. Si se elimina el archivo, el formulario vuelve a mostrar la versión generada.

**Se muestra lo que el archivo nombra.** Un campo que el archivo no nombra no aparece en el formulario, y al guardar queda intacto; un registro nuevo solo rellena los campos nombrados. Un marcador que no es ni de campo ni de valor y un nombre de campo que la tabla no conoce se quedan como texto y se señalan, como describe la sección «Indicaciones defectuosas».

El **marcador de valor** `{{value:<expresión>}}` muestra un valor que el formulario calcula a partir de los campos del registro mostrado, por ejemplo `{{value:cantidad * precio}}` para el importe de una posición o `{{value:lent + dur(14 days)}}` para la fecha catorce días después del campo `lent`. La expresión es del [lenguaje de consulta](frontmatter-query.md), como en una regla de comprobación: nombra los campos por su nombre, un campo de fecha cuenta como fecha, y rigen las mismas operaciones y funciones. El valor aparece como en una consulta de tabla, un número por ejemplo como `7.5`, una fecha como `2026-10-15`, una duración como `10d` y un valor booleano como `true` o `false`. Al editar, el formulario lo vuelve a calcular con cada entrada, sin guardar. El valor en sí nunca se guarda; no es un campo del registro.

Si la expresión no da ningún valor para un registro, por ejemplo porque un campo está vacío, el lugar queda vacío y marcado; una información emergente lo indica, y no se señala nada. Una expresión no válida, por ejemplo con una errata, deja también el lugar vacío y se señala con su línea en la cabecera del formulario; el resto del formulario sigue siendo utilizable.

**El valor se integra en la frase** cuando el marcador está dentro de una línea de texto: `Vence el {{value:lent + dur(14 days)}}` muestra «Vence el 2026-10-15» en una sola línea. Si el marcador está solo en su línea, el valor recibe una línea propia. Un marcador de campo siempre está en una línea propia.

**Secciones condicionales.** Una sección entre las marcas `{{when:<condición>}}` y `{{end}}` solo aparece si se cumple la condición. Ambas marcas están solas en su línea; por eso una sección abarca párrafos enteros, títulos, tablas, listas y los marcadores que contienen, nunca medias líneas. La condición es una expresión del [lenguaje de consulta](frontmatter-query.md) sobre los campos del registro mostrado, como en una regla de comprobación: `{{when:onloan}}` muestra la sección para un libro prestado, `{{when:pages > 500}}` para uno grueso. Las secciones pueden anidarse; una interior solo aparece si también aparece la exterior. Al editar, una sección aparece y desaparece con cada entrada, sin guardar; en modo de lectura rige el estado guardado.

```markdown
**On loan:** {{field:onLoan}}

{{when:onloan}}
## Out on loan

**Loan note:** {{field:loanNote}}
{{end}}
```

**La condición solo actúa sobre la visualización, nunca sobre el valor.** Un campo de una sección oculta conserva su contenido y se guarda con el resto; la condición no lo exime ni del guardado ni de las reglas de comprobación. Si una regla rechaza un campo así, el mensaje figura en la cabecera del formulario y nombra el campo; la sección sigue oculta. No hay rama «si no» ni bucles: un caso contrario se escribe como una segunda sección con la condición negada, por ejemplo `{{when:NOT onloan}}`. Una barra invertida delante de las llaves convierte también una marca en texto corriente.

**Rutas de referencia.** Los marcadores de valor y las condiciones leen también, a través de un campo de referencia, los campos del registro referenciado: en un formulario de préstamos, `{{value:book.title}}` muestra el título del libro prestado, y `{{when:book.onloan}}` muestra una sección mientras el libro está marcado como prestado. Antes del punto va el campo de referencia y detrás un campo de la tabla de destino. La aplicación calcula una ruta así tras un breve retraso, y hasta la respuesta se mantiene el valor anterior; al editar, la ruta sigue cada entrada, también la elección de otra referencia, sin guardar. Si la referencia está vacía o no corresponde a ningún registro, el lugar queda vacío y marcado, sin aviso, y una sección queda oculta. Si la ruta no nombra ningún campo de referencia de la tabla o ningún campo de la tabla de destino, el lugar queda igualmente vacío, y el formulario la señala con su línea en la cabecera.

**Posiciones.** El marcador `{{list:<archivo de consulta>}}` muestra en el formulario los registros de otra tabla que apuntan al registro mostrado, y los guarda junto con él; la sección «Posiciones en el formulario» lo describe.

**Archivo de formulario y plantilla.** Un archivo de formulario parece una [plantilla](templates.md), porque ambos escriben sus marcadores entre llaves dobles, y sin embargo hace otra cosa. Una plantilla se aplica una vez: `{{date}}` se sustituye por la fecha al crear un archivo, y después allí hay texto. Un archivo de formulario nunca se aplica: el formulario resuelve `{{field:Name}}` y `{{value:cantidad * precio}}` en cada visualización según el registro mostrado, y el archivo conserva sus marcadores. Por eso un archivo de formulario va junto a su tabla y no en la carpeta de plantillas.

### Tras el reinicio

Si la restauración de sesión está activada (Ayuda → Restaurar sesión) y el formulario está abierto al salir, vuelve en el siguiente inicio: a su lugar entre los documentos abiertos de su columna, con el mismo registro en el mismo archivo de formulario. Si era el documento mostrado en su columna, vuelve a serlo. Un registro nuevo que aún no se ha guardado no vuelve. El recorrido de «Atrás» empieza de nuevo tras el reinicio.

**Si el registro ya no existe**, por ejemplo porque se eliminó entre la salida y el reinicio, el formulario no desaparece. Muestra la nota de que el registro ya no existe en su tabla y de que el formulario permanece abierto hasta que lo cierre, y lleva en la cabecera la acción **«Abrir la tabla»**, que abre el archivo de tabla.

**Si la base de datos está desactivada al iniciar**, el formulario no vuelve, pero su entrada no se pierde: queda en reposo y se conserva también a lo largo de otros reinicios. Tras activarla, el formulario vuelve a su lugar en el siguiente inicio. Si su columna no contenía más que el formulario, vuelve en la columna restante, detrás de sus documentos.

### Varios formularios y el formulario predeterminado

Una tabla puede tener varios archivos de formulario, por ejemplo uno detallado y uno breve. Cuál aparece al abrir un registro, el **formulario predeterminado**, lo fija la indicación `form` en la definición de la tabla, con el nombre del archivo de formulario sin extensión, como el destino de un enlace wiki:

```yaml
db-table:
  form: Clientes Form
  fields:
    - name: Nombre
      type: string
```

Sin la indicación se aplica el primer archivo de formulario de la tabla según la ruta, y si no hay ninguno, el formulario generado; un único archivo de formulario funciona, por tanto, sin indicación alguna. Los demás archivos de formulario siguen siendo formularios de la tabla: un enlace desde un formulario lleva a ellos, como describe la sección siguiente.

En el resumen de la base de datos, la columna **«Formulario»** nombra el formulario predeterminado de cada tabla y detrás el número de los demás archivos de formulario, por ejemplo «+1 más». Si el formulario predeterminado se elimina o se renombra sin actualizar la indicación, el resumen lo señala, y vuelve a regir la regla sin indicación.

### Cambiar entre formularios

Un enlace en el texto de un archivo de formulario, como enlace wiki tal como `[[Clientes Breve]]` o como enlace Markdown, actúa en el formulario según su destino:

- Si el destino es **otro archivo de formulario de la misma tabla**, el formulario muestra el mismo registro en ese formulario.
- Si el destino es **el archivo de formulario de otra tabla**, una frase bajo la cabecera indica que para ello falta un registro; no se abre ni se crea nada.
- Si el destino es **un registro**, como enlace wiki tal como `[[Clientes#^r-00002]]`, el formulario muestra ese registro en el formulario predeterminado de su tabla. Si el enlace no coincide con ningún registro de forma unívoca, abre el archivo de tabla; un enlace Markdown a un archivo de tabla lo abre como documento.
- **Cualquier otro enlace** abre su documento, como en toda la aplicación.

Un **campo de referencia** relleno se puede pulsar en modo de lectura: un clic abre el registro referenciado en el formulario predeterminado de su tabla. Si el valor no coincide con ningún registro, una frase bajo la cabecera lo indica, y el formulario se queda donde está. Un campo de referencia vacío no se puede pulsar, y al editar el campo sigue siendo la entrada con ayuda de valores.

Cada cambio a través de un enlace, de un campo de referencia, de un enlace a un registro en el texto o de «Usado por» recuerda el registro del que procede. **«Atrás»** encima del título en la cabecera vuelve a él en su formulario, también a lo largo de varios pasos; sin paso anterior, el botón no aparece. Si abre un registro desde fuera, por ejemplo desde su fila o desde el resumen, el recorrido empieza de nuevo, y cerrar el formulario lo termina. Si la edición no está guardada, el formulario pregunta antes de cada cambio, también antes de «Atrás»: **«Descartar»** cambia, **«Seguir editando»** se queda con todas las entradas.

## Guardado por la aplicación

Los registros se crean, se modifican y se eliminan en el formulario que describe la sección anterior. Este guarda por un camino de la aplicación que es el mismo para cada cambio en los registros; lo que describe esta sección vale por tanto para cada uno de ellos.

Cada cambio pasa por un camino que lo comprueba antes de escribir. Un valor que no encaja con el tipo de su campo se rechaza, igual que un campo vacío que exige un valor. En ambos casos no se escribe nada.

A ello se suman las reglas de la definición de la tabla, descritas en las secciones anteriores. Un cambio también se rechaza si

- el **rol** propio no permite la operación en la tabla (sección «Permisos»),
- después una **clave funcional** quedaría asignada dos veces,
- un **enlace** no da con ningún registro o da con más de uno, o falta su tabla de destino,
- se quiere eliminar un registro al que todavía **se remite**,
- un valor o un registro incumple una **regla de comprobación**,
- se cambia un **campo** que está bloqueado según su propia condición,
- un registro **no es editable** según la condición de su tabla, o
- las tablas del área **aún no se han leído por completo** y el cambio establece un enlace o elimina un registro.

La aplicación comunica juntos los motivos que proceden de estas reglas, no solo el primero.

**Un guardado se aplica entero o no se aplica en absoluto**, aunque afecte a varias tablas y a varios archivos: después están todos sus cambios o ninguno. Escribe sus justificantes de cambio en la misma operación, y todos los justificantes de una operación llevan el mismo **identificador de operación**.

Antes de que las nuevas versiones de los archivos surtan efecto, la aplicación las escribe de forma definitiva en el soporte de datos. Por eso, un corte de corriente o una conexión de red interrumpida no deja ninguna operación a medias. (En Linux esto rige con una salvedad: allí la aplicación no escribe de forma definitiva las entradas de carpeta por separado, de modo que un corte de corriente justo en el momento del guardado puede dejar la operación a medias hasta la próxima apertura del área.) Esto lleva tiempo: un guardado dura aproximadamente una décima de segundo en un disco local, y entre un cuarto de segundo y medio segundo en una unidad de red.

Quien lee al mismo tiempo, mientras un guardado está en curso, puede ver un estado intermedio, por ejemplo la cabecera de una factura sin sus líneas. Es un caso conocido y aceptado de forma deliberada.

Si un cierre inesperado deja un guardado a medias, la aplicación lo termina en el siguiente guardado en esta área o al abrir el área. Hasta entonces, las tablas afectadas no aceptan cambios y lo indican con un aviso. Con ello no se pierde nada.

## Justificantes de cambio

Quien crea, modifica o elimina un registro a través de la aplicación deja un rastro: junto al archivo de tabla, la aplicación mantiene un segundo archivo en el que cada uno de esos cambios figura como **justificante de cambio**. Responde a la pregunta de quién modificó qué campo, cuándo y de qué valor a qué valor. También cada cambio de la definición de una tabla deja un justificante (sección «Cambiar campos a posteriori»).

### Qué son y dónde están

Al archivo de tabla `Clientes.md` le corresponde el archivo `Clientes.mddl` en la misma carpeta. La aplicación lo crea y lo va ampliando; usted no tiene que hacer nada para ello, y no debe hacer nada en él. En una tabla en forma de fichero, cada ficha lleva su propio archivo de justificantes junto a ella (sección «Forma de fichero»). Al cambiar la forma de almacenamiento, los justificantes se conservan: la acción transfiere los justificantes de las fichas al archivo de justificantes de la tabla, y la vista de los justificantes de un registro en forma de fichero muestra también sus justificantes de la época como fila de tabla (sección «Cambiar la forma de almacenamiento»).

Conviene conocer cinco propiedades:

- **No aparece en ninguna lista de archivos** de la aplicación y no se abre como documento. Es un almacenamiento técnico junto a la tabla.
- **Solo se amplía** y nunca se reescribe. Un justificante ya escrito permanece carácter por carácter; la única operación que lo toca es la agrupación descrita más abajo.
- **Acompaña** a la tabla cuando usted le cambia el nombre o la mueve dentro de la aplicación, y va con ella a la papelera del sistema operativo cuando la elimina. Desde allí recupera ambos juntos.
- Quien lo **modifica o lo borra a mano** pierde el rastro de forma irrecuperable. No hay un segundo almacenamiento desde el que se pudiera restablecer.
- Todos los justificantes de un mismo guardado llevan **el mismo identificador de operación**. Así se sigue reconociendo en el archivo que varios cambios van juntos, por ejemplo la cabecera de una factura y sus líneas.

### La vista en el registro

En la vista de lectura y en el modo En vivo, cada fila de registro lleva al comienzo un botón **«Mostrar los justificantes de cambio»**. Un clic en él abre la página **«Justificantes de cambio»** como pestaña propia. Sin ratón, el tabulador lleva a la tabla, las flechas cambian de fila, Inicio y Fin llevan a la primera y a la última, y la tecla Intro o la barra espaciadora abre la página.

La página muestra los justificantes del registro, **el más reciente primero**. Cada uno lleva el momento en su zona horaria, el tipo (**Creado**, **Modificado**, **Eliminado**), el usuario, el equipo y, por cada campo afectado, el valor **Antes** y **Después**. Un valor que falta aparece como «no presente», uno vacío como «vacío»; ambos no son lo mismo.

Dos tipos están señalados aparte:

- **Modificado desde fuera** significa que la aplicación encontró, en su siguiente escritura propia, una diferencia que no había causado ella misma. Entonces no se conoce ningún autor, y el justificante lo dice.
- **Agrupado** significa que la agrupación ha reunido en un solo justificante un periodo de varios cambios. Indica cuántos cambios sustituye, desde cuándo abarca el periodo y qué tipos había en él.

Donde el rastro se rompe, la página lo dice en el lugar en el que salta a la vista. Hay dos situaciones. El valor anterior de un campo **difiere**, entonces el justificante no enlaza con el que lo precede. O un justificante **no se puede leer**, entonces se desconoce qué modificó, y la comprobación vuelve a empezar detrás de él. Si el archivo entero no se puede leer, la página lo dice también y deja su contenido intacto.

La página **solo lee**, en ella no se modifica nada; el botón «Actualizar» recoge el estado de nuevo. Con muchísimos justificantes muestra un extracto y escribe encima de qué es un extracto.

### La agrupación

Un archivo de justificantes crece con cada cambio. Para que no crezca sin fin, la aplicación agrupa, a partir de un umbral doble, los justificantes más antiguos de los registros muy modificados en lugar de borrarlos. Sin una indicación propia rigen **0,7 MB** para el archivo entero y **200 justificantes por registro**.

Ambos límites se fijan en cada tabla, en el frontmatter del archivo de tabla bajo la indicación `changeLog`:

```yaml
---
db-table:
  fields:
    - name: título
  changeLog:
    maxBytes: 2000000
    maxPerRecord: unlimited
---
```

`maxBytes` es el tamaño del archivo en bytes, `maxPerRecord` el número de justificantes por registro. La palabra `unlimited` desactiva el límite correspondiente. Cada indicación vale por sí sola, una indicación omitida conserva su valor predeterminado, y una indicación inutilizable se comunica como incidencia, tras lo cual también rige el valor predeterminado.

**La agrupación tiene un precio.** Un justificante agrupado indica de qué valor a qué valor llevó un periodo, cuántos cambios sustituye y si dentro de él hubo una creación o una eliminación. Ya no indica quién modificó qué y cuándo, uno por uno; esa parte del rastro ha desaparecido después. Una promesa rige sin excepción: nunca se agrupa por encima de un justificante del tipo **Modificado desde fuera**. Él termina el periodo y permanece sin cambios.

### El límite, dicho con honestidad

Un cambio que usted hace a mano en un editor sobre el bloque de registros del archivo de tabla no genera **ningún** justificante. La aplicación no lo ve en el momento en que ocurre. Una definición cambiada, en cambio, la justifica también al guardar en el editor (sección «Cambiar campos a posteriori»).

Lo que hace en su lugar: en su siguiente escritura propia compara el estado encontrado con el esperado. Si difieren, no guarda todavía el nuevo cambio, para que pueda verse la versión actual; si después se guarda de todos modos, un justificante del tipo **Modificado desde fuera** retiene la diferencia. Así no desaparece nada sin que se note. Sin embargo, el justificante no indica ni el momento ni el autor de ese cambio, porque ninguno de los dos se conoce.

**Por esta vía, los permisos solo protegen la definición.** Si guarda una definición modificada en el editor de la aplicación, la aplicación comprueba su rol (sección «Permisos»). Un cambio en el bloque de registros, en cambio, no lo comprueba allí ni frente al rol ni frente a las reglas de la tabla, y con otro editor no rige ninguna de las dos comprobaciones.

## Bloqueos

Un bloqueo procura que un registro no se edite en dos lugares a la vez, por ejemplo en dos ventanas de la aplicación. Los bloqueos y los justificantes de cambio están concebidos para preparar el acceso compartido de varias personas; ese acceso llegará con EM4us, el futuro componente de servidor. EM4me en sí es una herramienta para una persona que trabaja sola y en local. El uso de varios equipos en una misma área sobre una unidad de red no está garantizado.

### Qué se bloquea y cuándo

Se bloquea el **registro** concreto, y justo en el momento en que comienza su edición. Se libera en cuanto la edición termina, tanto al guardar como al descartar. La mera consulta no bloquea nada: de lo contrario, una lista con cientos de registros los bloquearía todos de golpe con cada vistazo.

En el formulario, la edición comienza con **«Editar»** o con **«Eliminar»**, que toma el bloqueo ya antes de su pregunta de confirmación. Termina al guardar, con **«Descartar»**, con **«Volver a cargar»**, al cancelar la pregunta de eliminación, al cambiar a otro registro y al cerrar la pestaña del formulario. Si la aplicación rechaza un guardado, el bloqueo se mantiene, porque la edición continúa. Abrir el formulario y crear un registro nuevo no bloquean nada. En un formulario de lista, la edición de una fila comienza con «Editar», el doble clic o «Eliminar» y termina con «Guardar», «Cancelar», la respuesta a la pregunta de eliminación y, a más tardar, cuando se cierra el documento, se cambia la vista o se muestra otro documento abierto; una fila nueva no bloquea nada. Una fila de la sección de posiciones de un formulario mantiene su bloqueo hasta que el formulario se guarda o se descarta.

Si una acción de la sección «Campos» del resumen cambia la **definición de una tabla**, durante ese tiempo queda bloqueada la definición, porque un cambio en las columnas afecta a todos los registros de la tabla; mientras tanto, la aplicación rechaza los cambios en registros de esta tabla. Lo mismo vale para «Ejecutar como cambio de esquema» al guardar en el editor. El simple guardado de una definición cambiada en el editor no toma este bloqueo.

### Cuando un registro ya está bloqueado

La aplicación nunca sobrescribe en silencio. Informa de **quién** tiene el registro, **en qué equipo** y **desde cuándo**, y le deja a usted dos caminos: **solo consultar** el registro o **romper** el bloqueo.

En el formulario este aviso aparece como el bloque **«El registro está bloqueado»**, y el formulario sigue en modo de lectura. **«Solo consultar»** cierra el bloque. **«Romper el bloqueo»** solo aparece cuando ha transcurrido el plazo indicado abajo, y tras romperlo lleva directamente a la edición; si el bloqueo ha cambiado entretanto, la ruptura se rechaza, y el bloque muestra los datos leídos de nuevo.

Un bloqueo ajeno solo se puede forzar cuando es **más antiguo que cuatro horas**. El plazo es deliberadamente grueso: los relojes de dos equipos pueden desviarse entre sí sin que una edición en curso parezca abandonada. Tampoco una vez transcurrido el plazo retira la aplicación por sí misma un bloqueo ajeno. Solo ofrece forzarlo, y usted decide. Aquel cuyo bloqueo se ha forzado lo sabrá en cuanto termine su propia edición.

**Titular desconocido.** Si existe un bloqueo que no indica ningún titular, por ejemplo porque se escribió de forma incompleta al crearse, el bloque lo dice exactamente así en lugar de inventar datos. También entonces usted solo puede consultar el registro, y el bloqueo solo se puede romper cuando ha transcurrido el mismo plazo.

Si **otra ventana** de esta aplicación está editando el registro, el bloque también lo dice. Allí solo se ofrece «Solo consultar», porque el bloqueo de una ventana propia no se puede romper.

### Tras un cierre inesperado

Si tras un cierre inesperado de la aplicación queda atrás un bloqueo **propio**, no le estorba a usted: la aplicación reconoce que el bloqueo procede de este equipo y que el programa que lo mantenía ya no se ejecuta, y lo asume sin preguntar. Si en cambio es una segunda ventana de la aplicación la que tiene el registro, allí cuenta como bloqueado igual que para cualquier otro.

### Lo que el bloqueo no hace

Un bloqueo es un acuerdo entre las aplicaciones que trabajan en esta área, y no una propiedad del archivo. Quien modifica el archivo de tabla a mano en un editor no ve bloqueo alguno. Por eso la aplicación comprueba además en **cada** guardado si el registro sigue tal como lo leyó, incluso cuando mantiene el bloqueo.

### La carpeta de bloqueos

Los bloqueos están como archivos pequeños en una carpeta situada en la raíz del área, de manera predeterminada `.area-locks`. Nace con el primer bloqueo, y la aplicación la lleva: no aparece en ninguna lista de archivos, ni en la búsqueda ni en las estadísticas. A diferencia de los justificantes de cambio, no retiene nada duradero. Si nadie trabaja, está vacía y puede faltar. Durante un guardado, la aplicación deposita además allí un pequeño protocolo de la operación, que vuelve a desaparecer cuando esta termina; si un cierre inesperado deja la operación a medias, el protocolo permanece hasta que la aplicación ha terminado la operación. No borre nada de ella a mano mientras alguien trabaje o haya un protocolo en ella.

El **nombre de la carpeta** lo cambia usted en **Archivo → Configuración… → Área actual → Base de datos**, en el campo **«Nombre de la carpeta de bloqueos»**. Rige lo siguiente:

- El nombre vale **para el área** y, por tanto, para todas las personas que trabajan en ella. Reside en el archivo del área y viaja con la carpeta del área.
- El nombre **debe empezar por un punto**, porque es precisamente así como la aplicación reconoce que una carpeta no pertenece al índice, a la búsqueda ni a las estadísticas. Tampoco se admiten los separadores de ruta, los caracteres prohibidos en Windows ni los nombres de dispositivo reservados como `CON`, y con ese nombre no debe haber ya otra cosa en la raíz del área.
- El cambio le cambia el nombre a la carpeta existente en lugar de crear una segunda. Solo sale bien **mientras nadie tenga un registro en edición**. En caso contrario, el aviso indica quién está trabajando, y todo queda como estaba.

## Permisos

**Los permisos evitan errores de manejo, no abusos.** Son un acuerdo de trabajo como el bloqueo y no una garantía de confidencialidad. No existe un permiso de lectura: quien puede leer los archivos del área los lee con cualquier editor y también puede modificarlos allí, sin que se consulte ningún rol. Solo se puede imponer el límite del sistema operativo, es decir, quién puede acceder a la carpeta.

Dentro de la aplicación, los permisos fijan quién puede cambiar qué. Para ello la ficha lleva **roles** con nombre, y cada rol indica por tabla qué acciones están permitidas. La separación más importante es la que hay entre mantener los datos y cambiar la definición: quien maneja una base de datos entregada para mantener sus datos no debe cambiar su esquema por descuido. Eso ayuda ya cuando una sola persona trabaja con la base de datos.

### Roles en la ficha

Los roles figuran bajo `roles` en el contenedor `db-database`, junto a ellos el rol por defecto y la asignación de nombres de inicio de sesión:

```yaml
db-database:
  name: Biblioteca
  roles:
    bibliotecario: all
    auxiliar:
      Libros: [update]
      Préstamos: [create, update, delete]
  defaultRole: auxiliar
  users:
    mstumm: bibliotecario
```

Cada rol lleva o bien la palabra `all`, o bien una correspondencia de nombres de tabla a una lista de las operaciones permitidas:

| Operación | Significado |
| --- | --- |
| `create` | crear registros |
| `update` | modificar registros |
| `delete` | eliminar registros |
| `define` | cambiar la definición de la tabla |

La palabra `all` vale en tres lugares: como valor de un rol para las cuatro operaciones en todas las tablas, como nombre de tabla para todas las tablas y como entrada de una lista para las cuatro operaciones. Una tabla que un rol no nombra no le permite nada, igual que una lista vacía. Las operaciones y los nombres de tabla valen sin distinguir mayúsculas y minúsculas, los nombres de rol tal como están escritos.

**Sin `roles` todo está permitido**, como en una base de datos sin permisos. El resumen de la base de datos muestra en el bloque de la ficha la sección **«Roles»**, con una línea por rol y sus permisos por tabla. Si un rol nombra una tabla que no existe o una operación desconocida, el rol entero cuenta como no definido; el resumen nombra cada uno de sus errores entre las incidencias.

### Qué rol rige

Bajo `users` la ficha asigna un rol a nombres de inicio de sesión, y `defaultRole` nombra el **rol por defecto** para todos los demás. Lo que cuenta es el nombre de inicio de sesión con el que usted ha iniciado sesión en el sistema operativo, el mismo que los justificantes de cambio indican como usuario. Se compara carácter por carácter: `MStumm` y `mstumm` son dos nombres. No hay una interfaz de mantenimiento; la asignación se mantiene a mano en la ficha, como la definición.

Rige la primera regla que se cumple:

1. Sin roles todo está permitido.
2. Si su nombre de inicio de sesión figura bajo `users`, rige el rol que tiene asignado.
3. Si no, rige el rol por defecto.
4. Sin rol por defecto todo está permitido.

Qué rol rige para usted lo muestra el resumen en la línea **«Rol propio»**, con el nombre de inicio de sesión tal cual: el rol asignado, el rol por defecto o «todo permitido (sin asignación)». Quien introduce una asignación copia el nombre con más seguridad desde allí. Si `users` o `defaultRole` nombra un rol que no existe, esa indicación cuenta como no definida y también se notifica.

### Comprobación al escribir

Todo cambio en registros pasa por la vía que describe la sección «Guardado por la aplicación», y allí la aplicación comprueba primero el rol, para cada registro con tabla y operación. Si falta el permiso, se rechaza toda la operación, y el aviso nombra rol, tabla y acción. También empezar un registro nuevo exige `create`: sin ese permiso la aplicación rechaza el alta, por ejemplo con el comando «Nuevo registro en la tabla activa», y la barra de estado indica el motivo. Si los permisos no se pueden determinar, porque las tablas del área aún no se han leído por completo o la ficha no se puede leer, tampoco se escribe nada, y el aviso pide volver a intentarlo en un momento. La misma comprobación vale para los comandos de base de datos de un workflow, que escriben con sus permisos (página [Workflows](workflows.md), sección «Comandos de base de datos»).

### Comprobación al guardar la definición

La definición es el contenedor `db-table` de un archivo de tabla y la ficha `db-database`. Si el guardado de un archivo cambia su definición, la aplicación exige `define`: en esa tabla para un archivo de tabla, en todas las tablas para la ficha. Esto vale al guardar en el editor, en **«Guardar como…»** sobre un archivo existente o nuevo y en la sustitución en toda el área. Si falta el permiso, no se escribe nada. Al guardar aparece el diálogo de error **«Error al guardar»** con una frase que nombra rol y tabla, y el texto queda sin guardar en el editor; la sustitución en toda el área recoge el archivo en su informe bajo **«No sustituidos»**. Cada acción de la sección «Campos» del resumen exige el mismo permiso (sección «Cambiar campos a posteriori»).

La aplicación exige el mismo permiso antes de eliminar, mover o renombrar un archivo de tabla o la ficha, por cualquier vía del programa, por ejemplo en el panel del área o mediante un workflow: en esa tabla para un archivo de tabla, en todas las tablas para la ficha. Si falta, el archivo queda sin cambios y un mensaje indica el motivo.

También un archivo **nuevo** que lleva una definición de tabla o una ficha solo se crea con `define`: al **copiar** en el panel del área, al soltar o pegar un archivo en el editor, con **«Nuevo archivo desde plantilla…»** y en la entrada de diario a partir de una plantilla. Si falta el permiso, no se crea ningún archivo, al soltar o pegar tampoco ninguna referencia en el documento, y el aviso nombra rol y tabla.

Lo que no toca la definición queda libre: el bloque de registros y el resto del texto del archivo, así como los archivos de formulario y de consulta. Otra sangría u otro orden de las indicaciones no cuenta como cambio, el orden de los campos en cambio sí, porque determina las columnas. El nivel de crecida `lastId` lo mantiene al día la propia aplicación; nunca cuenta como cambio. La lista de pasos de esquema `schemaSteps`, en cambio, sí cuenta cuando se cambia a mano.

### En formularios y resumen

Los formularios solo ofrecen lo que su rol permite; quien diseña un formulario no escribe nada en él para ello.

- En el **formulario**, sin `update` falta la acción «Editar», los campos quedan en modo de lectura, y una frase nombra el rol que no puede modificar registros de esta tabla. Sin `delete` falta «Eliminar».
- Sin `create` falta el botón **«Nuevo registro»** debajo de la tabla y en la fila de la tabla del resumen.
- Un **formulario de lista** y una sección de posiciones solo ofrecen las acciones que `allow` y el rol permiten juntos. Si `allow` permite modificar y el rol no, una información emergente de la fila nombra el rol; una fila a la que no le queda ninguna acción aparece atenuada.
- El **resumen** indica debajo de cada tabla los permisos de su rol, por ejemplo «Permisos: crear, modificar», siempre que la ficha lleve roles.

Los formularios muestran, se decide al escribir: quien desencadena una acción por otra vía queda rechazado por la comprobación anterior.

### No dejarse fuera a sí mismo

Quien cambia la ficha de modo que el rol propio no tenga `define` en todas las tablas ya no puede cambiarla después en la aplicación, ni siquiera para deshacerlo. Es la separación prevista, pero en el uso por una sola persona le afecta a usted mismo. Tres vías llevan de vuelta: abre el archivo de la ficha con otro editor y elimina o corrige allí las indicaciones de rol. Desactiva la extensión «Base de datos», corrige la ficha en la aplicación y la vuelve a activar; mientras está desactivada, el guardado no comprueba ningún rol (sección «Desactivar la base de datos»). O bien, antes de restringir roles, asigna su propio nombre de inicio de sesión bajo `users` a un rol con `define` en todas las tablas, por ejemplo un rol con `all`.

### Varias fichas

Una base de datos tiene exactamente una ficha. Si en el área hay varios archivos con el contenedor `db-database`, por ejemplo tras copiar una ficha, no se puede determinar qué roles rigen. La aplicación rechaza entonces todo cambio que exija un permiso: crear, modificar y eliminar registros, guardar una definición modificada y eliminar un archivo de tabla o una ficha. Leer y buscar siguen siendo posibles. El resumen de la base de datos nombra entre las incidencias todas las fichas con sus archivos y la salida, y la línea «Rol propio» falta mientras haya más de una. También el formulario de un registro y el formulario de lista nombran este motivo y la salida.

Para resolverlo, elimine las fichas sobrantes hasta que quede exactamente una; sus roles rigen entonces de nuevo de inmediato, sin reiniciar. La aplicación solo permite eliminar, mover o renombrar una de varias fichas si su rol tiene `define` en todas las tablas en cada una de ellas. Si falta el permiso en una de ellas, el aviso nombra el rol, el permiso y la tabla, y la ficha sobrante solo se puede eliminar fuera de la aplicación, por ejemplo en el gestor de archivos.

### Entrega y nombres de inicio de sesión en el archivo

Los roles forman parte de la definición y viajan con la ficha. La asignación bajo `users` figura en el mismo archivo: los nombres de inicio de sesión son legibles allí para cualquiera que pueda abrir el archivo, y una copia de la carpeta se los lleva. La entrega como paquete deja fuera la asignación y entrega solo los roles y el rol por defecto (sección «Entregar una base de datos»); quien copia en su lugar la carpeta del área retira antes la asignación si no debe ir con ella. En el destinatario de una copia una asignación solo coincide si su nombre de inicio de sesión es exactamente el mismo; si no, rige para él el rol por defecto o, sin él, todo está permitido.

## Comprobación de coherencia

En el guardado por la aplicación se comprueba cada cambio. Lo que llega a los archivos por otro camino, por ejemplo a mano en un editor, nadie lo comprueba por el camino, y algunas reglas no actúan en absoluto al leer. La **comprobación de coherencia** recorre por eso todos los datos e indica dónde contradicen las reglas de la base de datos. Una ficha la comprueba la aplicación también al guardarla en el editor, pero allí no rechaza nada; los hallazgos solo se informan (sección «Forma de fichero»).

Está en el resumen de la base de datos: **«Comprobar coherencia»** en la cabecera comprueba todas las tablas, **«Comprobar»** en la fila de una tabla solo esa. El comando **«Comprobar la coherencia de la base de datos»** de la paleta de comandos también comprueba todas las tablas; para ello abre el resumen. Un workflow comprueba por la misma vía con `db-check` y comunica el resultado como aviso (página [Workflows](workflows.md), sección «Comandos de base de datos»).

El resultado figura en la sección **«Comprobación de coherencia»** del resumen: la duración, por tabla el número de sus registros y hallazgos, y debajo los hallazgos con tabla, registro, campo y una frase en claro. Un clic en el registro abre su formulario. La lista muestra como mucho los primeros 500 hallazgos e indica entonces cuántos hay en total.

Se detectan:

- una clave funcional asignada más de una vez, con un hallazgo por cada registro implicado, y un identificador que figura más de una vez en la tabla;
- un enlace que no da con ningún registro, que da con varios o que apunta mediante un valor de clave a una tabla con clave de varios elementos, y una columna de enlace cuya tabla de destino falta o no está indicada;
- un valor que no encaja con su tipo, que incumple una regla de campo o que falta siendo obligatorio, y un registro que incumple una regla bajo `checks`;
- un registro con más o menos celdas que campos tiene la tabla;
- en un archivo de formulario, un campo desconocido, también en una expresión de un marcador de valor o de una condición, un marcador desconocido, una expresión no válida de un marcador de valor, una marca de sección condicional sin su pareja, una condición no válida o una tabla desconocida, y en una definición de tabla una indicación `form` que no nombra ningún archivo de formulario de esta tabla;
- en un archivo de formulario, además, una ruta que no nombra ningún campo de referencia o ningún campo de la tabla de destino, y una sección de posiciones cuyo archivo de consulta falta o no lleva `editable: true`, cuyas posiciones no tienen ningún campo de referencia o ninguno inequívoco hacia la tabla del formulario, o cuya consulta no puede completarse con la relación;
- en un archivo de consulta, una indicación inservible en el contenedor `db-query`, una acción desconocida en `allow` y una indicación `form` que no nombra ningún archivo de formulario de la base de datos; un hallazgo así nombra en la columna «Origen» el archivo en lugar de una tabla;
- en una consulta sobre registros, ya sea en un archivo de consulta, un formulario de lista o un bloque de consulta de un documento corriente, un nombre de campo que ninguna tabla de la consulta conoce, con archivo y línea, y en una vista de una tabla en forma de fichero igualmente un `this.<Name>` desconocido; el valor quedaría vacío en ese lugar, y la búsqueda solo se hace al comprobar todas las tablas;
- al comprobar todas las tablas, una indicación inservible en la ficha bajo `roles`, `defaultRole` o `users`, por ejemplo un rol con una tabla o una operación desconocida o una asignación a un rol que no existe; el resumen nombra el motivo entre las incidencias;
- en una tabla en forma de fichero, un bloque de registros, un documento de la carpeta sin identificador o con uno inservible, un documento cuya cabecera no se puede leer y que por eso falta en la tabla, un campo de un perfil de propiedades cuyo tipo difiere de la columna y una segunda tabla en forma de fichero en la misma carpeta; las fichas mismas las comprueba como registros (sección «Forma de fichero»);
- en una tabla en forma de tabla, un documento de su carpeta que lleva un identificador, como ficha que ha quedado atrás, salvo que en la carpeta haya una tabla en forma de fichero; no cuenta como registro, y el hallazgo nombra las dos maneras de resolver la situación;
- un valor en un campo llamado `db-record`, nombre reservado para el identificador de la ficha, con el nombre del archivo;
- un archivo que solo se llama como un archivo siguiente de la tabla y que por eso se omite, con su nombre, también junto a una tabla que no está repartida;
- como aviso, una tabla que lleva registros pero ningún nivel de crecida `lastId` o uno demasiado bajo; el siguiente alta se sitúa entonces por encima del identificador más alto existente y lo eleva;
- una tabla cuya definición no se puede leer; sus registros quedan entonces sin comprobar, y la comprobación continúa con las demás tablas.

**La comprobación no cambia nada.** Solo lee, y una función que limpie los hallazgos por sí misma no existe deliberadamente: cuál de dos registros con la misma clave es el correcto lo decide usted en el formulario. El resultado se mantiene mientras el resumen está abierto; tras una corrección, usted vuelve a comprobar.

La comprobación es rápida: con unos miles de registros dura unas decenas de milisegundos. Si el índice del área todavía se está construyendo, lo indica y le pide que vuelva a intentarlo en un momento.

## Uso de tablas y registros

El **uso** indica quién utiliza una tabla, un registro o un campo. Solo se lee cuando usted lo pide, y no se cambia nada.

**Para una tabla**, la acción **«Uso»** figura en su fila del resumen. Bajo «Usado por» nombra las tablas que apuntan a esta tabla con una columna de enlace, cada una con los nombres de esas columnas, y los archivos de formulario de la tabla. Si nadie la utiliza, indica «Sin uso».

**Para un registro**, la acción **«Usado por»** figura en la cabecera de su formulario mientras este está en modo de lectura. Enumera los registros que remiten a él, cada uno con tabla, campo, forma de visualización e identificador; un clic abre el formulario del registro que remite, y «Atrás» vuelve al registro mostrado. En un registro nuevo falta la acción, porque nadie puede remitir a un registro que aún no está guardado.

**La lista del registro es la vista previa de la protección contra la eliminación.** Busca exactamente igual que la comprobación al eliminar, también mediante la forma corta del identificador, mediante el valor de una clave de un solo elemento y en los archivos siguientes de una tabla. Si un registro figura en ella, el mostrado no se puede eliminar. Un registro que remite a sí mismo no aparece, porque no impide su propia eliminación. Como en la protección contra la eliminación, solo cuenta la columna de enlace; un enlace en el texto corrido, por ejemplo `[[Clientes#^r-00001]]`, no es un uso.

**Para un campo**, la vista previa de «Renombrar» y «Eliminar» en la sección «Campos» indica cada lugar que lo nombra: las indicaciones de la propia definición, las columnas de enlace de otras tablas que apuntan a la tabla mediante una clave formada por este campo, los formularios con su línea, los formularios de lista, los archivos de consulta, los bloques de consulta en documentos corrientes, `this.<Name>` en una vista de una tabla en forma de fichero y los archivos de workflow cuyas líneas de comando nombran el campo (pares campo-valor de los comandos de registro y los marcadores `{{record:…}}` y `{{db:…}}`). Un campo del mismo nombre en otra tabla no cuenta, ni tampoco el texto libre. Las consultas sobre archivos de la carpeta de una tabla en forma de fichero figuran como lugares posibles (sección «Cambiar campos a posteriori»).

## Localizabilidad: búsqueda y enlaces

La búsqueda sobre el **área** encuentra registros como resultados propios. En el panel «Resultados de búsqueda», detrás de los grupos de los documentos, cada tabla tiene un grupo propio con el nombre de la tabla y el añadido «Registros». Cada fila nombra el registro con su forma de visualización y el campo que contiene el término buscado, y muestra su valor con la coincidencia resaltada. Un clic abre el registro en el formulario predeterminado de su tabla, y en una tabla en forma de fichero el documento de la ficha. Se buscan los valores de los campos en todos los archivos de una tabla, también en sus archivos siguientes, y, en una tabla abierta, su estado sin guardar. El recuento sobre la lista cuenta juntas las coincidencias de documentos y de registros. Con la fila de reemplazo abierta se omiten los grupos de registros, porque el reemplazo en el área no escribe en los registros.

El bloque de registros mismo, en cambio, no forma parte del espacio de búsqueda de texto completo: un término que solo figura en los registros de un archivo de tabla no da ninguna coincidencia para ese documento, sino solo los resultados de registro. El texto explicativo situado encima del bloque de datos sigue siendo consultable como documento, y una coincidencia posterior a él sigue llevando al lugar correcto. El motivo está en el área y no en la tabla: el espacio de búsqueda mantiene en memoria los textos de todos los archivos Markdown y lleva para ello un tope sobre el área **entera**. Unas pocas tablas de algunos megabytes bastan para romperlo, y a partir de ahí cada búsqueda vuelve a leer del disco, también la que recorre un documento corriente. Los registros en el espacio de búsqueda no costarían, pues, su velocidad a sí mismos, sino al área entera.

Además, tres caminos llevan a los registros:

- **Buscar dentro del documento abierto.** Quien tiene delante el archivo de tabla y busca en él (predeterminado `Ctrl+F`) busca en el texto que tiene delante y encuentra sus registros sin cambio alguno. El límite anterior afecta únicamente a la búsqueda sobre el área.
- **Plantear una consulta de registros.** Un bloque `perspective-query` con `LIST RECORDS` o `TABLE RECORDS` encuentra registros por sus campos, por ejemplo todos los libros de un autor; la página [Consulta Perspective](frontmatter-query.md) la describe. Una consulta que se necesita a menudo puede guardarse como archivo de consulta (sección «Archivos de consulta»).
- **Enlazar directamente a un registro**, como se describe en la sección siguiente.

### Enlace a un registro concreto

Un enlace nombra la tabla y el identificador interno, escrito como un ancla de bloque:

```markdown
[[Personen#^r-00042]]
```

**Otras dos grafías** valen igualmente: la forma corta del identificador, `[[Personen#^r-42]]`, y la forma de visualización del registro, `[[Personen#^Anna Muster]]`. Una forma de visualización en un enlace se compone de letras, cifras, espacios y los caracteres guion bajo, guion, punto, apóstrofo, coma y paréntesis redondos; con otro carácter, por ejemplo `&`, no se resuelve. Se compara sin espacios iniciales ni finales, pero teniendo en cuenta mayúsculas y minúsculas. La aplicación no reescribe el enlace: se guarda tal como está escrito.

**La resolución sigue un orden fijo.** Si el archivo de tabla lleva un ancla de bloque con exactamente este nombre, el enlace vale para ella, y el linter advierte de que el ancla de bloque oculta un registro; del mismo modo, el clic lleva a un encabezado del mismo nombre. Si no, cuenta primero el identificador, largo o corto, y después la forma de visualización. Si varios registros llevan la misma forma de visualización, el enlace vale de todos modos, el linter lo marca como nombre de registro ambiguo, y el clic abre el archivo de tabla; el identificador lo hace unívoco.

**La lista de sugerencias ayuda a escribir.** Tras `[[Tabla#^` ofrece, detrás de las anclas de bloque del archivo, los registros de la tabla, cada uno con su forma de visualización y el añadido «Registro», como máximo 30 entradas en total. Al escribir se acota la lista por forma de visualización e identificador, y la selección escribe el identificador largo, por ejemplo `[[Personen#^r-00042]]`.

El enlace **vale** si la tabla nombrada lleva ese registro, y está roto si no lo lleva. Se comporta así como cualquier otro enlace de la aplicación. Vale también cuando el registro no está en el primer archivo de la tabla sino en uno de sus archivos siguientes: para quien lo escribe la tabla es una sola, y su reparto entre archivos no le incumbe.

La comprobación se hace contra el estado **guardado** de la tabla, como con cualquier otra ancla. Un enlace a un registro recién creado y todavía sin guardar no vale todavía, y una forma de visualización modificada solo se resuelve después de guardar.

Si un enlace vale lo muestra el [linter de Markdown](tools.md): un destino roto recibe un subrayado ondulado en el editor, es decir en las vistas Código, Dividida y En vivo. La vista de lectura pura no representa la validez; allí los enlaces válidos y los rotos se ven igual.

**Un clic abre el formulario del registro**, en el formulario predeterminado de su tabla. En una tabla en forma de fichero abre en su lugar el documento de la ficha (sección «Forma de fichero»). La acción **«Mostrar en el documento de tabla»** en la cabecera del formulario lleva a la fila en el archivo de tabla (sección «Leer y editar»). Si un enlace no coincide con ningún registro de forma unívoca, el clic abre el archivo de tabla. Fuera de un área abierta, el clic abre el archivo de tabla y pone a la vista la fila del registro. En el resultado de una consulta de registros, un clic en un registro abre igualmente su formulario.

**Un enlace en el texto no retiene el registro.** Si el registro se elimina, el enlace se rompe como cualquier otro enlace de la aplicación, y el linter lo muestra. La protección contra la eliminación la lleva solo la columna de enlace (sección «Uso de tablas y registros»).

## Archivos de consulta

Una consulta que se necesita a menudo recibe un documento propio: si lleva en su frontmatter la marca `db-query` y en su texto exactamente un bloque de consulta, es un **archivo de consulta**. El resto del texto describe la consulta y aparece como en cualquier documento.

````markdown
---
db-query:
paginasmin: 500
---

# Libros largos

Libros de más de `paginasmin` páginas, los más largos primero.

```perspective-query
TABLE RECORDS autor, paginas FROM "Libros" WHERE paginas > this.paginasmin SORT paginas DESC
```
````

- **La marca basta.** El archivo se reconoce solo por la marca, basta `db-query:` sin valor; la consulta nombra ella misma su tabla en `FROM`. La consulta puede dirigirse a cualquier nivel, tanto a archivos como a registros. Con las indicaciones `editable`, `form` y `allow` en el contenedor, el archivo se convierte en un formulario de lista, que describe la sección siguiente.
- **Abrir e incrustar.** Abierto, el archivo muestra su resultado como cualquier documento con un bloque de consulta. Otro documento lo incrusta con `![[Libros largos]]` y muestra el mismo resultado, porque `this.` se refiere entonces al archivo de consulta y no al documento que lo incrusta. Por eso no existe una consulta que lea valores del documento que la incrusta.
- **Crear.** No hay un comando propio para ello: un archivo de consulta se escribe a mano o a partir de una [plantilla](templates.md) propia.
- **Sin la marca**, un documento con un bloque de consulta sigue siendo una consulta en el texto corrido y no aparece en el resumen.
- **En el resumen** de la base de datos, cada archivo de consulta figura en la sección «Consultas» (sección «El área como base de datos»); la falta de bloque de consulta o la presencia de varios se comunica entre las incidencias (sección «Indicaciones defectuosas»).

**Dos significados de `editable`.** En la definición de una tabla, en el contenedor `db-table`, `editable` es una condición que indica para cada registro por separado si todavía puede editarse (sección «Edición condicionada»). En el contenedor `db-query` de un archivo de consulta, `editable` es un sí o un no y convierte el archivo en un formulario de lista. Ambos actúan juntos: un formulario de lista ofrece la edición solo para las filas cuyo registro cumple la condición de su tabla.

## Formulario de lista

Un archivo de consulta se convierte en **formulario de lista** cuando su contenedor `db-query` lleva la indicación `editable: true`. Muestra entonces sus registros como cuadrícula, en la que se abren, modifican, crean y eliminan filas; el resto del texto del archivo describe la lista como en cualquier archivo de consulta.

````markdown
---
db-query:
  editable: true
  form: Préstamos Form
  allow: [create, update, delete]
---

# Préstamos abiertos

```perspective-query
TABLE RECORDS libro, lector, salida, vence FROM "Préstamos" WHERE NOT devuelto SORT vence
```
````

| Indicación | Significado |
| --- | --- |
| `editable` | `true` convierte el archivo de consulta en un formulario de lista. Sin la indicación o con `false` sigue siendo un archivo de consulta corriente |
| `form` | el nombre del archivo de formulario sin extensión que abre un clic en una fila. Sin la indicación vale el formulario predeterminado de la tabla |
| `allow` | las acciones permitidas como lista de `create` (crear), `update` (modificar) y `delete` (eliminar). Sin la indicación vale solo `update`; una lista vacía no permite ninguna |

`form` y `allow` solo actúan junto con `editable: true`.

### Ver y abrir

En cada vista que muestra el resultado, es decir, en las vistas Renderizado, Dividido y En vivo, la cuadrícula ocupa el lugar de la tabla de resultados: las mismas columnas, delante la columna «Registro» y encima una línea de recuento como «Filas 1 a 50 de 120». Una página muestra 50 filas fijas; si hay más filas, **«Siguiente»** y **«Atrás»** pasan las páginas.

Un clic en una fila abre su registro en el formulario que nombra `form`, si no en el formulario predeterminado de su tabla. Si `form` nombra un archivo de formulario que no existe o que pertenece a otra tabla, el clic abre igualmente el formulario predeterminado, y el resumen muestra un aviso entre las incidencias del archivo de consulta. En una fila que se puede editar, un clic simple en una celda editable no abre el formulario, porque allí el doble clic inicia la edición; el formulario lo abren entonces la columna «Registro» y las celdas de solo lectura. Si la consulta lleva `WITHOUT ID`, falta la columna «Registro», y en una fila así solo una celda de solo lectura abre el formulario. Un enlace en una celda abre, como en todas partes, el formulario de su destino, y en una ficha su documento.

**Mirar no bloquea nada.** De lo contrario, una lista con cientos de registros los bloquearía todos con cada vistazo; solo se bloquea la fila cuya edición comienza.

Un formulario de lista lee exactamente una tabla. Solo se pueden editar las columnas que nombran exactamente un campo de esa tabla; una columna calculada, una ruta a través de un campo de referencia y `record.id` quedan en modo de lectura. Toda la lista queda en modo de lectura si está agrupada o elige una forma de visualización con `DISPLAY`: una frase lo indica, y debajo aparece el resultado como en cualquier consulta. Una consulta sobre archivos, bloques o tareas en lugar de registros y una consulta cuyos resultados proceden de varias tablas muestran la tabla de resultados habitual.

### Editar filas

Si `allow` permite modificar, la cuadrícula lleva al final de la fila la columna **«Acciones»**. **«Editar»** allí o un doble clic en la fila inicia la edición: la aplicación bloquea el registro, lee su estado actual del archivo y convierte las celdas editables en entradas con la forma de su tipo, como en el formulario. **«Guardar»** o la tecla Intro escribe, en un campo de varias líneas Mayús+Intro hace un salto de línea; **«Cancelar»** o la tecla Esc descarta. Salir de la fila sin más no guarda. Se escribe por el mismo camino que en el formulario, con todas las reglas de la tabla.

Se edita una fila cada vez: mientras está abierta, el paso de página y las acciones de las demás filas quedan bloqueados. Si se cierra el documento, se cambia la vista o se muestra otro documento abierto, la edición termina sin guardar y el bloqueo se libera.

Si la aplicación rechaza el cambio, la fila sigue en edición. Si el aviso afecta a un campo, figura en su celda; una regla sobre varios campos figura en la columna «Acciones». Si alguien ha modificado el registro desde que la fila lo leyó, aparece debajo de la fila el mismo bloque que en el formulario, con **«Volver a cargar»** y **«Guardar de todos modos»**. Si otro lugar mantiene el registro bloqueado, aparece debajo de la fila el aviso de la sección «Bloqueos». Si no ha cambiado nada, no hay nada que guardar, y la fila vuelve a la lectura.

Si un registro puede modificarse lo indica la indicación `editable` de su tabla **para cada fila**: una fila cuyo registro no se puede modificar según esa condición aparece atenuada, sin «Editar» y sin «Eliminar», y una información emergente nombra el motivo.

### Crear y eliminar

Con `create` en `allow`, junto a la línea de recuento está el botón **«Nueva fila»**. Coloca una fila vacía arriba de la página mostrada, que muestra «Nuevo» en la columna «Registro», e inicia allí la edición. El registro nuevo recibe su identificador ya ahora, como en el formulario; al archivo llega solo con **«Guardar»**, y después figura donde lo sitúa la ordenación de la consulta, posiblemente en otra página. **«Cancelar»** vuelve a quitar la fila.

Sobre una tabla en forma de fichero, «Nueva fila» crea una ficha. Lo que introduzca en la columna de la clave pasa a ser también el nombre de su archivo. El archivo y el identificador nacen solo con «Guardar», y «Cancelar» no deja ninguno de los dos. Si la clave está vacía, ya está asignada o no sirve como nombre de archivo, o si ya existe un archivo con ese nombre, no se crea nada; el aviso figura en la fila, y sus entradas se conservan. Si la tabla no tiene una clave de un solo campo, o si la clave no es una columna editable de la lista, no aparece ninguna fila nueva, y la barra de estado remite a «Nueva ficha» en el resumen. Lo mismo rige en la sección de posiciones de un formulario; allí la aplicación comprueba al guardar el formulario si el nombre está libre y es admisible.

Con `delete` en `allow`, cada fila modificable lleva **«Eliminar»**. La aplicación bloquea el registro y pregunta debajo de la fila, como el formulario: **«Sí, eliminar»** elimina, y la lista muestra después los registros sin él; **«No»** lo deja todo como está. Un registro al que todavía apunta una columna de referencia tampoco se puede eliminar aquí: el aviso figura debajo de la fila, y la fila se queda.

Sin `update` faltan «Editar» y el doble clic, y un clic en cualquier celda abre el formulario; «Nueva fila» y «Eliminar» se mantienen en la medida en que `allow` los permite.

## Posiciones en el formulario

Además de los campos de su registro, un formulario puede mostrar los registros de otra tabla que apuntan a él, por ejemplo las posiciones de una factura o los préstamos de un libro. Para ello el archivo de formulario lleva el marcador `{{list:<archivo de consulta>}}` solo en su línea, con el nombre de un formulario de lista sin extensión:

```markdown
**Título:** {{field:titulo}}

## Préstamos

{{list:Préstamos abiertos}}
```

La **sección de posiciones** muestra la cuadrícula de ese formulario de lista, limitada a los registros cuyo campo de referencia apunta al registro mostrado. Para ello la aplicación completa la consulta con esa condición; las columnas, la ordenación y las demás condiciones del archivo de consulta siguen vigentes. Si la tabla de las posiciones tiene exactamente un campo de referencia hacia la tabla del formulario, ese es el que se quiere decir; si tiene varios, `{{list:<archivo de consulta> BY <campo de referencia>}}` nombra el que se quiere decir. En medio de una línea de texto, el marcador sigue siendo texto y se señala.

**Mientras el formulario está en modo de lectura, la sección también lo está:** un clic en una fila abre la posición en su formulario. **Al editar**, la sección ofrece las acciones que permite `allow` del archivo de consulta, como la lista independiente. Una fila guardada, sin embargo, solo queda **marcada**: muestra su nuevo estado, una información emergente dice «Marcado; se guardará con el formulario.», y su bloqueo se mantiene; una fila marcada para eliminar sigue en su sitio, señalada. Una posición nueva recibe la referencia al registro mostrado sin entrada alguna, aunque ese registro se esté creando en ese momento.

**Se guarda con el formulario, todo o nada.** **«Guardar»** del formulario escribe la cabecera y todas las posiciones marcadas en una sola operación. Si una fila de la sección sigue en edición, primero se marca; si en ello se rechaza, el formulario no guarda y lo indica. Si la aplicación rechaza la operación, no se escribe nada, y todo se mantiene; el aviso sobre una posición figura en la cabecera del formulario y empieza con «Posición» y su número entre las filas marcadas. Tras guardar, todos los bloqueos quedan libres.

**«Descartar»** descarta cabecera y posiciones juntas y libera todos los bloqueos. Una fila nueva marcada puede volver a editarse, pero no retirarse por separado; solo desaparece con «Descartar». Las posiciones marcadas cuentan como edición sin guardar: antes de cambiar a otro registro, el formulario pregunta.

Si la sección no puede construirse, en su lugar figura un aviso con la línea del archivo de formulario; la sección «Indicaciones defectuosas» nombra los casos.

## Reparto de grandes conjuntos de datos

Cuando los datos superan unos **0,7 MB**, la aplicación los reparte al guardar entre varios archivos contiguos y los sigue tratando como **una sola** tabla. Usted abre el primer archivo y ve todos los registros; un enlace a un registro no nota la diferencia.

Se aplican cuatro garantías, y tres de ellas dicen lo que **no** ocurre:

- El corte se hace únicamente **entre dos registros**, nunca dentro de uno.
- Un registro **nunca cambia** de archivo. Los registros nuevos se añaden al final, no se redistribuye nada — así no se rompe ningún enlace a un registro.
- Un **reparto existente nunca se reconstruye**, aunque se haya creado con otro umbral.
- Cada archivo siguiente indica los **nombres de los campos** en su frontmatter para seguir siendo legible por sí solo. Esa lista es una ayuda de lectura y no un contrato: si contradice la definición del primer archivo, prevalece la definición, y el siguiente guardado pone la lista en orden. En un archivo de sustitución creado a mano puede faltar.

Si junto a una tabla repartida hay un archivo que solo se llama como un archivo siguiente y no lleva en su frontmatter una línea de pertenencia adecuada, la aplicación rechaza todo cambio y toda exportación de la tabla, nombra el archivo y no escribe nada; la tabla se puede seguir viendo. Si el archivo no pertenece a la tabla, cambie su nombre o muévalo; si pertenece, restablezca su línea de pertenencia. Si hay varios, el mensaje nombra el siguiente después de la corrección.

Si falta un archivo de una tabla repartida, por ejemplo porque una carpeta de red aún no se ha sincronizado por completo, la aplicación se detiene antes de escribir y nombra el archivo. Esto se aplica a los registros nuevos, a un valor de clave modificado, a añadir, mover y eliminar campos, a la actualización desde un paquete, al cambio de la forma de almacenamiento, a la importación y la exportación, y a la eliminación de un registro al que el archivo que falta podría remitir. Los registros existentes se pueden seguir viendo y modificando; un flujo de trabajo se detiene en todos los casos. La aplicación reconoce que falta el último archivo solo por la lista de archivos del archivo acompañante `.mdd` de la tabla.

Recupere primero el archivo, de la papelera o de una copia de seguridad, y colóquelo en la carpeta de la tabla; después, el mismo paso funcionará. Solo si se ha perdido definitivamente se han perdido también sus registros. En ese caso, copie la carpeta de la tabla como copia de seguridad y cree un archivo de texto con el nombre indicado que contenga solo el frontmatter con la línea de pertenencia. Para el segundo archivo de la tabla `Libros.md` la línea es `doc-part: v1|2|Libros`, entre una línea `---` antes y otra después; para otro archivo, en lugar del `2` figura el número de su nombre. Esto vale para el último archivo igual que para cualquier otro. Después, el mismo paso funcionará, y los registros nuevos vuelven a entrar en el último archivo.

El mecanismo subyacente es el mismo que en la [división de documentos grandes](document-parts.md); para los archivos de tabla solo difieren el umbral y el punto de corte.

## Forma de fichero

**La forma de fichero está pensada para registros con identidad propia, no para muchas filas uniformes.** Se elige según la naturaleza del registro, no según la cantidad: una persona, un proyecto o un cliente al que pertenecen notas y adjuntos recibe su propia ficha; los préstamos, los asientos o las mediciones se quedan en el bloque de registros. No es un almacenamiento masivo, porque cada ficha es un archivo propio, y la aplicación lee y comprueba cada una por separado.

En esta forma, cada registro está en un documento propio, la **ficha**. Sus campos están en el frontmatter, y debajo hay sitio para texto libre, imágenes y enlaces a adjuntos como en cualquier otro documento. El archivo de tabla lleva entonces solo la definición. Cómo cambia de forma una tabla existente lo describe la sección «Cambiar la forma de almacenamiento».

### El archivo de tabla de un fichero

La indicación `storage` en el nivel superior del contenedor `db-table` elige la forma:

```yaml
---
db-table:
  storage: cards
  fields:
    - name: nombre
      type: string
      required: true
    - name: nacimiento
      type: date
  key: nombre
  display: nombre
  lastId: 3
---
```

- `table` o ninguna indicación: la forma de tabla con el bloque de registros, como se describe en las secciones anteriores.
- `cards`: la forma de fichero. La escritura cuenta, `Cards` no vale. Un valor desconocido vale como forma de tabla, y la aplicación lo informa con un aviso.

El cuerpo del archivo de tabla no necesita bloque de registros; lo que hay allí es texto libre, por ejemplo una descripción de la tabla. Si aun así hay allí un bloque de registros, sigue visible y lleva el aviso de que sus filas no cuentan como registros: no aparecen en ninguna consulta y no se comprueban, y la comprobación de coherencia indica el bloque como hallazgo.

El resumen de la base de datos indica en la columna **«Almacenamiento»** «Tabla» o «Fichero» y, en una tabla en forma de fichero, el número de sus fichas, por ejemplo «3 fichas».

### Qué es una ficha

Una ficha lleva su identificador en `db-record` en su frontmatter, y junto a él los campos de la tabla:

```yaml
---
db-record: r-00001
nombre: Ada Lovelace
nacimiento: 1815-12-10
---
```

Una ficha pertenece a la tabla solo por su ubicación: está en la **misma carpeta** que el archivo de tabla. El nombre del archivo de tabla no tiene importancia; si se le cambia el nombre, las fichas siguen siendo suyas. Rigen tres límites:

- Los documentos de **subcarpetas** no forman parte de ella.
- Los **archivos de la base de datos** no son fichas: el propio archivo de tabla, otros archivos de tabla, los archivos de formulario y de consulta y la ficha de la base de datos.
- Un documento **sin identificador** no es una ficha. La comprobación de coherencia lo informa, igual que una indicación `db-record` sin identificador utilizable; no informa los documentos de la carpeta de plantillas.

Si **dos tablas en forma de fichero están en la misma carpeta**, la comprobación de coherencia lo informa en ambas, y ninguna de las dos recibe los documentos de la carpeta; una carpeta lleva por tanto como mucho una tabla en forma de fichero. Una tabla en forma de tabla en la misma carpeta no estorba. Si dos fichas llevan el mismo identificador, la comprobación informa cada una de ellas. Por eso, un campo de la tabla no puede llamarse `db-record`, en ninguna grafía: la aplicación informa de un campo así al abrir la tabla y lo deja legible, pero no guarda nada en él; si se renombra o se elimina, las fichas conservan su identificador.

### Valores en el frontmatter

Los valores de una ficha se leen según el tipo de su columna, exactamente como las celdas de un bloque de registros: un valor que no encaja con su tipo es el mismo error que en una celda. Los nombres de campo valen sin distinguir mayúsculas y minúsculas, un valor lógico se escribe `true` o `false`, y una lista se convierte en un texto cuyas entradas separan una coma y un espacio, porque una columna no conoce valores múltiples. Una referencia va entre comillas, por ejemplo `mentor: "[[Mary Somerville]]"`; sin ellas el frontmatter lee una lista anidada, y el valor se pierde. Las demás indicaciones del frontmatter, como las etiquetas, siguen siendo propiedades normales del documento. Un `%%` en el valor de un campo no es un comentario privado, porque en el frontmatter no los hay ([Construcciones en línea](inline.md), sección «Comentarios»): los caracteres y el texto entre ellos forman parte del valor, y la búsqueda en el área lo encuentra como resultado de registro. Lo que deba seguir siendo privado va en el texto libre debajo del frontmatter.

**Campos homónimos de un perfil de propiedades.** Una ficha es un documento y por eso también puede estar asignada a perfiles de propiedades. Para la base de datos solo cuenta la definición de la tabla: un campo de perfil homónimo no es un campo de la base de datos y no cambia cómo se lee el valor. Si tiene el mismo tipo que la columna, todo queda en silencio; si tiene otro, la comprobación de coherencia nombra el campo, el perfil y ambos tipos.

### Consultas y referencias

Una consulta de registros nombra la tabla en forma de fichero como fuente igual que cualquier otra tabla, por ejemplo `TABLE RECORDS nombre, nacimiento FROM "Autores"`, y lee las fichas como filas. Condición, ordenación, agrupación y rutas a través de campos de referencia rigen como en la forma de tabla, y una tabla en forma de fichero sin fichas da el conjunto vacío. También la búsqueda en el área encuentra los valores de los campos de las fichas como resultados de registro.

Una columna de referencia cuya `table` nombra una tabla en forma de fichero alcanza una ficha por su identificador o por el valor de su clave de una sola parte, como se describe en la sección «Relaciones entre tablas». Una referencia en el texto vale igualmente: `[[Autores#^r-00001]]`, la forma corta `[[Autores#^r-1]]` y la forma de visualización `[[Autores#^Ada Lovelace]]`.

**En el nivel de los archivos**, una ficha sigue siendo un documento normal: una consulta sobre archivos la incluye con su frontmatter tal como está escrito, sin interpretación según la tabla.

### Crear, cambiar y eliminar

**«Nueva ficha»** figura en el resumen de la base de datos en la fila de cada tabla en forma de fichero, siempre que su rol permita crear. La aplicación pide la clave, que pasa a ser también el nombre del archivo, y crea en la carpeta de la tabla el documento `<clave>.md`, con el identificador siguiente y un esqueleto de todos los campos de la tabla, vacíos salvo la clave; el nivel de crecida `lastId` sube. El esqueleto se crea vacío aunque la tabla tenga otros campos obligatorios: la obligación rige al cambiar, y hasta entonces la comprobación de coherencia informa el campo vacío. Si la tabla no tiene clave de una sola parte, el nombre pasa a ser solo el nombre del archivo. Se rechazan un nombre que no es un nombre de archivo válido, un nombre bajo el cual ya hay un archivo en la carpeta y una clave ya asignada; la barra de estado indica el motivo.

El comando **«Nueva ficha en la tabla activa en forma de fichero»** de la paleta de comandos actúa sobre la tabla del documento activo si este es una tabla en forma de fichero o un documento de su carpeta. Un botón **«Nuevo registro»** no existe en una tabla en forma de fichero, y el comando «Nuevo registro en la tabla activa» no crea nada en ella; su mensaje remite a «Nueva ficha».

**«Incorporar como ficha»** figura en el hallazgo sobre un documento sin identificador de la comprobación de coherencia, y el comando **«Incorporar el documento activo como ficha»** actúa sobre el documento activo. La aplicación inscribe el identificador siguiente como `db-record` y no cambia nada más en el documento; después la comprobación vuelve a ejecutarse. Un documento fuera de la carpeta, un archivo de la base de datos y un documento que ya lleva un identificador no se incorporan.

**El cambio a través de la base de datos** reescribe solo las líneas de los campos cambiados en el frontmatter. El texto libre, los enlaces a adjuntos y las demás indicaciones se mantienen carácter por carácter, una indicación que falta se añade como línea nueva, y un valor que sin comillas se leería de otro modo va entre comillas. Como en la forma de tabla, rigen todas las reglas de la tabla y la comparación con el estado leído: si alguien ha cambiado la ficha entretanto, la aplicación no guarda de momento. Si su cabecera ya no se pudiera leer tras el cambio, la aplicación no guarda y nombra la ficha. Si no se encuentra una ficha mientras en la carpeta de la tabla hay documentos con la cabecera ilegible, el aviso nombra esos documentos.

**La eliminación a través de la base de datos** mueve la ficha junto con su archivo de justificantes a la papelera del sistema operativo. La protección contra la eliminación rige como en cualquier registro: una ficha a la que todavía apunta una columna de referencia no se puede eliminar. Qué pasa con sus justificantes lo describe la sección siguiente.

### Justificantes de cambio de una ficha

Los justificantes de una ficha están en un archivo de justificantes propio junto a ella, con su nombre y la extensión `.mddl`: a `Ada Lovelace.md` le corresponde `Ada Lovelace.mddl`. Para él rige lo que describe la sección «Justificantes de cambio». No aparece en ninguna lista de archivos, solo se amplía y acompaña a la ficha cuando usted le cambia el nombre o la mueve dentro de la aplicación; la condensación sigue los límites de la tabla, es decir, su indicación `changeLog`. La página «Justificantes de cambio» de un registro muestra, en una ficha, los justificantes de este archivo.

Cuando una ficha se elimina a través de la base de datos, su rastro no se pierde con ella: antes de que la ficha y su archivo de justificantes vayan a la papelera, la aplicación añade los justificantes, junto con el justificante de eliminación, al archivo de justificantes del archivo de tabla. La página «Justificantes de cambio» los muestra después allí, filtrados por el identificador. Una ficha nueva con el mismo nombre empieza con un rastro vacío.

### La ficha en el editor y en el panel del área

**Al guardar, la aplicación comprueba la ficha**, tanto si la ha cambiado en el editor como en la barra «Propiedades», y tanto si guarda a mano, con «Guardar como» o mediante el guardado automático. La comprobación es la misma que en la comprobación de coherencia: un valor obligatorio que falta, un valor que no encaja con su tipo o infringe una regla de campo, una referencia que no alcanza ningún registro, una regla infringida bajo `checks` y una clave que ya lleva otra ficha. **Se guarda en todos los casos**: la comprobación no rechaza nada y no genera ningún justificante. Lo que encuentra aparece en tres lugares:

- La **barra de estado** indica tras guardar el número de hallazgos, con el guardado automático solo cuando los hallazgos han cambiado.
- En la barra **«Propiedades»**, cada campo afectado lleva una indicación cuya información emergente nombra el hallazgo.
- En la **vista de lectura**, la línea de cabecera lleva a la derecha una marca con el número de hallazgos, cuya información emergente los nombra todos.

Tras la corrección, indicación y marca desaparecen con el siguiente guardado. Hasta entonces los hallazgos siguen vigentes; si la aplicación vuelve a cargar la ficha tras un cambio desde fuera, los descarta, y con el fin de la sesión desaparecen. Un identificador duplicado, un campo de perfil de otro tipo y una segunda tabla en forma de fichero en la carpeta los sigue informando solo la comprobación de coherencia.

**Eliminar en el panel del área** sigue en una ficha la vía de la base de datos, y la pregunta de confirmación lo dice, con el nombre de la tabla. Si otro registro remite a la ficha mediante una columna de referencia, la eliminación no se produce: el archivo queda intacto, su documento abierto sigue abierto, y la barra de estado nombra la ficha y el motivo. En caso contrario sus justificantes pasan a la tabla junto con el justificante de eliminación, y la ficha va a la papelera con su archivo de justificantes. Si está abierta y sin guardar, la aplicación pregunta antes, como al cerrar, si debe guardarse; «Cancelar» no elimina nada. Su documento se cierra solo después de la eliminación. Si después de la pregunta se escribió algo más en él, sigue abierto como documento sin título y sin guardar, y la barra de estado lo indica; al guardar, la aplicación pide un nombre nuevo. Rigen las mismas reglas que al eliminar a través de la base de datos, también los permisos.

**Copiar en el panel del área** crea una ficha nueva a través de la base de datos. Como cualquier copia del panel del área, la copia recibe el nombre de la original con un número añadido, por ejemplo `Ada Lovelace-1.md`, y el identificador siguiente; su clave es ese nombre, y los demás campos, las demás indicaciones del frontmatter y el texto libre proceden de la original. Los justificantes de la original no la acompañan: la copia empieza con su justificante de creación en un archivo de justificantes propio. Si el nombre ya está ocupado como archivo o como clave, la aplicación toma el número siguiente. Si rechaza la creación por otro motivo, por ejemplo porque su rol no la permite, no se crea ninguna copia, y la barra de estado indica el motivo.

**Cambiar el nombre** cambia solo el nombre del archivo, no la clave. Al crear y al copiar, ambos son iguales; después pueden divergir, y la comprobación de coherencia no lo informa. Identificador, forma de visualización y referencias de la base de datos dependen del frontmatter, no del nombre del archivo, y el archivo de justificantes lo acompaña. Para cambiar la clave, se cambia el campo.

### Vistas en una ficha

Una tabla en forma de fichero puede nombrar **vistas**: archivos de consulta que la aplicación muestra debajo de cada ficha, por ejemplo los libros de un autor. La lista `views` en el nivel superior del contenedor `db-table` los nombra por su nombre sin extensión, también con carpetas delante; se comparan como en la indicación `form`.

```yaml
---
db-table:
  storage: cards
  fields:
    - name: nombre
      type: string
  key: nombre
  views:
    - Libros de este autor
---
```

La vista misma es un archivo de consulta corriente (sección «Archivos de consulta»). Puede estar en la carpeta de las fichas, porque un archivo de la base de datos no es una ficha. En su consulta, `this.` designa la ficha debajo de la cual se muestra:

```perspective-query
TABLE RECORDS paginas FROM "Libros" WHERE autor = this.nombre SORT paginas DESC
```

En la **vista de lectura**, cada vista figura bajo la cabecera y antes del texto libre, como bloque con la marca «Vista» y el nombre del archivo de consulta en su línea de título; un clic en el nombre abre el archivo de consulta. El bloque es una vista: no se puede editar, y no se escribe nada en el archivo de la ficha. El modo En vivo no muestra ninguna vista. El resultado se actualiza como cualquier consulta cuando cambian los datos; un cambio guardado en el propio archivo de consulta y una vista más en la definición de la tabla aparecen en la ficha abierta sin ningún paso adicional.

**Abierto por sí solo**, `this.` designa el propio archivo de consulta, como en cualquier archivo de consulta; la consulta de arriba no encuentra nada allí, porque el archivo no lleva ningún campo `nombre`. Lo mismo ocurre con una incrustación: si una ficha incrusta el archivo con `![[Libros de este autor]]`, `this.` designa el archivo de consulta y no la ficha. Solo la indicación `views` hace de la ficha la referencia.

El resumen de la base de datos nombra las vistas de cada tabla en la columna **«Vistas»**. Si para un nombre no existe ningún archivo o ningún archivo de consulta, aparece allí tachado, figura un aviso entre las incidencias, y debajo de cada ficha aparece en el lugar de la vista un mensaje con su nombre. Mientras el área todavía se está leyendo tras abrirla, una vista solo aparece la próxima vez que se dibuja la ficha.

### Formularios y destino del clic de una ficha

**En una ficha, el documento es la primera vista.** Un resultado de registro de la búsqueda sobre el área, un registro o una referencia en el resultado de una consulta, en las vistas Renderizado, Dividido y En vivo, y un enlace en el texto como `[[Autores#^r-00001]]` abren el documento de la ficha en la columna activa, no su formulario. Si no se puede determinar la ficha, el clic abre el formulario. En una tabla en forma de tabla, el formulario sigue siendo el destino.

El formulario rige para una tabla en forma de fichero como para cualquier otra: el formulario predeterminado, el formulario de lista sobre la tabla en forma de fichero y la sección de posiciones de un formulario cuyas posiciones son fichas. La fila de un formulario de lista y la de una sección de posiciones siguen abriendo el formulario del registro; un enlace en una de sus celdas abre en una ficha su documento. Un clic en un registro de la comprobación de coherencia abre también el formulario.

Dos acciones llevan del documento al formulario y de vuelta:

- En el formulario de una ficha figura en la cabecera **«Abrir la ficha»** en lugar de «Mostrar en el documento de tabla» y abre su documento en la columna activa. Como la acción a la que sustituye, solo se ofrece al leer y no en un registro nuevo.
- El comando **«Abrir en el formulario»** de la paleta de comandos abre el formulario de la ficha que es el documento activo. En cualquier otro documento no se puede elegir, como tampoco mientras el área todavía se está leyendo tras abrirla. Si el documento es una ficha, la entrada indica el motivo durante ese tiempo, y un atajo de teclado asignado lo comunica en la barra de estado.

### Límites de la forma de fichero

Guardar, eliminar, copiar y cambiar el nombre en la aplicación conocen la ficha. También la conocen los workflows: sus comandos de texto y de archivo no cambian los campos de una ficha, la eliminan y la copian a través de la base de datos y se detienen donde crearían o quitarían un registro saltándose la base de datos (página [Workflows](workflows.md), sección «Comandos de texto y archivos de la base de datos»). Otras vías por las que se escribe un documento no la conocen: el reemplazo en el área, la ampliación de entradas de diario y de eventos, el traslado de capítulos de un libro, la importación de un archivo JSON Canvas y cualquier cambio fuera de la aplicación, como eliminar en el gestor de archivos o editar con otro editor. Lo que le ocurre a una ficha por estas vías no lo comprueba nadie en el momento del cambio, no genera ningún justificante, y la eliminación se produce sin protección contra la eliminación y sin que sus justificantes pasen a la tabla. La comprobación de coherencia encuentra las consecuencias, por ejemplo un valor contrario a una regla, una referencia que ya no alcanza ningún registro o un documento sin identificador. También el guardado en el editor de la aplicación solo informa y no genera ningún justificante; un cambio en el frontmatter solo lo nota el siguiente cambio a través de la base de datos, que entonces no guarda de momento (sección «Justificantes de cambio»). Un archivo soltado o pegado con el identificador `db-record` no lo coloca la aplicación en la carpeta de una tabla en forma de fichero, porque allí se crearía una ficha sin comprobación; una ficha nueva se crea en la propia tabla.

## Cambiar la forma de almacenamiento

Una tabla puede pasar de la forma de tabla a la forma de fichero y volver. La acción **«Cambiar la forma de almacenamiento…»** en la fila de la tabla del resumen de la base de datos cambia solo la indicación `storage` en el archivo de tabla y escribe un justificante de cambio de la definición; no anota ningún paso de esquema. **El cambio no mueve ningún registro.** Los registros llegan a la nueva forma exportando e importando un archivo CSV (sección «Exportar e importar datos»), con sus identificadores anteriores, de modo que las referencias desde otras tablas siguen acertando. La actualización mediante un paquete nunca cambia la forma de almacenamiento; si difiere de la del paquete, la vista previa de la actualización lo nombra (sección «Entregar una base de datos»).

El camino es el mismo en ambos sentidos:

1. Elija **«Cambiar la forma de almacenamiento…»** en la tabla. El diálogo **«Cambiar la forma de almacenamiento»** muestra el mensaje descrito más abajo y ofrece **«Exportar antes la tabla…»**: exporte con ello la tabla como archivo CSV.
2. Elija **«Cambiar»**. Desde entonces, los registros anteriores dejan de contar como contenido de la tabla hasta la importación; **«Cancelar»** no cambia nada.
3. Elija **«Importar CSV…»** en la tabla y el archivo exportado, y marque en la vista previa la casilla **«Adoptar los identificadores del archivo»**. Como el archivo lleva la columna del identificador, la vista previa propone el punto decimal para sus números (subsección «Notaciones regionales»). Elija entonces **«Importar»**.
4. Compruebe el resultado: cada registro lleva su identificador anterior, y una referencia desde otra tabla apunta al mismo registro que antes.
5. Elimine los datos de la forma antigua, tras pasar a la forma de tabla las fichas que han quedado atrás, tras pasar a la forma de fichero el bloque de registros del archivo de tabla. La comprobación de coherencia los nombra.

**El mensaje antes del cambio** indica el sentido y el número de registros que dejan de contar como contenido de la tabla hasta la importación. Al pasar de la forma de fichero a la forma de tabla sigue, bajo **«Lo que la forma de tabla no conserva se pierde al importar:»**, el número de fichas por tipo:

- fichas con texto libre bajo el frontmatter;
- fichas con anclas de bloque;
- fichas a las que enlaza un documento;
- fichas con enlaces a adjuntos, contadas como enlaces a archivos que no son documentos Markdown;
- fichas cuyo nombre de archivo difiere de la clave.

En lugar de un número aparece «no se puede determinar» para los enlaces y los adjuntos si el índice del área no está listo, y para el nombre de archivo si la tabla no tiene una clave funcional de un solo elemento. Un campo de referencia de otro registro no es una pérdida, porque nombra el identificador. En ambos sentidos el mensaje dice además que el historial del documento se queda con el archivo al que pertenece y que los registros importados no lo traen, y termina con el camino en su conjunto.

**Los justificantes de cambio se conservan.** Al pasar de la forma de fichero a la forma de tabla, la acción transfiere los justificantes de cada ficha al archivo de justificantes de la tabla, y el mensaje indica el número de esas fichas; tras la importación, la vista de los justificantes de un registro muestra también esos justificantes. Al pasar a la forma de fichero, los justificantes se quedan en el archivo de justificantes de la tabla, y la vista de los justificantes de un registro en forma de fichero muestra, además de los justificantes de su ficha, también los más antiguos de su época como fila de tabla.

El cambio se **rechaza** si su rol no puede cambiar la definición de la tabla (`define`, sección «Permisos»), si el archivo de tabla tiene cambios sin guardar en un editor o si las indicaciones de `db-table` no están escritas como bloque con una indicación por línea, o si no se pueden leer los justificantes de las fichas; la aplicación indica el motivo, y no se escribe nada. Se rechaza igualmente si la tabla tiene un campo llamado `db-record`, porque ese nombre está reservado para el identificador de la ficha; cambie antes el nombre del campo (sección «Cambiar campos a posteriori»). Si la tabla ha cambiado desde el mensaje, tampoco se cambia, y el diálogo muestra el mensaje con el estado nuevo.

**Por el editor:** quien cambia a mano la indicación `storage` en el frontmatter del archivo de tabla y guarda recibe la pregunta **«Definición de la tabla modificada»** con el mismo mensaje y los botones **«Guardar»** y **«Cancelar»**. «Cancelar» es la opción predeterminada y no guarda. Tras «Guardar» se escribe el mismo justificante de la definición que con la acción; si el mismo guardado cambia también la lista de campos de modo que los valores se desplazarían, sigue después su pregunta (sección «Cambiar campos a posteriori»). **Por esta vía no se transfieren los justificantes de las fichas**; el mensaje lo dice, y se quedan en los archivos de justificantes de las fichas. Reemplazar en el área no cambia la indicación: ese reemplazo no se realiza y figura en el informe bajo «No sustituidos», con el motivo de que cambiaría la forma de almacenamiento de la tabla y de que para ello está la acción del resumen de la base de datos. Si el mismo reemplazo cambia además la lista de campos de modo que los valores se desplazarían, el informe indica el motivo del desplazamiento y no el del cambio.

## Cambiar campos a posteriori

Los campos de una tabla se pueden cambiar aunque ya contenga registros, sin que un valor se desplace o se pierda en silencio. Hay dos caminos: las acciones de la sección **«Campos»** del resumen de la base de datos, que cambian definición y datos de una vez, y el guardado de una definición cambiada en el editor, que reconoce el cambio y pregunta antes de que los valores se desplacen.

**En la forma de tabla, renombrar no toca los datos y reordenar los arrastra; en la forma de fichero es al revés.** En el bloque de registros, las celdas corresponden en orden a los campos: añadir, reordenar y eliminar cambian por eso las celdas de cada registro, renombrar ninguna. Una ficha lleva cada valor bajo el nombre de su campo: renombrar y eliminar escriben por eso cada ficha que lleva el campo, añadir y reordenar ninguna. La misma acción nombra así en la vista previa otros archivos según la forma.

### La sección «Campos» y la vista previa

En el resumen de la base de datos, la fila de cada tabla lleva la acción **«Campos»**. Abre la sección «Campos de la tabla «…»» con una fila por campo, su tipo y las acciones **«Subir»**, **«Bajar»**, **«Renombrar»**, **«Cambiar tipo»**, **«Eliminar»** y **«Hacer obligatorio»**; debajo está **«Añadir campo»**. Las mismas acciones están como comandos en la paleta de comandos, por ejemplo «Renombrar campo»; abren la sección para la tabla del documento activo.

**Cada acción muestra primero una vista previa** y solo escribe con **«Ejecutar»**; «Cancelar» lo deja todo como estaba. La vista previa indica el número de registros afectados, los archivos que se escribirán y cuántos registros existentes incumplirían por el cambio una regla que hasta ahora cumplen; a ello se suma lo que indica la acción concreta. Se ejecuta todo o nada, con exactamente un justificante y un paso de esquema (subsecciones de abajo). Mientras la acción se ejecuta, la definición está bloqueada (sección «Bloqueos»).

Una acción se rechaza si su rol no puede cambiar la definición de la tabla (`define`, sección «Permisos»), si uno de los archivos que escribiría tiene cambios sin guardar en un editor, si alguien está editando un registro de la tabla, o si la lista de campos no está escrita como bloque con una entrada por línea. El mensaje nombra el motivo, y no se escribe nada.

### Añadir y reordenar

**«Añadir campo»** pide nombre y tipo, la posición, «Al principio» o tras un campo existente, y opcionalmente etiqueta y valor predeterminado. Un nombre que la tabla ya lleva en cualquier escritura se rechaza, igual que `db-record` en cualquier escritura, porque la ficha lleva su identificador con ese nombre. **«Subir»** y **«Bajar»** mueven un campo una posición.

**Un valor predeterminado no rellena nada por sí mismo**, ni en un registro nuevo ni en los registros existentes. Si el campo nuevo lleva uno y la tabla contiene registros, la vista previa ofrece adoptarlo en los registros existentes; sin esa elección, el campo nuevo queda vacío en todas partes.

Un archivo de formulario diseñado muestra lo que nombra su archivo y no sigue un campo nuevo ni un orden nuevo; el formulario generado de una tabla sin archivo de formulario propio muestra cada campo en su posición.

### Renombrar

**«Renombrar»** pide el nombre nuevo. También se permite cambiar solo la escritura, por ejemplo de `paginas` a `Paginas`; se rechazan el nombre de otro campo en cualquier escritura, el nombre `db-record` y el nombre sin cambios. Si una regla, un formulario o una consulta nombra el campo en una expresión, el nombre nuevo debe poder leerse allí como nombre de campo, es decir, constar de letras, cifras y guion bajo.

**Lo que nombra el campo, la aplicación lo arrastra en el mismo paso:** clave, forma de visualización, reglas y condiciones de la propia definición, marcadores y expresiones de los formularios, archivos de consulta y formularios de lista, bloques de consulta en documentos corrientes, `this.<Name>` en una vista de una tabla en forma de fichero y, en los archivos de workflow, las líneas de comando que nombran el campo (pares campo-valor de los comandos de registro y los marcadores `{{record:…}}` y `{{db:…}}`). Una línea de comando que nombra un nombre de tabla que llevan varias tablas del área queda intacta. La vista previa indica cada uno de estos lugares con archivo y línea. Las consultas sobre archivos cuya fuente es la carpeta de una tabla en forma de fichero figuran allí bajo **«Lugares posibles»**: leen el nombre como propiedad de un documento, no se reescriben y hay que revisarlas a mano. Los archivos que no se pudieron leer los nombra la vista previa aparte. Los valores no cambian.

Si una ficha ya lleva el nombre nuevo como indicación propia, el renombrado no se hace, y el mensaje nombra la ficha. Si uno de los archivos nombrados ha cambiado desde la vista previa, también se rechaza; entonces hay que abrir de nuevo la vista previa.

### Cambiar el tipo

**«Cambiar tipo»** cambia el tipo de un campo **sin reescribir ningún valor**. Un valor que no es válido en el tipo nuevo se queda donde está, se marca al leer y no cuenta en los resultados derivados; la vista previa indica cuántos son. Las indicaciones del campo que no encajan con el tipo nuevo desaparecen, y la vista previa las nombra. Solo se escribe el archivo de tabla.

Al pasar a una **referencia a un registro** hay que indicar la tabla de destino, y debe existir en el área. La vista previa indica entonces los valores que no encuentran ningún registro de la tabla de destino. Con el cambio empiezan para el campo la comprobación de referencias y la protección contra la eliminación (sección «Relaciones entre tablas»); al dejar la referencia a un registro, terminan. Un cambio al mismo tipo se rechaza.

### Eliminar

**«Eliminar»** quita un campo junto con sus valores de cada registro. La vista previa indica el número de valores rellenos, en una tabla en forma de fichero el número de fichas, la pérdida de la clave funcional o de la forma de visualización si el campo las lleva, las indicaciones de la definición que nombran el campo y desaparecen con él, y las columnas de enlace de otras tablas que apuntan a la tabla mediante el valor de la clave.

**Los formularios y consultas que nombran el campo no cambian.** La vista previa los nombra, y tras la eliminación la comprobación de coherencia informa de cada uno de estos lugares. El justificante de la definición conserva los valores retirados por registro; no se pueden restaurar a partir de él. El único campo de una tabla no se puede eliminar.

### Campo obligatorio y aviso previo

**Antes de que un cambio surta efecto, la vista previa dice a quién afecta:** indica el número de registros existentes que después incumplirán una regla que hasta ahora cumplen, contados con las mismas comprobaciones que al leer y en la comprobación de coherencia.

**«Hacer obligatorio»** convierte un campo en obligatorio y solo escribe la definición; no se cambia ningún registro. La vista previa indica cuántos registros existentes quedan así fuera de las reglas. Esos registros se marcan al leer, y quien cambia uno de ellos mediante el formulario debe introducir primero el valor que falta. Se rechazan un campo que ya es obligatorio y un valor booleano, porque allí una celda vacía significa «no».

### Guardar una definición cambiada en el editor

Quien cambia la lista de campos de un archivo de tabla en el editor y guarda recibe la pregunta **«Definición de la tabla modificada»** en cuanto los valores quedarían después con otro campo o con ninguno, o los registros existentes incumplirían después una regla. Que los valores se desplacen depende de la forma de almacenamiento: en la forma de tabla se desplazan en cuanto una posición de la lista de campos lleva un campo distinto del de antes, es decir, con cada orden cambiado y con un campo insertado o quitado en otro lugar que el final; en la forma de fichero, solo con un renombrado que cambia más que la escritura. Un campo añadido o quitado al final en la forma de tabla pregunta por las reglas, porque de lo contrario a cada registro le faltaría una celda o le sobraría una. La pregunta indica los cambios reconocidos y el número de registros afectados.

Según el caso, la pregunta ofrece estos caminos:

- **«Ejecutar como cambio de esquema»** ejecuta el cambio como la sección «Campos» y arrastra los datos; antes, la ventana **«Vista previa del cambio de esquema»** muestra las mismas indicaciones que la vista previa de esa sección, con «Ejecutar» y «Cancelar». Este camino solo se ofrece para exactamente un cambio de la lista de campos, es decir, una reordenación, un renombrado, una eliminación o una inserción, si el resto del archivo no ha cambiado; de lo contrario, la pregunta nombra el motivo.
- **«Guardar solo el texto»** guarda el archivo sin adaptar los datos cuando los valores se desplazarían; no surge ningún paso de esquema.
- **«Guardar»** guarda cuando solo se ven afectadas reglas; los registros afectados se marcan después al leer.
- **«Cancelar»** es la opción predeterminada: no se guarda nada, y el documento queda abierto con todos sus cambios.

Sin pregunta, por ejemplo con una etiqueta cambiada o un campo añadido en la forma de fichero, la aplicación guarda y escribe el justificante de la definición. **«Guardado automático»** no guarda un archivo de tabla con la definición cambiada, sino que pide en la barra de estado guardarlo una vez a mano; los demás archivos los sigue guardando. «Guardar como…» pregunta igual, medido con el estado del destino. La sustitución en toda el área no pregunta: una sustitución que desplazaría valores no se hace y figura en el informe bajo «No sustituidos».

### Nivel del esquema y pasos de esquema

La aplicación registra cada cambio de la lista de campos como **paso de esquema**: cada acción de la sección «Campos», cada «Ejecutar como cambio de esquema» y cada guardado en el editor o sustitución en toda el área que añade, reordena, renombra, cambia de tipo, elimina o hace obligatorio un campo. Los pasos figuran numerados en la lista `schemaSteps` al final del contenedor `db-table`:

```yaml
db-table:
  fields:
    - name: titulo
    - name: paginas
      type: number
  schemaSteps:
    - n: 1
      op: renameField
      from: extension
      to: paginas
```

Un paso nombra lo que ocurrió y viaja con el archivo; usuario y momento no están en él, sino en el justificante. «Guardar solo el texto» no inscribe ningún paso, como tampoco un cambio de otras indicaciones como una etiqueta o un valor predeterminado. Si un paso no se puede inscribir porque la lista es errónea, la aplicación guarda de todos modos, escribe el justificante y lo dice en la barra de estado.

El número más alto es el **nivel del esquema** de la tabla; sin lista es 0. El resumen de la base de datos lo indica por tabla en la columna **«Nivel del esquema»**. Aparte, la ficha lleva la **versión del esquema** (sección «La ficha de la base de datos»), un texto del autor de la base de datos que ningún paso cambia. **Al abrir o leer un archivo nunca se aplica un paso**; la lista describe cómo surgió la definición. Sus pasos solo se aplican al actualizar mediante un paquete, que pone una copia más antigua de la misma tabla en el estado del creador (sección «Entregar una base de datos»).

### Cambios de la definición

Cada cambio de la definición de una tabla deja exactamente un **justificante** en el archivo de justificantes del archivo de tabla, por cualquier camino: en la sección «Campos», al guardar en el editor, con «Guardar como…» y con la sustitución en toda el área. En una tabla en forma de fichero está en el archivo de tabla, no en las fichas. Una mera sangría distinta no genera ninguno. Si el justificante falla, lo guardado sigue guardado, y la barra de estado lo dice.

La acción **«Cambios de la definición»** en la fila de cada tabla del resumen muestra estos justificantes, el más reciente primero, con las columnas Momento, Usuario, Tipo, Campo y Alcance. Las acciones de la sección «Campos» aparecen allí como «Campo añadido», «Campo movido», «Campo renombrado» con el nombre antiguo y el nuevo, «Campo eliminado» y «Hecho obligatorio»; el alcance indica el número de registros adaptados o «Solo la definición», el paso de esquema y, según la acción, valores predeterminados adoptados, valores no válidos o retirados y registros fuera de las reglas. La lista se lee al hacer clic; tras otro cambio, un nuevo clic trae el estado nuevo.

### Límites

- Varios cambios de la lista de campos en un mismo guardado no se pueden ejecutar como cambio de esquema. Guardado uno a uno o mediante la sección «Campos», cada uno sigue siendo posible.
- La tabla de destino de una referencia a un registro no se puede cambiar con «Cambiar tipo», porque el tipo sigue siendo el mismo.
- Un campo eliminado no se puede restaurar; sus valores solo figuran en el justificante.
- Solo la actualización mediante un paquete pone al día una copia más antigua de una tabla (sección «Entregar una base de datos»). Pone al día la definición, los registros y los justificantes de la tabla mediante los pasos de esquema y trae los formularios y archivos de consulta del paquete en su nueva versión; no pone al día sus propios formularios, consultas, vistas y demás documentos, y lo que después nombre un nombre antiguo lo informa la comprobación de coherencia.
- El renombrado no reescribe las consultas sobre archivos de la carpeta de una tabla en forma de fichero.
- Un campo obligatorio solo se puede fijar mediante la sección «Campos», no quitar.

## Exportar e importar datos

Los registros de una tabla se pueden exportar a un archivo CSV e importar desde un archivo CSV. CSV es un formato de texto sencillo que las hojas de cálculo abren y guardan: una línea por registro, con los valores separados por un separador. Ambos sentidos valen tanto para la forma de tabla como para la forma de fichero.

### Exportar

En el resumen de la base de datos, la fila de cada tabla lleva la acción **«Exportar como CSV…»**. Lo mismo hacen el comando **«Exportar tabla como archivo CSV…»** de la paleta de comandos y la entrada **Archivo → Más funciones de archivo → Exportar → Tabla de base de datos como CSV…**; estos dos preguntan primero por la tabla. El diálogo **«Exportar tabla como archivo CSV»** pregunta por el **separador**, punto y coma, coma o tabulador, y por la casilla **«Protección contra fórmulas»**. **«Exportar…»** abre la ventana de guardado, que propone el nombre de la tabla con la extensión `.csv` en la carpeta de la tabla. Cancelar en cualquiera de las dos ventanas no escribe nada.

El separador predeterminado es el separador de listas del sistema operativo si es un punto y coma o una coma (se consulta en Windows; en otros sistemas y con cualquier otro carácter rige el punto y coma en las regiones con coma decimal y en Suiza y Liechtenstein, si no, la coma).

**«Protección contra fórmulas»** viene marcada. Una celda que empieza por `=`, `+`, `-` o `@`, un tabulador o un retorno de carro recibe entonces un apóstrofo delante, para que una hoja de cálculo no la ejecute como fórmula. Esto vale para cada nombre de campo de la línea de encabezado, para cada valor de un campo de texto o de enlace y para el valor de otro campo que no sea un valor válido de su tipo. Los números válidos, también negativos como `-5`, las fechas, las horas y los valores booleanos no cambian, ni tampoco el identificador y su columna. Al importar, la aplicación quita en cada celda, también en la línea de encabezado, un apóstrofo que esté delante de uno de esos caracteres; así, un archivo de la aplicación vuelve sin cambios.

**Qué contiene el archivo:** una línea de encabezado con `db-record` en la primera columna y después los nombres de los campos en el orden de la definición, y debajo una línea por registro con su identificador en la primera columna. Los valores están en la notación de almacenamiento, tal como la tabla los guarda: números con punto decimal, una fecha como `AAAA-MM-DD`, una hora como `HH:MM`, un valor booleano como `x` o vacío. Un texto de varias líneas va entre comillas con sus saltos de línea. Los registros siguen el orden de sus archivos, en una tabla en forma de fichero el nombre de archivo de las fichas; el texto libre de una ficha bajo su frontmatter no forma parte del archivo. Se escribe en UTF-8 con una marca al principio.

Si un archivo de la tabla tiene cambios sin guardar, la aplicación pregunta: **«Exportar el estado guardado»** exporta el estado guardado sin esos cambios. Una tabla con un campo llamado `db-record` no se puede exportar, porque ese nombre pertenece a la columna del identificador; tras renombrar el campo, funciona.

### Importar

La acción **«Importar CSV…»** en la fila de una tabla, el comando **«Importar archivo CSV en una tabla…»** y la entrada **Archivo → Más funciones de archivo → Importar → Archivo CSV en tabla de base de datos…** importan un archivo CSV en una tabla; el comando y la entrada de menú preguntan primero por la tabla. **Cada línea aceptada se convierte en un registro nuevo**; la importación no cambia los registros existentes.

La importación se rechaza ya antes de elegir el archivo si su rol no puede crear registros en la tabla (sección «Permisos»), si un archivo de la tabla tiene cambios sin guardar o si la tabla tiene un campo llamado `db-record`; la barra de estado indica el motivo. Un archivo de más de 5 MB no se importa. Se leen UTF-8 con o sin marca y UTF-16 con marca; un archivo que no es UTF-8 válido se lee como Windows-1252.

**Asignación de columnas.** La primera línea del archivo es la línea de encabezado. Cada columna pertenece al campo cuyo nombre lleva, sin distinguir mayúsculas y minúsculas ni espacios en los extremos; el orden de las columnas es libre. La columna `db-record` lleva el identificador, una columna sin campo correspondiente se omite y un campo sin columna queda vacío. Si la primera línea no nombra ningún campo, nombra un nombre dos veces o si las comillas del archivo son defectuosas, el archivo no se puede importar, y la vista previa dice por qué.

**La vista previa no escribe nada.** Tras elegir el archivo, el diálogo **«Importar archivo CSV en una tabla»** muestra el separador que la aplicación ha detectado en el archivo, que se puede cambiar, la **«Asignación de columnas»**, los campos sin columna y el número de líneas que se crearían y se rechazarían, por motivo con los primeros números de línea del archivo. Cada línea pasa las mismas comprobaciones que un registro guardado por la aplicación: tipo, indicación obligatoria, reglas de comprobación, clave funcional, referencias y permiso. Una línea con más o menos celdas que la línea de encabezado también se rechaza. Si dos líneas llevan la misma clave, vale la primera y la segunda se rechaza. Una referencia puede apuntar a otra línea del mismo archivo si esta se acepta; si se rechaza, la referencia pierde su destino y su línea se rechaza también. **«Cancelar»** cierra el diálogo, y no se ha escrito nada.

**«Importar»** crea todas las líneas aceptadas de una vez, en el orden del archivo y cada una con un justificante de cambio; se escribe todo o nada. Si la tabla ha cambiado desde la vista previa, no se importa nada, y el diálogo muestra la vista previa generada de nuevo con una frase al respecto. Durante la importación el diálogo no se puede cerrar; con un archivo cercano al límite de 5 MB tarda hasta un minuto. Si la importación fracasa antes de escribir por un motivo que no está en el archivo, por ejemplo porque la tabla está bloqueada en ese momento o porque un cambio anterior aún no se ha escrito por completo, la vista previa se mantiene, el diálogo indica el motivo tras «No importado:» y es posible un nuevo intento. Si la importación se interrumpe después de que comenzara la escritura, «Importar» queda desactivado, el diálogo dice que la aplicación completa la operación por sí misma en el próximo acceso a la tabla, y «Cancelar» pasa a ser «Cerrar»; no vuelva a importar entonces, revise la tabla después.

**El informe** aparece después en el mismo diálogo, **«Informe de la importación»**: el número de registros creados y de líneas rechazadas, por motivo con los primeros números de línea. **«Guardar líneas rechazadas…»** escribe las líneas rechazadas en un archivo CSV propio; se propone el nombre de la fuente con el sufijo `-rechazadas`, junto a ella. El archivo lleva la línea de encabezado de la fuente, cada línea rechazada con su texto original y al final las dos columnas «Línea» y «Motivo». Una vez corregido se puede importar de nuevo; la importación omite las dos columnas adicionales porque no nombran ningún campo de la tabla.

### Notaciones regionales

Un archivo procedente de una hoja de cálculo suele llevar los valores en la notación de su región. La importación los lleva a la notación de almacenamiento antes de comprobarlos:

- **Número:** según el formato de los números del archivo. Con «Coma decimal», `1.234,5` pasa a `1234.5` y `1,5` a `1.5`; con «Punto decimal», `1,234.5` pasa a `1234.5`.
- **Fecha:** `DD.MM.AAAA` y `D.M.AAAA` pasan a `AAAA-MM-DD`, por ejemplo `5.3.2026` pasa a `2026-03-05`.
- **Hora:** `H:MM` y `H:MM:SS` reciben el cero inicial, por ejemplo `7:05` pasa a `07:05`.
- **Valor booleano:** sin distinguir mayúsculas y minúsculas, `ja`, `wahr`, `true`, `yes`, `oui`, `vrai`, `sí`, `verdadero`, `sì`, `vero` y `1` pasan a `x`, y `nein`, `falsch`, `false`, `no`, `non`, `faux`, `falso` y `0` pasan al valor vacío.

En estos cuatro tipos desaparecen los espacios en los extremos; un texto los conserva.

**La vista previa determina el formato de los números por archivo** a partir de las celdas de todos los campos numéricos, en este orden. Si el archivo da una pista inequívoca, rige esta, con la indicación «detectado en el archivo»: un número como `1,5` o `0,125` apunta a la coma decimal, uno como `1.5` o `0.125` al punto decimal; un número con cero inicial nunca es un número con separador de miles. Si no da ninguna pista inequívoca y lleva la columna del identificador `db-record`, procede de la aplicación y se propone «Punto decimal», con la indicación «archivo en el formato de intercambio de la aplicación»; si contiene un número como `1.234`, una línea muestra cómo se lee. Si falta la columna del identificador y el archivo contiene un número que da otro valor según el formato, como `1.234`, o si las celdas se contradicen, la vista previa no propone nada: la elección **«Formato de los números»** muestra «Elija una opción», una línea muestra el ejemplo en ambas lecturas e **«Importar»** solo funciona tras la elección. Si no, rige el formato de la región del sistema operativo, con la indicación «según la región del sistema operativo», por ejemplo en un archivo solo con números enteros. Con celdas contradictorias aparece además una indicación bajo la elección. Otra elección genera de nuevo la vista previa. La vista previa y el informe indican el número de valores convertidos de las líneas creadas.

**No se reconocen** los años de dos cifras como `05.03.26`, las fechas con barra como `03/04/2026` ni los números con signo más, con espacios como separador de miles, con símbolo de moneda o de porcentaje y en notación exponencial. Esos valores quedan como están, y su línea se rechaza si el valor no corresponde al tipo del campo. Una fecha convertida se comprueba después: `31.02.2026` se rechaza.

### Adoptar los identificadores del archivo

Si el archivo lleva una columna `db-record`, la vista previa muestra la casilla **«Adoptar los identificadores del archivo»**; no está marcada. Sin ella, cada línea recibe un identificador nuevo y la columna se omite. Con ella, cada línea recibe el identificador del archivo, con estas excepciones:

- Un identificador que ya lleva un registro de la tabla rechaza su línea, igual que un identificador con forma incorrecta y la segunda línea con el mismo identificador.
- Si el identificador pertenecía a un registro eliminado de la tabla, la línea recibe un identificador nuevo, porque el identificador de un registro eliminado no se asigna nunca por segunda vez. La aplicación lo reconoce por el justificante de la eliminación entre los justificantes de cambio de la tabla.
- Una celda vacía de la columna da a su línea un identificador nuevo.

El nivel de crecida `lastId` sube con el identificador adoptado más alto, y un identificador nuevo queda por encima de todos los existentes y adoptados. Los registros siguen en el orden del archivo. La vista previa y el informe indican el número de identificadores adoptados y el número de líneas que reciben un identificador nuevo por un registro eliminado.

### Importar en una tabla en forma de fichero

En una tabla en forma de fichero, cada línea aceptada se convierte en una ficha nueva en la carpeta de la tabla. Su nombre de archivo es el valor de la forma de visualización de la línea, es decir, del campo indicado en `display` o, sin esa indicación, de la clave funcional de un solo elemento:

- Las barras y los caracteres no permitidos en un nombre de archivo, como `:`, `*`, `?`, `"`, `<`, `>` y `|`, pasan a `_`; los espacios y puntos en los extremos desaparecen.
- Si el nombre ya está ocupado en la carpeta o entre las demás líneas del mismo archivo, sin distinguir mayúsculas y minúsculas, se añade `-2`, `-3` y así sucesivamente.
- Si falta la forma de visualización, el valor está vacío o no da un nombre de archivo válido, la ficha lleva el nombre de su identificador, por ejemplo `r-00012`.

La vista previa y el informe indican cada una de estas desviaciones con la línea, el valor y el nombre de archivo. La clave funcional procede solo del archivo, nunca del nombre de archivo.

### Límites de CSV

- El archivo lleva los valores en la notación de almacenamiento: números con punto decimal, una fecha como año-mes-día. Si una hoja de cálculo de una región con coma decimal abre el archivo directamente, puede interpretar mal esos valores. El camino fiable es su función de importación de un archivo de texto o CSV: allí indica el separador y, para las columnas numéricas, el punto como separador decimal, o importa como texto las columnas afectadas.
- **De vuelta a la aplicación:** un archivo procedente de la aplicación lleva puntos decimales. La exportación de una tabla lleva la columna del identificador y por eso se propone con «Punto decimal». La exportación de una tabla de datos no la lleva; si contiene un número ambiguo como `1.234`, la vista previa pregunta por el formato de los números, y lo correcto allí es «Punto decimal».
- El archivo solo lleva valores: la definición, las reglas de comprobación, los formularios, las consultas y los justificantes de cambio no viajan con él.
- Un archivo en un juego de caracteres de un byte distinto de Windows-1252 se lee igualmente como Windows-1252, y las letras acentuadas pueden llegar mal. Guarde antes ese archivo como UTF-8.
- La importación quita en cada archivo el apóstrofo delante de `=`, `+`, `-`, `@`, un tabulador o un retorno de carro. Un texto de un archivo ajeno que empieza a propósito por un apóstrofo y uno de esos caracteres pierde por eso su apóstrofo.
- La aplicación guarda de forma uniforme los saltos de línea dentro de un valor: un retorno de carro del archivo, solo o delante de un avance de línea, pasa a ser un salto de línea normal.
- Un salto de línea al final mismo de un valor no se conserva en la última columna de una tabla en forma de tabla: allí no se distingue de la línea en blanco entre dos registros. En cualquier otra columna y dentro de un texto se conserva cada salto de línea.

## De la tabla de datos a la tabla de base de datos

Una [tabla de datos](datatable.md) de un documento se puede convertir en una tabla de base de datos, por ejemplo cuando los datos crecen o cuando otros archivos deben hacer referencia a sus filas. El camino pasa por un archivo CSV:

1. Coloque el cursor en la tabla de datos y elija **«Exportar tabla de datos como CSV…»** en la paleta de comandos. Elija separador y protección como al exportar una tabla y guarde el archivo.
2. Cree un archivo de tabla cuyos campos lleven los mismos nombres que las columnas de la tabla de datos, es decir, los identificadores de columna y no los encabezados propios (sección «El archivo de tabla»). El resumen de la base de datos solo existe en un área de base de datos; si el área todavía no lleva la ficha de la base de datos, créela (sección «El área como base de datos»).
3. Abra **Ver → Resumen de la base de datos**, elija **«Importar CSV…»** en la tabla nueva y seleccione el archivo guardado.
4. Compruebe la vista previa: cada columna está asignada a un campo y no se rechaza ninguna línea. Si la vista previa pide elegir el formato de los números, elija «Punto decimal», porque la exportación siempre escribe con punto decimal. Elija entonces **«Importar»**.
5. Compruebe el resultado: el informe indica los registros creados, y el bloque de registros del archivo de tabla muestra cada fila de la tabla de datos como registro.

Los tipos de columna corresponden a los tipos de campo así:

| Tipo de columna de la tabla de datos | Tipo de campo de la tabla de base de datos |
| --- | --- |
| `text` | `string`, para textos más largos también `multiline` |
| `number` | `number` |
| `date` | `date` |
| `time` | `time` |
| `boolean` | `boolean` |

Ambas guardan número, fecha, hora y valor booleano en la misma notación; por eso no se convierte nada en el paso. **Las columnas calculadas no pasan:** el archivo no las contiene, y la barra de estado las nombra después de exportar. Una tabla de base de datos no lleva campos calculados (sección «Tipos de columna»); se calcula en consultas sobre los datos. También se quedan atrás la fila de agregados y el nombre de la tabla de datos. Una celda cuyo texto no corresponde al tipo de columna sale con su texto; si tampoco corresponde al tipo de campo tras la conversión, la importación rechaza su línea con un motivo.

## Entregar una base de datos

Una base de datos se puede entregar como **paquete**: un único archivo con la extensión `.em4db` que lleva las definiciones de la base de datos y, a elección, sus datos y otros documentos del área. El destinatario importa el paquete en un área sin base de datos. Si el creador exporta más tarde un estado más reciente, la misma importación pone la base de datos del destinatario en ese estado sin sobrescribir en silencio lo que el destinatario haya cambiado desde entonces. Exportar e importar no exigen un permiso propio; actualizar sí (subsección «Actualizar»).

### Exportar como paquete

En la cabecera del resumen de la base de datos figura la acción **«Exportar la base de datos como paquete…»**. El comando del mismo nombre en la paleta de comandos y la entrada **Archivo → Más funciones de archivo → Exportar → Base de datos como paquete…** hacen lo mismo, también sin documento abierto. Se exporta la base de datos del área abierta; un área sin ficha o con más de una ficha no se puede exportar.

El diálogo **«Exportar la base de datos como paquete»** nombra bajo **«Siempre incluido»** lo que lleva cada paquete y ofrece tres elecciones:

- **«Incluir datos»**: una marca por tabla, además de «Todas» y «Ninguna». Una tabla sin marca viaja con su definición y sin registros.
- **«Otros documentos e imágenes»**: los documentos e imágenes del área que no pertenecen a la base de datos. Solo viajan los archivos marcados.
- **«Justificantes de cambios»**: «sin justificantes de cambios», «con justificantes de cambios» o «con justificantes de cambios y nombres sustituidos» (subsección «Justificantes de cambio y nombres sustituidos»).

El diálogo nombra además la versión del esquema de la ficha, que la exportación adopta sin cambios, y el **estado** del paquete. En la primera exportación, la base de datos recibe un **identificador** permanente. La aplicación anota identificador y estado bajo `package` en la ficha (sección «La ficha de la base de datos»), y cada exportación posterior aumenta el estado en uno, con el mismo identificador. Por el identificador, la aplicación del destinatario reconoce que un paquete pertenece a su base de datos; por el estado, si es más reciente.

**«Exportar…»** comprueba primero lo que iría al paquete, con la comprobación de coherencia (sección «Comprobación de coherencia»). Así aparece también una referencia de una tabla con datos a una tabla cuyos datos no viajan. Si la comprobación da incidencias, el diálogo las nombra por tabla, con la frase de que quizá un destinatario no pueda importar el paquete, y la exportación solo se produce tras **«Exportar de todos modos…»**. Después se abre la ventana de guardar, que propone el nombre de la base de datos con el nuevo estado y la extensión `.em4db` en la carpeta por encima del área. Cancelar en esta ventana no escribe nada, ni siquiera en la ficha.

Se exporta el estado guardado. Si un archivo de la base de datos lleva cambios sin guardar, el diálogo lo dice, y faltan en el paquete. Solo la ficha debe guardarse antes, porque la exportación anota en ella identificador y estado. Si el paquete supera un límite del formato de paquete, por ejemplo el número de archivos o su tamaño, no se escribe nada; entonces ayuda elegir menos documentos, imágenes o datos adicionales. Si no se puede escribir el archivo del paquete, el estado ya está asignado en la ficha, y la próxima exportación recibe el siguiente. El informe **«Paquete exportado»** nombra el archivo del paquete y el estado, el número de tablas con y sin datos, de registros, de otros documentos y de imágenes.

### Qué viaja con el paquete

| Parte | En el paquete |
| --- | --- |
| Ficha con roles y rol por defecto | siempre |
| Asignación de nombres de inicio de sesión bajo `users` | nunca |
| Definición de cada tabla con sus pasos de esquema, también en forma de fichero | siempre |
| Registros de una tabla, en forma de fichero sus fichas | a elección por tabla |
| Formularios y archivos de consulta de la base de datos | siempre |
| Justificantes de cambio | a elección, solo para tablas cuyos datos viajan |
| Otros documentos e imágenes del área | a elección por archivo |
| Carpeta de bloqueos, `Area_Database.mdda`, `Area_Package.mdda` y los demás archivos de la aplicación en el área | nunca |

La ficha viaja sin la asignación bajo `users`: los nombres de inicio de sesión se quedan con el creador, los roles y el rol por defecto viajan con ella. Un paquete no admite otros archivos que documentos e imágenes.

### Importar un paquete

La acción **«Importar paquete…»** en la cabecera del resumen, el comando **«Importar paquete de base de datos…»** y la entrada **Archivo → Más funciones de archivo → Importar → Paquete de base de datos…** importan un paquete en el área abierta. El comando y la entrada de menú están disponibles también en un área sin base de datos; es el caso habitual, porque en un área cabe exactamente una base de datos. Si el área ya contiene otra base de datos, la importación se rechaza. Si su ficha lleva el identificador del paquete, la importación se convierte en una actualización (subsección «Actualizar»).

La vista previa **«Importar paquete»** nombra la base de datos, la versión del esquema, el estado del paquete y el momento de la exportación, la forma de los justificantes de cambio, los roles y el rol por defecto, los archivos que se crean y los registros por tabla. **No se escribe nada antes de hacer clic en «Importar».** Solo se crean archivos nuevos; los existentes quedan sin cambios: si el área ya contiene un archivo con un nombre del paquete, no se importa nada. Un documento del paquete coincide entonces con cualquier documento del mismo nombre en el área, en cualquier carpeta y sin distinguir mayúsculas y minúsculas. Solo el archivo `Area_Database.mdda`, en el que la aplicación cuenta sus operaciones, se sigue contando si ya existe. La aplicación reparte una tabla muy grande en varios archivos; la vista previa no nombra uno por uno los archivos de continuación. Si el nombre de un archivo de continuación ya está ocupado en el área, la importación se detiene al escribir, quita lo que ha creado, en la medida en que no haya cambiado, y deja sin cambios el archivo existente. Se rechazan igualmente un paquete cuyos registros infringen las reglas de su tabla y un archivo que no es un paquete legible, por ejemplo porque está dañado o lleva una versión más reciente del formato de paquete. La vista previa rechaza también un paquete con valores en un campo llamado `db-record`, porque ese nombre está reservado para el identificador de la ficha; el creador cambia el nombre del campo y vuelve a exportar el paquete. Lo mismo vale para un paquete en el que se omitiría un archivo siguiente de una tabla. Los avisos de la comprobación que no impiden la importación los nombra aparte la vista previa.

La asignación de nombres de inicio de sesión no viene: tras la importación nadie tiene asignado un rol propio, tampoco usted. Para todos rige el rol por defecto del paquete; si no lleva ninguno, todos pueden hacerlo todo. Quien quiera actualizar después necesita un rol con `define` en todas las tablas (subsección «No dejarse fuera a sí mismo»).

La importación se hace en tres pasos: primero los archivos, después los registros, por último los roles. Si falla la inscripción de los registros, la aplicación mueve a la papelera los archivos creados, en la medida en que no hayan cambiado. Si una importación queda incompleta, por ejemplo tras un fallo o porque no se pudieron establecer los roles, figura en el resumen de la base de datos, antes que todo lo demás, un aviso con las acciones correspondientes **«Deshacer la importación»**, **«Establecer los roles del paquete»** y **«Quitar el aviso»**. Mientras figure, el área no admite ningún otro paquete. Si solo faltan los roles, hasta entonces todos pueden hacerlo todo en el área.

### Origen de los campos entregados

Cada campo que entrega un paquete lleva en la definición la indicación `origin: package`; un campo propio no lleva ninguna. El resumen de la base de datos nombra en el bloque de la ficha la línea **«Origen»** con el paquete, la versión, el estado y el momento de la importación, y la sección «Campos» muestra un campo entregado con la marca **«entregado»**. La aplicación guarda el estado entregado en el archivo `Area_Package.mdda` en la raíz del área; frente a él, una actualización posterior reconoce lo que usted ha cambiado desde entonces. Un campo entregado se cambia como cualquier otro; al renombrarlo, cambiar su tipo o eliminarlo, la vista previa indica que una actualización posterior del paquete notificará ese cambio. Cada registro entregado que trae su identificador recibe al importarse un justificante de cambio del tipo «Importado del paquete»; lo que figura antes lo ha traído el paquete.

### Actualizar

Si el creador exporta un estado más reciente, el destinatario importa el nuevo paquete por el mismo camino en el área en la que está la base de datos. Como la ficha lleva el identificador del paquete, se abre el diálogo **«Actualizar base de datos»**. Nombra el estado del paquete y el estado importado, los campos nuevos y renombrados, las tablas nuevas, los avisos y los demás cambios. No se escribe nada antes de hacer clic en **«Actualizar»**. **Un estado más antiguo o igual no se importa**, como tampoco un paquete cuyos pasos de esquema no continúan los entregados antes, porque entonces no es sucesor del estado importado. También aquí la vista previa rechaza un paquete con valores en un campo llamado `db-record` antes de escribir nada (subsección «Importar un paquete»).

La actualización aplica los pasos de esquema añadidos desde el estado importado, en las dos formas de almacenamiento y en todos los registros. Rige lo siguiente:

- Los **campos propios** en una tabla entregada se quedan con sus datos.
- Los **cambios propios** en un campo entregado no se sobrescriben en silencio. Si el creador cambia un punto que usted ha cambiado, o un campo que usted ha eliminado, surge un aviso.
- Un **campo que el creador ha retirado** se queda con usted, con sus datos, como campo propio.
- Las **indicaciones sin paso de esquema**, como la etiqueta, el valor predeterminado, la regla de comprobación, la posibilidad de edición, el formulario predeterminado y las vistas, y los **roles** siguen una regla: sin cambiar por usted, llega la nueva indicación; cambiada solo por usted, se queda la suya; cambiada por ambos, decide usted. La asignación de nombres de inicio de sesión queda sin cambios.
- Los **formularios y archivos de consulta** que usted no ha cambiado se sustituyen por la nueva versión, y los nuevos se añaden. Si ha rehecho uno, elige entre **«adoptar la versión nueva»**, la opción predeterminada, y **«conservar mi versión»**; la otra versión queda luego como copia con un número añadido en la misma carpeta. Si conserva su versión, la próxima entrega la vuelve a avisar. Si un formulario queda al lado como copia, la vista previa nombra bajo «Formularios predeterminados» qué formulario se registra como formulario predeterminado. Un archivo que usted ha retirado no se vuelve a crear.
- Una **tabla, un formulario o un archivo de consulta que el creador ha retirado** se queda con usted con sus datos y ya no se actualiza. Los campos de una tabla así conservan la marca «entregado» en la sección «Campos».
- **La forma de almacenamiento nunca cambia con la actualización.** Si la suya difiere de la del paquete, la vista previa lo nombra bajo «Otros avisos».

**La elección por aviso.** Cada aviso nombra la tabla, el campo y el aspecto afectado, como el nombre, el tipo o la obligatoriedad, y bajo **«Su elección»** está preseleccionado **«no adoptar»**: se queda su estado. **«adoptar»** aplica el cambio del creador, en un campo que usted ha renombrado al campo con su nombre; solo se ofrece donde es posible sin pérdida. En un campo que usted ha eliminado solo se puede elegir «no adoptar». Lo que no adopta lo vuelve a avisar cada actualización posterior, con la indicación «Ya avisado anteriormente.», hasta que lo adopte o desaparezca el motivo. No se repite un aviso sobre un campo que usted ha eliminado con un paso de esquema. Si ha cambiado o quitado un campo sin un paso de esquema, por ejemplo a mano en la definición, puede que el aviso no se repita. En las indicaciones sin paso de esquema y en los roles, la actualización solo vuelve a preguntar cuando el creador cambia de nuevo el mismo punto. Ningún aviso detiene la actualización.

**Nombres de campo iguales.** Si el creador trae un campo nuevo con un nombre que ya lleva un campo propio en la misma tabla, solo se puede elegir «no adoptar»: el campo nuevo del creador no llega, y su campo se queda como está. La vista previa y el informe nombran el caso.

**Los datos solo llegan con tablas nuevas.** A una tabla que usted ya tiene, la actualización no añade ningún registro del paquete; solo adapta sus registros en la medida en que lo exige un paso de esquema, por ejemplo al renombrar un campo. Una tabla que solo trae el estado más reciente se crea con sus registros; para ello su rol necesita en ella el permiso `define`. Si la inscripción de estos registros se interrumpe, figura en el resumen un aviso con la acción **«Completar registros…»**, que pide el archivo del paquete de la misma actualización.

**El permiso necesario.** Si la ficha lleva roles, la actualización exige de su rol el permiso `define` en todas las tablas; si no, no escribe nada. Sin roles está permitida. También se rechaza mientras un archivo de la base de datos lleve cambios sin guardar o se esté editando un registro o una definición de una tabla afectada. Una actualización surte efecto entera o no surte ninguno; si se interrumpe a mitad de la escritura, la aplicación la completa en el siguiente guardado o la siguiente apertura del área. El informe **«Base de datos actualizada»** nombra los archivos escritos, los pasos de esquema aplicados por tabla y, por aviso, si se adoptó.

### Justificantes de cambio y nombres sustituidos

Los justificantes de cambio solo viajan a elección y solo con tablas cuyos datos viajan. **«con justificantes de cambios»** los entrega sin cambios; nombran a las personas y los equipos que hicieron cambios. **«con justificantes de cambios y nombres sustituidos»** pone en lugar de cada nombre de una persona o de un equipo en las indicaciones de usuario y equipo de los justificantes un marcador: dos cambios de la misma persona llevan el mismo marcador, y qué nombre está detrás de un marcador no consta en ningún lugar del paquete. Los nombres en el contenido de los campos de los registros y en los valores **Antes** y **Después** de los justificantes no los sustituye la aplicación; viajan sin cambios. Quien no lo quiera los elimina antes de exportar o exporta sin justificantes de cambio y sin los datos afectados. El informe nombra el número de personas y equipos sustituidos. Si un nombre no se puede sustituir con seguridad, por ejemplo en un justificante dañado o porque figura también en el archivo de justificantes fuera de esas indicaciones y valores, no se escribe nada; la exportación es posible entonces sin justificantes de cambio o con justificantes sin cambios.

Los marcadores se llaman `user-1`, `user-2` y así sucesivamente para las personas y `host-1`, `host-2` y así sucesivamente para los equipos, numerados en el orden de su primera aparición. Se escriben igual en todos los idiomas, y la vista de los justificantes en el destinatario los muestra tal cual. La aplicación asigna la correspondencia con los nombres de nuevo en cada exportación y no la guarda en ningún lugar, tampoco en el creador.

## La ficha de la base de datos

Una base de datos se describe a sí misma en el contenedor `db-database`, en el frontmatter de un documento propio:

```yaml
---
db-database:
  name: Biblioteca
  description: Fondo, préstamos y lectores de la biblioteca de la casa
  schemaVersion: '1.0'
  fallbackLocale: es
---
```

- **`name`** y **`description`** son etiquetas y por eso son posibles igualmente como correspondencia de idioma a texto.
- **`schemaVersion`** es texto y va entre comillas. Sin ellas, YAML leería `1.0` como un número, y la versión `1.0` se convertiría al leerla en la versión `1`. El resumen la muestra en el bloque de la ficha en la fila «Versión del esquema», sin indicación con «no indicada». Es un texto del autor de la base de datos; los pasos de esquema de una tabla no la cambian.
- **`fallbackLocale`** es el idioma al que recae una etiqueta cuando no lleva el idioma de la interfaz. Sin indicación rige el primer idioma que aparece en la propia ficha.
- **`roles`**, **`defaultRole`** y **`users`** llevan los roles de la base de datos, el rol por defecto y la asignación de nombres de inicio de sesión; la sección «Permisos» los describe. Sin ellos todo está permitido en la base de datos.
- **`package`** lleva con `id` y `revision` el identificador de la base de datos como paquete y el estado del último paquete exportado. La aplicación anota ambos al exportar (sección «Entregar una base de datos»); por el identificador, un destinatario reconoce más tarde la actualización de su base de datos.

Cada una de estas indicaciones puede faltar por separado, y ninguna es requisito para las tablas: cada tabla lleva su definición ella misma y sigue siendo plenamente interpretable incluso sin ficha.

## El área como base de datos

En cuanto un documento del contenido de un área lleva la ficha, la aplicación trata esa área como **área de base de datos**. Usted no la declara aparte: la ficha es la declaración. Así la afirmación está en un solo lugar y no en dos que pudieran contradecirse.

Un área de base de datos recibe dos cosas que un área corriente no tiene.

**El resumen de los objetos de la base de datos** responde en un solo lugar a qué hay en esta área: la ficha con nombre y descripción, las tablas con el número de sus campos, los archivos de consulta y las incidencias detectadas al leer las definiciones, en claro y no como un código. Se abre como pestaña propia, y en el propio resumen no se modifica nada; sus acciones llevan al formulario y a las comprobaciones. Tres caminos llevan hasta él:

- **Ver → Resumen de la base de datos**,
- el **menú contextual del panel del área**,
- la **paleta de comandos**.

En un área sin base de datos no se ofrece ninguno de estos caminos.

En la lista de tablas, la columna **«Formulario»** nombra el archivo de formulario de una tabla y queda vacía para el formulario generado. Además, el resumen lleva cuatro acciones: **«Comprobar coherencia»** en la cabecera para todas las tablas, y en la fila de cada tabla **«Nuevo registro»**, **«Comprobar»** y **«Uso»**. Lo que hacen lo describen las secciones «Editar registros en el formulario», «Comprobación de coherencia» y «Uso de tablas y registros». La sección **«Consultas»** nombra cada archivo de consulta con su nombre y su ubicación, la carpeta relativa a la raíz del área, y **«Abrir»** lo abre como cualquier documento; si el área no tiene ninguno, figura allí una frase explicativa. Entre las incidencias figuran también los avisos sobre archivos de formulario y de consulta, nombrados según el archivo. La columna **«Tipo»** de la sección «Consultas» distingue una «Consulta» corriente de un «Formulario de lista» y nombra para este las acciones permitidas; si no permite ninguna, allí figura «Formulario de lista, solo lectura». En el bloque de la ficha el resumen nombra además el rol propio y, si la ficha lleva roles, también estos con sus permisos, y debajo de cada tabla los permisos del rol propio (sección «Permisos»). La columna **«Almacenamiento»** indica «Tabla» o «Fichero», en una tabla en forma de fichero con el número de sus fichas, y en su fila figura el botón «Nueva ficha» en lugar de «Nuevo registro» (sección «Forma de fichero»). La columna **«Vistas»** nombra las vistas de una tabla en forma de fichero, y una vista sin archivo de consulta aparece allí tachada. Otras dos acciones en la fila de cada tabla, **«Cambios de la definición»** y **«Campos»**, y la columna **«Nivel del esquema»** las describe la sección «Cambiar campos a posteriori». Las acciones **«Exportar como CSV…»** e **«Importar CSV…»** en la fila de cada tabla las describe la sección «Exportar e importar datos». La cabecera lleva además las acciones **«Exportar la base de datos como paquete…»** e **«Importar paquete…»**. Tras importar un paquete, el bloque de la ficha nombra la línea **«Origen»** y la sección «Campos» la marca **«entregado»**, y una importación incompleta o registros pendientes de una actualización figuran como aviso antes que todo lo demás (sección «Entregar una base de datos»).

**La sección de ajustes «Base de datos»** está en el grupo de navegación «Área actual» (Archivo → Configuración… → Área actual → Base de datos; con un libro abierto el grupo se llama **Libro actual**, con una estantería abierta **Estantería actual**). Muestra la misma información en forma breve, es decir, el nombre y la descripción de la base de datos, el número de sus tablas y el número de incidencias, y lleva una opción: **«Mostrar el resumen al abrir el área»**. Si está marcada, el resumen se abre por sí mismo en cuanto el área queda vinculada. La opción reside en el archivo del área y viaja con la carpeta del área. A ello se suma el campo **«Nombre de la carpeta de bloqueos»**; está descrito en la sección «Bloqueos».

Además, la aplicación mantiene en la raíz del área el pequeño archivo `Area_Database.mdda`. Guarda el estado del contador de los identificadores de operación, no aparece en ninguna lista de archivos y viaja con la carpeta del área; usted no tiene que hacer nada en él. Si falta, la aplicación recupera ese estado a partir de los justificantes de cambio. Tras importar un paquete, junto a él está el archivo `Area_Package.mdda` con el estado entregado, frente al que compara una actualización posterior; tampoco en él tiene que hacer nada.

## Indicaciones defectuosas

Para la definición entera rige la línea indulgente de la casa: una **indicación aislada** defectuosa se omite y se señala, la entrada sigue vigente; una **entrada** defectuosa se omite, las demás columnas permanecen. El aviso nombra el lugar, es decir, la columna afectada, la indicación errónea y lo que se esperaba en su lugar.

La única excepción es el **tipo**: un tipo fuera del conjunto de más arriba hace que se omita la entrada entera, porque una columna sin tipo interpretable no es una columna.

Una indicación que la aplicación no conoce se omite por separado con un aviso y no causa daño alguno.

Para la indicación `changeLog` de los justificantes de cambio rigen tres incidencias propias. Si `changeLog` no es un objeto, esta tabla no conserva límites propios, y se aplican los valores predeterminados de la aplicación. Si `maxBytes` o `maxPerRecord` no es un número entero mayor que cero ni la palabra `unlimited`, esa indicación se descarta, y rige su valor predeterminado. Cada una de estas situaciones se comunica; ninguna se pasa por alto en silencio.

La misma línea indulgente rige para las reglas de comprobación y para la condición de edición, regla por regla. Una regla inservible bajo `check` o `checks` se omite por separado, y las demás reglas, el campo y la tabla permanecen; se comunican una entrada que no es ni texto ni un objeto con `rule`, una expresión regular no válida, una expresión no válida, una regla de campo con una referencia distinta de `value`, un nombre de regla desconocido y una regla bajo `checks` que nombra un campo desconocido. Si `checks` no es una lista, se omiten todas las reglas bajo `checks`. Una indicación `editable` inservible se omite igualmente, y la tabla sigue siendo editable. Un aviso propio que no se puede interpretar se omite por sí solo; su regla o su condición sigue comprobando. Una indicación `editable` inservible en un campo se omite igualmente, y el campo sigue siendo editable. Una excepción a esta línea es una regla o condición que usa una fórmula de la [biblioteca de fórmulas](formula-library.md) mientras la extensión «Biblioteca de fórmulas» está desactivada: no se omite, sino que se mantiene y se considera no evaluable, un aviso en la definición nombra el motivo, un guardado que tendría que comprobarla se rechaza, y una condición de edición bloquea hasta que la biblioteca se active de nuevo. En un formulario, un marcador de valor con tal fórmula queda vacío y marcado, una sección condicional queda oculta, y el formulario nombra el motivo en su cabecera.

La misma línea flexible vale para los archivos de formulario. Si el contenedor `db-form` no nombra ninguna tabla, o una que no existe en la base de datos, el archivo sigue siendo un documento corriente. Ambos casos figuran entre las incidencias del resumen; varios archivos de formulario de una tabla, en cambio, no son una incidencia, sino el caso de la sección «Varios formularios y el formulario predeterminado». Un marcador que no es ni de campo ni de valor y un nombre de campo que la tabla no conoce se quedan como texto, y un marcador de valor con una expresión no válida deja su lugar vacío; el formulario señala los tres con su línea en su cabecera, y la comprobación de coherencia los enumera como hallazgos. Una marca `{{end}}` sin sección abierta se pasa por alto, una sección sin `{{end}}` muestra su contenido como fuera de la sección, y una sección con una condición no válida sigue oculta; también estos tres los señala el formulario con su línea en su cabecera, y la comprobación de coherencia los enumera como hallazgos. Una marca que no está sola en su línea no es una marca y se queda como texto en calidad de marcador desconocido. Si la indicación `form` de la definición de tabla no nombra ningún archivo de formulario, uno que no existe para esta tabla o el archivo de formulario de otra tabla, figura un aviso entre las incidencias del resumen, y se aplica el formulario predeterminado sin indicación; la comprobación de coherencia enumera además los dos últimos casos como hallazgos en la tabla. Una ruta que no nombra ningún campo de referencia de la tabla o ningún campo de la tabla de destino deja su lugar vacío y se señala igualmente con su línea. Para la sección de posiciones hay cinco casos: el archivo de consulta nombrado no existe; no lleva `editable: true`; las posiciones no tienen ningún campo de referencia hacia la tabla del formulario; tienen varios, y `BY` no nombra ninguno; o la consulta no nombra una tabla única o no puede completarse con la relación. En el segundo caso la sección queda en modo de lectura, si no, vacía; cada caso figura como aviso con su línea en el lugar de la sección, y la comprobación de coherencia lo registra como hallazgo del archivo de formulario.

La misma línea flexible vale para los archivos de consulta. Si un documento con la marca `db-query` no lleva ningún bloque de consulta o lleva varios, sigue siendo un documento corriente, y cada bloque que contiene se evalúa. El resumen lo incluye de todos modos en la sección «Consultas» y nombra el caso entre las incidencias, según el archivo. La misma línea vale para las indicaciones de un formulario de lista, indicación por indicación: un `editable` que no es un valor de verdad cuenta como `false`; un `form` que no nombra ningún nombre se descarta; un `allow` que no es ni una acción ni una lista vuelve a `update`, y una palabra desconocida en él se descarta por separado. `form` o `allow` sin `editable: true` no tienen efecto, y cualquier otra indicación del contenedor se pasa por alto. Si `form` nombra un archivo de formulario que no existe en la base de datos o que pertenece a una tabla distinta de la de la consulta, un clic en una fila abre el formulario predeterminado de la tabla. Cada uno de estos casos figura como aviso entre las incidencias del resumen.

La misma línea suave vale para los roles, el rol por defecto y la asignación en la ficha. Un rol con una tabla desconocida, una operación desconocida o una indicación en una tabla que no es ni `all` ni una lista cuenta como no definido, y se notifica cada uno de sus errores. Un rol por defecto o una asignación que no nombra ningún rol existente cuenta igualmente como no definido, y rige la regla siguiente de la sección «Permisos». Todos estos casos figuran entre las incidencias del resumen.

Si una tabla lleva registros pero ningún nivel de crecida `lastId` o uno demasiado bajo, la aplicación no asigna aun así ningún identificador dos veces: un alta toma el número siguiente por encima del identificador más alto existente y después actualiza el nivel de crecida. La comprobación de coherencia señala el caso como aviso.

La misma línea suave vale para la forma de fichero. Un valor de la indicación `storage` distinto de `table` y `cards` vale como `table` y se informa con un aviso. Una indicación `db-record` sin identificador utilizable no convierte un documento en ficha, y un bloque de registros en una tabla en forma de fichero no lleva registros; la comprobación de coherencia informa ambos casos. La indicación `views` sigue la misma línea: si no es una lista, se descarta entera, y una entrada que no es un nombre se descarta sola; ambos casos figuran como aviso entre las incidencias. Si una entrada nombra un archivo que no existe o que no es un archivo de consulta, también figura un aviso entre las incidencias, y debajo de cada ficha aparece en el lugar de la vista un mensaje con su nombre.

Para la lista `schemaSteps` vale una línea más estricta, porque una parte de una secuencia de pasos no es una secuencia: si no es una lista o lleva una entrada errónea, cuenta como ilegible en su conjunto. La columna «Nivel del esquema» muestra entonces «ilegible», figura un aviso entre las incidencias, y las acciones de la sección «Campos» se rechazan hasta que se corrija el hallazgo.

## Desactivar la base de datos

Toda la base de datos es una [extensión interna](extensions.md) llamada «Base de datos», de la categoría Herramientas, y se desactiva con un único interruptor. Requiere los [Perfiles de propiedades](property-profiles.md), porque la forma de una definición de tabla se describe y se comprueba mediante un perfil interno; mientras la base de datos esté activada, ese requisito no se puede desactivar.

Estando desactivada:

- El **bloque de registros queda como un bloque de código corriente**, en la vista de lectura, en el modo de edición y en la exportación portátil. Su contenido sigue siendo legible; lo que se desactiva es la representación como tabla, no el dato.
- **El resumen y la sección de ajustes desaparecen**, junto con los accesos del menú Ver, del menú contextual del panel del área y de la paleta de comandos. Un resumen ya abierto permanece hasta que usted lo cierre, como cualquier otra página del sistema.
- Con el bloque de registros desaparecen sus botones **«Abrir registro»** y **«Nuevo registro»**, con el resumen sus acciones **«Comprobar coherencia»**, **«Comprobar»** y **«Uso»**, y los comandos **«Nuevo registro en la tabla activa»** y **«Comprobar la coherencia de la base de datos»** desaparecen de la paleta de comandos. Así tampoco se puede llegar ya al **formulario**, y la aplicación deja de suministrar datos a él, a la comprobación de coherencia y al uso.
- Una **consulta de registros** ya no lee ninguna tabla: muestra una lista vacía con la nota de que la extensión está desactivada, y ningún mensaje de error. Lo mismo vale para las rutas a través de campos de referencia, para las jerarquías y para el árbol.
- Un **archivo de consulta** sigue siendo un documento corriente: su bloque de consulta se sigue evaluando, sobre registros con la lista vacía y la nota recién descritas, y su sección «Consultas» desaparece con el resumen. Un formulario de lista no muestra entonces ninguna cuadrícula ni ofrece ninguna acción.
- Un **enlace a un registro concreto** ya no se marca como roto. Sin definiciones no hay nada con lo que contrastarlo, y un aviso sin comprobación sería solo una afirmación. Un clic abre el archivo de tabla sin salto a la fila en lugar del formulario, y la lista de sugerencias no ofrece registros.
- La **búsqueda sobre el área no da resultados de registro**. Los registros siguen excluidos del texto completo, porque ese límite pertenece al archivo de tabla y no al interruptor; a través del área, los registros no son entonces localizables.
- Un **formulario** abierto al salir no vuelve al iniciar. Su entrada en la sesión queda en reposo y lo trae de vuelta en el siguiente inicio después de activarla (sección «Tras el reinicio»).
- **Roles, rol por defecto y asignación** quedan como simple frontmatter de la ficha, igual que una indicación `editable` en un campo: no hay resolución ni comprobación, ni siquiera al guardar una definición modificada.
- Una **tabla en forma de fichero** ya no se lee como tal: `storage` y `db-record` quedan como simple frontmatter, y las fichas como documentos normales. Con el resumen desaparece «Nueva ficha», con la comprobación de coherencia «Incorporar como ficha», y los comandos «Nueva ficha en la tabla activa en forma de fichero» e «Incorporar el documento activo como ficha» desaparecen de la paleta de comandos. Al guardar una ficha, la aplicación no comprueba nada, el panel del área la elimina con la pregunta de confirmación habitual y la copia como cualquier archivo, no aparece ninguna vista, y el comando «Abrir en el formulario» desaparece de la paleta de comandos.
- Con el resumen desaparecen la sección **«Campos»** y la lista **«Cambios de la definición»**, y los comandos de las acciones sobre campos desaparecen de la paleta de comandos. Al guardar un archivo de tabla con la definición cambiada no hay pregunta, ni retención por «Guardado automático», ni justificante, ni paso de esquema.
- Con el resumen desaparecen las acciones **«Exportar como CSV…»** e **«Importar CSV…»**, los comandos «Exportar tabla como archivo CSV…» e «Importar archivo CSV en una tabla…» desaparecen de la paleta de comandos, y las entradas «Tabla de base de datos como CSV…» y «Archivo CSV en tabla de base de datos…» faltan en el menú Archivo. El comando «Exportar tabla de datos como CSV…» se mantiene, porque pertenece a la [tabla de datos](datatable.md); desaparece solo cuando la propia tabla de datos está desactivada.
- Con el resumen desaparece la acción **«Cambiar la forma de almacenamiento…»**, y el cambio no se puede realizar. Al guardar un archivo de tabla con la indicación `storage` cambiada, la aplicación no detecta nada ni pregunta nada.
- Con el resumen desaparecen las acciones **«Exportar la base de datos como paquete…»** e **«Importar paquete…»**, la línea «Origen» y la marca «entregado». Los comandos «Exportar la base de datos como paquete…» e «Importar paquete de base de datos…» desaparecen de la paleta de comandos, y las entradas «Base de datos como paquete…» y «Paquete de base de datos…» faltan en el menú Archivo. Por tanto, exportar, importar y actualizar no se pueden realizar; las indicaciones `package` y `origin` y el archivo `Area_Package.mdda` quedan intactos.
- **No se escribe nada.** La aplicación no crea, modifica ni elimina registros, no toma ningún bloqueo y no genera ningún justificante de cambio; tampoco termina un guardado que quedó a medias mientras esté desactivada.

**Los archivos quedan intactos.** Desactivar retira la interpretación, no los datos: no se cambia ni un carácter, y al volver a activarla todo regresa. El índice del área se reconstruye una vez en ese momento; en fondos grandes eso tarda un instante.
