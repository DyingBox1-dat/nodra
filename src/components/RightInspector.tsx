import { useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crop,
  Link2,
  Link2Off,
  Lock,
  PanelRightOpen,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { FONT_FAMILIES } from '../tokens/designTokens';
import type {
  AlignmentAction,
  CanvasNode,
  CodeFormat,
  ComponentCategory,
  ComponentState,
  InspectorTab,
} from '../types/editor';
import { generateCodeForNode } from '../utils/codeGenerator';
import { renderHighlightedCode } from '../utils/syntaxHighlight';
import { ColorPickerPopover } from './ColorPickerPopover';

import type { PaintTools } from '../hooks/usePaint';
import { PaintPanel, BrushControls } from './PaintPanel';

interface RightInspectorProps {
  paintTools?: PaintTools;
  brush: boolean;
  isOpen: boolean;
  width: number;
  onWidthChange: (width: number) => void;
  onToggleOpen: () => void;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  selectedNode: CanvasNode | null;
  selectedCount: number;
  onUpdateNode: (patch: Partial<CanvasNode>, recordHistory?: boolean) => void;
  onAlign: (action: AlignmentAction) => void;
  extractedPalette: string[];
  onReconstructCapture?: () => void;
}

interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

function InspectorSection({ title, defaultOpen = true, children }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-[var(--border-hairline)]">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      >
        <span>{title}</span>
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
      </button>
      {open && <div className="px-3 pb-3 space-y-2">{children}</div>}
    </div>
  );
}

function CompactNumberInput({
  label,
  value,
  onChange,
  testId,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (val: number) => void;
  testId?: string;
  suffix?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex items-center justify-between rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1 focus-within:border-[var(--accent)]">
      <span className="text-[10px] font-medium text-[var(--text-subtle)] select-none mr-1">
        {label}
      </span>
      <div className="flex items-center gap-0.5 min-w-0">
        <input
          data-testid={testId}
          type="number"
          step="any"
          value={draft ?? Math.round(value * 100) / 100}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => {
            if (draft !== null && Number.isFinite(e.target.valueAsNumber))
              onChange(e.target.valueAsNumber);
            setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              setDraft(null);
              e.currentTarget.value = '';
              e.currentTarget.blur();
            }
          }}
          className="min-w-0 w-12 bg-transparent text-right font-mono text-[11px] tabular-nums text-[var(--text-primary)] focus:outline-none"
        />
        {suffix && (
          <span className="font-mono text-[10px] text-[var(--text-subtle)]">{suffix}</span>
        )}
      </div>
    </label>
  );
}

