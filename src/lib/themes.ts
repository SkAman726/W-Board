import type { ThemeMode } from '../types';

export interface ThemeDefinition {
  id: ThemeMode;
  ariaLabel: string;
  isDark: boolean;
  defaultCanvasBg: string;
  defaultInkColor: string;
  canvasSwatches: string[];
  /** Miniature UI preview palette (rendered visually without text names) */
  preview: {
    header: string;
    sidebar: string;
    canvas: string;
    card: string;
    border: string;
    primary: string;
    secondary: string;
    swatches: [string, string, string, string];
    hardShadow?: boolean;
  };
}

export const THEME_DEFINITIONS: ThemeDefinition[] = [
  {
    id: 'light',
    ariaLabel: 'Light theme',
    isDark: false,
    defaultCanvasBg: '#F5F0E6',
    defaultInkColor: '#111111',
    canvasSwatches: ['#F5F0E6', '#FFFFFF', '#EFE9DC', '#1A221F', '#121716'],
    preview: {
      header: '#FCFBF8',
      sidebar: '#EFE9DC',
      canvas: '#F5F0E6',
      card: '#FCFBF8',
      border: '#DFD7C5',
      primary: '#1E3B2F',
      secondary: '#C8B48A',
      swatches: ['#F5F0E6', '#EFE9DC', '#7F8C6A', '#1E3B2F'],
    },
  },
  {
    id: 'dark',
    ariaLabel: 'Dark theme',
    isDark: true,
    defaultCanvasBg: '#1A221F',
    defaultInkColor: '#FFFFFF',
    canvasSwatches: ['#1A221F', '#121716', '#212B28', '#F5F0E6', '#FFFFFF'],
    preview: {
      header: '#19211F',
      sidebar: '#212B28',
      canvas: '#141918',
      card: '#1C2522',
      border: '#2E3C37',
      primary: '#C8B48A',
      secondary: '#7F8C6A',
      swatches: ['#141918', '#1C2522', '#7F8C6A', '#C8B48A'],
    },
  },
  {
    id: 'midnight',
    ariaLabel: 'Midnight indigo and peach theme',
    isDark: true,
    defaultCanvasBg: '#2D3250',
    defaultInkColor: '#F6F7FB',
    canvasSwatches: ['#2D3250', '#242842', '#424769', '#F4F0E2', '#FFFFFF'],
    preview: {
      header: '#424769',
      sidebar: '#393E5E',
      canvas: '#2D3250',
      card: '#424769',
      border: '#7077A1',
      primary: '#F6B17A',
      secondary: '#7077A1',
      swatches: ['#2D3250', '#424769', '#7077A1', '#F6B17A'],
    },
  },
  {
    id: 'coastal',
    ariaLabel: 'Coastal cream, peach and sky theme',
    isDark: false,
    defaultCanvasBg: '#F4F0E2',
    defaultInkColor: '#1C3144',
    canvasSwatches: ['#F4F0E2', '#FFFFFF', '#E6EFF6', '#2D3250', '#1C3144'],
    preview: {
      header: '#FAF7EE',
      sidebar: '#A6C8E2',
      canvas: '#F4F0E2',
      card: '#FAF7EE',
      border: '#A6C8E2',
      primary: '#619DC6',
      secondary: '#F4BAA3',
      swatches: ['#F4BAA3', '#F4F0E2', '#A6C8E2', '#619DC6'],
    },
  },
  {
    id: 'astrox',
    ariaLabel: 'Retro crimson, tangerine and cream theme',
    isDark: false,
    defaultCanvasBg: '#FAF6E6',
    defaultInkColor: '#141414',
    canvasSwatches: ['#FAF6E6', '#FFFFFF', '#F6DFC2', '#1C3454', '#141414'],
    preview: {
      header: '#C82825',
      sidebar: '#F0A15A',
      canvas: '#FAF6E6',
      card: '#FFFFFF',
      border: '#141414',
      primary: '#C82825',
      secondary: '#1C3454',
      swatches: ['#C82825', '#F0A15A', '#FAF6E6', '#1C3454'],
      hardShadow: true,
    },
  },
  {
    id: 'sunbeam',
    ariaLabel: 'Amber orange and warm cream studio theme',
    isDark: false,
    defaultCanvasBg: '#FFF8CE',
    defaultInkColor: '#111111',
    canvasSwatches: ['#FFF8CE', '#FFFFFF', '#FFF3B0', '#1A1A1A', '#111111'],
    preview: {
      header: '#FF9E00',
      sidebar: '#FFF3B0',
      canvas: '#FFF8CE',
      card: '#FFFFFF',
      border: '#000000',
      primary: '#FF9E00',
      secondary: '#000000',
      swatches: ['#FFF8CE', '#FF9E00', '#FFFFFF', '#000000'],
      hardShadow: true,
    },
  },
];

export const VALID_THEME_MODES: ThemeMode[] = THEME_DEFINITIONS.map((t) => t.id);

export function normalizeThemeMode(raw: unknown): ThemeMode {
  if (typeof raw === 'string' && (VALID_THEME_MODES as string[]).includes(raw)) {
    return raw as ThemeMode;
  }
  return 'dark';
}

export function getThemeDefinition(theme: ThemeMode): ThemeDefinition {
  return THEME_DEFINITIONS.find((t) => t.id === theme) ?? THEME_DEFINITIONS[1];
}

export function isDarkTheme(theme: ThemeMode): boolean {
  return getThemeDefinition(theme).isDark;
}

export const ALL_DEFAULT_CANVAS_BGS = new Set([
  '#1A221F',
  '#141918',
  '#121716',
  '#1C2126',
  '#13171D',
  '#0E1117',
  '#2D3250',
  '#242842',
  '#F5F0E6',
  '#FFFFFF',
  '#FAF8F5',
  '#F4F6F9',
  '#F4F0E2',
  '#FAF6E6',
  '#FFF8CE',
]);
