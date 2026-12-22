// Mete el resultado de Vite en un único HTML que funciona sin servidor ni conexión.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { htmlName } from './version.mjs';

const read = (file) => readFileSync(join('dist', file), 'utf8');
const base64 = (file) => readFileSync(join('dist', file)).toString('base64');
const html = read('index.html')
  .replace(
    /<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/,
    (_, path) =>
      '<style>' +
      read(path).replace(
        /url\(["']?([^"')]+\.woff2)["']?\)/g,
        (_, font) => 'url(data:font/woff2;base64,' + base64(font) + ')'
      ) +
      '</style>'
  )
  .replace(
    /<link rel="icon"([^>]*)href="([^"]+)"/,
    (_, attrs, path) =>
      '<link rel="icon"' + attrs + 'href="data:image/svg+xml;base64,' + base64(path) + '"'
  )
  .replace(
    /<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/,
    (_, path) =>
      '<script type="module">' + read(path).replaceAll('</script', '<\\/script') + '</script>'
  );
if (html.includes('/assets/') || !html.includes('<style>'))
  throw Error('Faltan recursos en el HTML portátil');
writeFileSync(htmlName, html);
console.log(`${htmlName} · ${Math.round(html.length / 1024)} KB`);
