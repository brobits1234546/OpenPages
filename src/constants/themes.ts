export type DashboardTheme =
  | 'light'
  | 'cream'
  | 'sage'
  | 'dark'
  | 'midnight'
  | 'forest';

export interface DashboardThemeOption {
  id: DashboardTheme;
  name: string;
  subtitle: string;
  isDark: boolean;
  readerTheme: 'paper' | 'cream' | 'sage' | 'night';
  searchTerms: string[];
  preview: {
    canvas: string;
    surface: string;
    sidebar: string;
    border: string;
    ink: string;
    muted: string;
    accent: string;
  };
}

export const DASHBOARD_THEMES: DashboardThemeOption[] = [
  {
    id: 'light',
    name: 'Warm Paper',
    subtitle: 'Stone neutral',
    isDark: false,
    readerTheme: 'paper',
    searchTerms: ['light', 'warm', 'paper', 'stone', 'default', 'white'],
    preview: {
      canvas: '#DFD9D3',
      surface: '#F4F0EC',
      sidebar: '#ECE7E2',
      border: '#C8C1B8',
      ink: '#141414',
      muted: '#A8A198',
      accent: '#00A9B5',
    },
  },
  {
    id: 'cream',
    name: 'Parchment',
    subtitle: 'Warm sepia',
    isDark: false,
    readerTheme: 'cream',
    searchTerms: ['cream', 'parchment', 'sepia', 'beige', 'vellum', 'warm', 'light'],
    preview: {
      canvas: '#EDE3D2',
      surface: '#FAF4EA',
      sidebar: '#E4D7C1',
      border: '#CFC1AA',
      ink: '#231B12',
      muted: '#B5A58E',
      accent: '#A65D20',
    },
  },
  {
    id: 'sage',
    name: 'Studio Sage',
    subtitle: 'Botanical tint',
    isDark: false,
    readerTheme: 'sage',
    searchTerms: ['sage', 'green', 'botanical', 'mint', 'eucalyptus', 'light'],
    preview: {
      canvas: '#DCE5DC',
      surface: '#F0F5F0',
      sidebar: '#D1DDD1',
      border: '#B6C7B7',
      ink: '#162018',
      muted: '#99AD9B',
      accent: '#247A58',
    },
  },
  {
    id: 'dark',
    name: 'Obsidian Dark',
    subtitle: 'Crisp charcoal',
    isDark: true,
    readerTheme: 'night',
    searchTerms: ['dark', 'obsidian', 'black', 'charcoal', 'night', 'default'],
    preview: {
      canvas: '#0D0E11',
      surface: '#181A20',
      sidebar: '#13151A',
      border: '#2A2D36',
      ink: '#F3F4F6',
      muted: '#4B505C',
      accent: '#00A9B5',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight Ink',
    subtitle: 'Deep navy slate',
    isDark: true,
    readerTheme: 'night',
    searchTerms: ['midnight', 'navy', 'blue', 'indigo', 'slate', 'dark', 'night'],
    preview: {
      canvas: '#0B111B',
      surface: '#162032',
      sidebar: '#101826',
      border: '#25354D',
      ink: '#EAF0FA',
      muted: '#485C7A',
      accent: '#4F9CF0',
    },
  },
  {
    id: 'forest',
    name: 'Deep Forest',
    subtitle: 'Nocturnal pine',
    isDark: true,
    readerTheme: 'night',
    searchTerms: ['forest', 'olive', 'pine', 'emerald', 'green', 'dark', 'night'],
    preview: {
      canvas: '#0D1511',
      surface: '#18271F',
      sidebar: '#111C16',
      border: '#273D31',
      ink: '#EAF2EC',
      muted: '#466152',
      accent: '#42B883',
    },
  },
];

const DASHBOARD_THEME_MAP = new Map<DashboardTheme, DashboardThemeOption>(
  DASHBOARD_THEMES.map((theme) => [theme.id, theme])
);

export function normalizeDashboardTheme(raw: unknown): DashboardTheme {
  if (typeof raw === 'string' && DASHBOARD_THEME_MAP.has(raw as DashboardTheme)) {
    return raw as DashboardTheme;
  }
  return 'light';
}

export function isDarkDashboardTheme(theme: DashboardTheme): boolean {
  return DASHBOARD_THEME_MAP.get(theme)?.isDark ?? false;
}

export function getDashboardThemeOption(theme: DashboardTheme): DashboardThemeOption {
  return DASHBOARD_THEME_MAP.get(theme) ?? DASHBOARD_THEMES[0];
}
