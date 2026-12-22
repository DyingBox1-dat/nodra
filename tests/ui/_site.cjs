// La web de ejemplo con la que se prueba el modo Proyecto: dos archivos de estilos y un CSS
// Module, un componente con sus estilos, una variable, una regla compartida por dos botones y otra que no está en ningún archivo.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const HTML = `<!doctype html><html lang="es"><title>Tienda de prueba</title>
<link rel="stylesheet" href="/css/base.css"><link rel="stylesheet" href="/css/botones.css"><link rel="stylesheet" href="/css/aviso.module.css">
<style>.suelto { letter-spacing: 1px }</style>
<main><h1 class="titulo suelto">Alta de clientes</h1>
<div class="acciones"><button class="btn btn-primary">Guardar</button><button class="btn">Cancelar</button></div>
<p class="_aviso_1x2y3_2">Faltan datos</p></main>
<footer class="pie" data-v-7ba5bd90>Pie de la tienda</footer>
<p class="sello p-4 text-sm">Envío gratis</p>`;
const BASE = `/* Colores de la tienda */
:root {
  --accent: #7c3aed; /* morado */
  --hueco: 12px;
}
body { margin: 0; font: 16px/1.5 sans-serif; }
`;
const BOTONES = `.acciones { display: flex; gap: var(--hueco); }
.btn {
  border: 1px solid #cccccc;
  border-radius: 6px;
  padding: 8px 16px;
}
.btn-primary {
  background: var(--accent);
  color: white
}
.btn:hover { opacity: 0.8; }
@media (max-width: 600px) {
  .btn { width: 100%; }
}
`;
const AVISO = `/* Al compilar cambia de nombre */
.aviso { margin: 20px 0; animation: entra 1ms; }
`;

// Con finales de línea de Windows y un «<style>» dentro del código, que no es un estilo.
const PIE = [
  '<template>',
  '  <footer class="pie">Pie de la tienda</footer>',
  '</template>',
  '',
  '<script setup>',
  "const ejemplo = '<style>.pie { color: red }</style>';",
  '</script>',
  '',
  '<style scoped>',
  '.pie {',
  '  color: #333333; /* gris */',
  '  padding: 8px;',
  '}',
  '</style>',
  '',
].join('\r\n');

// Lo que genera Sass, con su mapa al lado: NODRA lo enseña pero no lo escribe.
const SELLO = `.sello {
  color: #444444;
}
/*# sourceMappingURL=sello.css.map */
`;
const SELLO_MAP = JSON.stringify({
  version: 3,
  sources: ['../scss/_sello.scss'],
  mappings: 'AAKA;EACE',
});

/** Crea la web en una carpeta vacía y la pone en marcha en este equipo. */
async function site(folder, port = 0) {
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(path.join(folder, 'css'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  const component = path.join(folder, 'src', 'Pie.vue');
  fs.writeFileSync(component, PIE);
  /** La página, con los estilos del componente como los entrega Vite. */
  const page = () => {
    const css = fs.readFileSync(component, 'utf8').split('<style scoped>')[1].split('</style>')[0];
    const from = '/proyecto/src/Pie.vue?vue&type=style&index=0&lang.css';
    return `${HTML}\n<link rel="stylesheet" href="/css/sello.css">\n<style data-vite-dev-id="${from}">${css.replace('.pie', '.pie[data-v-7ba5bd90]')}</style>`;
  };
  const file = (name) => path.join(folder, 'css', name);
  const read = (name) => fs.readFileSync(file(name), 'utf8');
  fs.writeFileSync(path.join(folder, 'index.html'), HTML);
  fs.writeFileSync(file('base.css'), BASE);
  fs.writeFileSync(file('botones.css'), BOTONES);
  fs.writeFileSync(file('aviso.module.css'), AVISO);
  fs.writeFileSync(file('sello.css'), SELLO);
  fs.writeFileSync(file('sello.css.map'), SELLO_MAP);
  /** Lo que hace Vite con un CSS Module. */
  const compile = (css) =>
    css.replace('.aviso', '._aviso_1x2y3_2').replace('entra', '_entra_1x2y3_2');
  const server = http.createServer((request, response) => {
    const css = request.url.startsWith('/css/');
    response.setHeader('Content-Type', css ? 'text/css' : 'text/html; charset=utf-8');
    const text = css && fs.readFileSync(path.join(folder, request.url.split('?')[0]), 'utf8');
    response.end(css ? (request.url.includes('.module.') ? compile(text) : text) : page());
  });
  await new Promise((done) => server.listen(port, '127.0.0.1', done));
  // Que la prueba pueda terminar aunque nadie pare el servidor.
  server.unref();
  const files = [
    'css/base.css',
    'css/botones.css',
    'css/aviso.module.css',
    'css/sello.css',
    'src/Pie.vue',
  ];
  const url = `http://localhost:${server.address().port}/`;
  return { url, file, read, files, pie: () => fs.readFileSync(component, 'utf8') };
}
module.exports = { AVISO, BASE, BOTONES, PIE, SELLO, site };
