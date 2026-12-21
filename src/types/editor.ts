export type ThemeMode = 'dark' | 'light';

export type WorkspaceMode = 'captura' | 'proyecto' | 'lienzo';

export type WorkspacePreset = 'completo' | 'lienzo' | 'inspector';

export type AccentColorId = 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose';

export type ToolId =
  | 'select'
  | 'hand'
  | 'zoom'
  | 'text'
  | 'rectangle'
  | 'ellipse'
  | 'vector'
  | 'brush'
  | 'eraser'
  | 'annotations'
  | 'pipette'
  | 'extract'
  | 'matchColor'
  | 'component';

export type LeftPanelTab = 'capas' | 'activos' | 'capturas' | 'archivos';
export type InspectorTab = 'diseno' | 'codigo';
export type CodeFormat = 'react-tailwind' | 'html-css' | 'json';

export type NodeType =
  | 'frame'
  | 'group'
  | 'input'
  | 'textarea'
  | 'select'
  | 'checkbox'
  | 'button'
  | 'tags'
  | 'text'
  | 'rectangle'
  | 'ellipse'
  | 'vector'
  | 'brush'
  | 'image'
  | 'annotation';

export type ComponentCategory =
  | 'Frame'
  | 'Group'
  | 'Modal'
  | 'Input'
  | 'Button'
  | 'Badge'
  | 'Container'
  | 'Text'
  | 'Vector'
  | 'Image';

export type ComponentState = 'default' | 'hover' | 'active' | 'focus' | 'disabled';

export interface CornerRadius {
  tl: number;
  tr: number;
  br: number;
  bl: number;
}

export interface PaddingBox {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ShadowSpec {
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
}

export interface TypographySpec {
  fontFamily: string;
  fontWeight: '400' | '500' | '600' | '700';
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  textAlign: 'left' | 'center' | 'right';
}

export interface ImageCrop {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface CanvasNode {
  id: string;
  name: string;
  type: NodeType;
  componentType: ComponentCategory;
  componentState: ComponentState;
  visible: boolean;
  locked: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  aspectLocked: boolean;
  layoutMode?: 'none' | 'flex';
  layoutDirection: 'column' | 'row';
  gap: number;
  padding: PaddingBox;
  radiusLinked: boolean;
  borderRadius: CornerRadius;
  fill: string;
  fillType: 'solid' | 'gradient';
  gradientEndColor?: string;
  gradientAngle?: number;
  fillAlpha: number;
  strokeColor: string;
  strokeWidth: number;
  strokePosition: 'inside' | 'center' | 'outside';
  opacity: number;
  shadow: ShadowSpec;
  backdropBlur: number;
  typography: TypographySpec;
  points?: Point2D[];
  brushShape?: 'round' | 'square';
  brushSpacing?: number;
  inDesign?: boolean;
  cutMask?: string;
  reusable?: boolean;
  crop?: ImageCrop;
  naturalWidth?: number;
  naturalHeight?: number;
  referenceLocked?: boolean;
  extractedPalette?: string[];
  content?: {
    title?: string;
    badge?: string;
    label?: string;
    value?: string;
    placeholder?: string;
    textColor?: string;
    options?: string[];
    completed?: boolean;
    tags?: string[];
    buttonVariant?: 'primary' | 'secondary' | 'ghost';
    imageUrl?: string;
    inkUrl?: string;
    note?: string;
    resolved?: boolean;
  };
  children?: CanvasNode[];
}

export interface AssetItem {
  id: string;
  name: string;
  category: string;
  description: string;
  nodeTemplate: Partial<CanvasNode>;
}

export interface CapturedScreenshot {
  id: string;
  name: string;
  dimensions: string;
  naturalWidth: number;
  naturalHeight: number;
  createdAt: string;
  dataUrl: string;
  palette: string[];
}

export interface ResolutionPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  category: string;
}

export interface ProjectDocument {
  id: string;
  name: string;
  presetId: string;
  artboardWidth: number;
  artboardHeight: number;
  nodes: CanvasNode[];
  selectedIds: string[];
  zoom: number;
  pan: Point2D;
  captures: CapturedScreenshot[];
  updatedAt: number;
  thumbnailDataUrl?: string;
  viewInitialized?: boolean;
  source?: {
    captureId: string;
    regions: (Pick<
      CanvasNode,
      'id' | 'name' | 'type' | 'x' | 'y' | 'width' | 'height' | 'fill' | 'strokeWidth'
    > & { text: string })[];
  };
}

export interface ProjectFileNode {
  id: string;
  name: string;
  path: string;
  kind: 'folder' | 'file';
  language?: 'tsx' | 'css' | 'json' | 'ts';
  content?: string;
  children?: ProjectFileNode[];
}

export interface PendingCodeDiff {
  id: string;
  filePath: string;
  nodeName: string;
  summary: string;
  beforeLines: string[];
  afterLines: string[];
  status: 'pending' | 'accepted' | 'rejected';
}

export type AlignmentAction =
  | 'left'
  | 'center-h'
  | 'right'
  | 'top'
  | 'center-v'
  | 'bottom'
  | 'distribute-h'
  | 'distribute-v';

export interface ContextMenuState {
  x: number;
  y: number;
  targetNodeId: string | null;
}

export interface CommandItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  action: () => void;
}
