import { describe, expect, it } from 'vitest';
import { tailwindHint, usesTailwind } from '../../src/core/tailwind';

const card = ['rounded-lg', 'p-4', 'text-sm', 'text-slate-600', 'font-medium', 'bg-white'];

describe('cambios dichos con Tailwind', () => {
  it('solo cuando el elemento lo usa', () => {
    expect(usesTailwind(['btn', 'btn-primary', 'text-center'])).toBe(false);
    expect(tailwindHint(['btn', 'titulo'], 'padding', '24px')).toBe('');
  });
  it('cambia la clase que ya hay por el paso más cercano', () => {
    expect(tailwindHint(card, 'padding', '24px')).toBe('cambia `p-4` por `p-6`');
    expect(tailwindHint(card, 'padding', '1.5rem')).toBe('cambia `p-4` por `p-6`');
    expect(tailwindHint(card, 'font-size', '19px')).toBe('cambia `text-sm` por `text-lg`');
    expect(tailwindHint(card, 'border-radius', '16px')).toBe(
      'cambia `rounded-lg` por `rounded-2xl`'
    );
    expect(tailwindHint(card, 'font-weight', '700')).toBe('cambia `font-medium` por `font-bold`');
    expect(tailwindHint(card, 'color', '#112233')).toBe(
      'cambia `text-slate-600` por `text-[#112233]`'
    );
  });
  it('añade la que falta y parte los valores de varios lados', () => {
    expect(tailwindHint(card, 'margin-top', '8px')).toBe('añade `mt-2`');
    expect(tailwindHint(card, 'margin', '8px 16px')).toBe('añade `my-2`, añade `mx-4`');
    expect(tailwindHint(card, 'width', '333px')).toBe('añade `w-[333px]`');
  });
  it('calla lo que no sabe decir', () => {
    expect(tailwindHint(card, 'transform', 'scale(2)')).toBe('');
    expect(tailwindHint(card, 'padding', null)).toBe('');
    expect(tailwindHint(card, 'padding', '16px')).toBe('');
  });
});
