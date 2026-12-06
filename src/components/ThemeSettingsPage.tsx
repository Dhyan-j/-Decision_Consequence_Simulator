import React from 'react';
import { ArrowLeft, Check } from 'lucide-react';

export type AppTheme = 'modern' | 'midnight' | 'sage';

interface ThemeOption {
  id: AppTheme;
  name: string;
  description: string;
  colors: [string, string, string, string];
}

const THEMES: ThemeOption[] = [
  {
    id: 'modern',
    name: 'Soft modern',
    description: 'Light canvas with indigo, teal, and amber accents.',
    colors: ['#f4f6fb', '#5b5ce2', '#12a594', '#f59e0b'],
  },
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Deep navy surfaces with cool blue and aqua highlights.',
    colors: ['#101827', '#818cf8', '#2dd4bf', '#fbbf24'],
  },
  {
    id: 'sage',
    name: 'Sage',
    description: 'Warm neutral surfaces with forest green and clay accents.',
    colors: ['#f5f3ed', '#376b57', '#82a58b', '#d88963'],
  },
];

interface ThemeSettingsPageProps {
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  onBack: () => void;
}

export const ThemeSettingsPage: React.FC<ThemeSettingsPageProps> = ({
  theme,
  onChangeTheme,
  onBack,
}) => (
  <div className="mx-auto w-full max-w-5xl space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="max-w-2xl space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
          Appearance settings
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Choose your theme</h1>
        <p className="text-sm leading-relaxed text-slate-600">
          Pick a palette for the whole simulator. Your choice is saved on this device.
        </p>
      </div>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to simulator
      </button>
    </header>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Available themes</h2>
          <p className="mt-1 text-xs text-slate-500">
            Each palette follows the requested base, primary, supporting, and accent balance.
          </p>
        </div>
        <div className="text-xs font-semibold tabular-nums text-slate-700">
          45 : 24 : 15 : 15
        </div>
      </div>

      <div role="radiogroup" aria-label="Themes" className="mt-5 grid gap-4 md:grid-cols-3">
        {THEMES.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={theme === option.id}
            onClick={() => onChangeTheme(option.id)}
            className={`overflow-hidden rounded-2xl border text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-100 ${
              theme === option.id
                ? 'border-indigo-400 ring-2 ring-indigo-100'
                : 'border-slate-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md'
            }`}
          >
            <div className="grid h-32" style={{ gridTemplateColumns: '45fr 24fr 15fr 15fr' }}>
              {option.colors.map((color, index) => (
                <span key={index} style={{ backgroundColor: color }} />
              ))}
            </div>
            <div className="flex items-start justify-between gap-3 p-4">
              <span>
                <span className="block text-sm font-semibold text-slate-900">{option.name}</span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                  {option.description}
                </span>
                <span className="mt-3 block text-[10px] text-slate-500">
                  Base 45 · Primary 24 · Support 15 · Accent 15
                </span>
              </span>
              {theme === option.id && (
                <span className="rounded-full bg-indigo-50 p-1.5 text-indigo-700">
                  <Check className="h-4 w-4" aria-label="Selected theme" />
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
        The requested ratio totals 99, so its proportions are normalized when previewed.
      </p>
    </section>
  </div>
);
