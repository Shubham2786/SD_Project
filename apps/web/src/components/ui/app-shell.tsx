'use client';

import { Globe, Moon, Sun } from 'lucide-react';
import Link from 'next/link';
import { ReactNode } from 'react';
import { useTranslation } from '@/lib/i18n';
import { SupportedLanguage, useUiStore } from '@/store/ui-store';

const LANGUAGES: Array<{ code: SupportedLanguage; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'mr', label: 'मराठी' },
];

export function LanguageSwitcher() {
  const { language, setLanguage, dict } = useTranslation();

  return (
    <div
      className="inline-flex items-center gap-1 rounded-[8px] border border-surface-border bg-surface-app p-0.5"
      role="group"
      aria-label={dict.languageSelectionAria}
    >
      <Globe className="ml-1.5 h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
      {LANGUAGES.map((lang) => (
        <button
          key={lang.code}
          type="button"
          onClick={() => setLanguage(lang.code)}
          aria-pressed={language === lang.code}
          className={`min-h-[30px] rounded-[6px] px-2 py-0.5 text-xs font-semibold transition-colors ${
            language === lang.code
              ? 'bg-[#1F5FBF] text-white'
              : 'text-ink-secondary hover:bg-surface-card hover:text-ink-primary'
          }`}
        >
          {lang.label}
        </button>
      ))}
    </div>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useUiStore();
  const { dict } = useTranslation();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === 'dark' ? dict.themeLight : dict.themeDark}
      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[8px] border border-surface-border bg-surface-app px-2.5 py-1 text-xs font-semibold text-ink-primary hover:bg-brand-primarySoft"
    >
      {theme === 'dark' ? (
        <>
          <Sun className="h-3.5 w-3.5 text-brand-warning" aria-hidden="true" />
          <span className="hidden sm:inline">{dict.themeLight}</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-brand-primary" aria-hidden="true" />
          <span className="hidden sm:inline">{dict.themeDark}</span>
        </>
      )}
    </button>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-surface-border pb-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-secondary">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
}

export function Sidebar({ items, title }: { items: NavItem[]; title: string }) {
  return (
    <aside
      aria-label={title}
      className="hidden w-56 shrink-0 flex-col gap-1 rounded-[12px] border border-surface-border bg-surface-sidebar p-3 text-white lg:flex"
    >
      <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-300">{title}</div>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={`flex min-h-[44px] items-center gap-2.5 rounded-[8px] px-3 py-2 text-sm font-medium transition-colors ${
            item.active ? 'bg-[#1F5FBF] text-white' : 'text-slate-200 hover:bg-white/10'
          }`}
        >
          {item.icon}
          <span>{item.label}</span>
        </Link>
      ))}
    </aside>
  );
}

export function BottomNavigation({
  items,
}: {
  items: Array<{ id: string; label: string; icon: ReactNode; active: boolean; onClick: () => void }>;
}) {
  return (
    <nav
      aria-label="Primary Mobile Navigation"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-surface-border bg-surface-card px-2 py-1 shadow-lg sm:hidden"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={item.onClick}
          aria-current={item.active ? 'page' : undefined}
          className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[8px] text-[11px] font-semibold ${
            item.active ? 'bg-brand-primarySoft text-brand-primary' : 'text-ink-secondary'
          }`}
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
