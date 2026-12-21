import type { CanvasNode, CodeFormat } from '../types/editor';

export function generateCodeForNode(
  node: CanvasNode | null,
  format: CodeFormat,
  useCompactClasses = false
): string {
  if (!node) {
    return '// Selecciona un elemento en el lienzo para inspeccionar su código.';
  }

  if (format === 'json') {
    return JSON.stringify(
      {
        id: node.id,
        name: node.name,
        type: node.type,
        componentType: node.componentType,
        state: node.componentState,
        geometry: {
          x: Math.round(node.x),
          y: Math.round(node.y),
          width: Math.round(node.width),
          height: Math.round(node.height),
          rotation: node.rotation,
        },
        style: {
          fill: node.fill,
          fillType: node.fillType,
          stroke: `${node.strokeWidth}px solid ${node.strokeColor}`,
          opacity: node.opacity / 100,
          borderRadius: node.borderRadius,
        },
        typography: node.typography,
        childrenCount: node.children?.length ?? 0,
      },
      null,
      2
    );
  }

  const radiusStr =
    node.borderRadius.tl === node.borderRadius.tr &&
    node.borderRadius.tr === node.borderRadius.br &&
    node.borderRadius.br === node.borderRadius.bl
      ? `${node.borderRadius.tl}px`
      : `${node.borderRadius.tl}px ${node.borderRadius.tr}px ${node.borderRadius.br}px ${node.borderRadius.bl}px`;

  if (format === 'html-css') {
    const className = node.id.replace(/[^a-zA-Z0-9-_]/g, '-');
    const bgCss =
      node.fillType === 'gradient'
        ? `linear-gradient(${node.gradientAngle ?? 135}deg, ${node.fill}, ${node.gradientEndColor ?? '#4C1D95'})`
        : node.fill;

    return `<!-- ${node.name} (${node.componentType}) -->
<div class="${className}">
  ${renderInnerHtml(node, 1)}
</div>

<style>
.${className} {
  width: ${Math.round(node.width)}px;
  height: ${Math.round(node.height)}px;
  display: flex;
  flex-direction: ${node.layoutDirection};
  gap: ${node.gap}px;
  padding: ${node.padding.top}px ${node.padding.right}px ${node.padding.bottom}px ${node.padding.left}px;
  background: ${bgCss};
  border: ${node.strokeWidth}px solid ${node.strokeColor};
  border-radius: ${radiusStr};
  opacity: ${(node.opacity / 100).toFixed(2)};
  font-family: "${node.typography.fontFamily}", sans-serif;
  font-size: ${node.typography.fontSize}px;
  font-weight: ${node.typography.fontWeight};
  transform: rotate(${node.rotation}deg);
}
</style>`;
  }

  const componentName = toPascalCase(node.componentType + 'Element');
  const jsxBody = renderNodeJsx(node, 2, useCompactClasses);

  return `// ${node.name} · Estado: ${node.componentState}
export function ${componentName}() {
  return (
${jsxBody}
  );
}`;
}

function buildTailwindClass(node: CanvasNode, compact: boolean): string {
  const dirClass = node.layoutDirection === 'row' ? 'flex-row' : 'flex-col';
  if (compact) {
    return `flex ${dirClass} w-[${Math.round(node.width)}px] h-[${Math.round(node.height)}px] bg-[${node.fill}] border-[${node.strokeWidth}px] border-[${node.strokeColor}] rounded-[${node.borderRadius.tl}px]`;
  }

  return [
    `flex ${dirClass}`,
    `w-[${Math.round(node.width)}px] h-[${Math.round(node.height)}px]`,
    node.gap > 0 ? `gap-[${node.gap}px]` : '',
    `pt-[${node.padding.top}px] pr-[${node.padding.right}px] pb-[${node.padding.bottom}px] pl-[${node.padding.left}px]`,
    node.fill !== 'transparent' ? `bg-[${node.fill}]` : '',
    node.strokeWidth > 0
      ? `border-[${node.strokeWidth}px] border-[${node.strokeColor}]`
      : 'border-0',
    node.borderRadius.tl > 0
      ? `rounded-tl-[${node.borderRadius.tl}px] rounded-tr-[${node.borderRadius.tr}px] rounded-br-[${node.borderRadius.br}px] rounded-bl-[${node.borderRadius.bl}px]`
      : '',
    node.opacity < 100 ? `opacity-${Math.round(node.opacity / 5) * 5}` : '',
    node.rotation !== 0 ? `rotate-[${Math.round(node.rotation)}deg]` : '',
    `text-[${node.typography.fontSize}px] font-[${node.typography.fontWeight}]`,
  ]
    .filter(Boolean)
    .join(' ');
}

function renderNodeJsx(node: CanvasNode, indentLevel: number, compact: boolean): string {
  const pad = '  '.repeat(indentLevel);
  const cls = buildTailwindClass(node, compact);

  if (node.type === 'button') {
    return `${pad}<button type="button" className="${cls}">\n${pad}  ${node.content?.title ?? node.name}\n${pad}</button>`;
  }
  if (node.type === 'text') {
    return `${pad}<span className="${cls}">${node.content?.title ?? node.name}</span>`;
  }
  if (node.type === 'input' || node.type === 'textarea') {
    return `${pad}<div className="${cls}">\n${pad}  <label className="text-[11px] uppercase text-zinc-400">${node.content?.label ?? 'Campo'}</label>\n${pad}  <div className="text-[13px] text-zinc-100">${node.content?.value ?? ''}</div>\n${pad}</div>`;
  }
  if (node.type === 'tags') {
    const tags = node.content?.tags ?? [];
    return `${pad}<div className="${cls}">\n${tags
      .map((t) => `${pad}  <span className="px-2 py-0.5 rounded text-[11px]">${t}</span>`)
      .join('\n')}\n${pad}</div>`;
  }
  if (node.children && node.children.length > 0) {
    const childrenJsx = node.children
      .map((child) => renderNodeJsx(child, indentLevel + 1, compact))
      .join('\n');
    return `${pad}<div data-component="${node.componentType.toLowerCase()}" className="${cls}">\n${childrenJsx}\n${pad}</div>`;
  }

  return `${pad}<div data-component="${node.componentType.toLowerCase()}" className="${cls}" />`;
}

function renderInnerHtml(node: CanvasNode, depth: number): string {
  if (node.content?.title) return `<span>${node.content.title}</span>`;
  if (node.content?.label) return `<label>${node.content.label}</label>`;
  if (node.content?.tags) {
    return node.content.tags.map((t) => `<span class="tag">${t}</span>`).join('\n  ');
  }
  if (node.children && node.children.length > 0 && depth < 3) {
    return node.children
      .map((c) => `<div class="${c.id}">${renderInnerHtml(c, depth + 1)}</div>`)
      .join('\n  ');
  }
  return `<!-- ${node.name} -->`;
}

function toPascalCase(str: string): string {
  return str
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}
