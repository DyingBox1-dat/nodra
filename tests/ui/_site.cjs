// La web de ejemplo con la que se prueba el modo Proyecto: dos archivos de estilos y un CSS
// Module, una variable, una regla compartida por dos botones y otra que no está en ningún archivo.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const HTML = `<!doctype html><html lang="es"><title>Tienda de prueba</title>
<link rel="stylesheet" href="/css/base.css"><link rel="stylesheet" href="/css/botones.css"><link rel="stylesheet" href="/css/aviso.module.css">
<style>.suelto { letter-spacing: 1px }</style>
<main><h1 class="titulo suelto">Alta de clientes</h1>
<div class="acciones"><button class="btn btn-primary">Guardar</button><button class="btn">Cancelar</button></div>
<p class="_aviso_1x2y3_2">Faltan datos</p></main>`;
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

/** Crea la web en una carpeta vacía y la pone en marcha en este equipo. */
async function site(folder, port = 0) {
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(path.join(folder, 'css'), { recursive: true });
  const file = (name) => path.join(folder, 'css', name);
  const read = (name) => fs.readFileSync(file(name), 'utf8');
  fs.writeFileSync(path.join(folder, 'index.html'), HTML);
  fs.writeFileSync(file('base.css'), BASE);
  fs.writeFileSync(file('botones.css'), BOTONES);
  fs.writeFileSync(file('aviso.module.css'), AVISO);
  /** Lo que hace Vite con un CSS Module. */
  const compile = (css) =>
    css.replace('.aviso', '._aviso_1x2y3_2').replace('entra', '_entra_1x2y3_2');
  const server = http.createServer((request, response) => {
    const css = request.url.startsWith('/css/');
    response.setHeader('Content-Type', css ? 'text/css' : 'text/html; charset=utf-8');
    const text = css && fs.readFileSync(path.join(folder, request.url.split('?')[0]), 'utf8');
    response.end(css ? (request.url.includes('.module.') ? compile(text) : text) : HTML);
  });
  await new Promise((done) => server.listen(port, '127.0.0.1', done));
  // Que la prueba pueda terminar aunque nadie pare el servidor.
  server.unref();
  const files = ['css/base.css', 'css/botones.css', 'css/aviso.module.css'];
  return { url: `http://localhost:${server.address().port}/`, file, read, files };
}
module.exports = { AVISO, BASE, BOTONES, site };
