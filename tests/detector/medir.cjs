// Mide el detector de capturas contra páginas cuya estructura real se conoce por el DOM.
//   node tests/detector/medir.cjs                    todas las páginas al 100 % y al 150 %
//   node tests/detector/medir.cjs ajuste --detalle   un grupo, con lo que falla en cada página
//   node tests/detector/medir.cjs --escalas=1.25,2 --detector=otra/detection.ts
// «ajuste» son las páginas que se miran al cambiar el detector; «control», las que
// solo se miden al final para saber si las mejoras valen fuera de los ejemplos.
const { chromium } = require('playwright');
const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '../..');
const KINDS = ['text', 'button', 'input', 'select', 'textarea', 'frame', 'rectangle', 'image'];

const pages = (groups = ['ajuste', 'control']) =>
  groups.flatMap((group) =>
    fs
      .readdirSync(path.join(__dirname, group))
      .filter((file) => file.endsWith('.html'))
      .sort((a, b) => parseInt(a) - parseInt(b))
      .map((file) => ({ group, name: file.slice(0, -5), file: path.join(__dirname, group, file) }))
  );

/** El detector, empaquetado para usarlo dentro de una página o en Node. */
const bundle = (file = path.join(root, 'src/services/detection.ts'), format = 'iife') =>
  esbuild.buildSync({ entryPoints: [file], bundle: true, format, globalName: 'D', write: false })
    .outputFiles[0].text;

/**
 * Fotografía una página y apunta qué hay en ella. `data-gt` marca lo que el detector debe
 * proponer (si admite varios tipos, el primero es el mejor) y `data-opc` lo que puede
 * proponer sin que sobre, como el panel de un menú lateral.
 */
async function shoot(browser, { file }, scale, options = {}) {
  const [width, height] = /data-vista="(\d+)x(\d+)"/.exec(fs.readFileSync(file, 'utf8')).slice(1);
  const page = await browser.newPage({
    viewport: { width: +width, height: +height },
    deviceScaleFactor: scale,
    ...options,
  });
  await page.goto(pathToFileURL(file).href);
  const truth = await page.evaluate(
    (scale) =>
      [...document.querySelectorAll('[data-gt],[data-opc]')].map((el) => {
        const kinds = (el.dataset.gt ?? el.dataset.opc).split(' ');
        const range = document.createRange();
        range.selectNodeContents(el);
        let box = (kinds[0] === 'text' ? range : el).getBoundingClientRect();
        // De un icono cuenta el dibujo, no el cuadrado vacío que lo rodea.
        const icon = el.dataset.icono && el.querySelector('svg');
        if (icon) {
          const [ink, area] = [icon.getBBox(), icon.getBoundingClientRect()];
          const k = area.width / 24;
          box = {
            x: area.x + (ink.x - 1) * k,
            y: area.y + (ink.y - 1) * k,
            width: (ink.width + 2) * k,
            height: (ink.height + 2) * k,
          };
        }
        // El trazo de un dibujo sobresale de su caja geométrica.
        const strokes = el.closest('svg') ? [el, ...el.querySelectorAll('*')] : [];
        const drawn = strokes.map((s) => getComputedStyle(s)).filter((c) => c.stroke !== 'none');
        const out = Math.max(0, ...drawn.map((c) => parseFloat(c.strokeWidth) / 2));
        if (out)
          box = {
            x: box.x - out,
            y: box.y - out,
            width: box.width + 2 * out,
            height: box.height + 2 * out,
          };
        // Un párrafo ocupa varias líneas, y cada una puede tener varios trozos.
        const lines = [];
        for (const r of kinds[0] === 'text' ? range.getClientRects() : []) {
          const last = lines.at(-1);
          if (last && r.top < last.bottom - r.height / 2) {
            last.left = Math.min(last.left, r.left);
            last.right = Math.max(last.right, r.right);
          } else if (r.width)
            lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
        }
        return {
          kinds,
          optional: !el.dataset.gt,
          lines: lines.map((r) => ({
            x: r.left * scale,
            y: r.top * scale,
            width: (r.right - r.left) * scale,
            height: (r.bottom - r.top) * scale,
          })),
          text: (el.value || el.textContent).trim().replace(/\s+/g, ' '),
          x: box.x * scale,
          y: box.y * scale,
          width: box.width * scale,
          height: box.height * scale,
        };
      }),
    scale
  );
  const png = await page.screenshot();
  await page.close();
  return { png, truth };
}

const CONTROLS = ['button', 'input', 'select', 'textarea'];
const shared = (a, b, from, size) =>
  Math.max(0, Math.min(a[from] + a[size], b[from] + b[size]) - Math.max(a[from], b[from]));
