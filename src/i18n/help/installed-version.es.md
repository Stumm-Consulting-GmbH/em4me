# Versión instalada

EM4me existe como versión instalada y como versión portátil. La versión instalada la configura en Windows el asistente de instalación `EM4me-<Version>-Setup.exe`. Después aparece en la lista de programas de Windows, en el menú Inicio y con un acceso directo en el escritorio. Lo que la versión sin instalación hace de otro modo se describe en la página [Versión portátil](portable-version.md).

## Instalar

El asistente de instalación guía por sus páginas en este orden:

1. **Para quién se instala:** solo para usted o para todos los usuarios del ordenador.
2. **Carpeta de destino:** el asistente propone una carpeta; usted puede elegir otra.
3. **Asociación de archivos:** la elección de si los archivos Markdown se abren con EM4me (sección «Asociación de archivos»).
4. **Instalación:** solo ahora copia el asistente el programa y establece la asociación, si se ha elegido.
5. **Finalización:** en la última página se puede iniciar EM4me de inmediato.

## Asociación de archivos

La página **«Asociación de archivos»** aparece tras la elección de la carpeta de destino y antes del paso de instalación. Nombra las extensiones de archivo `.md`, `.markdown`, `.mdown` y `.mkd` y lleva el interruptor **«Registrar EM4me para los archivos Markdown»**, que está preseleccionado. La página aparece en el idioma del asistente de instalación si este es alemán, inglés, español, francés o italiano, y en inglés en cualquier otro idioma.

- **Interruptor activado:** EM4me se registra como programa para abrir estas cuatro extensiones y aparece además en su lista «Abrir con». Un doble clic en un archivo Markdown en el gestor de archivos lo abre entonces en EM4me. La asociación surte efecto de inmediato, sin volver a iniciar sesión.
- **Interruptor desactivado:** el asistente no establece ninguna asociación. Los archivos Markdown se siguen abriendo con el programa que se encargaba de ellos hasta ahora; en EM4me los abre mediante «Archivo → Abrir archivo…».

La asociación solo vale para la cuenta de Windows con la que se ejecuta el asistente de instalación, aunque EM4me se instale para todos los usuarios; normalmente es el usuario que ha iniciado sesión.

## Instalar sobre una versión anterior

Si instala una versión nueva sobre una ya instalada, el asistente muestra la elección de la carpeta de destino, como en una primera instalación. La página «Asociación de archivos» también vuelve a aparecer, con el interruptor preseleccionado, y su elección vale para la versión nueva:

- Si el interruptor sigue activado, la asociación existe después como antes.
- Si lo desactiva, después ya no existe ninguna asociación de EM4me. El asistente solo deshace lo que EM4me mismo registró, según las mismas reglas que al eliminarlo (sección «Eliminar EM4me»).

Su configuración se conserva al instalar sobre una versión anterior.

## Cambiar la asociación más adelante

La elección hecha en la instalación se puede cambiar en Windows en cualquier momento, sin volver a instalar EM4me:

- **Para todos los archivos de una extensión:** en la configuración de Windows, en **«Aplicaciones → Aplicaciones predeterminadas»**. Allí elige, para una extensión como `.md`, el programa que debe abrirla, por ejemplo EM4me u otro.
- **Para un solo archivo:** en el gestor de archivos, mediante el menú contextual del archivo, **«Abrir con»**. Si la instalación registró EM4me, aparece allí en la lista.

## Eliminar EM4me

EM4me se elimina desde la lista de programas de Windows. Al hacerlo, la desinstalación solo deshace sus propias entradas de la asociación de archivos:

- La opción predeterminada de una extensión solo se vacía si todavía apunta a EM4me. Si entretanto ha elegido otro programa como predeterminado, esa elección se mantiene.
- Las entradas de otros programas en la lista «Abrir con» se conservan.

Su configuración y sus documentos se conservan al eliminar EM4me. La configuración está en el perfil de usuario; una instalación posterior la sigue usando.

## La versión portátil

La versión portátil no establece ninguna asociación de archivos y no aparece en la lista de programas de Windows. Más detalles en la página [Versión portátil](portable-version.md).
