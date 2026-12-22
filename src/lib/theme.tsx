import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeId = 'hikera' | 'flya' | 'toura' | 'resorta' | 'hotela' | 'cruisea';

export interface ThemePreset {
  id: ThemeId;
  code: string;
  label: string;
  shortLabel: string;
  description: string;
  isDark: boolean;
  dotColor: string;
  surfaceCanvas: string;
  surfaceHero: string;
  surfaceCard: string;
  surfaceSubtle: string;
  surfaceElevated: string;
  borderHairline: string;
  borderSubtle: string;
  inkPrimary: string;
  inkMuted: string;
  inkSubtle: string;
  accent: string;
  accentHover: string;
  accentTint: string;
  accentText: string;
  accentSoftBorder: string;
  barLine: string;
  heroFrameBg: string;
  chartSecondary: string;
}

export const THEME_STORAGE_KEY = 'pranvej-theme-preset';

export const THEMES: ThemePreset[] = [
  {
    id: 'hikera',
    code: 'HIKERA',
    label: 'ซอฟต์พาสเทล',
    shortLabel: 'ซอฟต์พาสเทล',
    description: 'สว่างสดใส · พื้นขาวคลีนตัดกับโทนสีพาสเทลอ่านง่ายสบายตา',
    isDark: false,
    dotColor: '#8B74F7',
    surfaceCanvas: '#F6F7FB',
    surfaceHero: '#FAF9FF',
    surfaceCard: '#FFFFFF',
    surfaceSubtle: '#F3F4F8',
    surfaceElevated: '#FFFFFF',
    borderHairline: '#E8EAF0',
    borderSubtle: '#EFF1F6',
    inkPrimary: '#111216',
    inkMuted: '#525766',
    inkSubtle: '#7B8090',
    accent: '#6D54F0',
    accentHover: '#5840DC',
    accentTint: '#EFEBFD',
    accentText: '#4F38C9',
    accentSoftBorder: '#D5C9FA',
    barLine: '#D8DCE6',
    heroFrameBg: '#F6F3FF',
    chartSecondary: '#64748B',
  },
  {
    id: 'flya',
    code: 'FLYA',
    label: 'ฟ้าเวชกรรม',
    shortLabel: 'ฟ้าเวชกรรม',
    description: 'สว่างสะอาดตา · โทนฟ้าเวชกรรมมาตรฐานโรงพยาบาล',
    isDark: false,
    dotColor: '#1D82C4',
    surfaceCanvas: '#F5F7FB',
    surfaceHero: '#EFF5FC',
    surfaceCard: '#FFFFFF',
    surfaceSubtle: '#F2F5FA',
    surfaceElevated: '#FFFFFF',
    borderHairline: '#E3E9F2',
    borderSubtle: '#EDF1F8',
    inkPrimary: '#111216',
    inkMuted: '#4C566A',
    inkSubtle: '#727C8F',
    accent: '#1D82C4',
    accentHover: '#166BA3',
    accentTint: '#EAF5FD',
    accentText: '#145D8E',
    accentSoftBorder: '#BAE0F7',
    barLine: '#CBD5E1',
    heroFrameBg: '#F2F8FE',
    chartSecondary: '#64748B',
  },
  {
    id: 'toura',
    code: 'TOURA',
    label: 'เขียวสมุนไพร',
    shortLabel: 'เขียวสมุนไพร',
    description: 'สว่างสดชื่น · แรงบันดาลใจจากตำรับสมุนไพรไทย',
    isDark: false,
    dotColor: '#1F9D55',
    surfaceCanvas: '#F5F8F6',
    surfaceHero: '#EEF8F2',
    surfaceCard: '#FFFFFF',
    surfaceSubtle: '#F1F6F3',
    surfaceElevated: '#FFFFFF',
    borderHairline: '#E0EBE4',
    borderSubtle: '#EBF2ED',
    inkPrimary: '#111216',
    inkMuted: '#4A5952',
    inkSubtle: '#6E7D75',
    accent: '#1F9D55',
    accentHover: '#188044',
    accentTint: '#EAF9F0',
    accentText: '#146C39',
    accentSoftBorder: '#B7E6CA',
    barLine: '#C6D8CD',
    heroFrameBg: '#F1FBF5',
    chartSecondary: '#64748B',
  },
  {
    id: 'resorta',
    code: 'RESORTA',
    label: 'ส้มสมุนไพร',
    shortLabel: 'ส้มสมุนไพร',
    description: 'สว่างอบอุ่น · เน้นความกระชับชัดเจนสำหรับงานประจำวัน',
    isDark: false,
    dotColor: '#D45724',
    surfaceCanvas: '#F7F6F4',
    surfaceHero: '#FCF6F1',
    surfaceCard: '#FFFFFF',
    surfaceSubtle: '#F4F2EE',
    surfaceElevated: '#FFFFFF',
    borderHairline: '#E8E4DD',
    borderSubtle: '#F0EDE7',
    inkPrimary: '#111216',
    inkMuted: '#56534E',
    inkSubtle: '#7A766F',
    accent: '#D45724',
    accentHover: '#B44519',
    accentTint: '#FDF1EB',
    accentText: '#9E3D13',
    accentSoftBorder: '#F4CBB7',
    barLine: '#D6CEC4',
    heroFrameBg: '#FFF8F4',
    chartSecondary: '#64748B',
  },
  {
    id: 'hotela',
    code: 'HOTELA',
    label: 'ทองอำพัน',
    shortLabel: 'ทองอำพัน',
    description: 'โหมดมืดหรูหรา · ถนอมสายตาพร้อมสีทองอำพันคมชัด',
    isDark: true,
    dotColor: '#D49B1A',
    surfaceCanvas: '#0F131A',
    surfaceHero: '#151A24',
    surfaceCard: '#171D28',
    surfaceSubtle: '#1E2634',
    surfaceElevated: '#202938',
    borderHairline: '#293346',
    borderSubtle: '#222B3B',
    inkPrimary: '#F8FAFC',
    inkMuted: '#CBD5E1',
    inkSubtle: '#94A3B8',
    accent: '#D49B1A',
    accentHover: '#B88412',
    accentTint: 'rgba(212, 155, 26, 0.16)',
    accentText: '#F3C653',
    accentSoftBorder: 'rgba(212, 155, 26, 0.36)',
    barLine: '#334155',
    heroFrameBg: '#1B2230',
    chartSecondary: '#94A3B8',
  },
  {
    id: 'cruisea',
    code: 'CRUISEA',
    label: 'ครามราตรี',
    shortLabel: 'ครามราตรี',
    description: 'โหมดมืดสุขุม · โทนครามราตรีสำหรับทำงานต่อเนื่อง',
    isDark: true,
    dotColor: '#7C87D6',
    surfaceCanvas: '#0F131A',
    surfaceHero: '#151A24',
    surfaceCard: '#171D28',
    surfaceSubtle: '#1E2634',
    surfaceElevated: '#202938',
    borderHairline: '#293346',
    borderSubtle: '#222B3B',
    inkPrimary: '#F8FAFC',
    inkMuted: '#CBD5E1',
    inkSubtle: '#94A3B8',
    accent: '#7C87D6',
    accentHover: '#6671C2',
    accentTint: 'rgba(124, 135, 214, 0.18)',
    accentText: '#B4BCF0',
    accentSoftBorder: 'rgba(124, 135, 214, 0.38)',
    barLine: '#334155',
    heroFrameBg: '#1B2230',
    chartSecondary: '#94A3B8',
  },
];

