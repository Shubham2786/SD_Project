'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { WsStatus } from '@/lib/socket';
import { useAuthStore } from '@/store/auth-store';

export function NavHeader({
  title,
  wsStatus,
}: {
  title: string;
  wsStatus?: WsStatus;
}) {
  const router = useRouter();
  const { user, clearSession } = useAuthStore();

  const handleLogout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } finally {
      clearSession();
      router.push('/login');
    }
  };

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-3">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-sm font-bold text-slate-900">
            Smart Ambulance Sim
          </Link>
          <span className="text-sm text-slate-400">/</span>
          <span className="text-sm font-medium text-slate-700">{title}</span>
          {wsStatus && (
            <span
              className={`rounded px-2 py-0.5 text-xs font-semibold ${
                wsStatus === 'CONNECTED'
                  ? 'bg-emerald-100 text-emerald-900'
                  : wsStatus === 'CONNECTING'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-red-100 text-red-900'
              }`}
            >
              WS: {wsStatus}
            </span>
          )}
        </div>

        <nav className="flex items-center gap-3 text-xs font-medium">
          <Link href="/sos" className="rounded px-2 py-1 text-slate-700 hover:bg-slate-100">
            Patient SOS
          </Link>
          <Link href="/dispatcher" className="rounded px-2 py-1 text-slate-700 hover:bg-slate-100">
            Dispatcher
          </Link>
          <Link href="/hospital" className="rounded px-2 py-1 text-slate-700 hover:bg-slate-100">
            Hospital
          </Link>
          <Link href="/admin" className="rounded px-2 py-1 text-slate-700 hover:bg-slate-100">
            Admin
          </Link>
          <Link href="/simulation" className="rounded px-2 py-1 text-slate-700 hover:bg-slate-100">
            Simulation
          </Link>
          {user ? (
            <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
              <span className="text-slate-600">
                {user.fullName} ({user.roles.join(', ')})
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-100"
              >
                Logout
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="rounded bg-slate-900 px-3 py-1 text-white hover:bg-slate-800"
            >
              Sign In
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

