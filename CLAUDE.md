# NODRA

Editor visual de interfaces en español. Tres formas de trabajar, una por pestaña de la barra superior:

- **Captura**: separa una imagen en capas editables y prepara el encargo para una IA.
- **Proyecto**: abre una web de este equipo, cambia sus estilos a la vista y los guarda en sus archivos CSS. Solo en el programa de Windows.
- **Lienzo libre**: diseño desde cero.

React 19 + TypeScript estricto + Tailwind 4. Todo se empaqueta en un único HTML que funciona sin servidor ni conexión, y ese mismo HTML va dentro del programa de Windows (C# con WebView2).

## Órdenes

| Orden                             | Para qué                                                                  |
| --------------------------------- | ------------------------------------------------------------------------- |
| `npm run dev`                     | Desarrollo con recarga.                                                   |
| `npm run build`                   | Comprueba tipos y genera `NODRA-vX.Y.html`.                               |
| `npm run build:windows`           | Lo anterior, más `NODRA.exe` y el instalador en `release/`.               |
| `npm run lint` · `npm run format` | Reglas de calidad y formato.                                              |
| `npm run test:unit`               | Núcleo, en milisegundos.                                                  |
| `npm run test:ui -- paint layers` | Interfaz en Chrome, sobre el HTML ya construido. Sin nombres, todas.      |
| `npm run test:windows`            | El programa que lleva el instalador. Con `-- --exe`, el recién compilado. |
| `npm run perf -- 500`             | Tiempo por paso al mover, desplazar, acercar y pintar con N capas.        |

Las pruebas de interfaz usan el HTML construido: después de cambiar código hay que ejecutar `npm run build`. Si una falla, deja una imagen en `test-results/`.

`tests/ui/random.cjs` usa el editor al azar y comprueba que deshacerlo todo devuelve el proyecto a como estaba. Es la que más fallos raros encuentra: tras un cambio en el lienzo, las capas o el historial, pásala con más semillas (`node tests/ui/random.cjs 100 40 90`). Si falla dice la semilla, y con ella se repite igual.

`node tests/detector/medir.cjs ajuste --detalle` mide el detector de capturas con páginas cuya estructura se conoce y dice qué falla en cada una. Trabaja con las de `ajuste`; las de `control` se miran solo al final, para saber si la mejora vale fuera de los ejemplos.

`npm run test:windows` saca el programa del instalador, sin instalar nada, y maneja la ventana de verdad: mientras corre no hay que tocar el ratón. También tira la página, la web conectada y el motor del navegador para comprobar que no se pierde nada.

## Cómo está hecho

Las dependencias van en un solo sentido: `core` ← `services` ← `state` ← `canvas`, `panels`, `web`, `dialogs` ← `app`.

| Carpeta                                           | Contenido                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `src/core`                                        | Funciones puras, sin React ni navegador. Aquí se decide todo lo que se puede probar solo.  |
| `src/services`                                    | Lo que habla con el exterior: archivos, IndexedDB, detección, dibujo de imágenes, Windows. |
| `src/state`                                       | Almacenes fuera de React (`createStore`, `useStore`, `watch`).                             |
| `src/canvas`                                      | El lienzo. `gestures.ts` lleva el ratón; `camera.ts`, el zoom y el desplazamiento.         |
| `src/panels`, `src/web`, `src/dialogs`, `src/app` | Interfaz.                                                                                  |
| `src/ui`                                          | Controles comunes. Antes de crear uno, mira si ya existe.                                  |
| `windows`                                         | Programa de Windows. `Bridge.cs` recibe las peticiones de la página.                       |

Piezas que conviene conocer antes de tocar nada:

- **`core/view.ts`** describe cómo se ve una capa (`describe`). La pantalla, el PNG, el SVG y el código salen de esa misma descripción. Un cambio de aspecto se hace ahí y vale para todos; `tests/ui/fidelity.cjs` lo comprueba píxel a píxel.
- **El árbol de capas es inmutable.** Se cambia con las funciones de `core/layers.ts` y `state/workspace.ts`, que se ocupan del historial.
- **Mover, desplazar y acercar no pasan por React.** Mientras dura el gesto se escribe el estilo directamente y al soltar se guarda en el estado. Es lo que mantiene fluido un proyecto grande.
- **`app/commands.ts`** es la única lista de acciones: de ahí salen los menús, los atajos y la paleta.
- **Guardado (`state/session.ts`, `services/storage.ts`).** Cada ventana tiene sus borradores y apunta de qué versión guardada parte cada proyecto. Antes de escribir se comprueba que nadie ha guardado otra entretanto; si la hay, se pregunta. Con los archivos se hace lo mismo mediante la huella de su contenido (`stamp`). Nada debe escribir saltándose ese camino.
- **Capturas.** `services/detection` busca las regiones y `services/capture.ts` las convierte en capas, con lo que averiguan `services/shape.ts` (color, degradado, borde y esquinas) y `services/shadow.ts` (sombra). `services/lettering.ts` encuentra la letra, el tamaño y el sitio exacto de un texto para que al hacerlo editable (`state/text.ts`) no se mueva. Una captura recién separada tiene que verse igual que la original: lo exige `tests/ui/separate.cjs`. En los bucles por píxel usa el tipo `Picture`: leer `data` y `width` directamente de un `ImageData` es bastante más lento.
- **`core/css.ts`** cambia hojas de estilo sin reescribirlas: solo toca las líneas necesarias. **`core/source.ts`** relaciona cada regla de la web con la de su archivo, aunque al compilar cambien los nombres (CSS Modules, Vue, Angular).
- **`services/page.ts`** habla con la web conectada mediante el inspector del navegador (CDP). `state/web.ts` guarda los cambios pendientes y los vuelve a aplicar si la web se recarga o el archivo cambia por fuera.
- **`windows/WebProject.cs`** muestra esa web. Una carpeta sin servidor la sirve él mismo (`Serve`), sin archivos que empiecen por punto ni nada de fuera de la carpeta.

## Reglas

- Textos, comentarios y nombres de pruebas en español sencillo. Los comentarios explican el porqué.
- **Ligero ante todo.** Nada de `backdrop-filter`, WebGL ni animaciones continuas. Una dependencia nueva necesita un motivo. Si tocas el lienzo, compara `npm run perf` antes y después.
- **La página no recibe rutas de archivos**, solo fichas. En el modo Proyecto, Windows acepta únicamente webs de este equipo, las órdenes de la lista `Allowed` y archivos `.css` de la carpeta elegida. No amplíes nada de eso sin necesidad.
- Lo que la persona no ha guardado nunca se pierde en silencio: o se pregunta o se recupera.
- El programa se compila con el `csc.exe` de Windows: **C# 5**, sin `$""`, `?.`, `nameof` ni funciones locales.
- Un fallo corregido lleva su prueba.
- Al cambiar de versión, edita solo `package.json`: los nombres de archivo y el instalador salen de ahí.

## Sin firma digital

El programa y el instalador no están firmados. SmartScreen y los antivirus (por ejemplo, Avast CyberCapture) pueden retener cada compilación nueva hasta analizarla. Es lo esperado: hay que dejarles terminar, no desactivarlos ni añadir excepciones. Por eso conviene juntar cambios antes de recompilar el programa; casi todo se puede probar en Chrome con `npm run test:ui`.
