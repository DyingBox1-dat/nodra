import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  applyText,
  contrast,
  crosses,
  inside,
  outline,
  type ReadLine,
  type Rect,
  type Region,
  type RegionKind,
} from '../../src/services/detection';
import { BLUE, GREY, photo, Screen, SOFT } from './_screen';

const kinds = (regions: Region[]) => regions.map((r) => r.kind);
const near = (r: Rect, x: number, y: number, width: number, height: number, slack = 3) =>
  Math.abs(r.x - x) <= slack &&
  Math.abs(r.y - y) <= slack &&
  Math.abs(r.x + r.width - x - width) <= slack &&
  Math.abs(r.y + r.height - y - height) <= slack;
/** Qué se ha propuesto en un sitio. */
const at = (regions: Region[], x: number, y: number, width: number, height: number) =>
  regions.filter((r) => near(r, x, y, width, height)).map((r) => r.kind);
function expectTidy(regions: Region[]) {
  expect(new Set(regions.map((r) => r.id)).size).toBe(regions.length);
  regions.forEach((a, i) =>
    regions.slice(i + 1).forEach((b) => {
      expect(crosses(a, b), JSON.stringify([a, b])).toBe(false);
    })
  );
  for (const r of regions) expect(r.transcription).toBe('');
}

describe('detectar regiones', () => {
  it('no propone nada en una imagen lisa', () => {
    expect(new Screen(300, 200).detect()).toEqual([]);
  });

  it('distingue botón, campo, selector y área de texto', () => {
    const s = new Screen(640, 420, SOFT);
    s.box(40, 40, 140, 44, BLUE, 8).text(72, 55, 'entrar', 0xffffff);
    s.outlined(40, 110, 300, 44, 0xffffff, GREY).text(54, 125, 'nota', 0x6b7280);
    s.outlined(40, 180, 300, 44, 0xffffff, GREY).text(54, 195, 'tarea');
    for (let k = 0; k < 6; k++) s.box(312 + k, 199 + k, 12 - 2 * k, 1, 0x374151);
    s.outlined(40, 250, 480, 130, 0xffffff, GREY).text(54, 264, 'sera ante tres rosas');
    const regions = s.detect();
    expect(at(regions, 40, 40, 140, 44)).toEqual(['button']);
    expect(at(regions, 40, 110, 300, 44)).toEqual(['input']);
    expect(at(regions, 40, 180, 300, 44)).toEqual(['select']);
    expect(at(regions, 40, 250, 480, 130)).toEqual(['textarea']);
    expect(regions).toHaveLength(4);
    expectTidy(regions);
  });

  it('un degradado recto es una ficha y una foto no', () => {
    const slope = (x: number) => {
      const t = x / 600;
      const [r, g, b] = [79 - 65 * t, 70 + 95 * t, 229 + 4 * t].map(Math.round);
      return (r << 16) | (g << 8) | b;
    };
    for (const [fill, kind] of [
      [slope, 'frame'],
      [photo, 'image'],
    ] as const) {
      const s = new Screen(600, 400, SOFT).box(0, 0, 600, 180, fill);
      s.text(40, 40, 'renta anterior', 0xffffff, 4);
      s.text(40, 100, 'notas en tres', 0xffffff, 3);
      const top = s.detect().filter((r) => near(r, 0, 0, 600, 180));
      expect(top.map((r) => r.kind)).toEqual([kind]);
    }
  });

  it('una ficha rodeada de otras iguales no es el hueco de una letra', () => {
    const s = new Screen(740, 480, 0x0f172a);
    for (let k = 0; k < 9; k++) {
      const [x, y] = [20 + (k % 3) * 245, 20 + Math.floor(k / 3) * 155];
      s.box(x, y, 205, 115, 0x1e293b).text(x + 16, y + 16, 'renta', 0xf8fafc);
    }
    const kinds = s.detect().filter((r) => r.width === 205 && r.height === 115);
    expect(kinds).toHaveLength(9);
    expect(new Set(kinds.map((r) => r.kind)).size).toBe(1);
  });

  it('el borde de una ficha se distingue de la sombra que lo toca', () => {
    // Por abajo la sombra es más oscura que el borde y por los lados tiene casi su mismo tono.
    const s = new Screen(600, 320, SOFT);
    for (let k = 4; k > 0; k--) {
      const tone = (dark: number) => (243 - Math.round(dark / k)) * 0x010101;
      s.box(60 - k, 42, 400 + 2 * k, 216, tone(14));
      s.box(60, 40 - k, 400, k, tone(4)).box(60, 260, 400, k, tone(30));
    }
    s.box(60, 40, 400, 220, 0xe5e7eb).box(61, 41, 398, 218, 0xffffff);
    s.text(90, 70, 'renta anterior', 0x111827, 3);
    expect(s.detect().filter((r) => near(r, 60, 40, 400, 220, 0))).toHaveLength(1);
  });

  it('una sombra no agranda la ficha', () => {
    const s = new Screen(600, 320, 0xf2f3f5);
    // La sombra se aclara hacia fuera, y por abajo es más oscura que por arriba.
    for (let k = 8; k > 0; k--) {
      const [top, base] = [0xf0 - 1.5 * (8 - k), 0xee - 2 * (8 - k)].map(Math.round);
      s.box(60 - k, 40 - k, 400 + 2 * k, 110 + k, top * 0x010101, 10 + k);
      s.box(60 - k, 150, 400 + 2 * k, 110 + k, base * 0x010101, 10 + k);
    }
    s.box(60, 40, 400, 220, 0xffffff, 10).text(90, 70, 'renta anterior', 0x111827, 3);
    expect(s.detect().filter((r) => near(r, 60, 40, 400, 220, 0))).toHaveLength(1);
  });

  it('propone la ficha y también lo que lleva dentro', () => {
    const s = new Screen(600, 320, SOFT);
    s.outlined(40, 40, 420, 220, 0xffffff, GREY, 12);
    const title = s.text(64, 64, 'renta anterior', 0x111827, 3),
      note = s.text(64, 110, 'notas en tres tareas', 0x6b7280);
    s.box(64, 190, 120, 40, BLUE, 8).text(91, 203, 'notar', 0xffffff);
    const regions = s.detect();
    expect(at(regions, 40, 40, 420, 220)).toEqual(['frame']);
    expect(at(regions, title.x, title.y, title.width, title.height)).toEqual(['text']);
    expect(at(regions, note.x, note.y, note.width, note.height)).toEqual(['text']);
    expect(at(regions, 64, 190, 120, 40)).toEqual(['button']);
    expect(regions).toHaveLength(4);
  });

  it('encuentra los textos y botones que hay sobre un degradado', () => {
    const s = new Screen(
      400,
      500,
      (_, y) => ((60 + (y >> 3)) << 16) | (40 << 8) | (200 - (y >> 3))
    );
    const title = s.text(40, 60, 'estas notas', 0xffffff, 3);
    s.box(40, 200, 320, 56, 0xffffff, 28).text(150, 221, 'entrar');
    const regions = s.detect();
    expect(at(regions, title.x, title.y, title.width, title.height)).toEqual(['text']);
    expect(at(regions, 40, 200, 320, 56)).toEqual(['button']);
    expect(regions).toHaveLength(2);
  });

  it('propone una foto como un solo recorte y respeta la etiqueta que lleva encima', () => {
    const s = new Screen(500, 400);
    s.box(40, 40, 300, 200, photo).box(56, 56, 84, 30, 0xdc2626, 15);
    s.text(70, 64, 'resta', 0xffffff);
    const regions = s.detect();
    expect(at(regions, 40, 40, 300, 200)).toEqual(['image']);
    expect(at(regions, 56, 56, 84, 30)).toEqual(['button']);
    expect(regions).toHaveLength(2);
    // La revisión abre marcada la región 0 y la pone por delante de las demás.
    expect(regions.find((r) => r.id === 0)!.kind).toBe('button');
  });

  it('no toma por cajas los huecos de las letras grandes', () => {
    const s = new Screen(700, 200, 0x111827);
    s.text(40, 40, 'ensoner la nota', 0xf9fafb, 6);
    const regions = s.detect();
    expect(new Set(kinds(regions))).toEqual(new Set(['text']));
  });

  it('une en una sola ficha las celdas de una cuadrícula', () => {
    const s = new Screen(620, 420, SOFT);
    s.box(40, 40, 505, 305, GREY);
    for (let row = 0; row < 5; row++)
      for (let column = 0; column < 7; column++) {
        s.box(41 + column * 72, 41 + row * 61, 71, 60, 0xffffff);
        s.text(48 + column * 72, 48 + row * 61, 'ao'.slice(column % 2) + 'e');
      }
    const regions = s.detect();
    expect(regions.filter((r) => r.kind !== 'text' && r.kind !== 'image')).toHaveLength(1);
    expect(at(regions, 41, 41, 503, 303)).toEqual(['frame']);
  });

  it('propone como un solo recorte el tablero de cuadros de lo transparente', () => {
    const screen = new Screen(480, 360, 0x2b2b2b);
    screen.box(40, 40, 400, 280, (x, y) => (((x >> 3) + (y >> 3)) % 2 ? 0xcccccc : 0xffffff));
    const regions = screen.detect();
    expect(regions.map((r) => r.kind)).toEqual(['image']);
    expect(near(regions[0], 40, 40, 400, 280, 8)).toBe(true);
  });

  it('reconoce un interruptor y un icono suelto', () => {
    const s = new Screen(500, 160);
    s.text(40, 50, 'notas en tareas');
    s.box(380, 46, 44, 24, BLUE, 12).box(402, 48, 20, 20, 0xffffff, 10);
    s.box(40, 100, 20, 20, 0x374151, 10).box(44, 104, 12, 12, 0xffffff, 6);
    s.box(48, 98, 4, 24, 0x374151);
    const regions = s.detect();
    expect(at(regions, 380, 46, 44, 24)).toEqual(['button']);
    expect(at(regions, 40, 98, 20, 24)).toEqual(['image']);
    expect(regions).toHaveLength(3);
  });

  it('deja flotar un botón redondo sobre varias fichas', () => {
    const s = new Screen(400, 400, SOFT);
    s.outlined(20, 20, 360, 160, 0xffffff, GREY).text(40, 40, 'tarea', 0x111827, 3);
    s.text(40, 80, 'antes tres', 0x6b7280);
    s.outlined(20, 200, 360, 160, 0xffffff, GREY).text(40, 220, 'nota', 0x111827, 3);
    s.text(40, 260, 'ante tanto', 0x6b7280);
    s.box(300, 160, 56, 56, BLUE, 28).box(318, 186, 20, 4, 0xffffff).box(326, 178, 4, 20, 0xffffff);
    const regions = s.detect();
    const floating = regions.filter((r) => r.floating);
    expect(floating).toHaveLength(1);
    expect(floating[0].kind).toBe('button');
    expect(regions.filter((r) => r.kind === 'frame')).toHaveLength(2);
    expectTidy(regions);
  });

  it('aguanta las motas que deja el JPEG alrededor de las letras', () => {
    const draw = () => {
      const s = new Screen(640, 300, 0xf8fafc);
      s.outlined(30, 30, 400, 200, 0xffffff, 0xe2e8f0, 10).text(
        54,
        54,
        'sesenta notas',
        0x111827,
        3
      );
      s.text(54, 100, 'antes eran tres', 0x64748b);
      s.box(54, 160, 130, 44, BLUE, 8).text(84, 175, 'notar', 0xffffff);
      return s;
    };
    const plain = draw(),
      dirty = draw();
    const { data, width } = dirty,
      clean = plain.data;
    // Solo se ensucia lo que tiene un borde cerca.
    for (let i = 8; i < data.length / 4 - 8; i++) {
      const edge = [-4, 4, -4 * width, 4 * width].some((d) => {
        const j = (i + d) * 4;
        return j >= 0 && j < data.length && Math.abs(clean[j] - clean[i * 4]) > 30;
      });
      if (edge) for (let c = 0; c < 3; c++) data[i * 4 + c] += ((i * 31 + c * 17) % 9) - 4;
    }
    const regions = dirty.detect();
    expect(kinds(regions)).toEqual(['frame', 'text', 'text', 'button']);
    plain.detect().forEach((r, i) => {
      expect(near(regions[i], r.x, r.y, r.width, r.height, 4)).toBe(true);
    });
  });

  it('da las medidas en píxeles de la captura original', () => {
    const s = new Screen(300, 120).box(40, 40, 120, 40, BLUE, 6);
    s.text(70, 53, 'notar', 0xffffff);
    const [button] = s.detect(2);
    expect(near(button, 80, 80, 240, 80)).toBe(true);
  });
});

