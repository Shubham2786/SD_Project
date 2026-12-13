'use client';

import {
  Activity,
  Ambulance,
  Building2,
  FlaskConical,
  Headphones,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { NavHeader } from '@/components/nav-header';
import { AlertBanner } from '@/components/ui/status-indicators';
import { useTranslation } from '@/lib/i18n';

export default function HomePage() {
  const { dict } = useTranslation();

  const portals = [
    {
      href: '/login',
      title: dict.portalSignInTitle,
      desc: dict.portalSignInDesc,
      icon: <LogIn className="h-5 w-5 text-white" aria-hidden="true" />,
      primary: true,
    },
    {
      href: '/sos',
      title: dict.portalSosTitle,
      desc: dict.portalSosDesc,
      icon: <Activity className="h-5 w-5 text-brand-emergency" aria-hidden="true" />,
    },
    {
      href: '/crew',
      title: dict.portalCrewTitle,
      desc: dict.portalCrewDesc,
      icon: <Ambulance className="h-5 w-5 text-brand-primary" aria-hidden="true" />,
    },
    {
      href: '/dispatcher',
      title: dict.portalDispatcherTitle,
      desc: dict.portalDispatcherDesc,
      icon: <Headphones className="h-5 w-5 text-brand-primary" aria-hidden="true" />,
    },
    {
      href: '/hospital',
      title: dict.portalHospitalTitle,
      desc: dict.portalHospitalDesc,
      icon: <Building2 className="h-5 w-5 text-brand-healthcare" aria-hidden="true" />,
    },
    {
      href: '/admin',
      title: dict.portalAdminTitle,
      desc: dict.portalAdminDesc,
      icon: <ShieldCheck className="h-5 w-5 text-ink-secondary" aria-hidden="true" />,
    },
    {
      href: '/simulation',
      title: dict.portalSimTitle,
      desc: dict.portalSimDesc,
      icon: <FlaskConical className="h-5 w-5 text-brand-warning" aria-hidden="true" />,
    },
  ];

  return (
    <div className="min-h-screen bg-surface-app">
      <NavHeader title={dict.homePortalTitle} />
      <main id="main-content" className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm sm:p-8">
          <AlertBanner tone="warning" title={dict.simulationNotice} />
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            {dict.homeHeading}
          </h1>
          <p className="mt-2 max-w-3xl text-base text-ink-secondary">{dict.homeSubtitle}</p>

          <nav className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Role Portals">
            {portals.map((p) =>
              p.primary ? (
                <Link
                  key={p.href}
                  href={p.href}
                  className="flex min-h-[84px] flex-col justify-between rounded-[12px] bg-[#1F5FBF] p-4 text-white shadow-sm hover:bg-[#194FA1] sm:col-span-2 lg:col-span-3"
                >
                  <div className="flex items-center gap-2 text-base font-bold">
                    {p.icon}
                    <span>{p.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-blue-100">{p.desc}</p>
                </Link>
              ) : (
                <Link
                  key={p.href}
                  href={p.href}
                  className="flex min-h-[104px] flex-col justify-between rounded-[12px] border border-surface-border bg-surface-app p-4 hover:border-brand-primary hover:bg-brand-primarySoft/40"
                >
                  <div className="flex items-center gap-2 text-sm font-bold text-ink-primary">
                    {p.icon}
                    <span>{p.title}</span>
                  </div>
                  <p className="mt-2 text-xs text-ink-secondary">{p.desc}</p>
                </Link>
              ),
            )}
          </nav>
        </div>
      </main>
    </div>
  );
}
