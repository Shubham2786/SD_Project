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
import { getDictionary } from '@/lib/i18n';
import { useUiStore } from '@/store/ui-store';

export default function HomePage() {
  const lang = useUiStore((s) => s.language);
  const dict = getDictionary(lang);

  const portals = [
    {
      href: '/login',
      title: 'Sign In to Role Console',
      desc: 'Caller Phone OTP or Email/Password staff authentication.',
      icon: <LogIn className="h-5 w-5 text-white" aria-hidden="true" />,
      primary: true,
    },
    {
      href: '/sos',
      title: 'Patient & Bystander SOS',
      desc: '5-second SOS countdown, GPS / map pin, live ambulance tracking & family links.',
      icon: <Activity className="h-5 w-5 text-brand-emergency" aria-hidden="true" />,
    },
    {
      href: '/crew',
      title: 'Ambulance Crew Console',
      desc: 'Availability toggle, 30s offer countdown, pickup handover, patient notes & hospitals.',
      icon: <Ambulance className="h-5 w-5 text-brand-primary" aria-hidden="true" />,
    },
    {
      href: '/dispatcher',
      title: 'Dispatcher Console',
      desc: 'Priority queue, live map, phone SOS entry, manual overrides & audit filters.',
      icon: <Headphones className="h-5 w-5 text-brand-primary" aria-hidden="true" />,
    },
    {
      href: '/hospital',
      title: 'Hospital Staff Portal',
      desc: 'Incoming reservation alerts, countdowns, facility toggles & capacity steppers.',
      icon: <Building2 className="h-5 w-5 text-brand-healthcare" aria-hidden="true" />,
    },
    {
      href: '/admin',
      title: 'System Administration',
      desc: 'Users, fleet, hospital onboarding, operational settings & health diagnostics.',
      icon: <ShieldCheck className="h-5 w-5 text-ink-secondary" aria-hidden="true" />,
    },
    {
      href: '/simulation',
      title: 'System Design Simulation Playground (Dev)',
      desc: 'Concurrent SOS burst testing & live PostgreSQL invariant verification.',
      icon: <FlaskConical className="h-5 w-5 text-brand-warning" aria-hidden="true" />,
    },
  ];

  return (
    <div className="min-h-screen bg-surface-app">
      <NavHeader title="Portal Home" />
      <main id="main-content" className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm sm:p-8">
          <AlertBanner tone="warning" title={dict.simulationNotice} />
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            Smart Ambulance &amp; Emergency Response System
          </h1>
          <p className="mt-2 max-w-3xl text-base text-ink-secondary">
            Role-based coordination console for Patients, Ambulance Crews, Dispatchers, Hospital
            Staff, System Administrators, and authorized Family Tracking links.
          </p>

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
