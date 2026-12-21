import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minimize2 } from 'lucide-react';
import { CanvasViewport, type CanvasActions } from './components/CanvasViewport';
import { CommandPalette } from './components/CommandPalette';
import { ContextMenu } from './components/ContextMenu';
import { DocumentTabs } from './components/DocumentTabs';
import { LeftPanel } from './components/LeftPanel';
import { LeftToolbar } from './components/LeftToolbar';
import { CaptureModal, ExportModal, NewProjectModal } from './components/Modals';
import { ProjectWorkspacePanel } from './components/ProjectWorkspacePanel';
import { RightInspector } from './components/RightInspector';
import { StatusBar } from './components/StatusBar';
import { TopBar } from './components/TopBar';
import { WelcomeScreen } from './components/WelcomeScreen';
import { useEditorState } from './hooks/useEditorState';
import { CaptureReview } from './components/CaptureReview';
import { decodeImage } from './services/capture';
import type { CapturedScreenshot } from './types/editor';
import type { AssetItem, CanvasNode, CommandItem, ContextMenuState, ToolId } from './types/editor';
import { extractPaletteFromDataUrl } from './utils/colorExtractor';
import { parseProject } from './utils/projectJson';
import { roots, scene, cloneNodeWithFreshIds } from './utils/geometry';

import { usePaint } from './hooks/usePaint';

