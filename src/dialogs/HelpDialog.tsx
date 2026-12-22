import { COMMANDS } from '../app/commands';
import { TOOLS } from '../tokens/designTokens';
import { Modal } from '../ui/Modal';

const GESTURES: [string, string][] = [
  ['Espacio y arrastrar', 'Desplazar el lienzo'],
  ['Ctrl y rueda', 'Acercar o alejar'],
  ['Alt al arrastrar', 'Quitar el ajuste magnético'],
  ['Mayús al arrastrar', 'Mover en línea recta o mantener la proporción'],
  ['Flechas', 'Mover 1 píxel; con Mayús, 10'],
  ['Doble clic', 'Escribir en la capa'],
  ['Alt y arrastrar', 'Elegir varias capas aunque empieces sobre una'],
  ['F6', 'Saltar entre los paneles y el lienzo'],
];

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const groups: [string, [string, string][]][] = [
    ['Herramientas', TOOLS.map(({ keys, name }) => [keys, name])],
    [
      'Acciones',
      COMMANDS.filter((c) => c.keys && !c.id.startsWith('tool-')).map((c) => [
        c.keys!,
        c.label.replace('…', ''),
      ]),
    ],
    ['Con el ratón', GESTURES],
  ];
  return (
    <Modal
      title="Atajos y consejos"
      description={`NODRA ${__APP_VERSION__} · Todo se queda en este equipo.`}
      size="wide"
      testId="help-dialog"
      onClose={onClose}
    >
      <div className="shortcuts">
        <div>
          {groups.map(([title, rows]) => (
            <section key={title}>
              <h3>{title}</h3>
              <dl>
                {rows.map(([keys, text]) => (
                  <div key={keys + text}>
                    <dt>
                      <kbd>{keys}</kbd>
                    </dt>
                    <dd>{text}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </Modal>
  );
}
