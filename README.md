# NODRA

Editor visual de interfaces, en español. Convierte la captura de una pantalla en capas que puedes cambiar, retoca una web de tu equipo a la vista o diseña desde cero. Después te llevas una imagen, el código o un encargo listo para Claude Code.

Todo ocurre en tu equipo: no hay cuentas, ni servidor, ni envío de datos.

![El editor con una captura ya separada en capas: una ficha se ha movido con todo su contenido y el hueco ha quedado limpio](docs/editor.png)

## Instalar

**En Windows 10 u 11.** Descarga el instalador (`NODRA-vX.Y-Windows-x64.msi`) desde la [página de versiones](https://github.com/DyingBox1-dat/nodra/releases/latest) y ábrelo. Se instala solo para tu cuenta, sin permisos de administrador. Necesita Microsoft Edge WebView2, que ya viene con Windows.

El instalador todavía no lleva firma digital, así que Windows o tu antivirus pueden avisar de que no lo conocen o tardar unos minutos en analizarlo. Déjales terminar. Si prefieres no fiarte de un archivo descargado, puedes [compilarlo tú](#desarrollo).

**Sin instalar nada.** Abre `NODRA-vX.Y.html` con Chrome o Edge. Es el mismo editor en un solo archivo y funciona sin conexión. No incluye la conexión con webs de tu equipo ni la lectura de textos, porque un navegador no tiene permiso para hacerlo.

## Tres formas de trabajar

### Captura: de una imagen a capas

1. Pega una imagen con **Ctrl+V**, suéltala en la ventana o elige **Importar una captura**.
2. NODRA propone las regiones que ve: fichas, campos, botones, textos e imágenes. Corrige las que haga falta, desmarca lo que quieras dejar en el fondo o usa **Dibujar región**.
3. Pulsa **Crear capas**. Cada región se convierte en una capa que puedes mover, cambiar o quitar. Fichas, botones y campos conservan su color, su borde, sus esquinas y su sombra como ajustes normales, y el fondo que tapaban se repara.

Las letras de la captura se conservan tal cual, como imagen, hasta que escribes encima con doble clic. En el programa de Windows, además, NODRA lee los textos: los usa para poner nombre a las capas y puede convertirlos en texto editable. Los tipos de región y los textos leídos son sugerencias; conviene repasarlos.

La captura original no se modifica. **Comparar antes y después** la pone al lado del resultado. Prueba con la [captura de ejemplo](ejemplos/actividad.png).

![A la izquierda, la captura original; a la derecha, la editada](ejemplos/actividad-comparacion.png)

Se admiten imágenes de hasta 24 megapíxeles y 16 384 píxeles por lado.

### Proyecto: una web de verdad

Solo en el programa de Windows.

1. Elige la carpeta de tu web y ábrela. Si la tienes en marcha con Vite, Next, Live Server u otro parecido, aparecerá en la lista; si son archivos sueltos, NODRA abre su `index.html`.
2. Pulsa **Elegir elemento** (**Ctrl+Mayús+C**) y haz clic en lo que quieras cambiar. A la derecha verás sus estilos y de qué archivo sale cada uno.
3. Cambia colores, letras, espacios o tamaños. Se ve al momento y nada toca tus archivos todavía. Un aviso indica a cuántos elementos afecta cada regla.
4. **Ver las líneas que cambian** enseña la diferencia antes de guardar. Al guardar solo se tocan esas líneas, en los archivos CSS o dentro del `<style>` de un componente de Vue, Svelte o Astro, y la versión anterior queda en `%LOCALAPPDATA%\NODRA\Copias`.

Lo que no se puede guardar en un archivo CSS (cambiar un único elemento, por ejemplo, o dejar una nota) se reúne en un encargo para que lo aplique Claude Code. Si tus estilos los genera Sass o Less y hay mapa de origen, NODRA te dice en qué línea están escritos y no toca el CSS generado. Y si usas Tailwind, el encargo traduce cada cambio a sus clases («cambia `p-4` por `p-6`»).

NODRA solo abre webs de este equipo (también con `https://localhost` y certificado propio) y de la carpeta que has elegido solo escribe estilos: archivos `.css` y, en los componentes `.vue`, `.svelte` y `.astro`, lo que va dentro de `<style>`.

### Lienzo libre: desde cero

Rectángulos, elipses, textos, marcos, pluma, pincel y componentes reutilizables, con guías, ajuste magnético, grupos y alineación. **Recortar y extraer** (**M**) copia o corta una zona de cualquier imagen a una capa nueva y repara el hueco.

## Llevarte el resultado

**Exportar** (**Ctrl+E**) ofrece:

- **Imagen** PNG a tamaño normal, doble o triple, y SVG. Salen como se ven en el lienzo.
- **Código** en React con Tailwind o en HTML con CSS.
- **Encargo para Claude Code**: un ZIP con la lista de cambios escrita y las imágenes de antes y después. También puedes copiar solo el texto.
- **Proyecto** (`.nodra`), para seguir editando en otro equipo.

## Guardar y recuperar

**Ctrl+S** guarda el proyecto en el archivo que elijas (`.nodra`; los `.json` de versiones anteriores se abren y se guardan igual). En el programa de Windows, un doble clic en un `.nodra` lo abre. En Windows, la versión anterior se conserva al lado con el sufijo `.nodra.bak`. Si la ventana se cierra de golpe, NODRA recupera lo que quedó sin guardar al volver a abrirla. Los proyectos recientes están en **Inicio**.

En Windows los datos del editor viven en `%LOCALAPPDATA%\NODRA` y siguen ahí si desinstalas el programa. En el navegador dependen de sus datos de navegación: guarda un archivo de cada proyecto importante.

## Si algo falla

En Windows, **Ayuda → Copiar datos para pedir ayuda** copia la versión de NODRA, de Windows y los últimos fallos, para pegarlos donde pidas ayuda. No lleva nombres, rutas ni textos de tus proyectos. El registro completo está en `%LOCALAPPDATA%\NODRA\registro.txt`.

## Teclado y ratón

**F1** enseña todos los atajos y **Ctrl+K** busca cualquier acción por su nombre. Los más usados:

| Para                         | Haz esto                                   |
| ---------------------------- | ------------------------------------------ |
| Moverte por el lienzo        | Espacio y arrastrar, botón central o rueda |
| Acercar y alejar             | Ctrl y rueda, o Ctrl+Espacio y arrastrar   |
| Encajar todo · Ver al 100 %  | Ctrl+0 · Ctrl+1                            |
| Elegir varias capas          | Mayús y clic, o arrastrar desde el fondo   |
| Mover sin ajuste magnético   | Mantén Alt después de empezar a arrastrar  |
| Mantener la proporción       | Mantén Mayús                               |
| Escribir en una capa         | Doble clic                                 |
| Duplicar · Agrupar           | Ctrl+J · Ctrl+G                            |
| Cambiar el grosor del pincel | Alt y arrastrar con el botón derecho       |
| Ocultar los paneles          | Tabulador                                  |

## Desarrollo

Con [Node.js](https://nodejs.org) 22.13 o posterior y Google Chrome:

```sh
npm ci
npm run dev            # desarrollo con recarga
npm run build          # genera NODRA-vX.Y.html
npm test               # calidad, núcleo e interfaz
npm run build:windows  # además, el programa y su instalador en release/
npm run test:windows   # prueba el programa que lleva el instalador
```

La primera compilación para Windows descarga WiX y el SDK de WebView2 y comprueba sus huellas. No hace falta instalar Visual Studio: usa el compilador que trae Windows.

[CLAUDE.md](CLAUDE.md) explica cómo está organizado el código y las reglas de la casa. [docs/parte-2.md](docs/parte-2.md) recoge lo que queda por hacer.

## Licencia

[MIT](LICENSE)
