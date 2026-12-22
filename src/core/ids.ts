let last = 0;

/** Identificador único y legible, por ejemplo `rectangle-mb3k9x2f`. */
export function newId(prefix: string) {
  last = Math.max(last + 1, Date.now());
  return `${prefix}-${last.toString(36)}`;
}
