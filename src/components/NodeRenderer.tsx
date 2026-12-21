import { brushPath } from '../utils/brush';
import { useEffect, useState, type MouseEvent } from 'react';
import { Check, ChevronDown, MessageSquareQuote, Sparkles, User } from 'lucide-react';
import type { CanvasNode, ThemeMode } from '../types/editor';

interface NodeRendererProps {
  node: CanvasNode;
  selectedIds: string[];
  previewMode: boolean;
  theme: ThemeMode;
  editingTextNodeId: string | null;
  onStartTextEdit: (nodeId: string) => void;
  onCommitTextEdit: (nodeId: string, nextValue: string) => void;
  ancestors?: CanvasNode[];
  onNodeMouseDown: (node: CanvasNode, e: MouseEvent, ancestors: CanvasNode[]) => void;
  onContextMenuNode: (nodeId: string, e: MouseEvent) => void;
}

/**
 * Renderizador recursivo guiado 100% por datos.
 * Interpreta cualquier árbol CanvasNode sin plantillas rígidas.
 */
export function NodeRenderer({
  node,
  selectedIds,
  previewMode,
  theme,
  editingTextNodeId,
  onStartTextEdit,
  onCommitTextEdit,
  ancestors = [],
  onNodeMouseDown,
  onContextMenuNode,
}: NodeRendererProps) {
  const [localChecked, setLocalChecked] = useState(Boolean(node.content?.completed));
  const [localInputValue, setLocalInputValue] = useState(node.content?.value ?? '');
  const [localSelectValue, setLocalSelectValue] = useState(node.content?.value ?? '');

  useEffect(() => {
    setLocalChecked(!!node.content?.completed);
    setLocalInputValue(node.content?.value ?? '');
    setLocalSelectValue(node.content?.value ?? '');
  }, [node.content, previewMode]);
  if (!node.visible) return null;

  const isSelected = selectedIds.includes(node.id);
  const isEditingInline = editingTextNodeId === node.id;
  const isLight = theme === 'light';

  const resolvedBg = (() => {
    if (node.fill === 'transparent' || node.fillAlpha === 0) return 'transparent';
    if (isLight && node.fill === '#1A1B20') return '#FFFFFF';
    if (isLight && node.fill === '#121317') return '#F8F9FA';
    if (isLight && node.fill === '#1E1F25') return '#F3F4F6';
    if (isLight && node.fill === '#23242C') return '#F4F4F5';
    return node.fill;
  })();

  const resolvedBorder = (() => {
    if (node.strokeWidth <= 0 || node.strokeColor === 'transparent') return 'transparent';
    if (isLight && (node.strokeColor === '#2E303A' || node.strokeColor === '#2B2D36')) {
      return '#E4E4E7';
    }
    return node.strokeColor;
  })();

  const resolvedTextColor = (() => {
    const c = node.content?.textColor;
    if (!isLight) return c ?? '#EDEDED';
    if (!c || c === '#F4F4F5' || c === '#E4E4E7' || c === '#EDEDED' || c === '#D4D4D8') {
      return '#18181B';
    }
    return c;
  })();

  const stateClass =
    node.componentState === 'hover'
      ? 'brightness-110'
      : node.componentState === 'active'
        ? 'brightness-90'
        : node.componentState === 'focus'
          ? 'outline-2 outline-[var(--accent)]/60'
          : node.componentState === 'disabled'
            ? 'opacity-45 grayscale'
            : '';

  const alpha = (color: string) =>
    node.fillAlpha === 100 ? color : `color-mix(in srgb, ${color} ${node.fillAlpha}%, transparent)`;
  const stroke = node.strokeWidth;
  const outer =
    node.strokePosition === 'outside' ? stroke : node.strokePosition === 'center' ? stroke / 2 : 0;
  const effects = [
    stroke > outer && `inset 0 0 0 ${stroke - outer}px ${resolvedBorder}`,
    outer && `0 0 0 ${outer}px ${resolvedBorder}`,
    node.shadow.color !== 'transparent' &&
      `${node.shadow.x}px ${node.shadow.y}px ${node.shadow.blur}px ${node.shadow.spread}px ${node.shadow.color}`,
  ].filter(Boolean);
  const baseStyle: React.CSSProperties = {
    background:
      node.fillType === 'gradient'
        ? `linear-gradient(${node.gradientAngle ?? 135}deg,${alpha(node.fill)},${alpha(node.gradientEndColor ?? '#4C1D95')})`
        : alpha(resolvedBg),
    borderRadius:
      node.type === 'ellipse'
        ? '50%'
        : `${node.borderRadius.tl}px ${node.borderRadius.tr}px ${node.borderRadius.br}px ${node.borderRadius.bl}px`,
    padding: `${node.padding.top}px ${node.padding.right}px ${node.padding.bottom}px ${node.padding.left}px`,
    gap: `${node.gap}px`,
    opacity: (node.opacity / 100) * (node.componentState === 'disabled' ? 0.45 : 1),
    boxShadow: effects.join(',') || 'none',
    backdropFilter: node.backdropBlur > 0 ? `blur(${node.backdropBlur}px)` : undefined,
    fontFamily: node.typography.fontFamily,
    fontSize: `${node.typography.fontSize}px`,
    fontWeight: node.typography.fontWeight,
    lineHeight: node.typography.lineHeight,
    letterSpacing: `${node.typography.letterSpacing}px`,
    textAlign: node.typography.textAlign,
    color: resolvedTextColor,
  };

  if (node.content?.inkUrl && !isEditingInline && node.type !== 'frame') {
    return (
      <div
        data-testid="capture-ink"
        style={{ ...baseStyle, padding: 0 }}
        onDoubleClick={(e) => {
          if (!previewMode) {
            e.stopPropagation();
            onStartTextEdit(node.id);
          }
        }}
        className={`w-full h-full ${stateClass}`}
      >
        <img
          draggable={false}
          src={node.content.inkUrl}
          alt=""
          className="w-full h-full pointer-events-none"
        />
      </div>
    );
  }

  // Renderizado de imagen con recorte real (clip-path)
  if (node.type === 'image') {
    const crop = node.crop ?? { top: 0, right: 0, bottom: 0, left: 0 };
    return (
      <div
        style={{
          ...baseStyle,
          overflow: 'hidden',
          padding: 0,
        }}
        className={`h-full w-full ${stateClass}`}
      >
        <img
          src={node.content?.imageUrl}
          alt={node.name}
          style={{
            borderRadius: 'inherit',
            padding: stroke - outer,
            clipPath: `inset(${crop.top}% ${crop.right}% ${crop.bottom}% ${crop.left}%)`,
          }}
          className="h-full w-full object-cover pointer-events-none"
        />
      </div>
    );
  }

  // Renderizado vectorial y pincel
  if ((node.type === 'vector' || node.type === 'brush') && node.points && node.points.length > 0) {
    const painted = node.type === 'brush' && node.brushShape;
    const d = painted
      ? brushPath(node.points, node.strokeWidth, painted, node.brushSpacing ?? 1)
      : node.points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    return (
      <svg
        width={node.width}
        height={node.height}
        viewBox={`0 0 ${Math.max(1, node.width)} ${Math.max(1, node.height)}`}
        className={`h-full w-full overflow-visible ${stateClass}`}
        style={{ opacity: node.opacity / 100 }}
      >
        {node.fillType === 'gradient' && (
          <defs>
            <linearGradient
              id={'gradient-' + encodeURIComponent(node.id)}
              gradientTransform={'rotate(' + ((node.gradientAngle ?? 135) - 90) + ' .5 .5)'}
            >
              <stop stopColor={node.fill} />
              <stop offset="100%" stopColor={node.gradientEndColor ?? '#4C1D95'} />
            </linearGradient>
          </defs>
        )}
        <path
          d={d}
          fill={
            painted
              ? node.strokeColor
              : node.type === 'brush' || !node.fillAlpha
                ? 'none'
                : node.fillType === 'gradient'
                  ? 'url(#gradient-' + encodeURIComponent(node.id) + ')'
                  : node.fill
          }
          fillOpacity={painted ? 1 : node.fillAlpha / 100}
          stroke={painted ? 'none' : node.strokeColor}
          style={{ pointerEvents: 'visiblePainted' }}
          strokeWidth={node.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Anotaciones de desarrollo
  if (node.type === 'annotation') {
    return (
      <div
        style={baseStyle}
        onDoubleClick={(e) => {
          if (previewMode) return;
          e.stopPropagation();
          onStartTextEdit(node.id);
        }}
        className={`h-full w-full flex flex-col justify-between shadow-lg ${stateClass}`}
      >
        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--accent-soft)]">
          <MessageSquareQuote className="h-3 w-3 shrink-0" />
          <span>{node.content?.title ?? 'Anotación Dev'}</span>
        </div>
        {isEditingInline ? (
          <textarea
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            defaultValue={node.content?.note ?? ''}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => onCommitTextEdit(node.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onCommitTextEdit(node.id, e.currentTarget.value);
              }
            }}
            className="mt-1 w-full flex-1 resize-none rounded bg-black/30 p-1 text-[11px] text-white focus:outline-none"
          />
        ) : (
          <p className="mt-1 whitespace-pre-wrap">{node.content?.note}</p>
        )}
      </div>
    );
  }

  // Bloque de texto editable en línea
  if (node.type === 'text') {
    return (
      <div
        style={baseStyle}
        onDoubleClick={(e) => {
          if (previewMode) return;
          e.stopPropagation();
          onStartTextEdit(node.id);
        }}
        className={`h-full w-full flex items-center ${stateClass}`}
      >
        {isEditingInline ? (
          <input
            autoFocus
            defaultValue={node.content?.title ?? node.name}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => onCommitTextEdit(node.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCommitTextEdit(node.id, e.currentTarget.value);
              if (e.key === 'Escape') onCommitTextEdit(node.id, node.content?.title ?? node.name);
            }}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full bg-transparent text-inherit font-inherit focus:outline-none"
          />
        ) : (
          <span className="w-full max-h-full overflow-hidden whitespace-pre-wrap break-words">
            {node.content?.title ?? node.name}
          </span>
        )}
      </div>
    );
  }

  // Etiquetas / Insignias
  if (node.type === 'tags') {
    const tags = node.content?.tags ?? ['Etiqueta'];
    const isSingleBadge = tags.length === 1 && tags[0] === 'Prioridad Alta';
    return (
      <div
        style={baseStyle}
        onDoubleClick={(e) => {
          if (previewMode) return;
          e.stopPropagation();
          onStartTextEdit(node.id);
        }}
        className={`h-full w-full flex flex-wrap items-center ${stateClass}`}
      >
        {isEditingInline ? (
          <input
            autoFocus
            defaultValue={tags.join(', ')}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => onCommitTextEdit(node.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCommitTextEdit(node.id, e.currentTarget.value);
            }}
            className="w-full rounded bg-black/25 px-1.5 py-0.5 font-mono text-[11px] border border-[var(--accent)] focus:outline-none"
          />
        ) : (
          tags.map((tag, index) => (
            <span
              key={index}
              className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 ${
                isSingleBadge ? '' : isLight ? 'bg-zinc-200/70' : 'bg-white/5'
              }`}
            >
              {isSingleBadge && <Sparkles className="h-2.5 w-2.5" />}
              {isSingleBadge ? tag : `#${tag}`}
            </span>
          ))
        )}
      </div>
    );
  }

  // Botón
  if (node.type === 'button') {
    return (
      <button
        type="button"
        style={baseStyle}
        onDoubleClick={(e) => {
          if (previewMode) return;
          e.stopPropagation();
          onStartTextEdit(node.id);
        }}
        disabled={previewMode && node.componentState === 'disabled'}
        className={`h-full w-full flex items-center justify-center cursor-pointer transition-all hover:brightness-110 ${stateClass}`}
      >
        {isEditingInline ? (
          <input
            autoFocus
            defaultValue={node.content?.title ?? 'Botón'}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => onCommitTextEdit(node.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCommitTextEdit(node.id, e.currentTarget.value);
            }}
            className="w-full bg-transparent text-center text-inherit font-inherit focus:outline-none"
          />
        ) : (
          <span className="w-full truncate">{node.content?.title ?? 'Acción'}</span>
        )}
      </button>
    );
  }

  // Input / Textarea / Select / Checkbox
  if (
    node.type === 'input' ||
    node.type === 'textarea' ||
    node.type === 'select' ||
    node.type === 'checkbox'
  ) {
    const labelColor = isLight ? '#71717A' : '#9CA3AF';
    return (
      <div
        style={baseStyle}
        onDoubleClick={(e) => {
          if (previewMode) return;
          e.stopPropagation();
          onStartTextEdit(node.id);
        }}
        className={`h-full w-full flex flex-col justify-center ${stateClass}`}
      >
        {node.content?.label && (
          <span
            style={{ color: labelColor }}
            className="text-[10px] font-medium uppercase tracking-wider"
          >
            {node.content.label}
          </span>
        )}

        {isEditingInline && (node.type === 'select' || node.type === 'checkbox') ? (
          <input
            autoFocus
            defaultValue={node.type === 'select' ? node.content?.value : node.content?.title}
            onBlur={(e) => onCommitTextEdit(node.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            className="w-full bg-transparent focus:outline-none"
          />
        ) : node.type === 'checkbox' ? (
          <button
            type="button"
            onClick={() => previewMode && setLocalChecked((c) => !c)}
            className="mt-0.5 flex items-center gap-2 text-left"
          >
            <span
              className={`flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${
                (previewMode ? localChecked : node.content?.completed)
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-zinc-500/50'
              }`}
            >
              {(previewMode ? localChecked : node.content?.completed) && (
                <Check className="h-2.5 w-2.5" />
              )}
            </span>
            <span className="truncate">{node.content?.title ?? 'Completada'}</span>
          </button>
        ) : node.type === 'select' ? (
          <div className="relative mt-0.5 flex items-center justify-between">
            {previewMode ? (
              <select
                value={localSelectValue}
                onChange={(e) => setLocalSelectValue(e.target.value)}
                className="w-full appearance-none bg-transparent pr-5 text-inherit focus:outline-none"
              >
                {(node.content?.options ?? ['En Progreso', 'Pendiente', 'Hecho']).map((opt) => (
                  <option key={opt} value={opt} className="bg-[#1A1B20] text-white">
                    {opt}
                  </option>
                ))}
              </select>
            ) : (
              <span className="truncate">{node.content?.value}</span>
            )}
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
          </div>
        ) : node.type === 'textarea' ? (
          isEditingInline || previewMode ? (
            <textarea
              autoFocus={isEditingInline}
              value={previewMode ? localInputValue : undefined}
              defaultValue={previewMode ? undefined : (node.content?.value ?? '')}
              onKeyDown={(e) => {
                if (!previewMode && e.key === 'Enter' && (e.ctrlKey || e.metaKey))
                  e.currentTarget.blur();
              }}
              onChange={(e) => previewMode && setLocalInputValue(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onBlur={(e) => !previewMode && onCommitTextEdit(node.id, e.target.value)}
              className="mt-1 w-full flex-1 resize-none bg-transparent text-inherit focus:outline-none"
            />
          ) : (
            <div className="mt-1 flex-1 whitespace-pre-wrap overflow-hidden text-inherit">
              {node.content?.value}
            </div>
          )
        ) : isEditingInline || previewMode ? (
          <input
            autoFocus={isEditingInline}
            value={previewMode ? localInputValue : undefined}
            defaultValue={previewMode ? undefined : (node.content?.value ?? '')}
            onChange={(e) => previewMode && setLocalInputValue(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => !previewMode && onCommitTextEdit(node.id, e.target.value)}
            onKeyDown={(e) => {
              if (!previewMode && e.key === 'Enter') {
                onCommitTextEdit(node.id, e.currentTarget.value);
              }
            }}
            className="mt-0.5 w-full bg-transparent text-inherit focus:outline-none"
          />
        ) : (
          <div className="mt-0.5 flex items-center gap-1.5 truncate">
            {node.id === 'el-assignee-chip' && (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/25 text-[var(--accent-soft)]">
                <User className="h-2.5 w-2.5" />
              </span>
            )}
            <span className="truncate">{node.content?.value}</span>
          </div>
        )}
      </div>
    );
  }

  // Contenedores, Marcos, Grupos y Formas primitivas (con hijos posicionados)
  return (
    <div style={{ ...baseStyle, padding: 0 }} className={`relative h-full w-full ${stateClass}`}>
      {node.type === 'frame' && node.content?.inkUrl && (
        <img
          alt=""
          src={node.content.inkUrl}
          draggable={false}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />
      )}
      {node.children?.map((child) => {
        if (!child.visible) return null;
        const childSelected = selectedIds.includes(child.id);
        return (
          <div
            key={child.id}
            data-testid={`canvas-node-${child.id}`}
            data-layer={child.id}
            data-geometry={child.type}
            data-sublayer={previewMode ? undefined : child.id}
            onMouseDown={(e) => onNodeMouseDown(child, e, [...ancestors, node])}
            onContextMenu={(e) => {
              if (previewMode) return;
              e.preventDefault();
              e.stopPropagation();
              onContextMenuNode(child.id, e);
            }}
            style={{
              position: 'absolute',
              maskImage: child.cutMask ? 'url(' + child.cutMask + ')' : undefined,
              maskSize: '100% 100%',
              left: `${child.x}px`,
              top: `${child.y}px`,
              width: `${child.width}px`,
              height: `${child.height}px`,
              transform: child.rotation ? `rotate(${child.rotation}deg)` : undefined,
            }}
            className={`${
              !previewMode && childSelected
                ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-transparent'
                : ''
            } rounded-[4px]`}
          >
            <NodeRenderer
              node={child}
              selectedIds={selectedIds}
              previewMode={previewMode}
              theme={theme}
              editingTextNodeId={editingTextNodeId}
              onStartTextEdit={onStartTextEdit}
              onCommitTextEdit={onCommitTextEdit}
              ancestors={[...ancestors, node]}
              onNodeMouseDown={onNodeMouseDown}
              onContextMenuNode={onContextMenuNode}
            />
          </div>
        );
      })}
      {!node.children?.length && (node.content?.title !== undefined || isEditingInline) && (
        <div
          style={{ padding: baseStyle.padding }}
          onDoubleClick={(e) => {
            if (!previewMode) {
              e.stopPropagation();
              onStartTextEdit(node.id);
            }
          }}
          className="flex h-full w-full items-center justify-center"
        >
          {isEditingInline ? (
            <input
              autoFocus
              defaultValue={node.content?.title ?? ''}
              onBlur={(e) => onCommitTextEdit(node.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              className="w-full bg-transparent"
            />
          ) : (
            <span>{node.content?.title}</span>
          )}
        </div>
      )}
      {!previewMode && isSelected && node.type === 'group' && (
        <span className="pointer-events-none absolute -bottom-4 left-0 font-mono text-[9px] text-[var(--accent-soft)]">
          Grupo
        </span>
      )}
    </div>
  );
}