function similarity(real, region) {
  const [w, h] = [shared(real, region, 'x', 'width'), shared(real, region, 'y', 'height')];
  const iou = (w * h) / (real.width * real.height + region.width * region.height - w * h);
  if (real.kinds[0] !== 'text')
    return iou >= (Math.min(real.width, real.height) < 40 ? 0.5 : 0.8) && iou;
  if (real.lines?.length > 1) return iou >= 0.6 && iou;
  // La caja de una línea en el DOM es más alta que su tinta: exigir sobre todo el ancho.
  const wide = real.width + region.width - w;
  return iou >= 0.2 && (w / wide >= 0.75 || wide - w <= 6) && iou;
}

/** Empareja lo real con lo propuesto, empezando por lo que más se parece. */
function compare(truth, regions) {
  const pairs = truth.flatMap((real) =>
    regions.flatMap((region) => {
      const score = similarity(real, region);
      const same = real.kinds.includes(region.kind);
      return score
        ? [{ real, region, same, score: score + (same ? 1 : 0) - (real.optional ? 0.5 : 0) }]
        : [];
    })
  );
  const found = new Map();
  const used = new Set();
  for (const pair of pairs.sort((a, b) => b.score - a.score)) {
    if (found.has(pair.real) || used.has(pair.region)) continue;
    // Un texto que solo coincide con la caja que lo rodea no está localizado.
    if (
      !pair.same &&
      (pair.real.kinds[0] === 'text') !== (pair.region.kind === 'text') &&
      pair.real.kinds[0] === 'text'
    )
      continue;
    found.set(pair.real, pair);
    used.add(pair.region);
  }
  // El texto de una pestaña que se propone como botón ya va dentro de ese botón.
  const controls = [...found.values()].filter(
    ({ real, region, same }) => same && real.optional && CONTROLS.includes(region.kind)
  );
  // Un párrafo vale entero o línea a línea.
  for (const real of truth) {
    if (found.has(real) || !(real.lines?.length > 1)) continue;
    const parts = real.lines.map((line) =>
      regions.find(
        (r) => r.kind === 'text' && !used.has(r) && similarity({ ...line, kinds: ['text'] }, r)
      )
    );
    if (parts.some((part) => !part)) continue;
    const recognized = parts.map((part) => part.recognized).join(' ');
    found.set(real, { real, region: { ...parts[0], recognized }, same: true });
    for (const part of parts) used.add(part);
  }
  const required = truth.filter((real) => !real.optional);
  for (const real of required) {
    if (found.has(real) || real.kinds[0] !== 'text') continue;
    const holder = controls.find(
      (c) =>
        shared(real, c.real, 'x', 'width') >= real.width - 1 &&
        shared(real, c.real, 'y', 'height') >= real.height - 1
    );
    if (holder) found.set(real, { ...holder, real });
  }
  return {
    found: [...found.values()].filter((pair) => !pair.real.optional),
    missed: required.filter((real) => !found.has(real)),
    extra: regions.filter((region) => !used.has(region)),
    required,
  };
}

/** Si dos textos coinciden en al menos ocho de cada diez letras. Los espacios no cuentan. */
function alike(a, b) {
  const [from, to] = [a, b].map((text) => [...text.toLowerCase().replace(/\s/g, '')]);
  let row = [...Array(to.length + 1).keys()];
  from.forEach((letter, i) => {
    const next = [i + 1];
    to.forEach((other, j) =>
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(letter !== other)))
    );
    row = next;
  });
  return row.at(-1) <= 0.2 * Math.max(from.length, to.length);
}
/** De lo localizado que lleva texto, lo que se ha leído bien y lo que no. */
const spelling = ({ found }) => {
  const written = found.filter(({ real }) => real.text && real.kinds[0] !== 'frame');
  const wrong = written.filter(({ real, region }) => !alike(real.text, region.recognized ?? ''));
  return { right: written.length - wrong.length, wrong };
};

const empty = () =>
  Object.fromEntries(KINDS.map((kind) => [kind, { real: 0, found: 0, right: 0, extra: 0 }]));
