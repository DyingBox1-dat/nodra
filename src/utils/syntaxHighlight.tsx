import type { ReactNode } from 'react';

/**
 * Resaltado sintáctico ligero basado en tokens para TSX, CSS y JSON
 * sin dependencias externas.
 */
export function renderHighlightedCode(code: string): ReactNode[] {
  const lines = code.split('\n');
  return lines.map((line, lineIdx) => {
    const tokens = tokenizeLine(line);
    return (
      <div key={lineIdx} className="flex leading-relaxed">
        <span className="mr-3 w-7 shrink-0 select-none text-right font-mono text-[10px] text-[var(--text-subtle)]">
          {lineIdx + 1}
        </span>
        <span className="flex-1 whitespace-pre-wrap break-words">
          {tokens.length > 0 ? tokens : ' '}
        </span>
      </div>
    );
  });
}

function tokenizeLine(line: string): ReactNode[] {
  const trimmed = line.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('<!--')) {
    return [<span key="c" className="text-slate-500 italic">{line}</span>];
  }

  const pattern =
    /("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b(?:import|from|export|function|return|const|let|type|interface|default|true|false|null)\b|<\/?[A-Za-z0-9.]+|\bclassName\b|\bstyle\b|--[a-zA-Z0-9-]+|#[0-9A-Fa-f]{3,8}\b)/g;

  const result: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      result.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = 'text-[var(--text-primary)]';

    if (token.startsWith('"') || token.startsWith("'") || token.startsWith('`')) {
      cls = 'text-[#86EFAC]';
    } else if (token.startsWith('<')) {
      cls = 'text-[#F472B6]';
    } else if (token === 'className' || token === 'style' || token.startsWith('--')) {
      cls = 'text-[#93C5FD]';
    } else if (token.startsWith('#')) {
      cls = 'text-[#FBBF24]';
    } else {
      cls = 'text-[#C084FC]';
    }

    result.push(
      <span key={keyIdx++} className={cls}>
        {token}
      </span>
    );
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    result.push(line.slice(lastIndex));
  }

  return result;
}