describe('unir lo leído', () => {
  let next = 0;
  const region = (
    kind: RegionKind,
    x: number,
    y: number,
    width: number,
    height: number
  ): Region => ({
    ...{ kind, x, y, width, height },
    ...{ id: next++, enabled: true, transcription: '' },
  });
  /** Una línea con palabras de 8 px por letra y 14 px de alto. */
  const line = (x: number, y: number, text: string, height = 14): ReadLine => {
    let left = x;
    const words = text.split(' ').map((word) => {
      const w = { text: word, x: left, y, width: word.length * 8 * (height / 14), height };
      left += w.width + 5 * (height / 14);
      return w;
    });
    return { text, words };
  };
  const texts = (regions: Region[]) => regions.map((r) => `${r.kind}: ${r.recognized}`);

  it('pone a cada región lo que se ha leído dentro, sin tocar lo que escribe la persona', () => {
    const before = [region('button', 20, 20, 140, 40), region('text', 20, 100, 105, 18)];
    before[1].transcription = 'A mano';
    const copy = structuredClone(before);
    const after = applyText(before, [line(58, 33, 'Guardar'), line(22, 102, 'Última visita')]);
    expect(texts(after)).toEqual(['button: Guardar', 'text: Última visita']);
    expect(after.map((r) => r.transcription)).toEqual(['', 'A mano']);
    expect(before).toEqual(copy);
  });

  it('añade los textos que faltaban, ajustados a sus palabras y en orden de lectura', () => {
    const card = region('frame', 10, 60, 400, 200);
    const after = applyText(
      [card, region('text', 28, 158, 60, 18)],
      [line(30, 160, 'Tercera'), line(30, 100, 'Segunda línea'), line(12, 20, 'Primera')]
    );
    expect(texts(after)).toEqual([
      'text: Primera',
      'frame: undefined',
      'text: Segunda línea',
      'text: Tercera',
    ]);
    expect(near(after[2], 30, 100, 101, 14, 2)).toBe(true);
    expectTidy(after);
  });

  it('completa un texto a medias con medidas enteras y sin salirse de la captura', () => {
    const words = [
      { text: 'Guardar', x: 1.4, y: 0.6, width: 49.3, height: 13.7 },
      { text: 'cambios', x: 55.2, y: 0.9, width: 48.1, height: 13.2 },
    ];
    const after = applyText([region('text', 0, 0, 54, 16)], [{ text: 'Guardar cambios', words }]);
    expect(texts(after)).toEqual(['text: Guardar cambios']);
    expect(after[0]).toMatchObject({ x: 0, y: 0, width: 104, height: 16 });
  });

  it('separa las columnas que el detector juntó', () => {
    const after = applyText(
      [region('text', 18, 18, 200, 18)],
      [line(20, 20, 'Nombre'), line(90, 20, 'Fecha'), line(150, 20, 'Importe')]
    );
    expect(texts(after)).toEqual(['text: Nombre', 'text: Fecha', 'text: Importe']);
    expect(after.every((r, i) => !i || r.x > after[i - 1].x + after[i - 1].width)).toBe(true);
    expectTidy(after);
  });

  it('descarta letras sueltas y alturas imposibles', () => {
    const noise: ReadLine[] = [
      { text: 'l', words: [{ text: 'l', x: 300, y: 10, width: 4, height: 200 }] },
      { text: 'o', words: [{ text: 'o', x: 40, y: 300, width: 14, height: 14 }] },
      { text: '—', words: [{ text: '—', x: 80, y: 300, width: 40, height: 3 }] },
    ];
    expect(applyText([], [...noise, line(20, 20, 'Hola a todos')])).toHaveLength(1);
  });

  it('no confunde el icono de un botón con una letra', () => {
    const after = applyText(
      [region('button', 20, 20, 160, 40)],
      [{ text: 'Q Buscar', words: [...line(40, 33, 'Q').words, ...line(66, 33, 'Buscar').words] }]
    );
    expect(texts(after)).toEqual(['button: Buscar']);
  });

  it('corrige el tipo con lo que pone', () => {
    const after = applyText(
      [
        region('input', 20, 20, 140, 40),
        region('button', 20, 80, 300, 40),
        region('button', 20, 140, 700, 40),
        region('input', 20, 200, 400, 120),
      ],
      [
        line(58, 33, 'Guardar'),
        line(100, 93, 'marta@ejemplo.es'),
        line(140, 153, 'Tu prueba acaba en tres días y no se renovará.'),
        line(32, 210, 'Entregar en la puerta de atrás'),
        line(32, 230, 'y avisar antes'),
      ]
    );
    expect(texts(after)).toEqual([
      'button: Guardar',
      'input: marta@ejemplo.es',
      'frame: undefined',
      'text: Tu prueba acaba en tres días y no se renovará.',
      'textarea: Entregar en la puerta de atrás\ny avisar antes',
    ]);
    expectTidy(after);
  });

  it('une las líneas de un párrafo, pero no las de un programa ni las de una lista', () => {
    const paragraph = ['Riega las plantas de la', 'terraza cuando la tierra', 'esté seca'];
    const code = ['const total = precio;', 'const final = total;'];
    const list = ['Inicio', 'Mensajes', 'Ajustes'];
    const lines = [
      ...paragraph.map((text, i) => line(20, 20 + i * 20, text)),
      ...code.map((text, i) => line(20, 140 + i * 20, text)),
      ...list.map((text, i) => line(20, 240 + i * 20, text)),
    ];
    expect(applyText([], lines).map((r) => r.recognized)).toEqual([
      paragraph.join('\n'),
      ...code,
      ...list,
    ]);
  });

  it.each(['1-panel-claro', '3-ajustes', '5-tienda', '7-ventana-windows', '17-articulo'])(
    'aprovecha todo lo que leyó Windows en «%s»',
    (page) => {
      const file = new URL(`../detector/lecturas/${page}.json`, import.meta.url);
      // Lo leído a cada escala: líneas de palabras, y cada palabra es [texto, x, y, ancho, alto].
      type Word = [string, number, number, number, number];
      const readings: Record<string, Word[][]> = JSON.parse(readFileSync(file, 'utf8'));
      for (const reading of Object.values(readings)) {
        const lines = reading.map(
          (words): ReadLine => ({
            text: words.map(([text]) => text).join(' '),
            words: words.map(([text, x, y, width, height]) => ({ text, x, y, width, height })),
          })
        );
        const regions = applyText([], lines);
        expectTidy(regions);
        expect(new Set(kinds(regions))).toEqual(new Set(['text']));
        const order = regions.map((r) => r.y * 10000 + r.x);
        expect(order).toEqual([...order].sort((a, b) => a - b));
        // Cada palabra acaba en una sola región, y dentro de ella.
        for (const word of lines.flatMap((l) => l.words)) {
          if ((word.text.match(/\p{L}/gu)?.length ?? 0) < 4) continue;
          const homes = regions.filter((r) => r.recognized!.includes(word.text) && inside(word, r));
          expect(homes, word.text).toHaveLength(1);
        }
      }
    }
  );
});

