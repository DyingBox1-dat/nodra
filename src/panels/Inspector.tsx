import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowRight,
  Link2,
  Link2Off,
} from 'lucide-react';
import type { CanvasNode, ComponentState } from '../types/editor';
import {
  canHaveChildren,
  DEFAULT_TEXT,
  NODE_TYPES,
  nodeText,
  radius,
  usesValue,
  withText,
} from '../core/node';
import { DEFAULT_GRADIENT_END } from '../core/node';
import { FONT_FAMILIES, RESOLUTION_PRESETS } from '../tokens/designTokens';
import { reviewSelection } from '../app/incoming';
import { canEditText } from '../canvas/gestures';
import { shallow } from '../state/store';
import { convertToText, setText } from '../state/text';
import { ui, useUi } from '../state/ui';
import {
  alignSelection,
  liveSelection,
  setBoard,
  updateSelection,
  useDocument,
  useSelection,
  useWorkspace,
} from '../state/workspace';
import { Button, IconButton, Segments, Switch } from '../ui/controls';
import { ColorField, NumberField, SelectField, Slider } from '../ui/fields';
import { Section, SidePanel } from '../ui/SidePanel';
import { CodePanel } from './CodePanel';
import { BrushSettings, PaintSettings } from './PaintPanel';

export function Inspector() {
  const { tab, painting, brush } = useUi(
    (s) => ({
      tab: s.inspectorTab,
      painting: !s.preview && (s.tool === 'brush' || s.tool === 'extract'),
      brush: s.tool === 'brush',
    }),
    shallow
  );
  const { items, primary } = useSelection();
  return (
    <SidePanel
      side="right"
      label="Inspector"
      header={
        <div role="tablist" aria-label="Inspector" className="tabs">
          {(
            [
              { id: 'diseno', label: 'Diseño' },
              { id: 'codigo', label: 'Código' },
            ] as const
          ).map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={'inspector-tab-' + id}
              onClick={() => ui.set({ inspectorTab: id })}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      {tab === 'codigo' ? (
        <Code items={items} />
      ) : (
        <div className="panel-scroll">
          {painting ? (
            <>
              <Section title="Color">
                <PaintSettings />
              </Section>
              {brush && (
                <Section title="Pincel">
                  <BrushSettings />
                </Section>
              )}
            </>
          ) : primary ? (
            <Design node={primary} count={items.length} />
          ) : (
            <Board />
          )}
        </div>
      )}
    </SidePanel>
  );
}

function Code({ items }: { items: ReturnType<typeof useSelection>['items'] }) {
  const doc = useDocument();
  if (!doc) return null;
  // Sin selección se enseña el código de todo el lienzo.
  return <CodePanel nodes={items.length ? items.map((item) => item.node) : doc.nodes} />;
}

/* -------------------------------------------------------------- Lienzo --- */

function Board() {
  const doc = useDocument();
  if (!doc) return null;
  const { artboardWidth: width, artboardHeight: height, background } = doc;
  const preset = RESOLUTION_PRESETS.find((p) => p.width === width && p.height === height);
  return (
    <>
      <div className="panel-heading">
        <b>Lienzo</b>
        <span className="tag">Sin selección</span>
      </div>
      <Section title="Tamaño y fondo">
        <SelectField
          label="Tamaño del lienzo"
          value={preset?.id ?? 'custom'}
          options={[
            ...RESOLUTION_PRESETS.map((p) => ({
              id: p.id,
              label: `${p.label} · ${p.width} × ${p.height}`,
            })),
            ...(preset ? [] : [{ id: 'custom', label: 'A medida' }]),
          ]}
          onChange={(id) => {
            const next = RESOLUTION_PRESETS.find((p) => p.id === id);
            if (next) setBoard({ artboardWidth: next.width, artboardHeight: next.height });
          }}
        />
        <div className="grid grid-cols-2 gap-1.5">
          <NumberField
            label="Ancho"
            value={width}
            min={16}
            max={16384}
            onChange={(value) => setBoard({ artboardWidth: Math.round(value) })}
          />
          <NumberField
            label="Alto"
            value={height}
            min={16}
            max={16384}
            onChange={(value) => setBoard({ artboardHeight: Math.round(value) })}
          />
        </div>
        <ColorField
          label="Fondo del lienzo"
          testId="inspector-board-color"
          value={{ fill: background }}
          onChange={({ fill }) => fill && setBoard({ background: fill })}
        />
        {background === 'transparent' && (
          <p className="hint">El fondo sale transparente también al exportar.</p>
        )}
      </Section>
      <p className="empty">Haz clic en una capa para ver y cambiar sus propiedades.</p>
    </>
  );
}

/* ------------------------------------------------------- Capa elegida --- */

const ALIGN = [
  { icon: AlignStartVertical, label: 'Alinear a la izquierda', action: 'left' },
  { icon: AlignCenterVertical, label: 'Centrar en horizontal', action: 'center-h' },
  { icon: AlignEndVertical, label: 'Alinear a la derecha', action: 'right' },
  { icon: AlignStartHorizontal, label: 'Alinear arriba', action: 'top' },
  { icon: AlignCenterHorizontal, label: 'Centrar en vertical', action: 'center-v' },
  { icon: AlignEndHorizontal, label: 'Alinear abajo', action: 'bottom' },
] as const;
const STATES: { id: ComponentState; label: string }[] = [
  { id: 'default', label: 'Normal' },
  { id: 'hover', label: 'Encima' },
  { id: 'active', label: 'Pulsado' },
  { id: 'focus', label: 'Enfocado' },
  { id: 'disabled', label: 'Inactivo' },
];
/** Tipos entre los que se puede cambiar sin perder nada. */
const SWAPPABLE = [
  'frame',
  'group',
  'rectangle',
  'ellipse',
  'text',
  'button',
  'input',
  'textarea',
  'select',
  'checkbox',
  'tags',
] as const;
const WITH_LABEL = ['input', 'textarea', 'select', 'checkbox'];

function Design({ node, count }: { node: CanvasNode; count: number }) {
  const { type, content, borderRadius, shadow, typography } = node;
  const doc = useDocument();
  const palette = [...new Set(doc?.captures.flatMap((c) => c.palette) ?? [])].slice(0, 8);
  const drawing = type === 'vector' || type === 'brush';
  const single = count === 1;
  const hasText = canEditText(node) && (type !== 'rectangle' || !!content?.title);
  const setType = (change: Partial<CanvasNode['typography']>) =>
    updateSelection({ typography: { ...typography, ...change } });
  const setContent = (change: Partial<NonNullable<CanvasNode['content']>>) =>
    updateSelection({ content: { ...content, ...change } });
  const setShadow = (change: Partial<CanvasNode['shadow']>) =>
    updateSelection({ shadow: { ...shadow, ...change } });
  return (
    <>
      <div className="panel-heading">
        <b title={node.name}>{single ? node.name : `${count} elementos seleccionados`}</b>
        {single && <span className="tag">{NODE_TYPES[type].label}</span>}
      </div>

      {single && type === 'image' && <ImageSection node={node} />}
      {single && hasText && (
        <Section title="Contenido">
          <TextField node={node} />
          {content?.inkUrl && (
            <p className="hint">
              Se ven los píxeles de la captura. Al escribir se sustituyen por texto editable.
            </p>
          )}
          {WITH_LABEL.includes(type) && (
            <TextInput
              label="Etiqueta"
              value={content?.label ?? ''}
              onChange={(label) => setContent({ label: label || undefined })}
            />
          )}
          {type === 'select' && (
            <TextInput
              label="Opciones"
              hint="Separadas por comas"
              value={(content?.options ?? []).join(', ')}
              onChange={(text) =>
                setContent({
                  options: text
                    .split(',')
                    .map((option) => option.trim())
                    .filter(Boolean),
                })
              }
            />
          )}
          {type === 'checkbox' && (
            <Switch
              label="Marcada"
              checked={!!content?.completed}
              onChange={(completed) => setContent({ completed })}
            />
          )}
          {(usesValue(type) || type === 'button') &&
            (node.fillAlpha > 0 || node.strokeWidth > 0) && (
              <Button
                className="w-full"
                title="Quita el fondo, el borde y la sombra, y deja solo el contenido"
                onClick={() =>
                  updateSelection({
                    fill: 'transparent',
                    fillAlpha: 0,
                    strokeWidth: 0,
                    componentState: 'default',
                    shadow: { ...shadow, color: 'transparent' },
                  })
                }
              >
                Sin caja
              </Button>
            )}
        </Section>
      )}

      <Geometry count={count} />

      <Section title="Alineación">
        <div className="grid grid-cols-6 gap-1">
          {ALIGN.map(({ icon, label, action }) => (
            <IconButton
              key={action}
              icon={icon}
              label={label}
              className="boxed"
              onClick={() => alignSelection(action)}
            />
          ))}
        </div>
        {count >= 3 && (
          <div className="grid grid-cols-2 gap-1.5">
            <Button onClick={() => alignSelection('distribute-h')}>
              <AlignHorizontalDistributeCenter className="size-3.5" />
              Distribuir H
            </Button>
            <Button onClick={() => alignSelection('distribute-v')}>
              <AlignVerticalDistributeCenter className="size-3.5" />
              Distribuir V
            </Button>
          </div>
        )}
      </Section>

      <Section title="Relleno y trazo">
        {type !== 'brush' && type !== 'image' && (
          <ColorField
            label="Relleno"
            testId="inspector-input-fill-color"
            gradient
            palette={palette}
            value={{ ...node, gradientEndColor: node.gradientEndColor ?? DEFAULT_GRADIENT_END }}
            onChange={updateSelection}
          />
        )}
        <div className="grid grid-cols-[1fr_84px] items-start gap-1.5">
          <ColorField
            label="Color del trazo"
            testId="inspector-input-stroke-color"
            palette={palette}
            value={{ fill: node.strokeColor }}
            onChange={({ fill }) => fill && updateSelection({ strokeColor: fill })}
          />
          <NumberField
            label="Trazo"
            title="Grosor del trazo"
            min={0}
            max={512}
            value={node.strokeWidth}
            onChange={(strokeWidth) => updateSelection({ strokeWidth })}
          />
        </div>
        {!drawing && node.strokeWidth > 0 && (
          <Segments
            label="Posición del trazo"
            value={node.strokePosition}
            options={[
              { id: 'inside', label: 'Dentro' },
              { id: 'center', label: 'Centrado' },
              { id: 'outside', label: 'Fuera' },
            ]}
            onChange={(strokePosition) => updateSelection({ strokePosition })}
          />
        )}
        {type === 'brush' && (
          <Switch
            label="Conservar en el diseño"
            checked={!!node.inDesign}
            onChange={(inDesign) => updateSelection({ inDesign })}
          />
        )}
      </Section>

      {!drawing && type !== 'ellipse' && (
        <Section title="Esquinas">
          <div className="flex items-center gap-1.5">
            <div className="flex-1">
              <NumberField
                label="Radio"
                suffix="px"
                min={0}
                value={borderRadius.tl}
                testId="inspector-radius"
                onChange={(tl) =>
                  updateSelection({
                    borderRadius: node.radiusLinked ? radius(tl) : { ...borderRadius, tl },
                  })
                }
              />
            </div>
            <IconButton
              icon={node.radiusLinked ? Link2 : Link2Off}
              label={
                node.radiusLinked ? 'Cambiar cada esquina por separado' : 'Igualar las esquinas'
              }
              className="boxed"
              onClick={() => updateSelection({ radiusLinked: !node.radiusLinked })}
            />
          </div>
          {!node.radiusLinked && (
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['tl', '↖', 'Arriba a la izquierda'],
                  ['tr', '↗', 'Arriba a la derecha'],
                  ['bl', '↙', 'Abajo a la izquierda'],
                  ['br', '↘', 'Abajo a la derecha'],
                ] as const
              ).map(([key, icon, title]) => (
                <NumberField
                  key={key}
                  label={icon}
                  title={title}
                  min={0}
                  testId={'inspector-radius-' + key}
                  value={borderRadius[key]}
                  onChange={(value) =>
                    updateSelection({ borderRadius: { ...borderRadius, [key]: value } })
                  }
                />
              ))}
            </div>
          )}
        </Section>
      )}

      {hasText && !(content?.inkUrl && !nodeText(node)) && (
        <Section title="Texto">
          <SelectField
            label="Fuente"
            value={typography.fontFamily}
            options={FONT_FAMILIES.map((f) => ({ id: f.value, label: f.label, font: f.value }))}
            onChange={(fontFamily) => setType({ fontFamily })}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <SelectField
              label="Grosor de la letra"
              value={typography.fontWeight}
              options={[
                { id: '400', label: 'Normal' },
                { id: '500', label: 'Media' },
                { id: '600', label: 'Seminegrita' },
                { id: '700', label: 'Negrita' },
              ]}
              onChange={(fontWeight) => setType({ fontWeight })}
            />
            <NumberField
              label="Tamaño"
              min={4}
              max={1000}
              value={typography.fontSize}
              onChange={(fontSize) => setType({ fontSize })}
            />
            <NumberField
              label="Interlínea"
              min={0.5}
              max={5}
              step={0.1}
              value={typography.lineHeight}
              onChange={(lineHeight) => setType({ lineHeight })}
            />
            <NumberField
              label="Espacio"
              title="Espacio entre letras"
              min={-20}
              max={100}
              step={0.1}
              value={typography.letterSpacing}
              onChange={(letterSpacing) => setType({ letterSpacing })}
            />
          </div>
          <Segments
            label="Alineación del texto"
            value={typography.textAlign}
            options={[
              {
                id: 'left',
                label: <AlignLeft className="size-3.5" />,
                title: 'Texto a la izquierda',
              },
              {
                id: 'center',
                label: <AlignCenter className="size-3.5" />,
                title: 'Texto centrado',
              },
              {
                id: 'right',
                label: <AlignRight className="size-3.5" />,
                title: 'Texto a la derecha',
              },
            ]}
            onChange={(textAlign) => setType({ textAlign })}
          />
          <ColorField
            label="Color del texto"
            testId="inspector-text-color"
            palette={palette}
            value={{ fill: content?.textColor ?? DEFAULT_TEXT }}
            onChange={({ fill }) => fill && setContent({ textColor: fill })}
          />
        </Section>
      )}

      {!drawing && type !== 'image' && (
        <Section title="Distribución interior" open={canHaveChildren(type)}>
          {canHaveChildren(type) && !!node.children?.length && (
            <Segments
              label="Dirección"
              value={node.layoutDirection}
              options={[
                {
                  id: 'column',
                  label: (
                    <>
                      <ArrowDown className="size-3" /> En columna
                    </>
                  ),
                },
                {
                  id: 'row',
                  label: (
                    <>
                      <ArrowRight className="size-3" /> En fila
                    </>
                  ),
                },
              ]}
              onChange={(layoutDirection) => updateSelection({ layoutDirection })}
            />
          )}
          {(canHaveChildren(type) || type === 'tags') && (
            <NumberField
              label="Separación"
              suffix="px"
              min={0}
              value={node.gap}
              onChange={(gap) => updateSelection({ gap })}
            />
          )}
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['top', 'Arriba'],
                ['right', 'Derecha'],
                ['bottom', 'Abajo'],
                ['left', 'Izquierda'],
              ] as const
            ).map(([side, label]) => (
              <NumberField
                key={side}
                label={label}
                title={`Margen interior: ${label.toLowerCase()}`}
                min={0}
                value={node.padding[side]}
                onChange={(value) =>
                  updateSelection({ padding: { ...node.padding, [side]: value } })
                }
              />
            ))}
          </div>
        </Section>
      )}

      <Section title="Efectos">
        <Slider
          label="Opacidad"
          suffix=" %"
          max={100}
          value={node.opacity}
          onChange={(opacity) => updateSelection({ opacity })}
        />
        {!drawing && (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              <NumberField
                label="Sombra X"
                value={shadow.x}
                onChange={(x) => setShadow({ x, color: visibleShadow(node) })}
              />
              <NumberField
                label="Sombra Y"
                value={shadow.y}
                onChange={(y) => setShadow({ y, color: visibleShadow(node) })}
              />
              <NumberField
                label="Difusa"
                title="Desenfoque de la sombra"
                min={0}
                value={shadow.blur}
                onChange={(blur) => setShadow({ blur, color: visibleShadow(node) })}
              />
              <NumberField
                label="Extensión"
                value={shadow.spread}
                onChange={(spread) => setShadow({ spread, color: visibleShadow(node) })}
              />
            </div>
            <ColorField
              label="Color de la sombra"
              testId="inspector-shadow-color"
              value={{ fill: shadow.color }}
              onChange={({ fill }) => fill && setShadow({ color: fill })}
            />
            <NumberField
              label="Desenfocar lo de detrás"
              suffix="px"
              min={0}
              max={200}
              value={node.backdropBlur}
              onChange={(backdropBlur) => updateSelection({ backdropBlur })}
            />
          </>
        )}
      </Section>

      <Section title="Componente" open={false}>
        {single && !node.children?.length && SWAPPABLE.includes(type as 'frame') && (
          <SelectField
            label="Tipo de elemento"
            value={type}
            options={SWAPPABLE.map((id) => ({ id, label: NODE_TYPES[id].label }))}
            onChange={(next) => updateSelection(changeType(node, next as CanvasNode['type']))}
          />
        )}
        {!drawing && type !== 'image' && type !== 'annotation' && (
          <SelectField
            label="Estado que se muestra"
            value={node.componentState}
            options={STATES}
            onChange={(componentState) => updateSelection({ componentState })}
          />
        )}
        <Switch
          label="Mostrar en Activos"
          checked={!!node.reusable}
          onChange={(reusable) => updateSelection({ reusable })}
        />
      </Section>
    </>
  );
}

