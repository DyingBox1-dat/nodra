import { ClipboardCopy, FileDiff, RotateCcw, Save, X } from 'lucide-react';
import { changesByFile, isLoose, parkedRules, requestsOf, type RuleChange } from '../core/source';
import { copyText } from '../services/files';
import { shallow } from '../state/store';
import { openDialog, toast } from '../state/ui';
import {
  brief,
  forgetParked,
  pickFolder,
  removeNote,
  revert,
  saveStyles,
  unsavedFiles,
  useWeb,
} from '../state/web';
import { Button, IconButton } from '../ui/controls';
import { Section, SidePanel } from '../ui/SidePanel';

/** Lo que ha cambiado: en los archivos y lo que queda para quien programe. */
export function WebPanel() {
  const state = useWeb(
    ({ folder, files, edits, parked, notes, elements, busy }) => ({
      folder,
      files,
      edits,
      parked,
      notes,
      elements,
      busy,
    }),
    shallow
  );
  const { folder, files, edits, parked, notes, elements, busy } = state;
  const changes = changesByFile(files, edits);
  const written = [...changes].filter(([path]) => !isLoose(path));
  const pending = unsavedFiles(state);
  const asked = requestsOf(files, edits, { notes, elements });
  const copy = async () => {
    toast(
      (await copyText(brief())) ? 'Encargo copiado. Pégalo en Claude Code.' : 'No se pudo copiar.'
    );
  };
  return (
    <SidePanel
      side="left"
      label="Cambios de la web"
      header={<b className="panel-name">{folder?.name ?? 'Sin carpeta'}</b>}
    >
      <div className="panel-scroll">
        {!folder && (
          <div className="web-note">
            <p>
              Sin la carpeta de tu proyecto, NODRA puede probar cambios y preparar el encargo, pero
              no guardarlos en los archivos.
            </p>
            <Button onClick={() => void pickFolder()}>Elegir la carpeta</Button>
          </div>
        )}
        {!written.length && !asked.length && !parked.length && folder && (
          <p className="empty">Aquí aparecerá cada cambio que hagas, con su archivo y su línea.</p>
        )}
        {written.map(([path, rules]) => (
          <Section
            key={path}
            title={
              <span className="file-name" title={path}>
                {path.split('/').pop()}
                <small>{pending.includes(path) ? 'Sin guardar' : 'Guardado'}</small>
              </span>
            }
          >
            {rules.map((rule) => (
              <Rule
                key={rule.ref.key + rule.ref.nth}
                rule={rule}
                title={rule.selector}
                place={[...rule.context, `Línea ${rule.line}`].join(' · ')}
              />
            ))}
          </Section>
        ))}
        {parked.length > 0 && (
          <Section title="Se han quedado sin sitio">
            <p className="hint">
              Su regla ya no está en el archivo. Van en el encargo y, si la regla vuelve, se ponen
              solos.
            </p>
            {parkedRules(parked).map(({ id, path, selector, edits: own }) => (
              <div key={id}>
                <div className="rule-name" title={path}>
                  <b>{selector}</b>
                </div>
                {own.map((edit) => (
                  <div key={edit.name} className="change">
                    <span>
                      {edit.name}:{' '}
                      {edit.value === null ? <em>quitado</em> : <ins>{edit.value}</ins>}
                    </span>
                    <IconButton
                      icon={X}
                      label={`Olvidar el cambio de ${edit.name}`}
                      onClick={() => forgetParked(edit)}
                    />
                  </div>
                ))}
              </div>
            ))}
          </Section>
        )}
        {asked.length > 0 && (
          <Section title="Encargo para Claude Code">
            <p className="hint">
              Lo que no está en un archivo de estilos y tiene que cambiar otro.
            </p>
            {asked.map(({ id, label, page, rule, note }) => (
              <div key={id}>
                {rule ? (
                  <Rule rule={rule} title={label} place={`Página ${page}`} />
                ) : (
                  <div className="rule-name" title={`Página ${page}`}>
                    <b>{label}</b>
                  </div>
                )}
                {note && (
                  <div className="change">
                    <span>{note}</span>
                    <IconButton icon={X} label="Quitar la nota" onClick={() => removeNote(id)} />
                  </div>
                )}
              </div>
            ))}
          </Section>
        )}
      </div>
      {(written.length > 0 || asked.length > 0 || parked.length > 0) && (
        <div className="web-actions">
          {folder && written.length > 0 && (
            <>
              <Button
                kind="primary"
                data-testid="web-save"
                disabled={!pending.length || busy}
                onClick={() => void saveStyles()}
              >
                <Save className="size-3.5" />
                {pending.length ? 'Guardar en los archivos' : 'Todo guardado'}
              </Button>
              <Button disabled={!pending.length} onClick={() => openDialog({ type: 'changes' })}>
                <FileDiff className="size-3.5" />
                Ver las líneas que cambian
              </Button>
            </>
          )}
          <Button data-testid="web-brief" onClick={() => void copy()}>
            <ClipboardCopy className="size-3.5" />
            Copiar para Claude Code
          </Button>
        </div>
      )}
    </SidePanel>
  );
}

function Rule({ rule, title, place }: { rule: RuleChange; title: string; place: string }) {
  const { ref, changes } = rule;
  return (
    <div>
      <div className="rule-name" title={`${title} · ${place}`}>
        <b>{title}</b>
        <IconButton
          icon={RotateCcw}
          label={`Quitar los cambios de ${title}`}
          onClick={() => revert(ref)}
        />
      </div>
      {changes.map(({ name, from, to }) => (
        <div key={name} className="change">
          <span>
            {name}: {from !== null && <del>{from}</del>}{' '}
            {to === null ? <em>quitado</em> : <ins>{to}</ins>}
          </span>
          <IconButton
            icon={X}
            label={`Quitar el cambio de ${name}`}
            onClick={() => revert(ref, name)}
          />
        </div>
      ))}
    </div>
  );
}
