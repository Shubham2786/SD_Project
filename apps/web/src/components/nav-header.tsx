'use client';

import { Ambulance, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LanguageSwitcher, ThemeToggle } from '@/components/ui/app-shell';
import { ConnectionIndicator } from '@/components/ui/status-indicators';
import { apiFetch } from '@/lib/api';
import { getDictionary } from '@/lib/i18n';
import { WsStatus } from '@/lib/socket';
import { useAuthStore } from '@/store/auth-store';
import { useUiStore } from '@/store/ui-store';

export function NavHeader({
  title,
  wsStatus,
}: {
  title: string;
  wsStatus?: WsStatus;
}) {
  const router = useRouter();
  const { user, clearSession } = useAuthStore();
  const language = useUiStore((s) => s.language);
  const dict = getDictionary(language);
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } finally {
      clearSession();
      router.push('/login');
    }
  };

  const navLinks = [
    { href: '/sos', label: dict.navSos },
    { href: '/crew', label: dict.navCrew },
    { href: '/dispatcher', label: dict.navDispatcher },
    { href: '/hospital', label: dict.navHospital },
    { href: '/admin', label: dict.navAdmin },
    { href: '/simulation', label: dict.navSimulation },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-surface-border bg-surface-card">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-ink-primary hover:text-brand-primary"
          >
            <Ambulance className="h-5 w-5 shrink-0 text-brand-emergency" aria-hidden="true" />
            <span className="truncate">{dict.appName}</span>
          </Link>
          <span className="hidden text-ink-muted sm:inline">/</span>
          <span className="hidden truncate text-sm font-medium text-ink-secondary sm:inline">
            {title}
          </span>
          {wsStatus && <ConnectionIndicator status={wsStatus} />}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <LanguageSwitcher />
          <ThemeToggle />
          <button
            type="button"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-[8px] border border-surface-border text-ink-primary lg:hidden"
            aria-label={menuOpen ? dict.closeMenuAria : dict.openMenuAria}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>

        <nav
          aria-label="Global Portal Navigation"
          className={`${
            menuOpen ? 'flex' : 'hidden'
          } w-full flex-col gap-2 border-t border-surface-border pt-3 text-xs font-semibold lg:flex lg:w-auto lg:flex-row lg:items-center lg:gap-1.5 lg:border-t-0 lg:pt-0`}
        >
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              className="flex min-h-[36px] items-center rounded-[8px] px-2.5 py-1.5 text-ink-secondary hover:bg-brand-primarySoft hover:text-brand-primary"
            >
              {item.label}
            </Link>
          ))}

          {user ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-surface-border pt-2 lg:border-l lg:border-t-0 lg:pl-3 lg:pt-0">
              <span className="text-ink-secondary">
                {user.fullName} ({user.roles.join(', ')})
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[36px] rounded-[8px] border border-surface-border px-2.5 py-1 text-ink-primary hover:bg-brand-primarySoft"
              >
                {dict.signOut}
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[36px] items-center justify-center rounded-[8px] bg-[#1F5FBF] px-3 py-1.5 text-white hover:bg-[#194FA1]"
            >
              {dict.signIn}
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
