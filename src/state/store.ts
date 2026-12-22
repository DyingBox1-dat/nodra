import { useRef, useSyncExternalStore } from 'react';

/**
 * Estado fuera de React. Cada componente se suscribe solo a lo que usa, de modo
 * que mover el lienzo no vuelve a dibujar los paneles y al revés.
 */
export interface Store<T> {
  get(): T;
  set(change: Partial<T> | ((state: T) => Partial<T>)): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(change) {
      const patch = typeof change === 'function' ? change(state) : change;
      const keys = Object.keys(patch) as (keyof T)[];
      if (keys.every((key) => Object.is(state[key], patch[key]))) return;
      state = { ...state, ...patch };
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useStore<T extends object, S>(
  store: Store<T>,
  select: (state: T) => S,
  equal: (a: S, b: S) => boolean = Object.is
) {
  const last = useRef<{ value: S } | null>(null);
  return useSyncExternalStore(store.subscribe, () => {
    const value = select(store.get());
    if (last.current && equal(last.current.value, value)) return last.current.value;
    last.current = { value };
    return value;
  });
}

/** Igualdad de primer nivel, para selectores que devuelven un objeto o una lista. */
export function shallow<T>(a: T, b: T) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a) as (keyof T)[];
  return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
}

/** Avisa cuando cambia una parte del estado. Devuelve cómo dejar de escuchar. */
export function watch<T extends object, S>(
  store: Store<T>,
  select: (state: T) => S,
  react: (value: S, previous: S) => void
) {
  let previous = select(store.get());
  return store.subscribe(() => {
    const value = select(store.get());
    if (Object.is(value, previous)) return;
    const before = previous;
    previous = value;
    react(value, before);
  });
}
