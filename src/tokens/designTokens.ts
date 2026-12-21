import type { AccentColorId, ResolutionPreset } from '../types/editor';

export const DESIGN_TOKENS = {
  studio: {
    name: 'NODRA',
    version: '0.2.8',
  },
  accent: {
    primary: '#8B5CF6',
    soft: '#A78BFA',
    lightMode: '#7C3AED',
    guide: '#EC4899',
  },
  dark: {
    page: '#090A0C',
    panel: '#121316',
    topbar: '#0E0F12',
    canvas: '#17181C',
    code: '#0A0B0E',
    dialogSample: '#1A1B20',
    border: '#222328',
    gridDot: '#2B2C33',
    text: '#EDEDED',
    textMuted: '#8E8E93',
  },
  light: {
    page: '#F8F9FA',
    panel: '#FFFFFF',
    topbar: '#FFFFFF',
    canvas: '#ECEFF2',
    code: '#F4F5F7',
    dialogSample: '#FFFFFF',
    border: '#E4E4E7',
    gridDot: '#CBD5E1',
    text: '#18181B',
    textMuted: '#71717A',
  },
  typography: {
    fontSans: 'Geist Variable, -apple-system, BlinkMacSystemFont, sans-serif',
    fontMono: 'Geist Mono Variable, JetBrains Mono, monospace',
  },
} as const;

export const ACCENT_PRESETS: {
  id: AccentColorId;
  label: string;
  dark: string;
  darkSoft: string;
  light: string;
  muted: string;
}[] = [
  {
    id: 'violet',
    label: 'Violeta',
    dark: '#8B5CF6',
    darkSoft: '#A78BFA',
    light: '#7C3AED',
    muted: 'rgba(139, 92, 246, 0.16)',
  },
  {
    id: 'cyan',
    label: 'Cian',
    dark: '#06B6D4',
    darkSoft: '#22D3EE',
    light: '#0891B2',
    muted: 'rgba(6, 182, 212, 0.16)',
  },
  {
    id: 'emerald',
    label: 'Esmeralda',
    dark: '#10B981',
    darkSoft: '#34D399',
    light: '#059669',
    muted: 'rgba(16, 185, 129, 0.16)',
  },
  {
    id: 'amber',
    label: 'Ámbar',
    dark: '#F59E0B',
    darkSoft: '#FBBF24',
    light: '#D97706',
    muted: 'rgba(245, 158, 11, 0.16)',
  },
  {
    id: 'rose',
    label: 'Rosa',
    dark: '#EC4899',
    darkSoft: '#F472B6',
    light: '#DB2777',
    muted: 'rgba(236, 72, 153, 0.16)',
  },
];

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  { id: 'component-studio', label: 'Componente / Modal', width: 960, height: 760, category: 'UI' },
  { id: 'desktop-1440', label: 'Escritorio 1440×900', width: 1440, height: 900, category: 'Web' },
  { id: 'desktop-1280', label: 'Portátil 1280×800', width: 1280, height: 800, category: 'Web' },
  { id: 'tablet-768', label: 'Tablet 768×1024', width: 768, height: 1024, category: 'Tablet' },
  { id: 'mobile-390', label: 'Móvil 390×844', width: 390, height: 844, category: 'Móvil' },
];

export const WORKSPACE_MODES = [
  {
    id: 'captura' as const,
    label: 'Captura',
    shortcut: '1',
    description: 'Importar capturas, recortar, extraer paleta y reconstruir UI',
  },
  {
    id: 'proyecto' as const,
    label: 'Proyecto',
    shortcut: '2',
    description: 'Explorador de archivos, diffs de código y modificaciones pendientes',
  },
  {
    id: 'lienzo' as const,
    label: 'Lienzo libre',
    shortcut: '3',
    description: 'Edición gráfica vectorial, componentes y prototipado libre',
  },
];

export const TOOLBAR_TOOLS = [
  { id: 'select' as const, shortcut: 'V', name: 'Seleccionar y Transformar' },
  { id: 'extract' as const, shortcut:'M', name:'Recortar y extraer' },
  { id: 'hand' as const, shortcut: 'H', name: 'Mano / Encuadre' },
  { id: 'zoom' as const, shortcut: 'Z', name: 'Zoom' },
  { id: 'text' as const, shortcut: 'T', name: 'Texto enriquecido' },
  { id: 'rectangle' as const, shortcut: 'R', name: 'Rectángulo / Contenedor' },
  { id: 'ellipse' as const, shortcut: 'O', name: 'Elipse / Avatar' },
  { id: 'vector' as const, shortcut: 'P', name: 'Pluma vectorial' },
  { id: 'brush' as const, shortcut: 'B', name: 'Pincel de boceto' },
  { id: 'eraser' as const, shortcut: 'E', name: 'Borrador de trazo' },
  { id: 'annotations' as const, shortcut: 'C', name: 'Anotaciones de desarrollo' },
  { id: 'pipette' as const, shortcut: 'I', name: 'Cuentagotas' },
  { id: 'matchColor' as const, shortcut: 'W', name: 'Seleccionar por color' },
  { id: 'component' as const, shortcut: 'K', name: 'Crear Componente Reutilizable' },
];

export const FONT_FAMILIES = [
  { value: 'Geist Variable', label: 'Geist Sans' },
  { value: 'Geist Mono Variable', label: 'Geist Mono' },
  { value: 'Inter, sans-serif', label: 'Inter' },
  { value: 'system-ui, sans-serif', label: 'Sistema UI' },
  { value: 'Georgia, serif', label: 'Georgia Serif' },
];

export const COLOR_SWATCHES = [
  '#090A0C',
  '#121316',
  '#1A1B20',
  '#2E303A',
  '#EDEDED',
  '#FFFFFF',
  '#8B5CF6',
  '#A78BFA',
  '#06B6D4',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#EF4444',
];
