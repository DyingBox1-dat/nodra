import { useEffect, useState, type KeyboardEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { declarationsOf, declared, linesOf, written, type Edit } from '../core/css';
import {
  backgroundOf,
  borderOf,
  overlaps,
  setBorder,
  setSide,
  shownValue,
  SIDES,
  sidesOf,
  variablesIn,
} from '../core/cssValue';
import { bodyOf, idOf, isLoose, ruleOf, rulesOf, sameRule, type RuleRef } from '../core/source';
import { countOf, highlight } from '../services/page';
import {
  change,
  editable,
  looseRef,
  choose,
  setNote,
  setPseudo,
  setTarget,
  useWeb,
  type Chosen,
  type Target,
} from '../state/web';
import { shallow } from '../state/store';
import { IconButton, Segments } from '../ui/controls';
import { Section, SidePanel } from '../ui/SidePanel';
import { CssColor, CssField, CssSelect, valid } from './cssFields';

export function WebInspector() {
  const { element, reading } = useWeb((s) => ({ element: s.element, reading: s.reading }), shallow);
  return (
    <SidePanel
      side="right"
      label="Inspector de la web"
      header={<b className="panel-name">Elemento</b>}
    >
      <div className="panel-scroll" aria-busy={reading}>
        {element ? (
          <Selected element={element} />
        ) : (
          <p className="empty">
            Pulsa «Elegir elemento» y haz clic en cualquier parte de tu web para ver y cambiar sus
            estilos.
          </p>
        )}
      </div>
    </SidePanel>
  );
}

const STATES = [
  { id: '', label: 'Normal' },
  { id: 'hover', label: 'Encima' },
  { id: 'focus', label: 'Enfocado' },
  { id: 'active', label: 'Pulsado' },
] as const;

function Selected({ element }: { element: Chosen }) {
  const { files, edits, target, pseudo, notes } = useWeb(
    ({ files, edits, target, pseudo, notes }) => ({ files, edits, target, pseudo, notes }),
    shallow
  );
  const targets = editable(element, files, edits);
  const loose = looseRef(element);
  const ref = target ?? loose;
  const looseRule = ruleOf(files, loose);
  const body = isLoose(ref.path) && !looseRule ? element.inline : bodyOf(files, edits, ref);
  const note = notes[idOf(loose)] ?? '';
  const own = declarationsOf(body);
  const names = [...new Set(own.map((d) => d.name))];
  // Reglas con más fuerza que la elegida: lo que digan ellas es lo que se ve.
  const index = targets.findIndex((item) => sameRule(item?.ref ?? null, ref));
  const stronger = element.rules.slice(0, Math.max(0, index)).map((rule, i) => ({
    name: targets[i]?.name ?? rule.selector,
    declarations: targets[i]
      ? declarationsOf(bodyOf(files, edits, targets[i].ref))
      : rule.declarations,
  }));
  const winner = (name: string) => {
    const mine = declared(own, name);
    if (!mine) return undefined;
    const rule = stronger.find(({ declarations }) =>
      declarations.some((d) => overlaps(d.name, name) && (d.important || !mine.important))
    );
    return rule && `Ahora mismo manda otra regla: ${rule.name}`;
  };
  return (
    <>
      <div className="panel-heading">
        <b title={element.selector}>{element.name}</b>
        <span className="tag">
          {element.width} × {element.height}
        </span>
      </div>
      {element.text && <p className="element-text">«{element.text}»</p>}
      {element.parents.length > 0 && (
        <nav aria-label="Elementos que lo contienen" className="crumbs">
          {element.parents.slice(-4).map(({ nodeId, name }) => (
            <button
              key={nodeId}
              type="button"
              title={`Elegir ${name}`}
              onPointerEnter={() => void highlight({ nodeId })}
              onPointerLeave={() => void highlight(null)}
              onClick={() => {
                void highlight(null);
                void choose(nodeId);
              }}
            >
              {name}
            </button>
          ))}
        </nav>
      )}
      <Section title="Dónde se cambia">
        <Targets {...{ element, targets, current: ref, loose }} />
        <Segments
          label="Estado del elemento"
          value={pseudo ?? ''}
          options={STATES}
          onChange={(id) => void setPseudo(id || null)}
        />
      </Section>
      <Controls {...{ element, body, winner }} apply={(...changes) => change(ref, changes)} />
      <Variables names={[...new Set(own.flatMap((d) => variablesIn(d.value)))]} />
      <Section title={`Todas las propiedades (${names.length})`} open={false}>
        {names.map((name) => {
          const now = declared(own, name)!;
          // «height: 100vh; height: 100dvh»: manda la última y la otra es para navegadores antiguos.
          const others = own.filter((d) => d.name === name && d !== now).map(written);
          return (
            <div key={name}>
              <div className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <CssField
                    label={name}
                    property={name}
                    value={written(now)}
                    note={winner(name)}
                    onChange={(value) => change(ref, [{ name, value }])}
                  />
                </div>
                <IconButton
                  icon={X}
                  label={`Quitar ${name}`}
                  onClick={() => change(ref, [{ name, value: null }])}
                />
              </div>
              {others.length > 0 && (
                <p className="hint">También dice {others.join(' y ')}, que no manda.</p>
              )}
            </div>
          );
        })}
        <NewProperty onAdd={(edit) => change(ref, [edit])} />
      </Section>
      <Section title="Nota para el encargo" open={!!note}>
        <textarea
          key={idOf(loose)}
          className="textarea"
          rows={3}
          aria-label="Nota sobre este elemento"
          placeholder="Lo que no se arregla con estilos: «al pulsarlo, abre el carrito»…"
          defaultValue={note}
          onChange={(e) => setNote(element, e.target.value)}
        />
      </Section>
    </>
  );
}

/** Las flechas pasan de una opción a otra, como en cualquier grupo de opciones. */
function nextTarget(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const all = [...event.currentTarget.querySelectorAll('button')];
  const next = all.at((all.indexOf(event.target as HTMLButtonElement) + step) % all.length);
  next?.focus();
  next?.click();
}

/** Las reglas que afectan al elemento. La elegida es la que cambian los controles. */
function Targets({
  element,
  targets,
  current,
  loose,
}: {
  element: Chosen;
  targets: (Target | null)[];
  current: RuleRef;
  loose: RuleRef;
}) {
  const files = useWeb((s) => s.files);
  const [count, setCount] = useState<{ id: string; total: number } | null>(null);
  const chosen = targets.find((item) => sameRule(item?.ref ?? null, current));
  const selector = chosen ? plainSelector(chosen) : '';
  useEffect(() => {
    if (!selector) return;
    let live = true;
    void countOf(selector).then((total) => live && setCount({ id: selector, total }));
    return () => {
      live = false;
    };
  }, [selector, element.nodeId]);
  const total = count?.id === selector ? count.total : -1;
  const lost = targets.filter((item) => !item).length;
  const compiled = element.rules.filter((rule) => rule.compiled);
  return (
    <div role="radiogroup" aria-label="Dónde se cambia" className="targets" onKeyDown={nextTarget}>
      <button
        type="button"
        role="radio"
        aria-checked={sameRule(current, loose)}
        tabIndex={sameRule(current, loose) ? 0 : -1}
        data-testid="target-element"
        onClick={() => setTarget(loose)}
      >
        <b>Solo este elemento</b>
        <small>Se prueba aquí y se añade al encargo</small>
      </button>
      {targets.map((item, i) => {
        const twin = targets.findIndex((other) => sameRule(other?.ref ?? null, item?.ref ?? null));
        if (!item || twin < i) return null;
        const { ref } = item;
        const active = sameRule(ref, current);
        const { line } = linesOf(files[ref.path].base).place(ruleOf(files, ref)?.start ?? 0);
        return (
          <button
            key={[ref.path, ref.key, ref.nth].join()}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            title={[...item.context, item.name].join(' › ')}
            onPointerEnter={() =>
              void highlight({ nodeId: element.nodeId, selector: plainSelector(item) })
            }
            onPointerLeave={() => void highlight(null)}
            onClick={() => setTarget(ref)}
          >
            <b>{item.name}</b>
            <small>
              {ref.path}:{line + 1}
              {item.context.length > 0 && ` · ${item.context.join(' › ')}`}
            </small>
            {active && total > 1 && <small>Cambia {total} elementos de esta página</small>}
          </button>
        );
      })}
      {lost > 0 && (
        <p className="hint">
          {lost === 1 ? 'Hay otra regla que no está' : `Hay otras ${lost} reglas que no están`} en
          los archivos de estilos de la carpeta, o no se sabe en cuál (por ejemplo, con Tailwind).
          Para eso usa «Solo este elemento».
        </p>
      )}
      {compiled.length > 0 && (
        <p className="hint">
          Salen de Sass o Less, que NODRA no escribe:{' '}
          {compiled
            .map((rule) => `${rule.selector} en ${rule.compiled!.source}:${rule.compiled!.line}`)
            .join(', ')}
          . El encargo lo dirá.
        </p>
      )}
    </div>
  );
}
/** Selector que se puede buscar en la página: sin estados y con su regla madre. */
function plainSelector({ selector, context }: Target) {
  const parent = context.filter((part) => !part.startsWith('@'));
  const full = parent.reduceRight(
    (inner, outer) =>
      inner.includes('&') ? inner.replaceAll('&', `:is(${outer})`) : `${outer} ${inner}`,
    selector
  );
  return full.replace(
    /::?(before|after|hover|focus-visible|focus-within|focus|active|visited|placeholder|marker)\b/g,
    ''
  );
}

const WEIGHTS = [
  ['300', 'Fina'],
  ['400', 'Normal'],
  ['500', 'Media'],
  ['600', 'Seminegrita'],
  ['700', 'Negrita'],
  ['800', 'Muy gruesa'],
] as const;
const ALIGNS = [
  ['left', 'Izquierda'],
  ['center', 'Centro'],
  ['right', 'Derecha'],
  ['justify', 'Justificado'],
] as const;
const LINES = [
  ['none', 'Sin borde'],
  ['solid', 'Continuo'],
  ['dashed', 'Discontinuo'],
  ['dotted', 'Punteado'],
] as const;
const PLACES = [
  ['flex-start', 'Al principio'],
  ['center', 'Centro'],
  ['flex-end', 'Al final'],
  ['stretch', 'Estirado'],
  ['space-between', 'Repartido'],
] as const;
const SIDE_NAMES = ['Arriba', 'Derecha', 'Abajo', 'Izquierda'];

function Controls({
  element: { computed },
  body,
  winner,
  apply,
}: {
  element: Chosen;
  body: string;
  winner: (name: string) => string | undefined;
  apply: (...changes: Edit[]) => void;
}) {
  const own = declarationsOf(body);
  const value = (name: string) => declared(own, name)?.value ?? '';
  const shown = (name: string) => shownValue(name, computed);
  const keep = (name: string, next: string | null) =>
    next && declared(own, name)?.important && !/!\s*important$/i.test(next)
      ? next + ' !important'
      : next;
  const bind = (property: string) => ({
    property,
    value: value(property),
    inherited: shown(property),
    note: winner(property),
    onChange: (next: string | null) => apply({ name: property, value: keep(property, next) }),
  });
  const background = backgroundOf(own);
  const border = borderOf(own);
  const flex = /flex|grid/.test(computed.display ?? '');
  const sides = (name: 'padding' | 'margin', title: string) => {
    const values = sidesOf(own, name);
    return (
      <fieldset className="sides">
        <legend>{title}</legend>
        {SIDES.map((side, i) => (
          <CssField
            key={side}
            label={SIDE_NAMES[i]}
            property={`${name}-${side}`}
            value={values[i]}
            inherited={shown(`${name}-${side}`)}
            note={winner(`${name}-${side}`) ?? (values[i] ? winner(name) : undefined)}
            onChange={(next) => {
              if (next) apply(setSide(own, name, i, next));
              else if (declared(own, `${name}-${side}`))
                apply({ name: `${name}-${side}`, value: null });
              else apply(setSide(own, name, i, '0'));
            }}
          />
        ))}
      </fieldset>
    );
  };
  const borderPart = (part: 'width' | 'style' | 'color') => (next: string | null) =>
    apply(next ? setBorder(own, part, next) : { name: 'border-' + part, value: null });
  return (
    <>
      <Section title="Texto">
        <CssColor {...bind('color')} label="Color" shown={shown('color')} />
        <div className="pair">
          <CssField {...bind('font-size')} label="Tamaño" />
          <CssField {...bind('line-height')} label="Línea" />
          <CssSelect {...bind('font-weight')} label="Grosor" options={WEIGHTS} />
          <CssSelect {...bind('text-align')} label="Alinear" options={ALIGNS} />
          <CssField {...bind('letter-spacing')} label="Letras" />
        </div>
      </Section>
      <Section title="Fondo y borde">
        {background.complex ? (
          <CssField {...bind(background.name)} label="Fondo" />
        ) : (
          <CssColor {...bind(background.name)} label="Fondo" shown={shown('background-color')} />
        )}
        <CssColor
          label="Borde"
          property="border-color"
          value={border.color ?? ''}
          shown={shown('border-color')}
          note={winner('border')}
          onChange={borderPart('color')}
        />
        <div className="pair">
          <CssField
            label="Grosor"
            property="border-width"
            value={border.width ?? ''}
            inherited={shown('border-width')}
            onChange={borderPart('width')}
          />
          <CssSelect
            label="Trazo"
            property="border-style"
            value={border.style ?? ''}
            inherited={shown('border-style')}
            options={LINES}
            onChange={borderPart('style')}
          />
          <CssField {...bind('border-radius')} label="Esquinas" />
          <CssField {...bind('opacity')} label="Opacidad" />
        </div>
        <CssField {...bind('box-shadow')} label="Sombra" />
      </Section>
      <Section title="Espacio">
        {sides('padding', 'Por dentro')}
        {sides('margin', 'Por fuera')}
        {flex && (
          <div className="pair">
            <CssField {...bind('gap')} label="Separación" />
            <CssSelect {...bind('justify-content')} label="A lo largo" options={PLACES} />
            <CssSelect {...bind('align-items')} label="A lo ancho" options={PLACES} />
          </div>
        )}
      </Section>
      <Section title="Tamaño" open={false}>
        <div className="pair">
          <CssField {...bind('width')} label="Ancho" />
          <CssField {...bind('height')} label="Alto" />
          <CssField {...bind('max-width')} label="Ancho máx." />
          <CssField {...bind('min-height')} label="Alto mín." />
        </div>
      </Section>
    </>
  );
}

/** Las variables que usa la regla se cambian donde están definidas. */
function Variables({ names }: { names: string[] }) {
  const { files, edits } = useWeb(({ files, edits }) => ({ files, edits }), shallow);
  if (!names.length) return null;
  const rows = names.flatMap((name) =>
    Object.keys(files)
      .filter((path) => !isLoose(path))
      .flatMap((path) => rulesOf(files, path))
      .filter(({ rule }) => declared(rule.declarations, name))
      .map(({ ref, rule }) => ({
        name,
        ref,
        place: [...rule.context, rule.selector].join(' › '),
      }))
  );
  if (!rows.length) return null;
  return (
    <Section title="Variables que usa">
      <p className="hint">Cambian en toda la web, no solo aquí.</p>
      {rows.map(({ name, ref, place }) => {
        const found = declared(declarationsOf(bodyOf(files, edits, ref)), name);
        const shared = {
          label: name,
          property: name,
          value: found ? written(found) : '',
          onChange: (value: string | null) => value && change(ref, [{ name, value }]),
        };
        return (
          <div key={[ref.path, ref.key, ref.nth, name].join()} title={`${place} · ${ref.path}`}>
            {found && CSS.supports('color', found.value) ? (
              <CssColor {...shared} shown={found.value} />
            ) : (
              <CssField {...shared} />
            )}
            <span className="hint">{place}</span>
          </div>
        );
      })}
    </Section>
  );
}

function NewProperty({ onAdd }: { onAdd: (edit: Edit) => void }) {
  const [text, setText] = useState('');
  const [, name = '', value = ''] = /^\s*(-{0,2}[a-z][\w-]*)\s*:\s*(.+?);?\s*$/i.exec(text) ?? [];
  const ready = !!value && valid(name, value);
  const add = () => {
    if (!ready) return;
    onAdd({ name: name.startsWith('--') ? name : name.toLowerCase(), value });
    setText('');
  };
  return (
    <div className="flex items-center gap-1">
      <input
        className="text-input"
        aria-label="Añadir una propiedad"
        placeholder="propiedad: valor"
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && add()}
      />
      <IconButton icon={Plus} label="Añadir" disabled={!ready} onClick={add} />
    </div>
  );
}