export function RightInspector({
  paintTools,
  brush,
  isOpen,
  width,
  onWidthChange,
  onToggleOpen,
  activeTab,
  onTabChange,
  selectedNode,
  selectedCount,
  onUpdateNode,
  onAlign,
  extractedPalette,
  onReconstructCapture,
}: RightInspectorProps) {
  const [codeFormat, setCodeFormat] = useState<CodeFormat>('react-tailwind');
  const [compactClasses, setCompactClasses] = useState(false);
  const [copied, setCopied] = useState(false);

  const generatedCode = useMemo(
    () => generateCodeForNode(selectedNode, codeFormat, compactClasses),
    [selectedNode, codeFormat, compactClasses]
  );

  if (!isOpen) {
    return (
      <div className="border-l border-[var(--border-hairline)] bg-[var(--bg-panel)] flex flex-col items-center py-2 px-1 shrink-0 z-10">
        <button
          type="button"
          data-testid="btn-toggle-right-panel"
          onClick={onToggleOpen}
          title="Expandir inspector derecho"
          className="rounded-[4px] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
        >
          <PanelRightOpen className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const startResize = (e: MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: globalThis.MouseEvent) => {
      onWidthChange(Math.min(440, Math.max(248, startW - (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const handleUniformRadius = (val: number) => {
    if (!selectedNode) return;
    onUpdateNode({
      borderRadius: { tl: val, tr: val, br: val, bl: val },
    });
  };

  const crop = selectedNode?.crop ?? { top: 0, right: 0, bottom: 0, left: 0 };

  return (
    <aside
      style={{ width: `${width}px` }}
      className="relative border-l border-[var(--border-hairline)] bg-[var(--bg-panel)] flex flex-col shrink-0 z-10 select-none transition-[width] duration-75"
    >
      {/* Manejador de redimensión */}
      <div
        onMouseDown={startResize}
        title="Arrastrar para cambiar ancho del inspector"
        className="absolute top-0 left-0 bottom-0 w-1 cursor-ew-resize hover:bg-[var(--accent)]/60 transition-colors z-20"
      />

      {/* Cabecera */}
      <div className="flex h-9 items-center justify-between border-b border-[var(--border-hairline)] px-2">
        <div className="flex items-center gap-0.5">
          {(
            [
              { id: 'diseno', label: 'Diseño' },
              { id: 'codigo', label: 'Código' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`inspector-tab-${tab.id}`}
                onClick={() => onTabChange(tab.id)}
                className={`rounded-[4px] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="btn-toggle-right-panel"
          onClick={onToggleOpen}
          title="Contraer inspector"
          className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {paintTools && activeTab === 'diseno' ? (
        <div className="flex-1 overflow-y-auto">
          <InspectorSection title="Color">
            <PaintPanel tool={paintTools} />
          </InspectorSection>
          {brush && (
            <InspectorSection title="Pincel">
              <BrushControls tool={paintTools} />
            </InspectorSection>
          )}
        </div>
      ) : !selectedNode ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <p className="text-xs font-medium text-[var(--text-primary)]">Sin selección activa</p>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Haz clic sobre cualquier capa o arrastra un cuadro de selección en el lienzo.
          </p>
        </div>
      ) : activeTab === 'diseno' ? (
        <div className="flex-1 overflow-y-auto">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3 py-2 bg-[var(--bg-page)]/40">
            <span className="truncate text-xs font-medium text-[var(--text-primary)]">
              {selectedCount > 1 ? `${selectedCount} elementos seleccionados` : selectedNode.name}
            </span>
            <span className="ml-2 rounded bg-[var(--accent-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent-soft)]">
              {selectedNode.componentType}
            </span>
          </div>

          {/* Controles específicos de Captura / Imagen */}
          {selectedNode.type === 'image' && (
            <InspectorSection title="Referencia y Recorte de Captura">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedNode.naturalWidth && selectedNode.naturalHeight) {
                      const ratio = selectedNode.naturalWidth / selectedNode.naturalHeight;
                      onUpdateNode({
                        height: Math.round(selectedNode.width / ratio),
                        aspectLocked: true,
                      });
                    }
                  }}
                  className="flex items-center justify-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] py-1.5 text-[10px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Proporción 1:1</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNode({
                      locked: !selectedNode.locked,
                      referenceLocked: !selectedNode.referenceLocked,
                      opacity: !selectedNode.referenceLocked ? 65 : 100,
                    })
                  }
                  className={`flex items-center justify-center gap-1 rounded-[4px] border py-1.5 text-[10px] font-medium ${
                    selectedNode.referenceLocked
                      ? 'border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)]'
                  }`}
                >
                  <Lock className="h-3 w-3" />
                  <span>Bloquear ref.</span>
                </button>
              </div>

              <div className="space-y-1 pt-1">
                <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                  <Crop className="h-3 w-3" />
                  <span>Recorte (%)</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <CompactNumberInput
                    label="T"
                    value={crop.top}
                    onChange={(top) =>
                      onUpdateNode({ crop: { ...crop, top: Math.min(45, Math.max(0, top)) } })
                    }
                  />
                  <CompactNumberInput
                    label="R"
                    value={crop.right}
                    onChange={(right) =>
                      onUpdateNode({ crop: { ...crop, right: Math.min(45, Math.max(0, right)) } })
                    }
                  />
                  <CompactNumberInput
                    label="B"
                    value={crop.bottom}
                    onChange={(bottom) =>
                      onUpdateNode({
                        crop: { ...crop, bottom: Math.min(45, Math.max(0, bottom)) },
                      })
                    }
                  />
                  <CompactNumberInput
                    label="L"
                    value={crop.left}
                    onChange={(left) =>
                      onUpdateNode({ crop: { ...crop, left: Math.min(45, Math.max(0, left)) } })
                    }
                  />
                </div>
              </div>

              {onReconstructCapture && (
                <button
                  type="button"
                  onClick={onReconstructCapture}
                  className="flex w-full items-center justify-center gap-1.5 rounded-[5px] bg-[var(--accent)] py-1.5 text-[11px] font-medium text-white hover:opacity-90"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Detectar regiones de esta imagen</span>
                </button>
              )}
            </InspectorSection>
          )}

          {selectedNode.content?.inkUrl && selectedNode.type !== 'frame' && (
            <p className="px-3 py-2 text-[11px] text-[var(--text-muted)]">
              Contenido de la captura. Haz doble clic para transcribirlo o conserva los píxeles
              originales.
            </p>
          )}
          {selectedCount === 1 &&
            [
              'input',
              'select',
              'textarea',
              'text',
              'annotation',
              'tags',
              'checkbox',
              'button',
            ].includes(selectedNode.type) && (
              <InspectorSection title="Contenido">
                <textarea
                  data-testid="inspector-content"
                  rows={2}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.currentTarget.value = e.currentTarget.defaultValue;
                      e.currentTarget.blur();
                    } else if (e.key === 'Enter' && !e.shiftKey) e.currentTarget.blur();
                  }}
                  key={JSON.stringify([selectedNode.id, selectedNode.content])}
                  defaultValue={
                    selectedNode.type === 'annotation'
                      ? selectedNode.content?.note
                      : selectedNode.type === 'tags'
                        ? selectedNode.content?.tags?.join(', ')
                        : ['input', 'select', 'textarea'].includes(selectedNode.type)
                          ? selectedNode.content?.value
                          : selectedNode.content?.title
                  }
                  onBlur={(e) => {
                    if (e.target.value === e.target.defaultValue) return;
                    const content = { ...selectedNode.content },
                      value = e.target.value;
                    if (selectedNode.type === 'annotation') content.note = value;
                    else if (selectedNode.type === 'tags')
                      content.tags = value
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean);
                    else if (['input', 'select', 'textarea'].includes(selectedNode.type)) {
                      content.value = value;
                      if (selectedNode.type === 'select')
                        content.options = [...new Set([...(content.options ?? []), value])];
                    } else content.title = value;
                    onUpdateNode({ content });
                  }}
                  className="w-full rounded bg-[var(--bg-input)] p-2 text-xs text-[var(--text-primary)]"
                />
                {['input', 'select', 'textarea', 'button'].includes(selectedNode.type) && (
                  <button
                    className="text-xs text-[var(--accent-soft)]"
                    onClick={() =>
                      onUpdateNode({
                        fill: 'transparent',
                        fillAlpha: 0,
                        strokeWidth: 0,
                        componentState: 'default',
                        shadow: { ...selectedNode.shadow, color: 'transparent' },
                      })
                    }
                  >
                    Sin caja
                  </button>
                )}
              </InspectorSection>
            )}
          {selectedNode.type === 'brush' && (
            <label className="flex items-center gap-2 p-3 text-xs">
              <input
                type="checkbox"
                checked={!!selectedNode.inDesign}
                onChange={(e) => onUpdateNode({ inDesign: e.target.checked })}
              />{' '}
              Conservar en el diseño
            </label>
          )}
          {/* Posición y Dimensiones */}
          <InspectorSection title="Posición y Dimensiones">
            <div className="grid grid-cols-2 gap-1.5">
              <CompactNumberInput
                label="X"
                testId="inspector-input-x"
                value={selectedNode.x}
                onChange={(x) => onUpdateNode({ x })}
              />
              <CompactNumberInput
                label="Y"
                testId="inspector-input-y"
                value={selectedNode.y}
                onChange={(y) => onUpdateNode({ y })}
              />
              <CompactNumberInput
                label="W"
                testId="inspector-input-width"
                value={selectedNode.width}
                onChange={(width) => onUpdateNode({ width: Math.max(1, width) })}
              />
              <CompactNumberInput
                label="H"
                testId="inspector-input-height"
                value={selectedNode.height}
                onChange={(height) => onUpdateNode({ height: Math.max(1, height) })}
              />
            </div>

            <div className="flex items-center gap-1.5">
              <div className="flex-1">
                <CompactNumberInput
                  label={selectedCount > 1 ? 'Rot Δ' : 'Rot'}
                  suffix="°"
                  testId="inspector-input-rotation"
                  value={selectedNode.rotation}
                  onChange={(rotation) => onUpdateNode({ rotation })}
                />
              </div>
              <button
                type="button"
                onClick={() => onUpdateNode({ aspectLocked: !selectedNode.aspectLocked })}
                title="Bloquear proporción"
                className={`flex h-7 w-7 items-center justify-center rounded-[4px] border ${
                  selectedNode.aspectLocked
                    ? 'border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-muted)]'
                }`}
              >
                {selectedNode.aspectLocked ? (
                  <Link2 className="h-3.5 w-3.5" />
                ) : (
                  <Link2Off className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </InspectorSection>

          {/* Alineación y Distribución funcional */}
          <InspectorSection title="Alineación y Distribución">
            <div className="grid grid-cols-6 gap-1">
              {(
                [
                  { icon: AlignStartVertical, title: 'Alinear a la izquierda', act: 'left' },
                  { icon: AlignCenterVertical, title: 'Centrar horizontal', act: 'center-h' },
                  { icon: AlignEndVertical, title: 'Alinear a la derecha', act: 'right' },
                  { icon: AlignStartHorizontal, title: 'Alinear arriba', act: 'top' },
                  { icon: AlignCenterHorizontal, title: 'Centrar vertical', act: 'center-v' },
                  { icon: AlignEndHorizontal, title: 'Alinear abajo', act: 'bottom' },
                ] as const
              ).map((btn) => {
                const Icon = btn.icon;
                return (
                  <button
                    key={btn.act}
                    type="button"
                    title={btn.title}
                    onClick={() => onAlign(btn.act)}
                    className="flex h-7 items-center justify-center rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>
            {selectedCount >= 3 && (
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onAlign('distribute-h')}
                  className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] py-1 text-[10px] text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  Distribuir H
                </button>
                <button
                  type="button"
                  onClick={() => onAlign('distribute-v')}
                  className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] py-1 text-[10px] text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  Distribuir V
                </button>
              </div>
            )}
          </InspectorSection>

          {/* Disposición y Espaciado */}
          <InspectorSection title="Disposición y Espaciado">
            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] p-0.5">
                <button
                  type="button"
                  onClick={() => onUpdateNode({ layoutDirection: 'column' })}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-[3px] py-1 text-[10px] font-medium ${
                    selectedNode.layoutDirection === 'column'
                      ? 'bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <ArrowDown className="h-3 w-3" />
                  Col
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateNode({ layoutDirection: 'row' })}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-[3px] py-1 text-[10px] font-medium ${
                    selectedNode.layoutDirection === 'row'
                      ? 'bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <ArrowRight className="h-3 w-3" />
                  Fila
                </button>
              </div>
              <CompactNumberInput
                label="Gap"
                suffix="px"
                value={selectedNode.gap}
                onChange={(gap) => onUpdateNode({ gap: Math.max(0, gap) })}
              />
            </div>

            <div className="grid grid-cols-4 gap-1">
              <CompactNumberInput
                label="T"
                value={selectedNode.padding.top}
                onChange={(top) =>
                  onUpdateNode({ padding: { ...selectedNode.padding, top: Math.max(0, top) } })
                }
              />
              <CompactNumberInput
                label="R"
                value={selectedNode.padding.right}
                onChange={(right) =>
                  onUpdateNode({ padding: { ...selectedNode.padding, right: Math.max(0, right) } })
                }
              />
              <CompactNumberInput
                label="B"
                value={selectedNode.padding.bottom}
                onChange={(bottom) =>
                  onUpdateNode({
                    padding: { ...selectedNode.padding, bottom: Math.max(0, bottom) },
                  })
                }
              />
              <CompactNumberInput
                label="L"
                value={selectedNode.padding.left}
                onChange={(left) =>
                  onUpdateNode({ padding: { ...selectedNode.padding, left: Math.max(0, left) } })
                }
              />
            </div>
          </InspectorSection>

          {/* Radio de Esquinas */}
          <InspectorSection title="Radio de Esquinas">
            <div className="flex items-center justify-between gap-2">
              <div className="flex-1">
                <CompactNumberInput
                  label="Radio"
                  suffix="px"
                  value={selectedNode.borderRadius.tl}
                  onChange={(v) =>
                    selectedNode.radiusLinked
                      ? handleUniformRadius(Math.max(0, v))
                      : onUpdateNode({
                          borderRadius: { ...selectedNode.borderRadius, tl: Math.max(0, v) },
                        })
                  }
                />
              </div>
              <button
                type="button"
                onClick={() => onUpdateNode({ radiusLinked: !selectedNode.radiusLinked })}
                className={`rounded-[4px] border px-2 py-1 text-[10px] font-medium ${
                  !selectedNode.radiusLinked
                    ? 'border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-muted)]'
                }`}
              >
                Indep.
              </button>
            </div>

            {!selectedNode.radiusLinked && (
              <div className="grid grid-cols-4 gap-1">
                <CompactNumberInput
                  label="TL"
                  testId="inspector-radius-tl"
                  value={selectedNode.borderRadius.tl}
                  onChange={(tl) =>
                    onUpdateNode({
                      borderRadius: { ...selectedNode.borderRadius, tl: Math.max(0, tl) },
                    })
                  }
                />
                <CompactNumberInput
                  label="TR"
                  testId="inspector-radius-tr"
                  value={selectedNode.borderRadius.tr}
                  onChange={(tr) =>
                    onUpdateNode({
                      borderRadius: { ...selectedNode.borderRadius, tr: Math.max(0, tr) },
                    })
                  }
                />
                <CompactNumberInput
                  label="BR"
                  testId="inspector-radius-br"
                  value={selectedNode.borderRadius.br}
                  onChange={(br) =>
                    onUpdateNode({
                      borderRadius: { ...selectedNode.borderRadius, br: Math.max(0, br) },
                    })
                  }
                />
                <CompactNumberInput
                  label="BL"
                  testId="inspector-radius-bl"
                  value={selectedNode.borderRadius.bl}
                  onChange={(bl) =>
                    onUpdateNode({
                      borderRadius: { ...selectedNode.borderRadius, bl: Math.max(0, bl) },
                    })
                  }
                />
              </div>
            )}
          </InspectorSection>

          {/* Relleno y Trazo con Selector Avanzado */}
          <InspectorSection title="Relleno y Trazo">
            <div className="flex items-center gap-1.5">
              <ColorPickerPopover
                color={selectedNode.fill}
                fillType={selectedNode.fillType}
                gradientEndColor={selectedNode.gradientEndColor}
                gradientAngle={selectedNode.gradientAngle}
                alpha={selectedNode.fillAlpha}
                extractedPalette={extractedPalette}
                onChange={(patch, record) => onUpdateNode(patch, record)}
              />
              <div className="w-14">
                <CompactNumberInput
                  label="%"
                  value={selectedNode.fillAlpha}
                  onChange={(fillAlpha) =>
                    onUpdateNode({ fillAlpha: Math.min(100, Math.max(0, fillAlpha)) })
                  }
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <ColorPickerPopover
                color={selectedNode.strokeColor}
                alpha={100}
                allowGradient={false}
                extractedPalette={extractedPalette}
                onChange={(patch) => {
                  if (patch.fill !== undefined) onUpdateNode({ strokeColor: patch.fill });
                }}
              />
              <div className="w-14">
                <CompactNumberInput
                  label="px"
                  value={selectedNode.strokeWidth}
                  onChange={(strokeWidth) =>
                    onUpdateNode({ strokeWidth: Math.max(0, strokeWidth) })
                  }
                />
              </div>
            </div>
            <select
              aria-label="Posición del trazo"
              value={selectedNode.strokePosition}
              onChange={(e) =>
                onUpdateNode({ strokePosition: e.target.value as CanvasNode['strokePosition'] })
              }
              className="w-full rounded bg-[var(--bg-input)] p-1 text-[11px]"
            >
              <option value="inside">Interior</option>
              <option value="center">Centrado</option>
              <option value="outside">Exterior</option>
            </select>
          </InspectorSection>

          {/* Efectos y Sombras */}
          <InspectorSection title="Efectos y Sombras" defaultOpen={false}>
            <div className="grid grid-cols-2 gap-1.5">
              <CompactNumberInput
                label="Opac."
                suffix="%"
                value={selectedNode.opacity}
                onChange={(opacity) =>
                  onUpdateNode({ opacity: Math.min(100, Math.max(0, opacity)) })
                }
              />
              <CompactNumberInput
                label="Blur"
                suffix="px"
                value={selectedNode.backdropBlur}
                onChange={(backdropBlur) =>
                  onUpdateNode({ backdropBlur: Math.max(0, backdropBlur) })
                }
              />
            </div>
            <div className="grid grid-cols-3 gap-1">
              <CompactNumberInput
                label="SX"
                value={selectedNode.shadow.x}
                onChange={(x) => onUpdateNode({ shadow: { ...selectedNode.shadow, x } })}
              />
              <CompactNumberInput
                label="SY"
                value={selectedNode.shadow.y}
                onChange={(y) => onUpdateNode({ shadow: { ...selectedNode.shadow, y } })}
              />
              <CompactNumberInput
                label="SB"
                value={selectedNode.shadow.blur}
                onChange={(blur) =>
                  onUpdateNode({ shadow: { ...selectedNode.shadow, blur: Math.max(0, blur) } })
                }
              />
            </div>
            <CompactNumberInput
              label="Extensión"
              value={selectedNode.shadow.spread}
              onChange={(spread) => onUpdateNode({ shadow: { ...selectedNode.shadow, spread } })}
            />
            <ColorPickerPopover
              testId="inspector-shadow-color"
              allowGradient={false}
              color={selectedNode.shadow.color}
              alpha={100}
              onChange={({ fill }) => {
                if (fill) onUpdateNode({ shadow: { ...selectedNode.shadow, color: fill } });
              }}
            />
          </InspectorSection>

          {/* Tipografía con vista previa de fuentes */}
          <InspectorSection title="Tipografía" defaultOpen={false}>
            <ColorPickerPopover
              testId="inspector-text-color"
              allowGradient={false}
              color={selectedNode.content?.textColor ?? '#EDEDED'}
              alpha={100}
              onChange={({ fill }) => {
                if (fill) onUpdateNode({ content: { ...selectedNode.content, textColor: fill } });
              }}
            />
            <select
              aria-label="Alineación del texto"
              value={selectedNode.typography.textAlign}
              className="w-full rounded bg-[var(--bg-input)] p-1 text-[11px]"
              onChange={(e) =>
                onUpdateNode({
                  typography: {
                    ...selectedNode.typography,
                    textAlign: e.target.value as 'left' | 'center' | 'right',
                  },
                })
              }
            >
              <option value="left">Izquierda</option>
              <option value="center">Centro</option>
              <option value="right">Derecha</option>
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={selectedNode.typography.fontFamily}
                style={{ fontFamily: selectedNode.typography.fontFamily }}
                onChange={(e) =>
                  onUpdateNode({
                    typography: { ...selectedNode.typography, fontFamily: e.target.value },
                  })
                }
                className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] focus:outline-none"
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                    {f.label}
                  </option>
                ))}
              </select>

              <select
                value={selectedNode.typography.fontWeight}
                onChange={(e) =>
                  onUpdateNode({
                    typography: {
                      ...selectedNode.typography,
                      fontWeight: e.target.value as CanvasNode['typography']['fontWeight'],
                    },
                  })
                }
                className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] focus:outline-none"
              >
                <option value="400">Regular 400</option>
                <option value="500">Medium 500</option>
                <option value="600">Semibold 600</option>
                <option value="700">Bold 700</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <CompactNumberInput
                label="Tam"
                value={selectedNode.typography.fontSize}
                onChange={(fontSize) =>
                  onUpdateNode({
                    typography: { ...selectedNode.typography, fontSize: Math.max(8, fontSize) },
                  })
                }
              />
              <CompactNumberInput
                label="Int"
                value={selectedNode.typography.lineHeight}
                onChange={(lineHeight) =>
                  onUpdateNode({
                    typography: { ...selectedNode.typography, lineHeight },
                  })
                }
              />
              <CompactNumberInput
                label="Esp"
                value={selectedNode.typography.letterSpacing}
                onChange={(letterSpacing) =>
                  onUpdateNode({
                    typography: { ...selectedNode.typography, letterSpacing },
                  })
                }
              />
            </div>
          </InspectorSection>

          {/* Tipo y Estados del Componente */}
          <InspectorSection title="Componente y Estado">
            <label className="flex items-center gap-2 text-[11px]">
              <input
                type="checkbox"
                checked={!!selectedNode.reusable}
                onChange={(e) => onUpdateNode({ reusable: e.target.checked })}
              />
              Mostrar en Activos
            </label>
            {selectedCount === 1 &&
              !selectedNode.children?.length &&
              !['vector', 'brush', 'image', 'annotation'].includes(selectedNode.type) && (
                <select
                  aria-label="Tipo de elemento"
                  className="w-full rounded bg-[var(--bg-input)] p-1 text-[11px]"
                  value={selectedNode.type}
                  onChange={(e) => {
                    const type = e.target.value as CanvasNode['type'];
                    const text =
                      selectedNode.content?.title ??
                      selectedNode.content?.value ??
                      selectedNode.name;
                    const content = { ...selectedNode.content, title: text, value: text };
                    const componentType =
                      type === 'button'
                        ? 'Button'
                        : type === 'text'
                          ? 'Text'
                          : ['input', 'checkbox', 'select', 'textarea'].includes(type)
                            ? 'Input'
                            : 'Frame';
                    if (type === 'select') content.options = [text, 'Opción 2'];
                    onUpdateNode({ type, componentType, content });
                  }}
                >
                  {Object.entries({
                    frame: 'Marco',
                    group: 'Grupo',
                    rectangle: 'Rectángulo',
                    ellipse: 'Elipse',
                    input: 'Campo',
                    textarea: 'Área de texto',
                    checkbox: 'Casilla',
                    select: 'Selector',
                    button: 'Botón',
                    text: 'Texto',
                    tags: 'Etiquetas',
                  }).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            <div className="space-y-1.5">
              <select
                value={selectedNode.componentType}
                onChange={(e) =>
                  onUpdateNode({ componentType: e.target.value as ComponentCategory })
                }
                className="w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1.5 text-[11px] text-[var(--text-primary)] focus:outline-none"
              >
                <option value="Group">Grupo</option>
                <option value="Modal">Modal</option>
                <option value="Frame">Frame</option>
                <option value="Container">Container</option>
                <option value="Input">Input</option>
                <option value="Button">Button</option>
                <option value="Badge">Badge</option>
                <option value="Text">Text</option>
                <option value="Vector">Vector</option>
                <option value="Image">Image</option>
              </select>

              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    { id: 'default', label: 'Base' },
                    { id: 'hover', label: 'Hover' },
                    { id: 'active', label: 'Activo' },
                    { id: 'focus', label: 'Foco' },
                    { id: 'disabled', label: 'Inact.' },
                  ] as { id: ComponentState; label: string }[]
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onUpdateNode({ componentState: st.id })}
                    className={`rounded-[4px] border py-1 text-[10px] font-medium transition-colors ${
                      selectedNode.componentState === st.id
                        ? 'border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-soft)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          </InspectorSection>
        </div>
      ) : (
        /* Pestaña Código con resaltado sintáctico */
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-2 border-b border-[var(--border-hairline)] p-3">
            <div className="flex items-center justify-between gap-2">
              <select
                value={codeFormat}
                onChange={(e) => setCodeFormat(e.target.value as CodeFormat)}
                className="flex-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] focus:outline-none"
              >
                <option value="react-tailwind">React + Tailwind CSS</option>
                <option value="html-css">HTML + CSS Vanilla</option>
                <option value="json">JSON Schema</option>
              </select>

              <button
                type="button"
                data-testid="btn-inspector-copy-code"
                onClick={handleCopyCode}
                className="flex items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-[var(--status-success)]" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>

            {codeFormat === 'react-tailwind' && (
              <label className="flex items-center justify-between text-[11px] text-[var(--text-muted)] cursor-pointer">
                <span>Modo clases compactas</span>
                <input
                  type="checkbox"
                  checked={compactClasses}
                  onChange={(e) => setCompactClasses(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
              </label>
            )}
          </div>

          <div
            data-testid="inspector-code-snippet-box"
            className="flex-1 overflow-auto bg-[var(--bg-code)] p-3 font-mono text-[11px]"
          >
            {renderHighlightedCode(generatedCode)}
          </div>
        </div>
      )}
    </aside>
  );
}