export const THEME_MAP: Record<ThemeId, ThemePreset> = THEMES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ThemeId, ThemePreset>
);

function isValidThemeId(value: string | null): value is ThemeId {
  return Boolean(value && value in THEME_MAP);
}

export function applyThemeToDocument(preset: ThemePreset): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', preset.isDark);
  root.dataset.theme = preset.id;

  const vars: Record<string, string> = {
    '--surface-canvas': preset.surfaceCanvas,
    '--surface-hero': preset.surfaceHero,
    '--surface-sidebar': preset.surfaceCard,
    '--surface-card': preset.surfaceCard,
    '--surface-subtle': preset.surfaceSubtle,
    '--surface-elevated': preset.surfaceElevated,
    '--border-hairline': preset.borderHairline,
    '--border-subtle': preset.borderSubtle,
    '--ink-primary': preset.inkPrimary,
    '--ink-muted': preset.inkMuted,
    '--ink-subtle': preset.inkSubtle,
    '--accent': preset.accent,
    '--accent-primary': preset.accent,
    '--accent-hover': preset.accentHover,
    '--accent-primary-hover': preset.accentHover,
    '--accent-tint': preset.accentTint,
    '--accent-text': preset.accentText,
    '--accent-soft-border': preset.accentSoftBorder,
    '--bar-line': preset.barLine,
    '--hero-frame-bg': preset.heroFrameBg,
  };

  for (const [key, val] of Object.entries(vars)) {
    root.style.setProperty(key, val);
  }
}

function getInitialThemeId(): ThemeId {
  if (typeof window === 'undefined') return 'hikera';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidThemeId(saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'hikera';
}

interface ThemeContextValue {
  themeId: ThemeId;
  theme: ThemePreset;
  themes: ThemePreset[];
  setThemeId: (id: ThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themeId, setThemeIdState] = useState<ThemeId>(() => {
    const initial = getInitialThemeId();
    applyThemeToDocument(THEME_MAP[initial]);
    return initial;
  });

  const theme = THEME_MAP[themeId];

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme.id);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const setThemeId = (id: ThemeId) => {
    if (id in THEME_MAP) {
      setThemeIdState(id);
    }
  };

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeId,
      theme,
      themes: THEMES,
      setThemeId,
    }),
    [themeId, theme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
