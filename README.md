# NODRA · Editor de Windows y fase 2

Editor local de interfaces para Chrome o Edge de escritorio. Abre **NODRA-v2.8.html** para trabajar sin servidor ni conexión. El ejemplo inicial permite explorar un diálogo de tareas. Desde **Inicio** puedes crear documentos, reabrir proyectos recientes e importar JSON.

## Instalar en Windows

Descarga **NODRA-v2.8-Windows-x64.msi** desde la [página de versiones](https://github.com/DyingBox1-dat/nodra/releases/latest) (si lo compilas tú, está en `release/`), ábrelo, elige si quieres un acceso directo en el escritorio y pulsa **Instalar**. Busca **NODRA** en Inicio. El instalador es para tu cuenta de Windows 10 u 11 x64 y requiere Microsoft Edge WebView2 Runtime Evergreen actualizado y .NET Framework 4.8. Esta compilación local carece de firma de editor. Windows puede mostrar un aviso de editor desconocido.

El ejecutable incorpora el editor y se instala en `%LOCALAPPDATA%\Programs\NODRA`. No requiere Node.js, servidor web ni conexión a Internet para editar. Usa una ventana de Windows con WebView2, un perfil independiente y el diálogo nativo para guardar exportaciones. Abrir la aplicación otra vez activa la ventana existente.

**Para trasladar un proyecto del navegador**, expórtalo como JSON y usa **Inicio → Importar JSON** en la aplicación. La instalación no lee los perfiles del navegador. Los datos del editor se guardan en `%LOCALAPPDATA%\NODRA\Perfil`. La desinstalación desde **Configuración → Aplicaciones** conserva esa carpeta. Exporta una copia JSON de cada proyecto importante antes de borrar ese perfil o cambiar de equipo.

## Novedades de la versión 2.8

La pluma de NODRA se muestra en el editor, la pestaña del navegador, la ventana de Windows y los accesos directos. El instalador actualiza la versión 2.7 y conserva el perfil de proyectos.

## Novedades de la versión 2.7

### Capas y selección

La primera fila está delante de las demás, también al abrir un grupo. Un clic selecciona una capa. **Ctrl + clic** añade o quita capas. **Mayús + clic** amplía el rango desde la primera capa seleccionada hasta la fila pulsada. El rango incluye los dos extremos y omite los hijos de grupos plegados.

Arrastra una de las filas seleccionadas para mover el conjunto. Una línea violeta señala el lugar de inserción y su sangría indica el grupo de destino. El centro de un grupo se ilumina para anidar. Para sacar la última capa, suéltala debajo de los hijos, en la línea con menos sangría. También puedes soltarla en el espacio libre al final del panel. Acerca el cursor al borde superior o inferior para desplazar la lista.

**Ctrl+J** duplica las capas seleccionadas. **Ctrl+D** deselecciona las capas o cancela el área de recorte. **Ctrl+G** agrupa y **Ctrl+Mayús+G** desagrupa. Al cambiar una capa de grupo se mantienen su posición, giro y dimensiones en el lienzo.

### Pincel y color

Pulsa **B** y elige **Circular** o **Cuadrado** en **Diseño → Pincel**. Mantén **Alt** y arrastra con el botón derecho sobre el lienzo. Hacia la derecha aumenta el tamaño y hacia la izquierda disminuye. La vista previa muestra la punta a la escala del lienzo y el tamaño en píxeles del documento. El espaciado se expresa como porcentaje del diámetro o lado. Cada forma conserva su propio ajuste. El cuadrado empieza al 1 %. Por encima del 100 % puedes crear trazos punteados.

En **Diseño → Color**, arrastra sobre el recuadro para ajustar saturación y luminosidad y sobre la barra para elegir el tono. Puedes usar HEX, RGB, opacidad, cuentagotas y colores recientes. Pulsa **X** para intercambiar los colores frontal y de fondo. Marca **Incluir en diseño** cuando el trazo deba aparecer en la comparación y en el recorte. Cada trazo se deshace en un paso.

### Capturas y recortes

Los controles de borde claro sobre fondo del mismo color se reconstruyen midiendo las esquinas. Al mover un recorte con fondo automático, NODRA separa el fondo exterior y solapa la reparación con la máscara para evitar líneas al cambiar el zoom. Para aprovechar la detección mejorada en una captura antigua, vuelve a detectar la imagen original en otra pestaña.

El detector reconoce también iconos circulares sobre fondos de baja saturación. Para mover el reloj de un aviso, crea las capas, activa **V** y arrastra el círculo. Si el proyecto viene de una versión anterior puedes volver a detectar las regiones en una pestaña aparte.

### Extraer una zona de la imagen actual

1. Pulsa **M** y arrastra sobre el lienzo. Usa el selector de la barra superior para elegir rectángulo o elipse.
2. Si hay un área de recorte marcada, **Ctrl+J** copia esa zona a una capa nueva. **Ctrl+Mayús+J** la corta, conserva los originales mediante máscaras y prepara el fondo. También puedes pulsar los botones **Copiar** y **Cortar**.
3. **Fondo automático** toma el color predominante del contorno y genera un relleno editable. Deja unos píxeles de margen al seleccionar. Funciona mejor sobre superficies uniformes. **Capa de color** usa el color que elijas. **Transparente** deja un hueco. **Reparar con pincel** activa el pincel debajo del recorte, con grosor ajustable, cuentagotas y trazos incluidos en el diseño. Pulsa **Listo** o **V** para mover la pieza. **Ctrl+Z** revierte cada acción.

El recorte es una imagen de las capas de diseño visibles, con la misma representación que la exportación. Los textos y efectos vectoriales pueden mostrar diferencias respecto al lienzo. Una foto no contiene los detalles ocultos bajo el objeto. Para reconstruir fondos complejos usa el pincel.

## De una captura a capas editables

La versión 2.5 filtra las esquinas redondeadas y las zonas de fotografía que se parecen a cajas. Permite conservar botones flotantes de color que cruzan varias fichas. El detector también separa controles circulares con iconos cuando reconoce su contorno completo. Para repetir el análisis de un documento anterior selecciona **Captura → Detectar regiones → Crear capas**. Se crea otra pestaña a partir de la imagen original. Las modificaciones del documento anterior permanecen en su pestaña.

### Seleccionar una ficha

Haz clic en una zona libre de la ficha o en su fila de **Capas**. Desde el inspector puedes cambiar el relleno, el trazo y las esquinas. Al arrastrarla se mueven también sus textos, controles y barra de acciones. Para editar un elemento concreto haz clic directamente en él. Si falta un panel durante la revisión, dibuja un rectángulo a su alrededor y elige **Ficha** en el selector de tipo. Las regiones completamente incluidas se anidan, los cruces pendientes de resolver aparecen en rojo. Los botones flotantes detectados quedan por encima de las fichas como capas independientes.

### Seleccionar por color

Con las capas creadas, pulsa **W** o elige **Seleccionar por color** en la barra izquierda. Haz clic sobre un botón o un relleno. Verás las coincidencias delineadas y el número de capas. Activa **Mismo tipo** para limitar la búsqueda, por ejemplo, a botones. **Tolerancia** indica la diferencia máxima por canal RGB. Empieza en 6 y admite 0 para coincidencias exactas.

Elige el nuevo color o escribe su código hexadecimal de seis cifras con #. Pulsa **Aplicar** para cambiar los rellenos juntos. **Ctrl+Z** revierte toda la operación. Para editar una sola capa usa **V** y el inspector. La búsqueda incluye rellenos sólidos visibles y desbloqueados dentro de grupos y fichas. Excluye degradados, fotos y píxeles integrados en el fondo.

### Revisar y exportar

1. En **Captura**, pega una imagen, suéltala en el lienzo o abre un archivo. En **Lienzo libre** puedes colocarla como imagen y elegir **Detectar regiones** desde el inspector o la pestaña **Capturas**.
2. Revisa las regiones propuestas por color, geometría y contraste. Puedes moverlas, cambiar su tamaño desde la esquina, introducir medidas, corregir el tipo o usar **Dibujar región**. Desmarca los elementos que quieras dejar en el fondo. Resuelve los solapamientos marcados en rojo antes de crear capas.
3. En superficies uniformes puedes conservar las letras originales como imagen transparente o transcribir el texto para editarlo y cambiar la tipografía. Usa **Recorte** si necesitas mantener todos los píxeles de una foto o un degradado.
4. Pulsa **Crear capas**. El resultado se abre en otra pestaña a las dimensiones de la captura. El fondo bloqueado cubre el espacio que ocupaban las regiones con una estimación del color circundante. El original permanece disponible para comparar.
5. Selecciona un campo y pulsa **Sin caja** para quitar el fondo y el contorno. Compara el resultado con el original, añade notas y usa **Exportar** para obtener un PNG limpio o anotado, el original, una comparación lado a lado o instrucciones breves de los cambios. El JSON conserva el original y las capas.

Prueba con la [captura de Actividad](ejemplos/actividad.png), importa el [proyecto editado](ejemplos/actividad.json) o abre la [comparación](ejemplos/actividad-comparacion.png). En este ejemplo el control «Pendiente» carece de flecha y se clasifica manualmente como selector.

El análisis es local y no utiliza OCR. Los tipos son sugerencias. Fondos complejos, sombras y poco contraste pueden requerir correcciones. Se admiten hasta 24 megapíxeles y 16 384 píxeles por lado. El detector analiza una copia de hasta 4 megapíxeles y propone hasta 200 superficies y 150 líneas. Las capas usan las coordenadas del original.

## Edición

| Acción | Cómo usarla |
| --- | --- |
| Seleccionar | Pulsa V y haz clic en la capa. Para mover el marco, arrastra un margen vacío. Si un grupo está seleccionado, arrastra sus hijos para mover el conjunto o usa Ctrl + clic para entrar en él. |
| Seleccionar varias capas | En el lienzo usa Mayús + clic. En Capas usa Ctrl + clic para alternar filas y Mayús + clic para rangos. Arrastra desde el fondo para seleccionar por área o mantén Alt al comenzar dentro de un marco. Mayús añade el área. Un marco totalmente incluido sustituye a sus hijos en la selección. Ctrl + A selecciona las capas raíz visibles y desbloqueadas. |
| Mover y ajustar | Arrastra la selección o usa las flechas. Mayús + flecha avanza 10 px. Las guías comparan los bordes y centros de los hermanos y del contenedor. Mantén Alt **después** de empezar a mover para suspender el ajuste. En Vista puedes cambiar las guías y el ajuste por separado. |
| Redimensionar y rotar | Usa los ocho tiradores y el control circular. Mayús conserva proporciones al cambiar de tamaño y ajusta la rotación en pasos de 15°. Escape cancela el gesto. Un grupo escala su contenido. Un marco individual cambia de tamaño manteniendo la posición local de sus hijos. |
| Editar medidas | Confirma con Enter o al salir del campo. X e Y de una capa se refieren a su padre. Para varias capas, las medidas son las de la caja común del lienzo y Rot Δ añade un giro al conjunto. Si los ejes inclinados requerirían deformar las capas, el escalado se mantiene proporcional. |
| Alinear y distribuir | Una capa se alinea respecto a su padre o la mesa. Varias se alinean respecto al conjunto. La distribución iguala los espacios entre tres o más capas. |
| Organizar | En Capas, suelta en el centro de un marco o grupo para anidar, o en los extremos de una fila para reordenar. La primera capa de la lista se dibuja delante. Ctrl + G agrupa y Ctrl + Mayús + G desagrupa. Ctrl + J duplica y Ctrl + D deselecciona. Ctrl + C y Ctrl + V copian y pegan. El menú contextual permite cambiar la profundidad. |
| Escribir | Haz doble clic en el texto o edita Contenido en el inspector. Escape cancela la edición directa. En áreas de texto usa Ctrl + Enter para confirmar. **Sin caja** quita el fondo, el trazo y la sombra del campo seleccionado. |
| Desplazar la vista | Mantén Espacio y arrastra con el botón izquierdo. H activa la mano. También puedes arrastrar con el botón central. |
| Acercar y alejar | Mantén Ctrl + Espacio y arrastra con el botón izquierdo. A la derecha acercas y a la izquierda alejas, con el punto de inicio como referencia. Z activa el zoom. Haz clic para acercar, usa Alt + clic para alejar o arrastra para ajustar la escala. Ctrl + rueda también ajusta el zoom. |
| Encuadrar | Ctrl + 0 encaja el contenido visible, Ctrl + 1 muestra el 100 % y Ctrl + más o menos ajusta el zoom por pasos. Tab oculta los paneles y Ctrl + K abre la paleta. |

## Herramientas

- T crea texto, R dibuja un rectángulo y O una elipse. Puedes hacer clic o arrastrar para definir las dimensiones. Mayús permite dibujar un cuadrado o un círculo.
- K crea un marco que también aparece en **Activos**. La opción **Mostrar en Activos** incorpora otras capas del documento. Insertar genera una copia independiente con identificadores propios.
- P dibuja segmentos. Termina con Enter o doble clic y cancela con Escape. B dibuja a mano alzada. E elimina trazos y notas. C crea una anotación.
- I aplica a la selección el relleno de otra capa, el color de un trazo o el píxel de una imagen local.
- Ctrl + Z deshace y Ctrl + Mayús + Z o Ctrl + Y rehacen. Cada documento conserva hasta 40 operaciones en memoria.

## Guardado e intercambio

En Windows, **Archivo → Guardar** (**Ctrl+S**) permite elegir un JSON la primera vez y actualiza ese archivo durante la sesión. **Guardar como** (**Ctrl+Mayús+S**) cambia el destino. **Abrir proyecto** (**Ctrl+O**) permite seguir editando un JSON. Las pestañas restauradas desde la copia local solicitan destino al guardar por primera vez tras reiniciar. **Inicio → Importar JSON** crea una copia independiente.

Windows escribe primero en un archivo temporal de la misma carpeta. Al sustituir un proyecto existente conserva la versión previa con el sufijo `.nodra.bak`. Para recuperarla, copia el respaldo y dale un nombre terminado en `.json`. Elige una ubicación distinta si el sistema de archivos impide la sustitución.

Las pestañas con un punto junto al nombre tienen cambios sin guardar. Al cerrarlas se pide confirmación. El zoom, el desplazamiento y la selección se incluyen en el siguiente guardado, sin modificar por sí solos el estado de edición. La configuración de la interfaz y la lista de pestañas se conservan aparte. El HTML autónomo guarda localmente con **Ctrl+S** y permite elegir un archivo con **Guardar como** en navegadores compatibles.

**Archivo → Recuperación cada 2 min** está desactivada inicialmente. Al activarla, los proyectos modificados tienen una copia temporal separada en IndexedDB. Si se interrumpe el editor, al volver a abrirlo puedes recuperar cada borrador en otra pestaña. Es posible perder lo editado desde la última copia. Sin recuperación se conserva únicamente lo guardado de forma manual.

**Exportar → Proyecto (.JSON)** guarda el árbol, la selección, las dimensiones, la vista y las capturas locales. Importar crea otro documento y admite el formato anterior. El historial de deshacer se reinicia al recargar. Conserva una copia JSON si vas a mover el proyecto, borrar datos del navegador o cambiar de equipo.

Las salidas SVG y PNG omiten por defecto notas y bocetos. Puedes incluirlos al exportar o marcar un trazo con **Conservar en el diseño**. El SVG y el PNG simplifican la tipografía, algunos efectos y los controles. El código generado es orientativo.

## Desarrollo y pruebas

Con Node.js y npm instalados, ejecuta desde la raíz del proyecto.

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 5173
```

En otra terminal, con Google Chrome instalado, ejecuta las comprobaciones.

```sh
npm run build
npm test
node tests/drag.cjs http://127.0.0.1:5173
node tests/phase1.cjs http://127.0.0.1:5173
node tests/phase2.cjs http://127.0.0.1:5173
node tests/cards.cjs
node tests/colors.cjs
node tests/extract.cjs
node tests/manual.cjs
node tests/layers.cjs
node tests/paint.cjs
node tests/clean-cut.cjs
```

La compilación comprueba TypeScript, genera la aplicación en dist y reconstruye el HTML autónomo con fuentes, CSS y JavaScript incluidos. Las pruebas utilizan Playwright con perfiles aislados. Sin URL prueban el archivo autónomo. La carpeta preview conserva los estilos auxiliares de la entrega anterior.

### Compilar y probar el MSI

En Windows x64, con Windows PowerShell (incluido en Windows), npm y las dependencias de desarrollo instaladas, ejecuta desde la raíz del proyecto.

```sh
npm run build:windows
powershell -NoProfile -ExecutionPolicy Bypass -File tests/windows-ui.ps1
npm run test:windows
```

La primera compilación descarga WiX y el SDK de WebView2 y comprueba sus huellas SHA-256. Las siguientes reutilizan la caché en `windows/.tools`. Se usa el compilador de .NET Framework incluido en Windows. El resultado es `release/NODRA-v2.8-Windows-x64.msi`. El icono de Windows se genera desde `NODRA Icon.png`, salvo el tamaño de 16 px, que está dibujado a mano en `windows/icon-16.png`. Para publicar una actualización, aumenta la versión de package.json y conserva UpgradeCode y la ruta del perfil.

La primera prueba muestra el diálogo del MSI en modo de diseño. La segunda prueba se ejecuta en un perfil temporal independiente del editor instalado. Extrae una imagen administrativa del MSI sin registrar el producto, verifica los archivos, usa un perfil temporal en `test-results`, edita una captura, reinicia el editor y comprueba la exportación JSON mediante el cuadro de guardado de Windows.

El [documento de producto](Editor-visual-de-interfaces-v2.md) conserva el objetivo a largo plazo. Siguen pendientes la conexión a proyectos reales, la biblioteca de patrones por proyecto y una interfaz íntegramente nativa. El programa de Windows actual reutiliza la interfaz web. El explorador de proyecto aún es una demostración.
