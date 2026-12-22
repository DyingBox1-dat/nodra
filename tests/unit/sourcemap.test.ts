import { describe, expect, it } from 'vitest';
import { originsOf } from '../../src/core/sourcemap';

// Lo que escribe Sass para «.a { .b { color: red } }» repartido en cuatro líneas.
const map = (sources: string[]) => JSON.stringify({ version: 3, sources, mappings: 'AAEI;EACE' });

describe('mapas de origen', () => {
  it('dicen la línea de Sass de cada posición', () => {
    const at = originsOf(map(['../scss/_botones.scss']));
    expect(at(0, 0)).toEqual({ source: 'scss/_botones.scss', line: 3 });
    expect(at(1, 2)).toEqual({ source: 'scss/_botones.scss', line: 4 });
    expect(at(1, 40)).toEqual({ source: 'scss/_botones.scss', line: 4 });
    expect(at(9, 0)).toBeNull();
  });
  it('no enseñan las carpetas del equipo', () => {
    const at = originsOf(map(['file:///C:/Users/alguien/web/src/estilos/a.scss']));
    expect(at(0, 0)?.source).toBe('src/estilos/a.scss');
  });
  it('solo cuentan lo generado desde Sass o Less', () => {
    expect(originsOf(map(['estilos.css']))(0, 0)).toBeNull();
    expect(originsOf('no es un mapa')(0, 0)).toBeNull();
  });
});
