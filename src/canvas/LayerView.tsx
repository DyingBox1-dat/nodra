import {
  createContext,
  createElement,
  memo,
  useContext,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { CanvasNode } from '../types/editor';
import { nodeText } from '../core/node';
import { describe, isLayer, placeStyle, type View } from '../core/view';
import { canvas, useCanvas } from '../state/canvas';
import { setText } from '../state/text';

/** En vista previa los campos se pueden usar, sin cambiar el proyecto. */
export const PreviewMode = createContext(false);

const camel = (name: string) =>
  name.startsWith('data-')
    ? name
    : name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

/** Pasa la descripción de una capa a elementos. `slot` ocupa el sitio del texto. */
function element(view: View | { layer: CanvasNode }, key?: number, slot?: ReactNode): ReactNode {
  if (isLayer(view)) return <LayerView key={view.layer.id} node={view.layer} nested />;
  const { tag, style, attrs = {}, text, children } = view;
  const props: Record<string, unknown> = { key, style: style as CSSProperties };
  for (const [name, value] of Object.entries(attrs)) props[camel(name)] = value;
  if (view.slot && slot) return createElement(tag, props, slot);
  return createElement(tag, props, text ?? children?.map((child, i) => element(child, i, slot)));
}

/**
 * Una capa del lienzo. Solo se vuelve a dibujar si cambia la propia capa, así
 * que mover una entre quinientas cuesta lo mismo que mover la única que hay.
 */
export const LayerView = memo(function LayerView({
  node,
  nested,
}: {
  node: CanvasNode;
  nested?: boolean;
}) {
  const live = useContext(PreviewMode);
  const editing = useCanvas((state) => state.editing === node.id);
  if (!node.visible) return null;
  return (
    <div
      data-layer={node.id}
      data-geometry={node.type}
      data-testid={'canvas-node-' + node.id}
      data-sublayer={nested ? node.id : undefined}
      style={placeStyle(node) as CSSProperties}
    >
      {editing ? (
        <TextEditor node={node} />
      ) : live && LIVE.has(node.type) ? (
        <LiveControl node={node} />
      ) : (
        element(picture(node))
      )}
    </div>
  );
});
/** Las capas que todavía conservan los píxeles de la captura llevan una marca. */
function picture(node: CanvasNode): View {
  const view = describe(node);
  return node.content?.inkUrl
    ? { ...view, attrs: { ...view.attrs, 'data-testid': 'capture-ink' } }
    : view;
}

/* ----------------------------------------------- Escribir en el lienzo --- */

/** La misma capa preparada para que su texto tenga un único sitio donde escribirlo. */
function editable(node: CanvasNode): CanvasNode {
  const content = { ...node.content, inkUrl: undefined };
  if (node.type === 'tags') return { ...node, type: 'text', content: { ...content, title: ' ' } };
  if (!node.content?.title && !['annotation', 'text'].includes(node.type)) content.title = ' ';
  return { ...node, content };
}

function TextEditor({ node }: { node: CanvasNode }) {
  // En un texto de la captura se empieza por lo que se ha leído en él.
  const initial = nodeText(node) || (node.content?.recognized ?? '');
  const close = () => canvas.set({ editing: null });
  function finish(text: string) {
    if (canvas.get().editing !== node.id) return;
    close();
    // Dejar vacío el texto de una captura no borra sus píxeles.
    if (text === initial || (!text && node.content?.inkUrl)) return;
    setText(node, text);
  }
  const field = (
    <textarea
      autoFocus
      spellCheck={false}
      aria-label={'Texto de ' + node.name}
      defaultValue={initial}
      rows={1}
      onFocus={(e) => e.currentTarget.select()}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => finish(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        // Escape descarta; Intro acepta y con Mayús baja de línea. En un área
        // de texto Intro escribe, así que se acepta con Ctrl+Intro.
        const accept = node.type === 'textarea' ? e.ctrlKey || e.metaKey : !e.shiftKey && !e.altKey;
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
        } else if (e.key === 'Enter' && accept && !e.nativeEvent.isComposing) {
          e.preventDefault();
          finish(e.currentTarget.value);
        }
      }}
      className="layer-editor"
    />
  );
  return element(describe(editable(node)), undefined, field);
}

/* --------------------------------------------------------- Vista previa --- */

const LIVE = new Set<CanvasNode['type']>(['input', 'textarea', 'select', 'checkbox', 'button']);

function LiveControl({ node }: { node: CanvasNode }) {
  const [value, setValue] = useState(node.content?.value ?? '');
  const [checked, setChecked] = useState(!!node.content?.completed);
  const disabled = node.componentState === 'disabled';
  const label = node.content?.label || node.name;
  if (node.type === 'button')
    return (
      <button type="button" className="layer-live" disabled={disabled}>
        {element(describe(node))}
      </button>
    );
  if (node.type === 'checkbox')
    return (
      <div
        role="checkbox"
        aria-checked={checked}
        aria-label={label}
        tabIndex={disabled ? -1 : 0}
        className="layer-live"
        onClick={() => !disabled && setChecked(!checked)}
        onKeyDown={(e) => {
          if (e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          if (!disabled) setChecked(!checked);
        }}
      >
        {element(describe({ ...node, content: { ...node.content, completed: checked } }))}
      </div>
    );
  const props = {
    value,
    disabled,
    'aria-label': label,
    placeholder: node.content?.placeholder,
    className: 'layer-editor',
    onChange: (e: { currentTarget: { value: string } }) => setValue(e.currentTarget.value),
  };
  const field =
    node.type === 'select' ? (
      <select {...props}>
        {[...new Set([node.content?.value ?? '', ...(node.content?.options ?? [])])].map((item) => (
          <option key={item}>{item}</option>
        ))}
      </select>
    ) : node.type === 'textarea' ? (
      <textarea {...props} style={{ height: '100%' }} />
    ) : (
      <input {...props} />
    );
  return element(
    describe({ ...node, content: { ...node.content, inkUrl: undefined } }),
    undefined,
    field
  );
}
