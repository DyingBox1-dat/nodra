import { useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { available, COMMANDS, type Command } from '../app/commands';
import { Modal } from '../ui/Modal';

/** Sin tildes ni mayúsculas, para encontrar «area» al buscar «Área». */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Primero lo que empieza por lo escrito; después, lo que contiene todas las palabras. */
function find(list: Command[], query: string) {
  const text = plain(query.trim());
  if (!text) return list;
  const words = text.split(/\s+/);
  return list
    .map((command) => ({ command, name: plain(command.label + ' ' + command.section) }))
    .filter(({ name }) => words.every((word) => name.includes(word)))
    .sort((a, b) => Number(b.name.startsWith(text)) - Number(a.name.startsWith(text)))
    .map(({ command }) => command);
}

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const commands = useMemo(() => COMMANDS.filter((c) => c.id !== 'palette' && available(c)), []);
  const found = find(commands, query);
  const go = (index: number) => {
    setActive(index);
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  };
  function run(command: Command | undefined) {
    if (!command) return;
    onClose();
    // Con la ventana ya cerrada, el foco ha vuelto a su sitio.
    setTimeout(() => void command.run());
  }
  return (
    <Modal title="Buscar un comando" size="medium" testId="command-palette" onClose={onClose} bare>
      <div className="palette-search">
        <Search className="size-4" />
        <input
          data-focus
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={found[active] && 'palette-' + found[active].id}
          aria-label="Buscar un comando"
          placeholder="Escribe lo que quieres hacer"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            go(0);
          }}
          onKeyDown={(e) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (step && found.length) {
              e.preventDefault();
              go((active + step + found.length) % found.length);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(found[active]);
            }
          }}
        />
      </div>
      <div
        ref={list}
        id="palette-list"
        role="listbox"
        aria-label="Comandos"
        className="palette-list"
      >
        {found.map((command, i) => (
          <button
            key={command.id}
            type="button"
            role="option"
            tabIndex={-1}
            id={'palette-' + command.id}
            aria-selected={i === active}
            onPointerMove={() => setActive(i)}
            onClick={() => run(command)}
          >
            <span>{command.label}</span>
            <small>{command.section}</small>
            {command.keys && <kbd>{command.keys}</kbd>}
          </button>
        ))}
        {!found.length && <p className="empty">No hay ningún comando con ese nombre.</p>}
      </div>
    </Modal>
  );
}
