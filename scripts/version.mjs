// La versión se escribe solo en package.json. De ahí salen el nombre del HTML,
// el del instalador y el número que enseña la aplicación.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const { version } = JSON.parse(
  readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')
);
export const label = version.replace(/\.0$/, '');
export const htmlName = `NODRA-v${label}.html`;
export const msiName = `NODRA-v${label}-Windows-x64.msi`;

if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(JSON.stringify({ version, label, htmlName, msiName }));