function add(table, { required, found, extra }) {
  for (const real of required) table[real.kinds[0]].real++;
  for (const { real, same } of found) {
    table[real.kinds[0]].found++;
    if (same) table[real.kinds[0]].right++;
  }
  for (const region of extra) table[region.kind].extra++;
}
function print(title, table) {
  const total = { real: 0, found: 0, right: 0, extra: 0 };
  for (const row of Object.values(table)) for (const key in total) total[key] += row[key];
  const line = (name, { real, found, right, extra }) =>
    `${name.padEnd(11)}${String(real).padStart(6)}${String(found).padStart(10)}${String(right).padStart(10)}${String(extra).padStart(8)}`;
  console.log(`\n${title}\n${'tipo'.padEnd(11)}reales localizad. tipo bien  sobran`);
  for (const kind of KINDS)
    if (table[kind].real || table[kind].extra) console.log(line(kind, table[kind]));
  console.log(line('TOTAL', total));
}
const name = (real) =>
  `${real.kinds[0]} «${real.text.slice(0, 24)}» ${[real.x, real.y, real.width, real.height].map(Math.round)}`;
function detail({ found, missed, extra }) {
  const wrong = found.filter((pair) => !pair.same);
  if (missed.length) console.log('  no vistos: ' + missed.map(name).join(' | '));
  if (wrong.length)
    console.log(
      '  otro tipo: ' + wrong.map((p) => name(p.real) + ' → ' + p.region.kind).join(' | ')
    );
  if (extra.length)
    console.log(
      '  sobran: ' + extra.map((r) => `${r.kind} ${[r.x, r.y, r.width, r.height]}`).join(' | ')
    );
}

/** Lo que leyó Windows en cada página, guardado para no depender del lector. */
function readings(page, scale) {
  const file = path.join(__dirname, 'lecturas', page.name + '.json');
  if (!fs.existsSync(file)) return;
  return JSON.parse(fs.readFileSync(file, 'utf8'))[scale]?.map((words) => ({
    text: words.map(([text]) => text).join(' '),
    words: words.map(([text, x, y, width, height]) => ({ text, x, y, width, height })),
  }));
}

module.exports = {
  root,
  KINDS,
  pages,
  bundle,
  shoot,
  compare,
  empty,
  add,
  print,
  detail,
  spelling,
  readings,
};
if (require.main !== module) return;

(async () => {
  const started = Date.now();
  const args = process.argv.slice(2);
  const option = (key) => args.find((arg) => arg.startsWith(`--${key}=`))?.split('=')[1];
  const groups = args.filter((arg) => !arg.startsWith('--'));
  const scales = (option('escalas') ?? '1,1.5').split(',').map(Number);
  const code = bundle(option('detector') && path.resolve(option('detector')));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const work = await browser.newPage();
    await work.addScriptTag({ content: code });
    const results = {};
    for (const page of pages(groups.length ? groups : undefined))
      for (const scale of scales) {
        const { png, truth } = await shoot(browser, page, scale);
        const lines = readings(page, scale);
        const { regions, read, ms } = await work.evaluate(
          async ([url, lines]) => {
            const image = new Image();
            image.src = url;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const context = canvas.getContext('2d', { willReadFrequently: true });
            context.drawImage(image, 0, 0);
            const data = context.getImageData(0, 0, image.width, image.height);
            const start = performance.now();
            const regions = window.D.detect(data, image.width, image.height);
            const ms = performance.now() - start;
            return { regions, ms, read: lines && window.D.applyText?.(regions, lines) };
          },
          ['data:image/png;base64,' + png.toString('base64'), lines]
        );
        const result = (results[page.group] ??= {
          plain: empty(),
          read: empty(),
          reads: 0,
          spelled: [0, 0],
          times: [],
        });
        const plain = compare(truth, regions);
        add(result.plain, plain);
        result.times.push(ms);
        if (args.includes('--detalle')) {
          console.log(`\n${page.name} al ${scale * 100} % · ${Math.round(ms)} ms`);
          detail(plain);
        }
        if (!read) continue;
        const improved = compare(truth, read);
        add(result.read, improved);
        result.reads++;
        const { right, wrong } = spelling(improved);
        result.spelled[0] += right;
        result.spelled[1] += right + wrong.length;
        if (args.includes('--detalle')) {
          console.log(' con lo leído');
          detail(improved);
        }
      }
    for (const [group, { plain, read, reads, spelled, times }] of Object.entries(results)) {
      print(`${group.toUpperCase()} · solo con la imagen`, plain);
      if (reads) {
        print(`${group.toUpperCase()} · con los textos leídos por Windows`, read);
        console.log(`${spelled[0]} de ${spelled[1]} textos bien leídos`);
      }
      const total = times.reduce((sum, ms) => sum + ms, 0);
      console.log(
        `${times.length} capturas · ${Math.round(total / times.length)} ms de media, ${Math.round(Math.max(...times))} ms la peor`
      );
    }
  } finally {
    await browser.close();
  }
  console.log(`\nMedido en ${((Date.now() - started) / 1000).toFixed(1)} s`);
})();
