# Parte 2

Lo que queda por hacer en NODRA después de la 2.9, listo para continuar en otra sesión (por ejemplo, con Sonnet 5.6). La parte 1 rehízo el núcleo, el lienzo, el guardado, las exportaciones, el modo Proyecto y el programa de Windows. Aquí están los remates y la distribución.

## Antes de empezar

1. Lee [CLAUDE.md](../CLAUDE.md): explica las carpetas, las órdenes y las reglas de la casa.
2. Comprueba que todo parte de verde: `npm ci`, `npm run build` y `npm test`.
3. Haz las tareas de una en una y por orden. Cada una termina con su prueba, `npm test` sin fallos y un commit propio.
   - Si tocas el lienzo, las capas o el historial, pasa además `node tests/ui/random.cjs 100 40 90` y compara `npm run perf` antes y después: que siga ligera es la condición principal.
4. Responde en español y sin tecnicismos. Pregunta solo lo marcado como **Decisión pendiente**.

Tres avisos del equipo en el que se trabaja:

- Va justo de memoria. Las pruebas de interfaz abren varios Chrome a la vez; `scripts/test-ui.mjs` ya se ajusta a la memoria libre. No lances dos baterías a la vez.
- El antivirus analiza cada `NODRA.exe` recién compilado, porque no está firmado. Déjale terminar. No lo desactives, no añadas excepciones y junta cambios antes de recompilar.
- En `tests/windows` se maneja la ventana de verdad. Mientras corre, no hay que tocar el ratón.

## 1. Publicar la 2.9

**Decisión pendiente:** cuándo publicarla.

- Compila con `npm run build:windows` y pasa `npm run test:windows`.
- Actualiza `docs/novedades.md` si se añadió algo después.
- En el repositorio solo está el HTML de la versión actual. Si `NODRA-v2.8.html` sigue ahí, quítalo con `git rm --cached`, que conserva el archivo en el equipo.
- Nadie usa ya `preview/extra2.css`, `preview/portable.css`, `src/assets/nodra-icon.png` ni `src/assets/nodra-favicon.png`. Pregunta antes de quitarlos.
- Crea la etiqueta `v2.9` y una versión en GitHub con el MSI, el HTML y la huella SHA-256 del MSI en el texto. Mira la 2.8 como modelo.
- `.github/workflows/comprobar.yml` pasa las pruebas en cada subida. Comprueba que la primera ejecución sale en verde: se escribió sin poder probarla en GitHub.

**Hecho cuando** el enlace «página de versiones» del README descarga la 2.9 y se instala encima de la 2.8 sin perder proyectos.

## 2. Abrir proyectos con doble clic (`.nodra`)

Hoy un proyecto es un `.json` y hay que abrirlo desde el programa. `windows/Files.cs` ya admite las dos terminaciones.

- **`windows/Files.cs`**: que guardar proponga `.nodra` (`DefaultExt` y el orden del filtro). Los `.json` se siguen abriendo y guardando con su nombre.
- **`src/services/files.ts`** y `ExportDialog.tsx`: la descarga del proyecto también termina en `.nodra`.
- **`windows/Setup.wxs`**: asocia `.nodra` con `ProgId`, `Extension` y `Verb` dentro del componente `Editor`, con el icono del programa. No asocies `.json`: es de todos.
- **`windows/Nodra.cs`**: `Main` recibe la ruta. Si ya hay una ventana abierta, `ShowOther` tiene que pasársela; hoy solo la trae delante. Usa `WM_COPYDATA` o una tubería con nombre propia de la sesión del usuario, y valida que sea un archivo existente con una de las dos terminaciones.
- **`windows/Bridge.cs`** y **`src/state/session.ts`**: un suceso `open-file` con `{ name, text, file }`, igual que lo que devuelve `open`. En la página basta con llamar a `openText`. Ojo con la llegada antes de que la página esté lista: guárdalo y envíalo cuando pida el primer mensaje.