/** Al dar tamaño a una sombra que no tenía color, se pone uno para que se vea. */
const visibleShadow = ({ shadow }: CanvasNode) =>
  shadow.color === 'transparent' ? 'rgba(0,0,0,0.3)' : shadow.color;

function changeType(node: CanvasNode, type: CanvasNode['type']): Partial<CanvasNode> {
  const text = nodeText(node) || node.name;
  const content = withText({ ...node, type }, text);
  if (type === 'select' && (content.options?.length ?? 0) < 2) content.options = [text, 'Opción 2'];
  // Los píxeles de una captura se conservan aunque cambie el tipo.
  if (node.content?.inkUrl) return { type, componentType: NODE_TYPES[type].component };
  return { type, componentType: NODE_TYPES[type].component, content };
}

/** Posición y tamaño. Es lo único que se actualiza mientras se arrastra. */
function Geometry({ count }: { count: number }) {
  const { primary, box } = useWorkspace(liveSelection);
  if (!primary || !box) return null;
  const { x, y, width, height, rotation } = count > 1 ? box : primary;
  return (
    <Section title="Posición y tamaño">
      <div className="grid grid-cols-2 gap-1.5">
        <NumberField
          label="X"
          testId="inspector-input-x"
          value={x}
          onChange={(value) => updateSelection({ x: value })}
        />
        <NumberField
          label="Y"
          testId="inspector-input-y"
          value={y}
          onChange={(value) => updateSelection({ y: value })}
        />
        <NumberField
          label="Ancho"
          testId="inspector-input-width"
          min={1}
          max={32768}
          value={width}
          onChange={(value) => updateSelection({ width: value })}
        />
        <NumberField
          label="Alto"
          testId="inspector-input-height"
          min={1}
          max={32768}
          value={height}
          onChange={(value) => updateSelection({ height: value })}
        />
      </div>
      <div className="flex items-center gap-1.5">
        <div className="flex-1">
          <NumberField
            label={count > 1 ? 'Rotar todo' : 'Rotación'}
            suffix="°"
            testId="inspector-input-rotation"
            value={rotation}
            onChange={(value) => updateSelection({ rotation: value })}
          />
        </div>
        <IconButton
          icon={primary.aspectLocked ? Link2 : Link2Off}
          label="Mantener la proporción"
          active={primary.aspectLocked}
          className="boxed"
          onClick={() => updateSelection({ aspectLocked: !primary.aspectLocked })}
        />
      </div>
    </Section>
  );
}

