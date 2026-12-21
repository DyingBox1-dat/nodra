# NODRA · Editor visual de interfaces · Versión 2

> Este documento describe el objetivo final de NODRA. La fase 1 consolidó la edición manual y la persistencia local. La fase 2 incorpora la detección local de regiones en capturas, su corrección y la comparación con el original. El [README](README.md) detalla las funciones disponibles. La edición para Windows incorpora el editor en una ventana WebView2 y se distribuye con un MSI por usuario. La integración con proyectos reales y la biblioteca de patrones por proyecto quedan para entregas posteriores.

**Objetivo.** Abrir una captura o una aplicación propia, modificar lo que se ve y decidir si entregar una referencia visual o aplicar un cambio al proyecto. La primera versión debe funcionar localmente, sin modelos de IA, servicios de interpretación, cuentas externas ni consumo de créditos.

## El caso que debe resolver primero

En Actividad, el título «Enviar el contrato de mantenimiento» adquiere un fondo negro y un contorno ámbar al editarlo. Quiero poder seleccionar el campo, pulsar **Sin caja** y seguir escribiendo en el mismo sitio. El indicador circular, el selector «Pendiente» y el área de descripción deben conservar su aspecto.

En una captura necesito una imagen convincente del resultado. En un proyecto necesito conservar el campo real, su valor, el área de clic, el foco con teclado y la forma de guardar. El control visual puede ser el mismo en ambos casos.

## Dos entradas en un mismo editor

| Acción | Captura | Proyecto conectado |
| --- | --- | --- |
| Abrir | Pegar una imagen o arrastrarla al lienzo. | Elegir la carpeta del proyecto y abrir su vista de desarrollo dentro del editor. |
| Seleccionar | Detectar zonas por geometría, color y contraste. Permitir ajustar la selección manualmente. | Inspeccionar el elemento renderizado, sus dimensiones, sus estilos y su relación con otros elementos. |
| Corregir | Convertir una región en una capa editable o conservarla como recorte. | Previsualizar el cambio sobre el elemento existente. Mantener el comportamiento de la aplicación. |
| Entregar | Exportar PNG limpio, PNG anotado, comparación o instrucciones breves. | Revisar los archivos y las líneas afectadas. Aplicar el cambio, exportar un parche o conservarlo como referencia. |

### La conexión entre ambos modos

Al capturar una pantalla desde un proyecto abierto, guardar la imagen y un archivo de datos dentro del proyecto del editor. Cada región puede conservar su identificador, posición, tamaño, estado, propiedades relevantes y vínculo con el código cuando sea verificable. Registrar también la versión del proyecto y el ancho de la vista.

Así puedes congelar un menú abierto o un título enfocado, editar la captura más tarde y pulsar **Localizar en el proyecto**. Si el componente ha cambiado, el editor vuelve a comprobar la correspondencia antes de proponer una modificación. La exportación como PNG para compartir excluye esos datos internos.

## Cómo especializar el detector sin entrenar un modelo

### 1. Medir

Buscar superficies de colores parecidos, cambios de contraste, contornos cerrados, esquinas, alineaciones, separaciones y patrones repetidos. Agrupar los píxeles que pertenecen a cada región y guardar medidas que se puedan inspeccionar.

### 2. Proponer

Comparar las regiones con una biblioteca local de reglas y plantillas. Una caja horizontal que contiene una línea de texto y una flecha al extremo derecho puede proponerse como selector. Una caja alta con texto arriba a la izquierda puede proponerse como área de texto. Una coincidencia ambigua queda como forma editable. El usuario puede corregir el tipo.

### 3. Recordar una corrección

Al corregir una detección, ofrecer **Guardar como patrón de este proyecto**. Mostrar las características que se conservarán y dejar elegir cuáles pueden variar.

Por ejemplo, en «Pendiente» interesa conservar la flecha a la derecha, el alineamiento y los márgenes relativos. Conviene permitir otros valores, anchos y colores. Así la plantilla puede reconocer «En curso» sin confundir el título con el selector.

Las reglas guardadas pueden probarse contra otras pantallas, desactivarse, editarse o eliminarse. Se priorizan las reglas del proyecto sobre las generales. Ninguna corrección modifica por sí sola los demás diseños.

### 4. Usar proyectos propios como fuente de ejemplos

Cuando el proyecto exponga un selector real, el editor puede registrar sus medidas junto con una muestra visual. El usuario decide si incluirlo en su biblioteca. Conviene registrar varios estados y guardar también casos parecidos que deban excluirse. Por ejemplo, un botón con una flecha de navegación podría parecer un selector.

### 5. Resolver el texto por etapas

Detectar el bloque de texto, leer las letras e identificar la fuente son tareas distintas. La primera versión puede conservar las letras como recorte, tomar el contenido del proyecto conectado o permitir transcribirlo. En un título sobre fondo uniforme se puede aislar la tinta de las letras y corregir los bordes a mano. Si el fondo es complejo, conviene ofrecer una máscara ajustable.

