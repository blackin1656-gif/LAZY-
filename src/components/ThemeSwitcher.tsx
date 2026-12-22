import React from 'react';
import { Moon, Palette, Sun } from 'lucide-react';
import { useTheme } from '../lib/theme';

interface ThemeSwitcherProps {
  variant?: 'bar' | 'compact' | 'grid';
  className?: string;
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const { themeId, theme, themes, setThemeId } = useTheme();

  if (variant === 'bar') {
    return (
      <div
        className={`w-full border-b border-[var(--border-hairline)] bg-[var(--surface-card)]/95 backdrop-blur-md transition-colors duration-200 ${className}`}
      >
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-8">
          <div className="hidden items-center gap-3 md:flex">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F56]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#FFBD2E]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#27C93F]" />
            </div>
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--ink-subtle)]">
              lazy-ttm.clinic
            </div>
          </div>

          <div
            role="group"
            aria-label="เลือกชุดสีและโหมดแสงของระบบ LAZY แพทย์แผนไทย"
            className="flex flex-1 flex-wrap items-center justify-center gap-1.5 md:flex-initial md:justify-end"
          >
            <span className="mr-1 hidden items-center gap-1.5 text-[11px] font-semibold text-[var(--ink-subtle)] sm:inline-flex">
              <Palette className="h-3.5 w-3.5 text-[var(--accent)]" />
              ธีมระบบ
            </span>
            {themes.map((preset) => {
              const active = preset.id === themeId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setThemeId(preset.id)}
                  aria-pressed={active}
                  title={`${preset.label} (${preset.isDark ? 'โหมดมืด' : 'โหมดสว่าง'})`}
                  className={`tactile-press inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[#141824] text-white shadow-sm dark:bg-white dark:text-[#141824]'
                      : 'border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                    style={{ backgroundColor: preset.dotColor }}
                    aria-hidden="true"
                  />
                  <span>{preset.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'grid') {
    return (
      <div className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 ${className}`}>
        {themes.map((preset) => {
          const active = preset.id === themeId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setThemeId(preset.id)}
              aria-pressed={active}
              className={`tactile-press flex flex-col items-start rounded-xl border p-3 text-left transition ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-tint)] ring-1 ring-[var(--accent)]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:border-[var(--ink-subtle)]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white/40"
                    style={{ backgroundColor: preset.dotColor }}
                    aria-hidden="true"
                  />
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    {preset.label}
                  </span>
                </div>
                {preset.isDark ? (
                  <Moon className="h-3.5 w-3.5 shrink-0 text-[var(--ink-subtle)]" />
                ) : (
                  <Sun className="h-3.5 w-3.5 shrink-0 text-[var(--ink-subtle)]" />
                )}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
                {preset.isDark ? 'โหมดมืด' : 'โหมดสว่าง'} · {preset.code}
              </p>
            </button>
          );
        })}
      </div>
    );
  }

  // compact variant for sidebar footer
  return (
    <div
      className={`rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2.5 ${className}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ink-muted)]">
          <Palette className="h-3.5 w-3.5 text-[var(--accent)]" />
          ชุดสีระบบ
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-primary)]">
          {theme.isDark ? (
            <Moon className="h-3 w-3 text-[var(--accent)]" />
          ) : (
            <Sun className="h-3 w-3 text-[var(--accent)]" />
          )}
          {theme.shortLabel}
        </span>
      </div>
      <div
        role="group"
        aria-label="สลับชุดสีระบบ"
        className="flex items-center justify-between gap-1.5"
      >
        {themes.map((preset) => {
          const active = preset.id === themeId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setThemeId(preset.id)}
              aria-pressed={active}
              aria-label={`เปลี่ยนธีมเป็น ${preset.label} (${preset.isDark ? 'โหมดมืด' : 'โหมดสว่าง'})`}
              title={`${preset.label} · ${preset.isDark ? 'โหมดมืด' : 'โหมดสว่าง'}`}
              className={`tactile-press relative flex h-7 w-7 items-center justify-center rounded-full border transition ${
                active
                  ? 'border-[var(--ink-primary)] scale-105 shadow-xs'
                  : 'border-transparent opacity-80 hover:opacity-100'
              }`}
              style={{
                backgroundColor: preset.isDark ? '#151A24' : '#FFFFFF',
              }}
            >
              <span
                className="h-4 w-4 rounded-full"
                style={{ backgroundColor: preset.dotColor }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};
