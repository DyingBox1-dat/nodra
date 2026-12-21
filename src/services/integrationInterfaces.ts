import type { CanvasNode, PendingCodeDiff, ProjectFileNode } from '../types/editor';

/**
 * Interfaces preparadas para la futura integración de backend,
 * reconocimiento visual, inspección DOM, repositorio local y servicios IA opcionales.
 */

export interface DOMInspectionProvider {
  readonly id: string;
  inspectTargetUrl(url: string): Promise<CanvasNode[]>;
}

export interface LocalRepositoryProvider {
  readonly id: string;
  openLocalDirectory(): Promise<{ rootName: string; files: ProjectFileNode[] } | null>;
  applyDiffs(diffs: PendingCodeDiff[]): Promise<{ applied: number }>;
}

export interface AIServiceProvider {
  readonly id: string;
  suggestComponentTokens(nodes: CanvasNode[]): Promise<Record<string, string>>;
}

interface BrowserFileHandle {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
  values?: () => AsyncIterable<BrowserFileHandle>;
}

export const BrowserLocalRepositoryProvider: LocalRepositoryProvider = {
  id: 'browser-fs-access',
  async openLocalDirectory() {
    const picker = (window as unknown as { showDirectoryPicker?: () => Promise<BrowserFileHandle> })
      .showDirectoryPicker;
    if (!picker) return null;

    try {
      const dirHandle = await picker();
      const readTree = async (
        handle: BrowserFileHandle,
        basePath: string,
        depth: number
      ): Promise<ProjectFileNode[]> => {
        if (depth > 2 || !handle.values) return [];
        const items: ProjectFileNode[] = [];
        let count = 0;
        for await (const entry of handle.values()) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
          const fullPath = basePath ? `${basePath}/${entry.name}` : entry.name;
          if (entry.kind === 'directory') {
            items.push({
              id: `fs-${fullPath}`,
              name: entry.name,
              path: fullPath,
              kind: 'folder',
              children: await readTree(entry, fullPath, depth + 1),
            });
          } else if (entry.getFile) {
            const file = await entry.getFile();
            const ext = entry.name.split('.').pop()?.toLowerCase();
            const isText = ['ts', 'tsx', 'js', 'jsx', 'css', 'json', 'html'].includes(ext ?? '');
            const content =
              isText && file.size < 120_000 ? await file.text() : '// Archivo binario o de gran tamaño';
            items.push({
              id: `fs-${fullPath}`,
              name: entry.name,
              path: fullPath,
              kind: 'file',
              language: ext === 'css' ? 'css' : ext === 'json' ? 'json' : 'tsx',
              content,
            });
          }
          count += 1;
          if (count > 30) break;
        }
        return items.sort((a, b) =>
          a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'folder' ? -1 : 1
        );
      };

      const files = await readTree(dirHandle, '', 0);
      return { rootName: dirHandle.name, files };
    } catch {
      return null;
    }
  },
  async applyDiffs(diffs: PendingCodeDiff[]) {
    const accepted = diffs.filter((d) => d.status === 'accepted').length;
    return { applied: accepted };
  },
};