it('la lista de regiones pone detrás de cada ficha lo que tiene dentro', () => {
  const rest = { enabled: true, transcription: '' };
  const region = (id: number, kind: RegionKind, x: number, y: number, size: number): Region => ({
    ...rest,
    id,
    kind,
    x,
    y,
    width: size,
    height: size,
  });
  // En orden de lectura, las dos fichas van antes que los textos de la primera.
  const left = region(0, 'frame', 0, 0, 100),
    beside = region(1, 'frame', 200, 0, 100),
    card = region(2, 'frame', 10, 10, 60),
    alone = region(3, 'text', 210, 20, 20),
    deep = region(4, 'text', 20, 30, 20);
  const rows = (all: Region[]) => outline(all).map(({ region, depth }) => [region.id, depth]);
  const all = [left, beside, card, alone, deep];
  expect(rows(all)).toEqual([
    [0, 0],
    [2, 1],
    [4, 2],
    [1, 0],
    [3, 1],
  ]);
  expect(outline(all).map(({ index }) => index)).toEqual([0, 2, 4, 1, 3]);
  // Una ficha sin marcar no agrupa nada, y sigue en la lista.
  expect(rows([left, beside, { ...card, enabled: false }, alone, deep])).toEqual([
    [0, 0],
    [2, 1],
    [4, 1],
    [1, 0],
    [3, 1],
  ]);
});

it('mide la diferencia entre dos colores por su canal más distinto', () => {
  expect(contrast(0x102030, 0x102030)).toBe(0);
  expect(contrast(0x102030, 0x1120ff)).toBe(0xff - 0x30);
});
