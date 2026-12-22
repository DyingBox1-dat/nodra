/**
 * Mapas de origen: dicen de qué línea de un archivo de Sass o Less sale cada trozo del CSS que
 * ha generado. Solo sirven para contarlo: NODRA no escribe en esos archivos, porque un valor
 * puede venir de una mezcla o de un cálculo.
 */
export interface Origin {
  source: string;
  /** Contando desde uno. */
  line: number;
}

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Los números de un tramo, que van en base 64 y con longitud variable. */
function numbers(segment: string) {
  const list: number[] = [];
  let value = 0;
  let shift = 0;
  for (const char of segment) {
    const digit = DIGITS.indexOf(char);
    value += (digit & 31) << shift;
    if (digit & 32) shift += 5;
    else {
      list.push(value & 1 ? -(value >>> 1) : value >>> 1);
      value = shift = 0;
    }
  }
  return list;
}

/** Sin la carpeta de este equipo delante: bastan las tres últimas partes para reconocerlo. */
const short = (path: string) =>
  path
    .replace(/^[a-z][\w+.-]+:\/*/i, '')
    .split(/[\\/]/)
    .filter((part) => part && part !== '.' && part !== '..')
    .slice(-3)
    .join('/');

/**
 * Devuelve de dónde sale una posición del CSS (línea y columna, desde cero). Solo cuenta lo
 * que viene de Sass, Less o Stylus.
 */
export function originsOf(json: string): (line: number, column: number) => Origin | null {
  let map: { sources?: string[]; sourceRoot?: string; mappings?: string };
  try {
    map = JSON.parse(json);
  } catch {
    return () => null;
  }
  const { sources = [], sourceRoot = '', mappings = '' } = map ?? {};
  // El archivo y la línea se cuentan desde el tramo anterior, aunque sea de otra línea.
  let source = 0;
  let line = 0;
  const lines = String(mappings)
    .split(';')
    .map((row) => {
      let column = 0;
      return row.split(',').flatMap((segment) => {
        const [moved, file, down] = numbers(segment);
        if (moved === undefined) return [];
        column += moved;
        if (down === undefined) return [];
        source += file;
        line += down;
        return [{ column, source, line }];
      });
    });
  return (row, column) => {
    const own = lines[row] ?? [];
    const found = own.filter((item) => item.column <= column).at(-1) ?? own[0];
    const name = found && sources[found.source];
    if (!name || !/\.(scss|sass|less|styl|stylus)$/i.test(name)) return null;
    return { source: short(sourceRoot + name), line: found.line + 1 };
  };
}
