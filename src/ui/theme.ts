// Colour and shape tokens of both colour modes, the same values as theme.css, for the contrast test (ARCHITECTURE.md §8, step U1).

export type ThemeToken =
  | 'bg'
  | 'surface'
  | 'surface-2'
  | 'text'
  | 'muted'
  | 'primary'
  | 'on-primary'
  | 'accent'
  | 'on-accent'
  | 'danger'
  | 'border'
  | 'soon'
  | 'on-soon'
  | 'sage'
  | 'on-sage'
  | 'sage-text'
  | 'chart-1'
  | 'chart-heat-0'
  | 'chart-heat-1'
  | 'chart-heat-2'
  | 'chart-heat-3'
  | 'chart-heat-4'
  | 'tip-bg'
  | 'tip-text'
  | 'nav-bg'
  | 'nav-text'
  | 'nav-text-active'
  | 'nav-pill'
  | 'on-nav-pill';

export type Palette = Readonly<Record<ThemeToken, string>>;

export const theme: Readonly<{ light: Palette; dark: Palette }> = {
  light: {
    bg: '#F5F7F2',
    surface: '#FFFFFF',
    'surface-2': '#E6EFE9',
    text: '#14261C',
    muted: '#4A5C52',
    primary: '#2E6B4E',
    'on-primary': '#FFFFFF',
    accent: '#B8391F',
    'on-accent': '#FFFFFF',
    danger: '#A8231B',
    border: '#7A8A80',
    soon: '#E3EBE5',
    'on-soon': '#14261C',
    sage: '#80BC98',
    'on-sage': '#14261C',
    'sage-text': '#2E6B4E',
    'chart-1': '#3D8A62',
    'chart-heat-0': '#E3EBE5',
    'chart-heat-1': '#B5D8C4',
    'chart-heat-2': '#80BC98',
    'chart-heat-3': '#33795A',
    'chart-heat-4': '#1F5C40',
    'tip-bg': '#14261C',
    'tip-text': '#FFFFFF',
    'nav-bg': '#2E6B4E',
    'nav-text': '#D4E6DA',
    'nav-text-active': '#FFFFFF',
    'nav-pill': '#B5D8C4',
    'on-nav-pill': '#14261C',
  },
  dark: {
    bg: '#0F1A14',
    surface: '#17261E',
    'surface-2': '#22382C',
    text: '#E8F0EA',
    muted: '#A9BCB0',
    primary: '#8FCBA8',
    'on-primary': '#0F1A14',
    accent: '#F08A6E',
    'on-accent': '#0F1A14',
    danger: '#F2B8B5',
    border: '#6B8075',
    soon: '#2A3D32',
    'on-soon': '#E8F0EA',
    sage: '#2F5A44',
    'on-sage': '#E8F0EA',
    'sage-text': '#9CCBAF',
    'chart-1': '#6DBA8F',
    'chart-heat-0': '#22342A',
    'chart-heat-1': '#2F5A44',
    'chart-heat-2': '#3A7556',
    'chart-heat-3': '#6DBA8F',
    'chart-heat-4': '#B5E6C9',
    'tip-bg': '#E8F0EA',
    'tip-text': '#17261E',
    'nav-bg': '#1A3A2B',
    'nav-text': '#B8CFC0',
    'nav-text-active': '#E8F0EA',
    'nav-pill': '#8FCBA8',
    'on-nav-pill': '#0F1A14',
  },
};

export type ShapeToken =
  | 'space-1'
  | 'space-2'
  | 'space-3'
  | 'space-4'
  | 'space-5'
  | 'space-6'
  | 'radius-s'
  | 'radius'
  | 'radius-l'
  | 'shadow-1'
  | 'shadow-2';

/** Spacing, radii and shadows; the dark mode only changes the shadows. */
export const shape: Readonly<{
  light: Readonly<Record<ShapeToken, string>>;
  dark: Readonly<Partial<Record<ShapeToken, string>>>;
}> = {
  light: {
    'space-1': '0.25rem',
    'space-2': '0.5rem',
    'space-3': '0.75rem',
    'space-4': '1rem',
    'space-5': '1.5rem',
    'space-6': '2rem',
    'radius-s': '12px',
    radius: '16px',
    'radius-l': '20px',
    'shadow-1': '0 1px 2px rgb(20 38 28 / 0.08), 0 1px 3px rgb(20 38 28 / 0.06)',
    'shadow-2': '0 4px 12px rgb(20 38 28 / 0.1)',
  },
  dark: {
    'shadow-1': '0 1px 2px rgb(0 0 0 / 0.4)',
    'shadow-2': '0 4px 12px rgb(0 0 0 / 0.5)',
  },
};