function ImageSection({ node }: { node: CanvasNode }) {
  const crop = node.crop ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const { naturalWidth, naturalHeight, referenceLocked } = node;
  return (
    <Section title="Imagen">
      <Button kind="primary" className="w-full" onClick={reviewSelection}>
        Detectar regiones
      </Button>
      <div className="grid grid-cols-2 gap-1.5">
        {(
          [
            ['top', 'Arriba'],
            ['right', 'Derecha'],
            ['bottom', 'Abajo'],
            ['left', 'Izquierda'],
          ] as const
        ).map(([side, label]) => (
          <NumberField
            key={side}
            label={label}
            title={`Recorte: ${label.toLowerCase()}`}
            suffix="%"
            min={0}
            max={90}
            value={crop[side]}
            onChange={(value) => updateSelection({ crop: { ...crop, [side]: value } })}
          />
        ))}
      </div>
      {!!naturalWidth && !!naturalHeight && (
        <Button
          className="w-full"
          onClick={() =>
            updateSelection({ height: Math.round((node.width * naturalHeight) / naturalWidth) })
          }
        >
          Recuperar la proporción original
        </Button>
      )}
      <Switch
        label="Usar como referencia"
        checked={!!referenceLocked}
        onChange={(on) =>
          updateSelection({ locked: on, referenceLocked: on, opacity: on ? 65 : 100 })
        }
      />
    </Section>
  );
}

