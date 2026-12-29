# División de documentos grandes

Los documentos muy grandes se dividen en varios archivos al guardarlos y se vuelven a unir en un único documento al abrirlos. En la pestaña trabajas como siempre: ves un texto continuo, deshacer funciona a través de los límites y la búsqueda encuentra el documento como un todo.

El motivo es la manejabilidad. Un documento que supera cierto tamaño hace lento el cambio al modo de edición. La división mantiene manejable cada archivo sin imponerte un límite de tamaño.

## Cuándo se divide

La división ocurre al **guardar**, en cuanto el documento supera aproximadamente un megabyte. La visualización y la lectura nunca se ven afectadas.

La primera división de un documento se anuncia. Puedes rechazarla: entonces el archivo permanece sin dividir y la pestaña queda en solo lectura hasta que la vuelvas a abrir. Una vez creadas las partes, las siguientes se añaden sin preguntar.

Si el guardado automático se ejecuta en segundo plano, no se divide nada sin preguntar. La pestaña simplemente queda modificada hasta que guardes una vez de forma manual y respondas a la pregunta.

Un **workflow** sigue escribiendo sin dividir un documento corriente que alcanza por primera vez el tamaño de división, sin preguntar; se divide en el siguiente guardado manual con el anuncio habitual (página [Workflows](workflows.md), sección «Comandos de texto y archivos de la base de datos»).

**Para las tablas de base de datos todo esto funciona de forma algo distinta.** Un archivo de tabla de la [base de datos](database.md) es almacenamiento técnico y no su texto: se divide ya a partir de unos 0,7 MB, el corte se sitúa entre dos registros en lugar de delante de un encabezado, y no se anuncia nada — ese archivo nunca fue un lugar en el que usted trabaje a mano. Todo lo demás de esta página se le aplica sin cambios, con una excepción: la búsqueda sobre el área recoge un archivo de tabla sin sus registros, esté en la parte que esté. A esto se añade que un archivo que solo se llama como una parte bloquea los cambios en una tabla repartida hasta que se resuelva la situación (página [Base de datos](database.md), sección «Reparto de grandes conjuntos de datos»).

## Dónde se corta

El corte se realiza únicamente antes de un **encabezado de los dos primeros niveles**, es decir, antes de una línea que empieza con una o dos almohadillas:

```markdown
# Primer capítulo

Texto …

## Una sección
```

Así ninguna construcción cruza jamás un límite: ningún bloque de código, tabla, lista ni aviso queda partido. Los encabezados dentro de un bloque de código o de una cita no cuentan como punto de corte.

**Si no existe ningún encabezado de este tipo, no se divide nada.** Un documento muy grande sin encabezados sigue siendo un único archivo; la barra de estado te dice una vez por qué. El precio es deliberado: cortar en un punto cualquiera caería en medio de un texto que forma una unidad.

## Cómo se llaman las partes

El primer archivo conserva el nombre del documento sin cambios. Las partes siguientes llevan el mismo nombre con un añadido:

```text
Diario de viaje.md
Diario de viaje•part-00002.md
Diario de viaje•part-00003.md
```

El separador es la **viñeta** `•`. Es deliberadamente distinto al de las [subpáginas](subpages.md), que usan la barra de división `∕`: una parte no es una subpágina, y ambas deben distinguirse a simple vista.

Si la carpeta ya contiene un archivo cuyo nombre coincide con una parte pero que no pertenece a este documento, la **primera división** nunca lo reemplaza. El documento permanece entonces sin dividir en su archivo, y la barra de estado le indica una vez el motivo. Un workflow también escribe el documento sin dividir en este caso, sin aviso. En cuanto cambie el nombre del otro archivo o lo mueva, el siguiente guardado divide como de costumbre. Si el documento ya está dividido y un archivo así ocupa el nombre de su parte siguiente, el guardado se rechaza. El mensaje nombra el archivo, no se escribe nada y el texto permanece en la pestaña.

Cada archivo de parte es un archivo Markdown corriente y legible por sí mismo. En su cabecera hay una línea técnica que registra su pertenencia y su posición:

```yaml
doc-part: v1|2|Diario de viaje
```

Esta línea es la información vinculante sobre qué pertenece a qué, no el nombre del archivo. Si mueves un archivo de parte a otra carpeta, el documento ya no lo encontrará.

## Qué ves de esto en el programa

Poco, y esa es la intención:

