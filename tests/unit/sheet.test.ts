import { describe, expect, it } from 'vitest';
import { fromSheet, sheetOf, type Region } from '../../src/services/detection';

const region = (id: number, kind: Region['kind'], y: number, recognized?: string): Region => ({
  id,
  kind,
  x: 100,
  y,
  width: 80,
  height: 30,
  enabled: true,
  transcription: '',
  recognized,
});
const word = (text: string, x: number, y: number) => ({ text, x, y, width: 30, height: 10 });

describe('hoja para volver a leer botones', () => {
  const sheet = sheetOf([
    region(1, 'button', 200),
    region(2, 'button', 300, 'Guardar'),
    region(3, 'image', 400),
    region(4, 'input', 500),
  ]);
  it('lleva solo los controles sin texto', () => {
    expect(sheet.slots.map(({ from, top }) => [from.y, top])).toEqual([
      [200, 24],
      [500, 78],
    ]);
    expect([sheet.width, sheet.height]).toEqual([128, 132]);
  });
  it('devuelve cada palabra a su sitio en la captura', () => {
    const lines = fromSheet(
      [{ text: 'a b', words: [word('Añadir', 30, 34), word('Buscar', 26, 90)] }],
      sheet
    );
    expect(lines.map(({ text, words }) => [text, words[0].x, words[0].y])).toEqual([
      ['Añadir', 106, 210],
      ['Buscar', 102, 512],
    ]);
  });
});