**Hecho cuando** `tests/windows/windows.cjs` abre un `.nodra` pasado como argumento, con el programa cerrado y con el programa abierto, y la página sigue sin conocer la ruta.

## 3. Registro de errores

Si algo falla en el equipo de otra persona, hoy no queda rastro.

- **`windows/`**: un `Log.cs` pequeño que escriba en `%LOCALAPPDATA%\NODRA\registro.txt`, con fecha y versión, y que se recorte a unos 200 KB. Apunta las excepciones sin atrapar (`Application.ThreadException`, `AppDomain.UnhandledException`) y los reinicios de la vista (`Restart`).
- **`src/services/host.ts`**: una acción `log` para los errores de la página (`error`, `unhandledrejection` y `ErrorBoundary`).
- **Menú Ayuda**: «Copiar datos para pedir ayuda», con versión, Windows, WebView2 y las últimas líneas.

**Cuidado:** nada de rutas completas, textos ni nombres de los proyectos. Que se pueda pegar en público sin pensarlo.

## 4. Firma digital

Quita los avisos de Windows y del antivirus con el tiempo, y es lo que más confianza da a quien se lo descarga.

**Decisión pendiente:** la vía. Situación en diciembre de 2026; confírmala antes de pagar nada:

| Vía                                                                                          | Coste                      | Quién aparece como autor     | Condiciones                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [SignPath Foundation](https://signpath.org/terms)                                            | Gratis para código abierto | SignPath Foundation          | Repositorio público, sin piezas privativas, compilación automática desde GitHub, verificación en dos pasos y una página con la política de firma. Hay que solicitarlo y pueden tardar. |
| [Certum, código abierto](https://shop.certum.eu/open-source-code-signing-on-simplysign.html) | De pago, un año            | El nombre real de la persona | Verifican la identidad. El nombre legal queda a la vista en la firma.                                                                                                                  |
| [Azure Artifact Signing](https://azure.microsoft.com/en-us/products/artifact-signing)        | De pago, mensual           | La empresa                   | En la Unión Europea solo empresas; las personas, solo en Estados Unidos y Canadá.                                                                                                      |

Recomendación: solicitar SignPath. NODRA es MIT, público y ya se compila en GitHub Actions.

- **`windows/build.ps1`**: firma `NODRA.exe` después de compilarlo y antes de empaquetarlo, y el MSI al final, solo si existe la variable de entorno con la orden de firma. Sin ella, todo sigue como ahora.
- La clave nunca entra en el repositorio.
- Una firma nueva no quita los avisos el primer día: SmartScreen da confianza según las descargas.

## 5. Avisar de una versión nueva

**Decisión pendiente:** si se comprueba sola o solo cuando se pide. El README promete que nada sale del equipo, así que lo prudente es un interruptor en el menú Ayuda, apagado al principio, y la opción «Buscar una versión nueva».

- **`windows/`**: una acción `update-check` que consulte `https://api.github.com/repos/DyingBox1-dat/nodra/releases/latest` como mucho una vez al día y compare con su versión. La página no hace la consulta: su política de seguridad no le deja salir a Internet, y así debe seguir.
- Si hay una nueva, un aviso discreto con un botón que abra la página de versiones en el navegador. Es una dirección fija en el código, no la que llegue en la respuesta.
- Descargar e instalar sola queda para cuando haya firma: sin ella no se puede comprobar de quién es el archivo.

## 6. Modo Proyecto: más tipos de web

Hoy se editan archivos `.css`, incluidos los CSS Modules y los estilos de componentes de Vue, Angular y Astro cuando están en su propio archivo. Por orden de utilidad:

1. **Estilos dentro de un componente** (`<style>` de un `.vue`, `.svelte` o `.astro`): es CSS normal entre dos etiquetas. `src/core/css.ts` ya sabe cambiar solo las líneas necesarias; falta leer y escribir ese trozo del archivo. Obliga a ampliar los tipos que `windows/WebProject.cs` permite escribir, así que el resto del archivo tiene que quedar idéntico, byte a byte, y con su prueba.
2. **Sass y otros con mapa de origen**: las hojas traen `sourceMapURL`. Con él se puede decir en qué línea del `.scss` está cada cosa y pasarlo al encargo. No escribas en `.scss`: una propiedad puede venir de una mezcla o de un cálculo.
3. **Tailwind**: el estilo está en las clases del HTML. Lo útil es que el encargo traduzca el cambio («de `p-4` a `p-6`») con el tamaño más cercano de su escala.
4. **`https://localhost`** con certificado propio: WebView2 lo rechaza. Acéptalo solo para este equipo con `ServerCertificateErrorDetected`, comprobando la dirección con `IsLocal`.

**Cuidado:** no amplíes la lista `Allowed` ni los tipos de archivo que se escriben sin una razón que quepa en una frase.

## 7. Capturas: lo que aún se resiste

La medida es `node tests/detector/medir.cjs`. Punto de partida, en elementos bien reconocidos: 1207 de 1228 en `ajuste` y 333 de 350 en `control` (1225 y 335 con los textos que lee Windows), a unos 60 ms por captura. Un cambio vale si esas cifras no bajan, no tarda más y `tests/ui/separate.cjs` sigue pasando.

Por orden de utilidad:

1. **Botones y campos sin texto leído.** Windows se salta a veces los textos muy cortos. Vuelve a pedir la lectura solo de esos recortes, ampliados y todos juntos en una imagen, para no llamar al lector una vez por botón (`readLines` en `src/services/capture.ts`, `windows/Reader.cs`).
2. **Degradados de tres colores o más.** Hoy se quedan como imagen. Una capa guarda dos colores y un ángulo (`src/types/editor.ts`); ampliar eso toca `src/core/view.ts`, el panel de relleno y los proyectos guardados, que deben seguir abriéndose.
3. **Fichas blancas sin borde sobre un fondo casi blanco**, con una sombra mínima: las esquinas de arriba pueden salir rectas o con un píxel de más (`src/services/shape.ts`).
4. **Sombras sobre una foto o un degradado, resplandores de color y anillos de foco.** Se quedan pintados en el fondo al mover la capa (`src/services/shadow.ts`).
5. **Campos de fecha y zonas con borde discontinuo.** Salen como imagen.

En el navegador no hay lector de textos, así que los que están encima de una foto no se separan. Es un límite conocido, no un fallo.

## 8. Biblioteca de piezas entre proyectos

«Activos» solo muestra lo del proyecto abierto. Permite guardar una pieza para usarla en cualquiera.

- Un almacén nuevo en `src/services/storage.ts`, con las mismas imágenes compartidas que ya usan los proyectos. `cleanImages` tiene que contar las de las piezas o borrará las suyas.
- `src/panels/AssetsPanel.tsx`: apartado «Mis piezas», con miniatura, nombre y eliminar.
- Insertar copia la pieza con identificadores nuevos, como ya hace con los activos.

## 9. Dependencias que han cambiado de versión mayor

De una en una, con `npm test`, `npm run perf` y el tamaño del HTML antes y después: `vite` 8 con `@vitejs/plugin-react` 6, `typescript` 7 y `lucide-react` 1. Lee sus notas de cambios. Si una no aporta nada y obliga a tocar mucho, déjala anotada y sigue.

## 10. Repaso de accesibilidad

- Recorre las tareas principales con Narrador de Windows: importar, crear capas, cambiar un color, guardar.
- Modo de contraste alto de Windows (`forced-colors`): que se vean la selección, el foco y los tiradores.
- Letra ampliada al 200 % en la ventana de 1366 × 768.

## Ideas para más adelante

No están decididas. Coméntalas antes de empezar.

- Comparar dos capturas de la misma pantalla y sacar la lista de diferencias.
- Traer una pantalla de la web conectada ya separada en capas usando su HTML, sin pasar por el detector.
- Varias páginas en un proyecto.