export default function App() {
  const paintTools = usePaint();
  const editor = useEditorState();
  const canvas = useRef<CanvasActions>(null);
  const painting = editor.activeTool === 'brush' || editor.activeTool === 'extract';
  useEffect(() => {
    if (painting) editor.setInspectorTab('diseno');
  }, [painting, editor.setInspectorTab]);
  const stagedCapture = useRef<CapturedScreenshot | null>(null);
  const [review, setReview] = useState<CapturedScreenshot | null>(null);
  const original = editor.captures.find((c) => c.id === editor.activeDoc?.source?.captureId);
  const [exportOpen, setExportOpen] = useState(false);
  const [captureModalOpen, setCaptureModalOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(null), 2800);
  }, []);

  const latest = useRef(editor);
  latest.current = editor;
  function saveFile(as: boolean) {
    if (!editor.activeDoc) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setTimeout(() => void latest.current.save(as), 0);
  }
  async function openFile() {
    if (!(await editor.open())) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.onchange = () => {
        if (input.files?.[0]) handleImportJsonProject(input.files[0]);
      };
      input.click();
    }
  }
  const handleImportImageFile = useCallback(
    (file: File, placeOnCanvas = true) => {
      const reader = new FileReader();
      reader.onerror = () => showToast('No se pudo leer el archivo.');
      reader.onload = async () => {
        const dataUrl = String(reader.result);
        try {
          const img = await decodeImage(dataUrl);
          const palette = await extractPaletteFromDataUrl(dataUrl);
          const cap: CapturedScreenshot = {
            id: crypto.randomUUID(),
            name: file.name || 'captura.png',
            dimensions: img.naturalWidth + ' × ' + img.naturalHeight,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            createdAt: new Date().toLocaleDateString('es'),
            dataUrl,
            palette,
          };
          const analyze = editor.workspaceMode === 'captura' || !editor.activeDoc;
          if (analyze) stagedCapture.current = cap;
          else editor.addCapture(cap, placeOnCanvas);
          editor.setLeftTab('capturas');
          if (analyze) setReview(cap);
          else showToast('Captura importada. Usa Detectar regiones para editarla.');
        } catch (e) {
          showToast(
            e instanceof Error && e.message.startsWith('Usa ')
              ? e.message
              : 'No se pudo abrir la imagen. Comprueba el formato.'
          );
        }
      };
      reader.readAsDataURL(file);
    },
    [editor, showToast]
  );

  const handleImportJsonProject = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const project = parseProject(String(reader.result), file.name);
          editor.openExistingDocument(project);
          showToast('Proyecto JSON importado correctamente');
        } catch {
          showToast('Archivo JSON no válido');
        }
      };
      reader.readAsText(file);
    },
    [editor, showToast]
  );

  const handleReconstructFromCapture = useCallback(() => {
    const node = editor.selectedNode;
    const url =
      node?.type === 'image' && !(original && node.id === editor.nodes[0]?.id)
        ? node.content?.imageUrl
        : undefined;
    const cap = url
      ? (editor.captures.find((c) => c.dataUrl === url) ?? {
          id: crypto.randomUUID(),
          name: node!.name,
          dataUrl: url,
          naturalWidth: node!.width,
          naturalHeight: node!.height,
          dimensions: '',
          createdAt: 'Hoy',
          palette: node!.extractedPalette ?? [],
        })
      : (original ?? editor.captures[0]);
    if (cap) setReview(cap);
    else setCaptureModalOpen(true);
  }, [editor, original]);

  // Atajos de teclado globales y pegado desde portapapeles
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (review || editor.previewMode || editor.showWelcome || exportOpen || newProjectOpen)
        return;
      const items = e.clipboardData?.items;
      let pastedImage = false;
      if (items) {
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              setCaptureModalOpen(false);
              handleImportImageFile(file, true);
              pastedImage = true;
              break;
            }
          }
        }
      }
      if (!pastedImage && editor.hasClipboardNodes) {
        e.preventDefault();
        editor.pasteClipboardNodes();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      const isEditingText = !!document.activeElement?.closest(
        'input:not([type=range],[type=color],[type=checkbox]),textarea,[contenteditable=true]'
      );
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && ['s', 'o'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if (
          e.repeat ||
          review ||
          commandPaletteOpen ||
          newProjectOpen ||
          captureModalOpen ||
          exportOpen
        )
          return;
        if (e.key.toLowerCase() === 's') saveFile(e.shiftKey);
        else void openFile();
        return;
      }

      if (
        e.key === 'Escape' &&
        (contextMenu || exportOpen || newProjectOpen || captureModalOpen || commandPaletteOpen)
      ) {
        setContextMenu(null);
        setExportOpen(false);
        setNewProjectOpen(false);
        setCaptureModalOpen(false);
        setCommandPaletteOpen(false);
        return;
      }
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((o) => !o);
        return;
      }

      if (
        isEditingText ||
        review ||
        editor.showWelcome ||
        editor.previewMode ||
        commandPaletteOpen ||
        newProjectOpen ||
        captureModalOpen ||
        exportOpen
      )
        return;
      if (mod && !e.altKey && ['d', 'j'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if (e.repeat) return;
        setContextMenu(null);
        if (e.key.toLowerCase() === 'd') canvas.current?.deselect();
        else if (!canvas.current?.extractSelection(!e.shiftKey) && !e.shiftKey)
          editor.duplicateSelection();
        return;
      }
      if (!mod && !e.altKey && e.key.toLowerCase() === 'x' && painting) {
        e.preventDefault();
        if (!e.repeat) paintTools.swap();
        return;
      }
      if (tag === 'SELECT' || (!mod && tag === 'INPUT' && e.key.startsWith('Arrow'))) return;
      if (mod && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setCaptureModalOpen(true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setNewProjectOpen(true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        editor.setSelectedIds(editor.nodes.filter((n) => n.visible && !n.locked).map((n) => n.id));
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        editor.redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          editor.redo();
        } else if (!isEditingText) {
          e.preventDefault();
          editor.undo();
        }
        return;
      }

      if (isEditingText) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        editor.setDistractionFree((d) => !d);
        return;
      }

      if (mod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        editor.copySelectionToClipboard();
        return;
      }

      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.shiftKey) editor.ungroupSelection();
        else editor.groupSelection();
        return;
      }

      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setExportOpen(true);
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (editor.selectedIds.length > 0) {
          e.preventDefault();
          editor.deleteSelectedNodes();
        }
        return;
      }

      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        editor.nudgeSelection(-step, 0);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        editor.nudgeSelection(step, 0);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        editor.nudgeSelection(0, -step);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        editor.nudgeSelection(0, step);
        return;
      }

      if (mod || e.altKey) return;
      const toolShortcuts: Record<string, ToolId> = {
        v: 'select',
        h: 'hand',
        z: 'zoom',
        t: 'text',
        r: 'rectangle',
        o: 'ellipse',
        p: 'vector',
        b: 'brush',
        e: 'eraser',
        c: 'annotations',
        i: 'pipette',
        w: 'matchColor',
        m: 'extract',
        k: 'component',
      };

      const key = e.key.toLowerCase();
      if (toolShortcuts[key]) {
        editor.setActiveTool(toolShortcuts[key]);
      } else if (key === '1') {
        editor.setWorkspaceMode('captura');
        editor.setLeftTab('capturas');
      } else if (key === '2') {
        editor.setWorkspaceMode('proyecto');
        editor.setLeftTab('archivos');
      } else if (key === '3') {
        editor.setWorkspaceMode('lienzo');
      } else if (key === 'g') {
        editor.setShowGrid((g) => !g);
      }
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    editor,
    paintTools,
    painting,
    handleImportImageFile,
    review,
    contextMenu,
    commandPaletteOpen,
    newProjectOpen,
    captureModalOpen,
    exportOpen,
  ]);

  const handleInsertAsset = (asset: AssetItem) => {
    const t = asset.nodeTemplate;
    if (t.reusable && t.id) {
      const copy = cloneNodeWithFreshIds(t as CanvasNode, 24);
      editor.addCanvasNode({ ...copy, locked: false, visible: true, reusable: false });
      editor.setLeftTab('capas');
      return;
    }
    const newNode: CanvasNode = {
      id: `${asset.id}-${Date.now()}`,
      name: t.name ?? asset.name,
      type: t.type ?? 'rectangle',
      componentType: t.componentType ?? 'Container',
      componentState: 'default',
      visible: true,
      locked: false,
      x: 140 + Math.round(Math.random() * 60),
      y: 120 + Math.round(Math.random() * 60),
      width: t.width ?? 200,
      height: t.height ?? 100,
      rotation: 0,
      aspectLocked: false,
      layoutMode: 'flex',
      layoutDirection: 'column',
      gap: 8,
      padding: { top: 10, right: 12, bottom: 10, left: 12 },
      radiusLinked: true,
      borderRadius: t.borderRadius ?? { tl: 6, tr: 6, br: 6, bl: 6 },
      fill: t.fill ?? '#1A1B20',
      fillType: 'solid',
      fillAlpha: 100,
      strokeColor: t.strokeColor ?? '#2E303A',
      strokeWidth: t.strokeWidth ?? 1,
      strokePosition: 'inside',
      opacity: 100,
      shadow: { x: 0, y: 10, blur: 24, spread: 0, color: 'rgba(0,0,0,0.3)' },
      backdropBlur: 0,
      typography: {
        fontFamily: 'Geist Variable',
        fontWeight: '500',
        fontSize: 13,
        lineHeight: 1.4,
        letterSpacing: 0,
        textAlign: 'left',
      },
      content: t.content,
    };
    editor.addCanvasNode(newNode);
  };

  const selectedNodesList = useMemo(
    () => roots(scene(editor.nodes), editor.selectedIds).map((i) => i.node),
    [editor.nodes, editor.selectedIds]
  );

  const extractedPalette = useMemo(() => {
    const all = editor.captures.flatMap((c) => c.palette);
    return Array.from(new Set(all)).slice(0, 8);
  }, [editor.captures]);

  const commands: CommandItem[] = useMemo(
    () => [
      {
        id: 'cmd-new',
        label: 'Nuevo proyecto...',
        category: 'Archivo',
        shortcut: 'Ctrl+N',
        action: () => setNewProjectOpen(true),
      },
      {
        id: 'cmd-welcome',
        label: 'Ir a pantalla de inicio y recientes',
        category: 'Archivo',
        action: () => editor.setShowWelcome(true),
      },
      {
        id: 'cmd-export',
        label: 'Exportar proyecto (JSON / SVG / PNG / TSX)',
        category: 'Archivo',
        shortcut: 'Ctrl+E',
        action: () => setExportOpen(true),
      },
      {
        id: 'cmd-import-cap',
        label: 'Importar captura de pantalla',
        category: 'Captura',
        action: () => setCaptureModalOpen(true),
      },
      {
        id: 'cmd-reconstruct',
        label: 'Detectar regiones de la captura',
        category: 'Captura',
        action: handleReconstructFromCapture,
      },
      {
        id: 'cmd-mode-cap',
        label: 'Cambiar a modo Captura',
        category: 'Modo',
        shortcut: '1',
        action: () => {
          editor.setWorkspaceMode('captura');
          editor.setLeftTab('capturas');
        },
      },
      {
        id: 'cmd-mode-proj',
        label: 'Cambiar a modo Proyecto',
        category: 'Modo',
        shortcut: '2',
        action: () => {
          editor.setWorkspaceMode('proyecto');
          editor.setLeftTab('archivos');
        },
      },
      {
        id: 'cmd-mode-canvas',
        label: 'Cambiar a modo Lienzo libre',
        category: 'Modo',
        shortcut: '3',
        action: () => editor.setWorkspaceMode('lienzo'),
      },
      {
        id: 'cmd-theme',
        label: 'Alternar tema Claro / Oscuro',
        category: 'Apariencia',
        action: editor.toggleTheme,
      },
      {
        id: 'cmd-distraction',
        label: 'Alternar modo sin distracciones',
        category: 'Vista',
        shortcut: 'Tab',
        action: () => editor.setDistractionFree((d) => !d),
      },
      {
        id: 'cmd-rulers',
        label: 'Alternar reglas de píxeles',
        category: 'Vista',
        action: () => editor.setShowRulers((r) => !r),
      },
      {
        id: 'cmd-group',
        label: 'Agrupar elementos seleccionados',
        category: 'Edición',
        shortcut: 'Ctrl+G',
        action: editor.groupSelection,
      },
      {
        id: 'cmd-dup',
        label: 'Duplicar selección',
        category: 'Edición',
        shortcut: 'Ctrl+J',
        action: editor.duplicateSelection,
      },
      {
        id: 'cmd-deselect',
        label: 'Deseleccionar',
        category: 'Edición',
        shortcut: 'Ctrl+D',
        action: () => canvas.current?.deselect(),
      },
      {
        id: 'cmd-ungroup',
        label: 'Desagrupar',
        category: 'Edición',
        shortcut: 'Ctrl+Shift+G',
        action: editor.ungroupSelection,
      },
    ],
    [editor, handleReconstructFromCapture]
  );

  useEffect(() => {
    document.title = (editor.projectName ? editor.projectName + ' — ' : '') + 'NODRA';
  }, [editor.projectName]);
  if (!editor.ready) return null;
  return (
    <div
      data-save-state={
        editor.saveStatus === 'saving'
          ? 'saving'
          : editor.dirtyIds.size
            ? 'dirty'
            : editor.saveStatus
      }
      data-active-state={editor.saveStatus}
      className="h-screen w-screen overflow-hidden select-none bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col font-sans"
    >
      {editor.failure && (
        <button
          className="fixed top-12 left-1/2 -translate-x-1/2 z-[100] bg-red-950 text-white rounded p-3 text-xs"
          onClick={() => editor.setFailure('')}
        >
          {editor.failure} ×
        </button>
      )}
      {!editor.distractionFree && (
        <>
          <TopBar
            onSave={saveFile}
            onOpenFile={openFile}
            recovery={editor.recovery}
            toggleRecovery={editor.toggleRecovery}
            projectName={editor.projectName}
            onProjectNameChange={editor.setProjectName}
            workspaceMode={editor.workspaceMode}
            onWorkspaceModeChange={(mode) => {
              editor.setWorkspaceMode(mode);
              if (mode === 'proyecto') editor.setLeftTab('archivos');
              else if (mode === 'captura') editor.setLeftTab('capturas');
              else editor.setLeftTab('capas');
            }}
            workspacePreset={editor.workspacePreset}
            onPresetChange={editor.applyWorkspacePreset}
            theme={editor.theme}
            onToggleTheme={editor.toggleTheme}
            accentId={editor.accentId}
            onAccentChange={editor.setAccentId}
            canUndo={editor.canUndo}
            canRedo={editor.canRedo}
            onUndo={editor.undo}
            onRedo={editor.redo}
            previewMode={editor.previewMode}
            onTogglePreview={() => editor.setPreviewMode((p) => !p)}
            compareMode={editor.compareMode}
            onToggleCompare={() => editor.setCompareMode((c) => !c)}
            onToggleDistractionFree={() => editor.setDistractionFree((d) => !d)}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            onOpenExport={() => setExportOpen(true)}
            onOpenCaptureModal={() => setCaptureModalOpen(true)}
            onOpenNewProject={() => setNewProjectOpen(true)}
            showGrid={editor.showGrid}
            onToggleGrid={() => editor.setShowGrid((g) => !g)}
            showGuides={editor.showGuides}
            onToggleGuides={() => editor.setShowGuides((g) => !g)}
            showRulers={editor.showRulers}
            onToggleRulers={() => editor.setShowRulers((r) => !r)}
            snapEnabled={editor.snapEnabled}
            onToggleSnap={() => editor.setSnapEnabled((s) => !s)}
            onFitView={() => canvas.current?.fit()}
            onResetZoom={() => canvas.current?.actualSize()}
            saveStatus={editor.saveStatus}
          />

          <DocumentTabs
            dirtyIds={editor.dirtyIds}
            documents={editor.documents}
            activeDocId={editor.activeDocId}
            onSelectTab={(id) => {
              editor.setActiveDocId(id);
              editor.setShowWelcome(false);
            }}
            onCloseTab={editor.closeDocumentTab}
            onNewProject={() => setNewProjectOpen(true)}
            onOpenWelcome={() => editor.setShowWelcome(true)}
          />
        </>
      )}

      {editor.showWelcome ? (
        <WelcomeScreen
          recentProjects={editor.recentProjects}
          onOpenProject={editor.openExistingDocument}
          onDeleteProject={editor.deleteRecentProject}
          onCreateFromPreset={(preset) =>
            editor.createNewDocument(
              `Proyecto ${preset.label}`,
              preset.id,
              preset.width,
              preset.height
            )
          }
          onOpenNewModal={() => setNewProjectOpen(true)}
          onImportJsonFile={handleImportJsonProject}
          onBackToEditor={() => editor.setShowWelcome(false)}
          hasOpenDocuments={editor.documents.length > 0}
        />
      ) : (
        <div className="flex-1 flex overflow-hidden relative">
          {!editor.distractionFree && (
            <>
              <LeftToolbar activeTool={editor.activeTool} onSelectTool={editor.setActiveTool} />

              <LeftPanel
                isOpen={editor.leftPanelOpen}
                width={editor.leftPanelWidth}
                onWidthChange={editor.setLeftPanelWidth}
                onToggleOpen={() => editor.setLeftPanelOpen((o) => !o)}
                activeTab={editor.leftTab}
                onTabChange={editor.setLeftTab}
                workspaceMode={editor.workspaceMode}
                nodes={editor.nodes}
                selectedIds={editor.selectedIds}
                onSetSelectedIds={editor.setSelectedIds}
                onUpdateNode={editor.updateNodeById}
                onReorderLayer={editor.reorderLayer}
                onContextMenuLayer={(id, e) => {
                  if (!editor.selectedIds.includes(id)) editor.selectNode(id, false);
                  setContextMenu({ x: e.clientX, y: e.clientY, targetNodeId: id });
                }}
                onInsertAsset={handleInsertAsset}
                captures={editor.captures}
                onImportCaptureFile={(file) => handleImportImageFile(file, false)}
                onAnalyze={setReview}
                onPlaceCaptureOnCanvas={(cap) => editor.addCapture(cap, true)}
                projectFiles={editor.projectFiles}
                selectedFilePath={editor.selectedFilePath}
                onSelectFile={editor.setSelectedFilePath}
              />

              {editor.workspaceMode === 'proyecto' && (
                <ProjectWorkspacePanel
                  files={editor.projectFiles}
                  selectedFilePath={editor.selectedFilePath}
                  pendingDiffs={editor.pendingDiffs}
                  repoName={editor.repoName}
                  onSelectFile={editor.setSelectedFilePath}
                  onDiffDecision={editor.handleDiffDecision}
                  onConnectLocalRepo={(rootName, files) => {
                    editor.setRepoName(rootName);
                    editor.setProjectFiles(files);
                  }}
                />
              )}
            </>
          )}

          <CanvasViewport
            ref={canvas}
            paintTools={paintTools}
            key={editor.activeDocId}
            nodes={editor.nodes}
            selectedIds={editor.selectedIds}
            selectedNode={editor.selectedNode}
            artboardWidth={editor.activeDoc?.artboardWidth ?? 960}
            artboardHeight={editor.activeDoc?.artboardHeight ?? 760}
            onSelectNode={(id, additive) => editor.selectNode(id, additive ?? false)}
            onSetSelectedIds={editor.setSelectedIds}
            onUpdateNode={editor.updateNodeById}
            onDraft={editor.previewNodes}
            onExtract={(result) => editor.commitNodes(result, [result.at(-1)!.id])}
            onPatchSelection={editor.updateSelectedNode}
            onAddNode={editor.addCanvasNode}
            viewInitialized={editor.activeDoc?.viewInitialized}
            onDuplicate={editor.duplicateSelection}
            onGroup={editor.groupSelection}
            onUngroup={editor.ungroupSelection}
            onAlign={editor.alignSelection}
            onDeleteSelection={editor.deleteSelectedNodes}
            onContextMenu={(x, y, nodeId) => setContextMenu({ x, y, targetNodeId: nodeId })}
            activeTool={editor.activeTool}
            onSelectTool={editor.setActiveTool}
            workspaceMode={editor.workspaceMode}
            previewMode={editor.previewMode}
            shortcutsBlocked={
              !!(
                review ||
                contextMenu ||
                captureModalOpen ||
                newProjectOpen ||
                exportOpen ||
                commandPaletteOpen
              )
            }
            compareMode={editor.compareMode}
            showGrid={editor.showGrid}
            showGuides={editor.showGuides}
            showRulers={editor.showRulers}
            snapEnabled={editor.snapEnabled}
            zoom={editor.zoom}
            pan={editor.pan}
            onViewChange={editor.setView}
            theme={editor.theme}
            onDropImageFile={(file) => handleImportImageFile(file, true)}
            onOpenCaptureModal={() => setCaptureModalOpen(true)}
            original={original}
            onReconstructFromCapture={handleReconstructFromCapture}
          />

          {!editor.distractionFree && (
            <RightInspector
              paintTools={painting && !editor.previewMode ? paintTools : undefined}
              brush={editor.activeTool === 'brush'}
              isOpen={editor.rightPanelOpen}
              width={editor.rightPanelWidth}
              onWidthChange={editor.setRightPanelWidth}
              onToggleOpen={() => editor.setRightPanelOpen((o) => !o)}
              activeTab={editor.inspectorTab}
              onTabChange={editor.setInspectorTab}
              selectedNode={editor.inspectorNode}
              selectedCount={editor.selectedIds.length}
              onUpdateNode={editor.updateSelectedNode}
              onAlign={editor.alignSelection}
              extractedPalette={extractedPalette}
              onReconstructCapture={handleReconstructFromCapture}
            />
          )}

          {editor.distractionFree && (
            <button
              type="button"
              onClick={() => editor.setDistractionFree(false)}
              className="studio-animate-in fixed top-3 right-3 z-50 flex items-center gap-1.5 rounded-[5px] border border-[var(--border-strong)] bg-[var(--bg-topbar)]/95 px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] shadow-xl backdrop-blur-sm hover:border-[var(--accent)]"
            >
              <Minimize2 className="h-3.5 w-3.5 text-[var(--accent-soft)]" />
              <span>Salir de modo enfoque (Tab)</span>
            </button>
          )}
        </div>
      )}

      {!editor.distractionFree && !editor.showWelcome && (
        <StatusBar
          selectedNode={editor.inspectorNode}
          selectedCount={editor.selectedIds.length}
          zoom={editor.zoom}
          onResetZoom={() => canvas.current?.actualSize()}
          saveStatus={editor.saveStatus}
          showRulers={editor.showRulers}
          onToggleRulers={() => editor.setShowRulers((r) => !r)}
          snapEnabled={editor.snapEnabled}
          onToggleSnap={() => editor.setSnapEnabled((s) => !s)}
        />
      )}

      <ContextMenu
        menu={contextMenu}
        selectedNodes={selectedNodesList}
        hasClipboard={editor.hasClipboardNodes}
        onClose={() => setContextMenu(null)}
        onDuplicate={editor.duplicateSelection}
        onDeselect={() => canvas.current?.deselect()}
        onCopy={editor.copySelectionToClipboard}
        onPaste={editor.pasteClipboardNodes}
        onGroup={editor.groupSelection}
        onUngroup={editor.ungroupSelection}
        onBringFront={() => {
          if (editor.selectedId) editor.bringToFront();
        }}
        onSendBack={() => {
          if (editor.selectedId) editor.sendToBack();
        }}
        onToggleLock={() => {
          const allLocked = selectedNodesList.every((n) => n.locked);
          editor.updateSelectedNode({ locked: !allLocked }, true);
        }}
        onDelete={editor.deleteSelectedNodes}
      />

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        commands={commands}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        project={editor.activeDoc}
        nodes={editor.nodes}
        selectedNode={editor.selectedNode}
        artboardWidth={editor.activeDoc?.artboardWidth ?? 960}
        artboardHeight={editor.activeDoc?.artboardHeight ?? 760}
        theme={editor.theme}
      />

      {review && (
        <CaptureReview
          capture={review}
          onClose={() => {
            if (stagedCapture.current === review && editor.activeDoc) editor.addCapture(review);
            stagedCapture.current = null;
            setReview(null);
          }}
          onCreate={(project) => {
            stagedCapture.current = null;
            setReview(null);
            editor.openExistingDocument(project);
            editor.setActiveTool('select');
            editor.setWorkspaceMode('captura');
            editor.setLeftTab('capas');
            editor.setInspectorTab('diseno');
            editor.setCompareMode(false);
            editor.setPreviewMode(false);
            showToast('Captura abierta en otra pestaña. Pulsa A/B para comparar.');
          }}
        />
      )}
      <CaptureModal
        open={captureModalOpen}
        onClose={() => setCaptureModalOpen(false)}
        onImportFile={(file) => handleImportImageFile(file, true)}
      />

      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onCreate={(name, presetId, w, h) => editor.createNewDocument(name, presetId, w, h)}
      />

      {toastMessage && (
        <div className="studio-animate-in fixed bottom-10 left-1/2 -translate-x-1/2 z-50 rounded-[6px] border border-[var(--accent)]/40 bg-[var(--bg-topbar)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-2xl">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
