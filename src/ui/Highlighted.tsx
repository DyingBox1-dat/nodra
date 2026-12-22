import { memo, type ReactNode } from 'react';

const TOKENS = [
  ['comment', /\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(?<=^|\s)\/\/.*/],
  ['string', /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/],
  ['tag', /<\/?[A-Za-z][\w.-]*|\/?>/],
  ['word', /\b(?:import|from|export|default|function|return|const|true|false|null)\b/],
  ['name', /\b[A-Za-z-]+(?==["{])|--[\w-]+|[\w-]+(?=:\s)/],
  ['number', /#[\da-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|deg|%|s)?\b/],
] as const;
const PATTERN = new RegExp(
  TOKENS.map(([name, { source }]) => `(?<${name}>${source})`).join('|'),
  'gm'
);

/** Código con colores. Un solo recorrido, sin dependencias. */
export const Highlighted = memo(function Highlighted({ code }: { code: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of code.matchAll(PATTERN)) {
    if (match.index > last) parts.push(code.slice(last, match.index));
    const [kind] = Object.entries(match.groups!).find(([, value]) => value !== undefined)!;
    parts.push(
      <span key={match.index} className={'code-' + kind}>
        {match[0]}
      </span>
    );
    last = match.index + match[0].length;
  }
  parts.push(code.slice(last));
  return <code>{parts}</code>;
});
