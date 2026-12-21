import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (file) => readFileSync(join('dist', file), 'utf8');
const embedFont = (_, font) =>
  'url(data:font/woff2;base64,' + readFileSync(join('dist', font)).toString('base64') + ')';
const html = read('index.html')
  .replace(
    /<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/,
    (_, path) =>
      '<style>' + read(path).replace(/url\(["']?([^"')]+\.woff2)["']?\)/g, embedFont) + '</style>'
  )
  .replace(
    /<link rel="icon"([^>]*)href="([^"]+)"/,
    (_, attrs, path) =>
      '<link rel="icon"' + attrs + 'href="data:image/svg+xml;base64,' + readFileSync(join('dist', path)).toString('base64') + '"'
  )
  .replace(
    /<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/,
    (_, path) => '<script type="module">' + read(path).replaceAll('</script', '<\\/script') + '</script>'
  );
if (html.includes('/assets/') || !html.includes('<style>'))
  throw Error('Faltan recursos en el HTML portátil');
writeFileSync('NODRA-v2.8.html', html);
