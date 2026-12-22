import type { Choice } from '../state/ui';
import { Button } from '../ui/controls';
import { Modal } from '../ui/Modal';

/** Una pregunta con sus respuestas. La primera es la que se propone. */
export function AskDialog({
  title,
  text,
  choices,
  answer,
}: {
  title: string;
  text: string;
  choices: Choice[];
  answer: (id: string | null) => void;
}) {
  return (
    <Modal title={title} size="small" testId="ask-dialog" onClose={() => answer(null)} bare>
      <h2>{title}</h2>
      <p>{text}</p>
      <footer>
        {[...choices].reverse().map(({ id, label, kind }) => (
          <Button
            key={id}
            kind={kind}
            data-focus={(id === choices[0].id && kind !== 'danger') || undefined}
            data-testid={'ask-' + id}
            onClick={() => answer(id)}
          >
            {label}
          </Button>
        ))}
      </footer>
    </Modal>
  );
}
