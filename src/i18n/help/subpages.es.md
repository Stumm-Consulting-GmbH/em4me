# Subpáginas

Las páginas pueden tener subpáginas a cualquier profundidad, por ejemplo `Proceso-A/Borrador` o `Proceso-A/Implementacion/Detalle`. La jerarquía es una estructura lógica e independiente de las carpetas en las que se encuentran los archivos. Esto también permite subpáginas con el mismo nombre bajo páginas distintas, por ejemplo un `Borrador` para `Proceso-A` y otro para `Proceso-B`.

## Convención de nombres

El nombre del archivo porta la jerarquía: el **separador de subpáginas es `∕` (Unicode U+2215, «barra de división»)**. Parece una barra oblicua, pero no lo es: la barra oblicua real sirve de separador de rutas en todos los sistemas y por eso queda excluida de los nombres de archivo, mientras que este carácter sí está permitido y prácticamente nunca aparece en nombres normales — precisamente eso hace inequívoco que un archivo es una subpágina.

```text
Proceso-A.md                       página
Proceso-A∕Borrador.md              subpágina de Proceso-A
Proceso-A∕Implementacion∕Detalle.md  segundo nivel
```

El carácter nunca hay que teclearlo: las subpáginas nuevas se crean con **Archivo → Más funciones de archivo → Nueva subpágina…** (un diálogo pide el nombre; el archivo se crea en la carpeta del archivo activo y se abre como pestaña). Para crear archivos manualmente en el gestor de archivos, copie el carácter desde esta página: `∕`

**No confundir con la [división de documentos grandes](document-parts.md).** También ella lleva su pertenencia en el nombre del archivo, pero con la viñeta `•` (U+2022). Un archivo como `Proceso-A•part-00002.md` no es una subpágina, sino un trozo de un único documento grande; los dos caracteres son deliberadamente distintos.

## Enlaces a subpáginas

En los enlaces wiki se escribe siempre la barra normal; la aplicación la traduce al nombre de archivo. Los destinos relativos apuntan a la propia subpágina o a la página padre y funcionan por tanto con independencia del nombre de la página actual:

```markdown
[[Proceso-A/Borrador]]     abre la subpágina Borrador de Proceso-A
[[/Borrador]]              subpágina Borrador de la página ACTUAL
[[..]]                     página padre de la subpágina actual
![[Proceso-A/Borrador]]    incrusta la subpágina
```

La resolución busca primero una ruta de carpeta real (`[[subcarpeta/Archivo]]` sigue siendo un enlace de ruta) y después el archivo de subpágina — en la propia carpeta y en todo el ámbito de búsqueda. Si existen ambos, el [linter de Markdown](tools.md) marca el destino como ambiguo. Tras `[[`, el autocompletado propone subpáginas en notación de barra; tras `[[/`, las subpáginas de la página actual.

## Navegación

Cuando una subpágina está activa, una **ruta de navegación** sobre el documento (vistas lectura, dividida y live) muestra la cadena de páginas padre con niveles clicables; los niveles intermedios inexistentes aparecen subrayados con puntos y no son clicables. La sección lateral **Subpáginas** (Ver → Barra lateral → Paneles → Subpáginas, o el icono de subpáginas en la barra de estado) lista las subpáginas directas del archivo activo; un clic las abre.

## Cambiar nombre

**Archivo → Más funciones de archivo → Cambiar nombre…** (también en el menú contextual de la pestaña) renombra el archivo activo. Las pestañas abiertas, los marcadores, la lista de archivos recientes y el [archivo acompañante del historial](history.md) se actualizan.

- Renombrar una página **con subpáginas** arrastra todo su árbol de subpáginas; el diálogo indica antes la cantidad.
- Renombrar una **subpágina** cambia solo su propio segmento de nombre; la cadena padre se conserva. Vale en ambos lugares, también en la [línea de título](tools.md) sobre el documento: allí la parte superior aparece atenuada e inalterable delante del segmento editable.
- **Cambiar el nombre completo:** La opción del mismo nombre en el diálogo de cambio de nombre libera también las partes superiores del nombre de una subpágina. Está desactivada de forma predeterminada a propósito, porque un cambio ahí coloca la página bajo otra página superior y afecta a todas sus propias subpáginas.
- **Actualizar los enlaces:** La casilla «Actualizar los enlaces en otros archivos» reescribe los enlaces wiki, las incrustaciones y los enlaces Markdown relativos entrantes al nuevo nombre; en la cascada, también las referencias a cada subpágina renombrada. Una segunda casilla muestra de antemano una **vista previa** de los archivos afectados; tras la ejecución, un **informe** resume los archivos renombrados, actualizados y no actualizables. Los enlaces del frontmatter cuya notación no se puede reescribir con seguridad quedan sin cambios; el informe los indica con archivo y línea para adaptarlos a mano. Los valores predeterminados están en Configuración → Comportamiento → «Enlaces al cambiar el nombre». Si se cambia el nombre de un archivo que no es un documento, por ejemplo una imagen, y no se sabe con certeza a qué apuntan los enlaces sin extensión de archivo como `![[foto]]`, por ejemplo porque el área todavía se está leyendo tras abrirla, esos enlaces pueden quedar sin cambios. El informe indica entonces en cuántos archivos ocurre y cuál es el primero; revise estos enlaces a mano. Si en el área hay varios documentos con el mismo nombre y se cambia el nombre de uno de ellos, un enlace por nombre solo se actualiza si antes abría el documento renombrado. Si abre otro documento con ese nombre, queda sin cambios; si un clic en él ofrece elegir entre varios documentos, también queda sin cambios, y el informe cuenta su archivo. En un sistema de archivos que distingue mayúsculas de minúsculas, como es habitual en Linux, esto vale también para un enlace que escribe el nombre con otras mayúsculas y minúsculas que el archivo.
- Los documentos abiertos se actualizan; un documento con **cambios sin guardar** recibe la actualización en el editor como un paso de deshacer propio, mientras que en el disco solo se actualiza el último estado guardado.
- Con el [historial del documento](history.md) activado, cada actualización es rastreable como revisión y se puede deshacer; sin historial no hay vuelta atrás.
- En una aplicación de área, la actualización abarca toda el área; sin área, el espacio de búsqueda conocido, y el linter sigue siendo la red para el resto.
- Si el archivo lleva **justificantes de cambio**, como una tabla de base de datos, estos lo acompañan, y el cambio de nombre también puede fracasar por su causa. Lo que rige entonces está descrito con la gestión de archivos en el panel del área, en [Aplicaciones, ventanas y áreas](apps-windows.md).

## Desvincular

**Archivo → Más funciones de archivo → Desvincular de la página superior…** (también en el menú contextual de la pestaña de una subpágina) convierte una subpágina en una página independiente: `Prozess-A/Entwurf` pasa a ser `Entwurf`.

- El diálogo indica antes el destino y el número de **subpáginas propias** que la acompañan. `Prozess-A/Entwurf/Tief` pasa a ser `Entwurf/Tief`, de modo que la jerarquía inferior se conserva.
- **Los enlaces siguen siendo válidos:** los enlaces entrantes se actualizan por el mismo camino que al cambiar el nombre, con las mismas casillas para vista previa e informe.
- El **nombre de destino puede cambiarse en el diálogo**. Ayuda cuando ya existe un archivo con ese nombre en ese nivel: entonces no se renombra nada y un nombre distinto llega al objetivo en el segundo intento.
- No se permite una barra en el nombre de destino, porque el resultado es una página independiente. Colocar una página bajo **otra** página superior no forma parte de esto; quien lo necesite cambia el nombre completo en el diálogo de cambio de nombre.
