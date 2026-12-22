import { ClipboardCopy, Save } from 'lucide-react';
import { diffLines, hunksOf } from '../core/diff';
import { textOf } from '../core/source';
import { copyText } from '../services/files';
import { shallow } from '../state/store';
import { closeDialog, toast } from '../state/ui';
import { patches, saveStyles, unsavedFiles, useWeb } from '../state/web';
import { Button } from '../ui/controls';
import { Modal } from '../ui/Modal';

/** Las líneas exactas que se van a escribir, como en un programa de versiones. */
export function ChangesDialog() {
  const state = useWeb(({ files, edits }) => ({ files, edits }), shallow);
  const { files, edits } = state;
  const paths = unsavedFiles(state);
  return (
    <Modal title="Líneas que cambian" size="wide" onClose={closeDialog}>
      <div className="diffs">
        {paths.map((path) => (
          <section key={path} className="diff">
            <h3>{path}</h3>
            {hunksOf(diffLines(files[path].disk, textOf(files, edits, path))).map((hunk) => (
              <pre key={hunk[0].before}>
                {hunk.map(({ kind, text, before, after }) => (
                  <div key={kind + before + ':' + after} data-kind={kind.trim() || undefined}>
                    <i>{kind === '+' ? after : before}</i>
                    {kind} {text}
                  </div>
                ))}
              </pre>
            ))}
          </section>
        ))}
        {!paths.length && <p className="empty">Los archivos ya tienen todos los cambios.</p>}
      </div>
      <footer>
        <Button
          onClick={() =>
            void copyText(patches()).then((done) =>
              toast(done ? 'Parche copiado.' : 'No se pudo copiar.')
            )
          }
        >
          <ClipboardCopy className="size-3.5" />
          Copiar como parche
        </Button>
        <Button
          kind="primary"
          disabled={!paths.length}
          onClick={() => {
            closeDialog();
            void saveStyles();
          }}
        >
          <Save className="size-3.5" />
          Guardar en los archivos
        </Button>
      </footer>
    </Modal>
  );
}
