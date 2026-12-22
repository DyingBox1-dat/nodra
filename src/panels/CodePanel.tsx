import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { generateCode } from '../core/codegen';
import type { CanvasNode, CodeFormat } from '../types/editor';
import { ui, useUi } from '../state/ui';
import { Button } from '../ui/controls';
import { SelectField } from '../ui/fields';
import { Highlighted } from '../ui/Highlighted';
import { copyText } from '../services/files';

const FORMATS: { id: CodeFormat; label: string }[] = [
  { id: 'react-tailwind', label: 'React + Tailwind' },
  { id: 'html-css', label: 'HTML + CSS' },
  { id: 'json', label: 'Datos (JSON)' },
];
/** Con más texto que esto, colorear el código no aporta y frena el panel. */
const SHOWN = 20000;

export function CodePanel({ nodes }: { nodes: CanvasNode[] }) {
  const format = useUi((s) => s.codeFormat);
  const [copied, setCopied] = useState(false);
  const code = useMemo(() => generateCode(nodes, format), [nodes, format]);
  async function copy() {
    setCopied(await copyText(code));
    setTimeout(() => setCopied(false), 1600);
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
        <SelectField
          label="Formato del código"
          value={format}
          options={FORMATS}
          onChange={(value) => ui.set({ codeFormat: value })}
        />
        <Button data-testid="btn-inspector-copy-code" onClick={copy}>
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
      <pre data-testid="inspector-code-snippet-box" className="code" tabIndex={0}>
        <Highlighted code={code.slice(0, SHOWN)} />
        {code.length > SHOWN && '\n… El botón Copiar incluye el código completo.'}
      </pre>
    </div>
  );
}