function TextField({ node }: { node: CanvasNode }) {
  const text = nodeText(node);
  const { inkUrl, recognized } = node.content ?? {};
  return (
    <>
      <textarea
        // Empieza de nuevo al cambiar de capa o de texto.
        key={node.id + text}
        rows={2}
        spellCheck={false}
        aria-label="Contenido"
        data-testid="inspector-content"
        className="textarea"
        defaultValue={text}
        placeholder={node.content?.recognized}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.currentTarget.value = text;
            e.currentTarget.blur();
          } else if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          const { value } = e.currentTarget;
          if (value !== text) setText(node, value);
        }}
      />
      {inkUrl && recognized && !text && (
        <Button
          className="w-full"
          title="Cambia las letras de la captura por texto de verdad, con un tamaño y un color parecidos"
          data-testid="use-recognized"
          onClick={convertToText}
        >
          Convertir en texto editable
        </Button>
      )}
    </>
  );
}

function TextInput({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field" title={hint}>
      <span className="field-label">{label}</span>
      <input
        key={value}
        defaultValue={value}
        placeholder={hint}
        spellCheck={false}
        className="flex-1 text-left"
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.value = value;
          if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          if (e.currentTarget.value !== value) onChange(e.currentTarget.value);
        }}
      />
    </label>
  );
}
