'use client';

import { AuthTokenResponse } from '@smart-ambulance/contracts';
import { Role } from '@smart-ambulance/types';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { ApiClientError, apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';

const DEMO_ACCOUNTS = [
  { label: 'Patient', email: 'patient@demo.local' },
  { label: 'Dispatcher', email: 'dispatcher@demo.local' },
  { label: 'Hospital Staff', email: 'hospital@demo.local' },
  { label: 'System Admin', email: 'admin@demo.local' },
  { label: 'Crew-1', email: 'crew1@demo.local' },
];

export default function LoginPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('dispatcher@demo.local');
  const [password, setPassword] = useState('DemoPass123!');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  const routeByRole = (roles: Role[]) => {
    if (roles.includes(Role.DISPATCHER)) return '/dispatcher';
    if (roles.includes(Role.HOSPITAL_STAFF)) return '/hospital';
    if (roles.includes(Role.ADMIN)) return '/admin';
    return '/sos';
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data =
        mode === 'login'
          ? await apiFetch<AuthTokenResponse>('/auth/login', {
              method: 'POST',
              body: JSON.stringify({ email, password, clientType: 'web' }),
            })
          : await apiFetch<AuthTokenResponse>('/auth/register', {
              method: 'POST',
              body: JSON.stringify({ email, password, fullName }),
            });
      setSession(data.user, data.accessToken);
      setRedirecting(true);
      router.push(routeByRole(data.user.roles));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reach API server');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <NavHeader title="Authentication" />
      <main className="mx-auto max-w-md px-6 py-10">
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900">
              {mode === 'login' ? 'Sign In' : 'Patient Registration'}
            </h1>
            <button
              type="button"
              onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              {mode === 'login' ? 'Create Patient Account' : 'Back to Sign In'}
            </button>
          </div>

          {mode === 'login' && (
            <div className="mt-4">
              <p className="text-xs font-medium text-slate-600">Demo Simulation Accounts (Password: DemoPass123!):</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword('DemoPass123!');
                    }}
                    className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs text-slate-800 hover:bg-slate-100"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={onSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-700" htmlFor="fullName">
                  Full Name
                </label>
                <input
                  id="fullName"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {error && (
              <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || redirecting}
              className="w-full rounded bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {redirecting
                ? 'Signed in! Opening portal...'
                : loading
                  ? 'Signing in...'
                  : mode === 'login'
                    ? 'Sign In'
                    : 'Register & Sign In'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

