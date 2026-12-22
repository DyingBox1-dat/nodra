import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diffLines, hunksOf, patchOf } from '../../src/core/diff';

const text = (n: number) =>
  Array.from({ length: n }, (_, i) => 'línea ' + (i + 1)).join('\n') + '\n';

/** Rehace los dos textos a partir de la diferencia. */
const rebuild = (before: string, after: string) => {
  const lines = diffLines(before, after);
  const side = (skip: string) =>
    lines
      .filter((l) => l.kind !== skip)
      .map((l) => l.text)
      .join('\n');
  return [side('+'), side('-')];
};

describe('diferencias', () => {
  it('conserva los dos textos en cualquier caso', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    for (let round = 0; round < 200; round++) {
      const a = Array.from({ length: random(12) }, () => 'abcd'[random(4)]).join('\n');
      const b = Array.from({ length: random(12) }, () => 'abcd'[random(4)]).join('\n');
      expect(rebuild(a, b)).toEqual([a, b]);
    }
  });
  it('encuentra solo lo que cambia', () => {
    const before = text(20);
    const after = before.replace('línea 5\n', 'cinco\n').replace('línea 15\n', 'línea 15\nnueva\n');
    const changed = diffLines(before, after).filter((l) => l.kind !== ' ');
    expect(changed.map((l) => l.kind + l.text)).toEqual(['-línea 5', '+cinco', '+nueva']);
    expect(hunksOf(diffLines(before, after)).length).toBe(2);
  });
  it('numera las líneas', () => {
    const lines = diffLines('a\nb\nc', 'a\nx\ny\nc');
    expect(lines.filter((l) => l.kind !== '+').map((l) => l.before)).toEqual([1, 2, 3]);
    expect(lines.filter((l) => l.kind !== '-').map((l) => l.after)).toEqual([1, 2, 3, 4]);
  });
  it('escribe parches que Git sabe aplicar', () => {
    const folder = mkdtempSync(join(tmpdir(), 'nodra-parche-'));
    const cases = [
      ['a\nb\nc\n', 'a\nB\nc\n'],
      ['a\r\nb\r\n', 'a\r\nb\r\nc\r\n'],
      ['a\nb', 'a\nB'],
      [text(30), text(30).replace('línea 2\n', '').replace('línea 28\n', 'x\ny\n')],
    ];
    cases.forEach(([before, after], i) => {
      const name = `${i}.css`;
      writeFileSync(join(folder, name), before);
      // Sin que mande la configuración del equipo: en Windows, Git suele cambiar los finales de línea.
      execFileSync('git', ['-c', 'core.autocrlf=false', 'apply', '-'], {
        cwd: folder,
        input: patchOf(name, before, after),
      });
      expect(readFileSync(join(folder, name), 'utf8')).toBe(after);
    });
    expect(patchOf('a.css', 'a', 'a')).toBe('');
  });
});