Para cambiar de fuente hace falta disponer del texto editable. El reconocimiento automático de texto mediante modelos locales quedaría como ampliación opcional si en el futuro se acepta usar IA sin servicios de pago.

## Cómo editar el proyecto sin perder su lógica

Empezar con aplicaciones web propias en desarrollo y hojas de estilo locales. El primer caso compatible será una propiedad CSS cuyo origen se pueda verificar. Los componentes de escritorio nativos y el código generado por herramientas de compilación requieren integraciones adicionales.

1. **Navegar.** Usar la app hasta llegar al estado deseado. Activar «Inspeccionar» mediante un atajo para congelar la referencia sin perder el estado de edición.
2. **Seleccionar.** Distinguir entre el texto, el campo y la fila. Mostrar el elemento real, el estilo que se aplica y las demás coincidencias conocidas de la regla.
3. **Delimitar.** Elegir qué debe cambiar y cuándo. Por ejemplo, «Solo el título de Actividad» y «Al editar». Cambiar todos los campos de texto requiere elegir ese alcance.
4. **Previsualizar.** Aplicar temporalmente los estilos. Probar textos largos, navegación con Tab y guardado. Si un borde ocupa espacio, hacerlo transparente puede evitar un desplazamiento.
5. **Revisar el código.** Buscar el origen en los archivos editables. Mostrar la diferencia y las posibles instancias afectadas. Si una regla es compartida, proponer un estilo local o pedir que se acote la selección.
6. **Aplicar y verificar.** Comprobar que el archivo sigue en la versión revisada. Aplicar el cambio mínimo, recargar, comprobar la apariencia y ofrecer deshacer. Si el origen sigue siendo ambiguo, entregar la propuesta visual y el CSS sugerido.

El inspector puede identificar un campo real aunque desconozca cómo se guarda su valor. Para cambiar el aspecto basta con conservar ese campo y ajustar sus estilos. La demostración del título no requiere reconstruir su lógica.

## Funciones compartidas

- **Lienzo y capas.** Seleccionar, mover, redimensionar, alinear, agrupar, duplicar, ocultar, bloquear, eliminar y deshacer. En una imagen, conservar una referencia intacta y corregir la huella del elemento al quitarlo.
- **Formas con función.** Convertir un círculo en una casilla de verificación, un rectángulo en un campo y una forma redondeada en un botón. Permitir ajustar las esquinas juntas o por separado.
- **Diseño y código.** Mantener sincronizadas las propiedades compatibles. Distinguir el código propuesto para una captura del código vinculado a un proyecto. La salida de escena completa debe identificar qué regiones siguen siendo imágenes.
- **Pincel.** Usar una capa de anotaciones excluida del resultado limpio. Permitir conservar un trazo como parte del diseño cuando se elija explícitamente.
- **Entrega para IA.** Generar una frase a partir de las diferencias entre el estado inicial y el final mediante plantillas locales. Incluir únicamente cambios deliberados. Copiar el texto y las imágenes para usarlos en Claude Code o Codex queda a elección del usuario.

## Pruebas iniciales de viabilidad

| Prueba | Resultado | Límite |
| --- | --- | --- |
| Detección por color y geometría | En una captura de la demo se localizaron tres rectángulos oscuros. Tras quitar la caja del título quedaron dos. Las dos cajas restantes también se detectaron en dos vistas más estrechas. | Se usaron capturas de la reconstrucción manual. No se verificó la imagen original ni la identificación automática de la función de cada caja. |
| Modificación directa de CSS | En un formulario web de prueba se ajustó la regla de foco del título. El campo mantuvo su posición y tamaño, el indicador de teclado y el envío con Enter. Los fondos del selector y la descripción siguieron iguales. | El ejemplo usa una regla sencilla y una hoja de estilo propia. Queda por resolver la correspondencia en proyectos con estilos compartidos o compilados. |

## Orden de desarrollo

1. **Un cambio completo en un proyecto web.** Abrir una aplicación local, seleccionar el título, editar el estado de foco, revisar el CSS, aplicar y deshacer. Guardar una captura vinculada.
2. **Capturas externas.** Pegar una imagen, detectar cajas y líneas de texto, corregir regiones, anotar y exportar el antes y el después. Generar instrucciones mediante una plantilla.
3. **Biblioteca por proyecto.** Registrar controles desde la app conectada, ajustar las reglas con ejemplos y comprobar qué ocurre al cambiar textos, escalas y temas.
4. **Composición y exportación.** Incorporar creación de componentes, variantes de estado, disposición adaptable y exportación del código de la selección o de la escena.

La IA puede incorporarse más adelante para sugerir interpretaciones difíciles. Las funciones anteriores deben seguir disponibles con esa opción desactivada.
