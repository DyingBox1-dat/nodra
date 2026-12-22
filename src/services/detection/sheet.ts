/*
 * Windows se salta a veces los textos cortos de los botones. Se le vuelven a dar solo esos
 * recortes, juntos en una hoja en blanco, para no llamar al lector una vez por botón.
 */
import type { Rect, Region } from './regions';
import type { ReadLine } from './text';

/** Aire alrededor de cada recorte. */
const MARGIN = 24;
/** Más alto que esto, el lector tendría que reducirlo y leería peor. */
const TALLEST = 8000;
const CONTROLS = ['button', 'input', 'select', 'textarea'];

export interface Sheet {
  slots: { from: Rect; top: number }[];
  margin: number;
  width: number;
  height: number;
}

/** Dónde va cada control que se ha quedado sin texto. */
export function sheetOf(regions: Region[]): Sheet {
  const slots: Sheet['slots'] = [];
  let width = 0;
  let height = MARGIN;
  for (const region of regions) {
    const mute = CONTROLS.includes(region.kind) && !region.recognized;
    if (!mute || region.height > 120 || region.width > 600) continue;
    if (height + region.height + MARGIN > TALLEST) break;
    slots.push({ from: region, top: height });
    width = Math.max(width, region.width + 2 * MARGIN);
    height += region.height + MARGIN;
  }
  return { slots, margin: MARGIN, width, height };
}

/** Lo leído en la hoja, con su sitio en la captura. */
export const fromSheet = (lines: ReadLine[], { slots, margin }: Sheet): ReadLine[] =>
  lines.flatMap(({ words }) =>
    slots.flatMap(({ from, top }) => {
      const own = words
        .filter(({ y, height }) => y + height / 2 >= top && y + height / 2 < top + from.height)
        .map((word) => ({ ...word, x: word.x - margin + from.x, y: word.y - top + from.y }));
      return own.length ? [{ text: own.map((word) => word.text).join(' '), words: own }] : [];
    })
  );
