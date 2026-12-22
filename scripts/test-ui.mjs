// Ejecuta a la vez las pruebas que manejan la aplicación en Chrome.
// Cada una abre su propio navegador, así que no se estorban.
//   npm run test:ui            todas
//   npm run test:ui -- drag    solo las que contengan "drag"
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { cpus, freemem } from 'node:os';
import { join } from 'node:path';
import { htmlName } from './version.mjs';

const folder = 'tests/ui';
if (!existsSync(htmlName)) {
  console.error(`Falta ${htmlName}. Ejecuta antes npm run build.`);
  process.exit(1);
}
const wanted = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const files = readdirSync(folder)
  .filter((file) => file.endsWith('.cjs') && !file.startsWith('_'))
  .filter((file) => !wanted.length || wanted.some((name) => file.includes(name)));
if (!files.length) {
  console.error('Ninguna prueba coincide con ' + wanted.join(', '));
  process.exit(1);
}
// Cada Chrome necesita unos 600 MB: con poca memoria libre se lanzan menos.
const limit = Math.max(
  1,
  Math.min(files.length, cpus().length, 4, Math.max(2, Math.floor(freemem() / 600e6)))
);
const started = Date.now();
const failed = [];
const queue = [...files];

function run(file) {
  return new Promise((resolve) => {
    const begin = Date.now();
    const child = spawn(process.execPath, [join(folder, file)], { windowsHide: true });
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    const timer = setTimeout(() => {
      output += '\nLa prueba superó 3 minutos.';
      child.kill();
    }, 180000);
    child.on('close', (code) => {
      clearTimeout(timer);
      const seconds = ((Date.now() - begin) / 1000).toFixed(1);
      console.log(`${code === 0 ? 'OK   ' : 'FALLO'} ${file.padEnd(22)} ${seconds} s`);
      if (code !== 0) {
        failed.push(file);
        console.log(output.trim().replace(/^/gm, '      '));
      }
      resolve();
    });
  });
}
await Promise.all(
  Array.from({ length: limit }, async () => {
    while (queue.length) await run(queue.shift());
  })
);
const total = ((Date.now() - started) / 1000).toFixed(1);
console.log(
  failed.length
    ? `\n${failed.length} de ${files.length} con fallos: ${failed.join(', ')} (${total} s)`
    : `\n${files.length} pruebas correctas en ${total} s, ${limit} a la vez`
);
process.exit(failed.length ? 1 : 0);
