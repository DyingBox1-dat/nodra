import type { AccentColorId, ResolutionPreset, ToolId, WorkspaceMode } from '../types/editor';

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
    light: '#0E7490',
    muted: 'rgba(6, 182, 212, 0.16)',
  },
  {
    id: 'emerald',
    label: 'Esmeralda',
    dark: '#10B981',
    darkSoft: '#34D399',
    light: '#047857',
    muted: 'rgba(16, 185, 129, 0.16)',
  },
  {
    id: 'amber',
    label: 'Ámbar',
    dark: '#F59E0B',
    darkSoft: '#FBBF24',
    light: '#B15208',
    muted: 'rgba(245, 158, 11, 0.16)',
  },
  {
    id: 'rose',
    label: 'Rosa',
    dark: '#EC4899',
    darkSoft: '#F472B6',
    light: '#BE185D',
    muted: 'rgba(236, 72, 153, 0.16)',
  },
];

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  { id: 'component-studio', label: 'Componente', width: 960, height: 760, category: 'Pieza' },
  { id: 'desktop-1440', label: 'Escritorio', width: 1440, height: 900, category: 'Web' },
  { id: 'desktop-1280', label: 'Portátil', width: 1280, height: 800, category: 'Web' },
  { id: 'tablet-768', label: 'Tableta', width: 768, height: 1024, category: 'Tableta' },
  { id: 'mobile-390', label: 'Móvil', width: 390, height: 844, category: 'Móvil' },
];

export const MODES: { id: WorkspaceMode; label: string; keys: string; title: string }[] = [
  {
    id: 'captura',
    label: 'Captura',
    keys: '1',
    title: 'Convertir una captura de pantalla en capas editables',
  },
  {
    id: 'proyecto',
    label: 'Proyecto',
    keys: '2',
    title: 'Editar una web que tienes en este equipo',
  },
  { id: 'lienzo', label: 'Lienzo libre', keys: '3', title: 'Dibujar y componer desde cero' },
];

/** Herramientas en el orden de la barra. `group` separa las familias. */
export const TOOLS: { id: ToolId; keys: string; name: string; group: number; hint: string }[] = [
  {
    id: 'select',
    keys: 'V',
    name: 'Seleccionar y mover',
    group: 1,
    hint: 'Clic para elegir, arrastra para mover, doble clic para escribir',
  },
  { id: 'hand', keys: 'H', name: 'Mano', group: 1, hint: 'Arrastra para desplazar el lienzo' },
  {
    id: 'zoom',
    keys: 'Z',
    name: 'Zoom',
    group: 1,
    hint: 'Clic para acercar, con Alt para alejar, o arrastra a los lados',
  },
  {
    id: 'extract',
    keys: 'M',
    name: 'Recortar y extraer',
    group: 2,
    hint: 'Arrastra sobre la imagen y pulsa Cortar o Copiar',
  },
  {
    id: 'matchColor',
    keys: 'W',
    name: 'Seleccionar por color',
    group: 2,
    hint: 'Clic en un relleno para elegir todas las capas de ese color',
  },
  {
    id: 'pipette',
    keys: 'I',
    name: 'Cuentagotas',
    group: 2,
    hint: 'Clic en una capa para copiar su color a lo seleccionado',
  },
  {
    id: 'rectangle',
    keys: 'R',
    name: 'Rectángulo',
    group: 3,
    hint: 'Clic o arrastra; con Mayús sale un cuadrado',
  },
  {
    id: 'ellipse',
    keys: 'O',
    name: 'Elipse',
    group: 3,
    hint: 'Clic o arrastra; con Mayús sale un círculo',
  },
  { id: 'text', keys: 'T', name: 'Texto', group: 3, hint: 'Clic donde quieras escribir' },
  {
    id: 'component',
    keys: 'K',
    name: 'Componente reutilizable',
    group: 3,
    hint: 'Arrastra para crear una pieza que podrás insertar desde Activos',
  },
  {
    id: 'vector',
    keys: 'P',
    name: 'Pluma',
    group: 4,
    hint: 'Clic en cada punto; doble clic o Intro para terminar',
  },
  {
    id: 'brush',
    keys: 'B',
    name: 'Pincel',
    group: 4,
    hint: 'Arrastra para pintar; Alt y botón derecho cambian el grosor',
  },
  {
    id: 'eraser',
    keys: 'E',
    name: 'Borrador de trazos',
    group: 4,
    hint: 'Arrastra sobre trazos o notas para quitarlos',
  },
  {
    id: 'annotations',
    keys: 'C',
    name: 'Nota',
    group: 4,
    hint: 'Clic para dejar un comentario que no sale al exportar',
  },
];

export const FONT_FAMILIES = [
  { value: 'Geist Variable', label: 'Geist' },
  { value: 'Geist Mono Variable', label: 'Geist Mono' },
  { value: 'Inter, sans-serif', label: 'Inter' },
  { value: 'Segoe UI, sans-serif', label: 'Segoe UI' },
  { value: 'Roboto, sans-serif', label: 'Roboto' },
  { value: 'Arial, sans-serif', label: 'Arial' },
  { value: 'Calibri, sans-serif', label: 'Calibri' },
  { value: 'Verdana, sans-serif', label: 'Verdana' },
  { value: 'Tahoma, sans-serif', label: 'Tahoma' },
  { value: 'system-ui, sans-serif', label: 'La del sistema' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: 'Times New Roman, serif', label: 'Times New Roman' },
  { value: 'Consolas, monospace', label: 'Consolas' },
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
