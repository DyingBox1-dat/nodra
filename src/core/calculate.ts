/** Resuelve cuentas sencillas como «120/2» o «3*(8+4)». Devuelve null si no se entienden. */
export function calculate(text: string): number | null {
  const parts = text.replaceAll(',', '.').match(/\d*\.?\d+|[-+*/()]|\S/g) ?? [];
  let at = 0;
  function factor(): number {
    const part = parts[at++];
    if (part === '-') return -factor();
    if (part === '+') return factor();
    if (part === '(') {
      const value = sum();
      return parts[at++] === ')' ? value : NaN;
    }
    return part === undefined ? NaN : Number(part);
  }
  function product(): number {
    let value = factor();
    while (parts[at] === '*' || parts[at] === '/')
      value = parts[at++] === '*' ? value * factor() : value / factor();
    return value;
  }
  function sum(): number {
    let value = product();
    while (parts[at] === '+' || parts[at] === '-')
      value = parts[at++] === '+' ? value + product() : value - product();
    return value;
  }
  const result = sum();
  return at === parts.length && Number.isFinite(result) ? result : null;
}