- **La pestaña y el editor** muestran un documento continuo.
- **La lista de archivos del área** muestra solo el documento, no sus partes.
- **La búsqueda** informa de un resultado de una parte posterior como resultado del documento; el salto lo abre en ese punto.
- **Renombrar, mover y borrar** se llevan todas las partes, también al mover un archivo de capítulo en un libro y en un workflow. Si en el destino ya hay un archivo con el nombre del documento o de una de sus partes, se rechaza, y no se mueve ningún archivo. El mensaje nombra el archivo que ocupa el nombre. Puede ser una parte sobrante de un documento dividido que se borró antes; cambiar el nombre de ese archivo o moverlo, o borrarlo si ya no se necesita, lo resuelve. También un archivo situado junto al documento que solo se llama como una de sus partes detiene el cambio de nombre y el movimiento, aunque el documento no esté dividido: el mensaje lo nombra, y no se mueve ningún archivo. Si al borrar queda una parte, el mensaje la nombra.
- **Las consultas** con `LIST` o `TABLE` y la extracción de datos de los bloques de script muestran el documento en una sola fila, con las etiquetas y los enlaces de todas las partes; el tamaño y el momento de modificación valen para el documento entero.
- **Los retroenlaces** nombran un enlace de una parte posterior con el nombre del documento. Un clic en él o en el texto de una tarea en una consulta abre el documento en ese punto, sin una segunda pestaña.
- **La cabecera del primer archivo** lleva la línea de pertenencia. Es el rastro visible de la división y aparece también en las propiedades.

En el gestor de archivos de tu sistema sigues viendo las partes: son archivos reales en tu carpeta.

## Cuando falta una parte

Si al abrir falta una parte, porque se ha borrado, movido o aún no se ha sincronizado, el documento se abre **en solo lectura** e indica la posición que falta. Guardar queda bloqueado mientras exista el hueco: escribir desde el texto incompleto perdería definitivamente la parte ausente.

Recupera primero el archivo que falta, de la papelera o de una copia de seguridad, y vuelve a colocarlo en la carpeta del documento. La próxima vez que lo abras, el documento estará completo y editable, sin que tengas que restablecer nada.

Solo si el archivo se ha perdido definitivamente ayuda un archivo de sustitución vacío. Antes, copia todos los archivos del documento como copia de seguridad, también el archivo complementario `.mdd`. Después crea un archivo de texto con el nombre de la parte que falta que contenga solo el frontmatter con la línea de pertenencia. Para la segunda parte de `Diario de viaje.md` se llama `Diario de viaje•part-00002.md` y tiene este contenido:

```yaml
---
doc-part: v1|2|Diario de viaje
---
```

Para otra parte, su número ocupa el lugar del `2`: en el nombre del archivo siempre con cinco cifras, es decir, `part-00012` para la duodécima parte, y en la línea como número simple, es decir, `12`. La próxima vez que lo abras, el documento volverá a ser editable; solo faltará en él el texto de la parte perdida. Deja el archivo complementario en su sitio: contiene también el historial, la nota y las propiedades de bloque del documento.

Si en la carpeta hay un archivo que se llama como una parte pero no lleva una línea de pertenencia adecuada, la aplicación lo omite y lo nombra al abrir. Si es el último archivo, el documento sigue siendo editable; si por ello falta una parte intermedia, se abre en solo lectura. Si el archivo no pertenece al documento, basta con cambiarle el nombre o moverlo; si pertenece, hay que restablecer en su cabecera la línea de pertenencia, que el mensaje indica literalmente.

Si una parte se ha **modificado** fuera de la aplicación, al guardar se informa de un conflicto y no se sobrescribe nada.

## Guardar como y copias independientes

**«Guardar como…»** convierte un documento dividido en un archivo independiente: lleva el texto entero, pero ninguna línea de pertenencia, y con ello ya no pertenece al original. Lo que cambies y guardes después en él deja sin cambios todos los archivos del original. Si eliges como destino el archivo del propio documento, el comando actúa como «Guardar». Si el destino pertenece a otro documento dividido, la aplicación no lo sustituye; un mensaje lo indica, y el diálogo de guardado aparece de nuevo.

Si ya faltaba una parte al abrir, «Guardar como…» no escribe nada y nombra la parte que falta. Si una parte desaparece solo después de que el documento se abriera por completo, el texto de la pestaña sigue entero: «Guardar como…» en otro lugar lo conserva entonces como documento independiente, aunque antes se haya rechazado el guardado.

Igual de independientes y con el texto entero se crean la exportación como Markdown portable, un archivo nuevo a partir de una plantilla que a su vez está dividida y un documento dividido que se guarda como adjunto. Si falta una parte, no se crea ningún archivo.

## Reunir las partes

La entrada de menú **Archivo → Más funciones de archivo → Reunir las partes…** convierte las partes de nuevo en un único archivo y elimina los archivos de parte. Esto ocurre solo a petición, nunca por sí mismo.

Si el documento reunido supera el umbral, el comando avisa de antemano: el próximo guardado lo volvería a dividir de inmediato. No se pierde contenido, pero el comando no tendría efecto duradero.

Si falta una parte, el comando se niega a ejecutarse: eliminaría las partes restantes y haría definitiva la pérdida.
