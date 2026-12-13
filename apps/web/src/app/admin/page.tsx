'use client';

import { AmbulanceView, PaginatedResult } from '@smart-ambulance/contracts';
import { useQuery } from '@tanstack/react-query';
import { NavHeader } from '@/components/nav-header';
import { apiFetch } from '@/lib/api';

export default function AdminPage() {
  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () =>
      apiFetch<PaginatedResult<{ id: string; email: string; fullName: string; isActive: boolean; roles: { role: string }[] }>>('/users?page=1&pageSize=25'),
  });

  const ambulancesQuery = useQuery({
    queryKey: ['admin-ambulances'],
    queryFn: () => apiFetch<PaginatedResult<AmbulanceView>>('/ambulances?page=1&pageSize=25'),
  });

  const healthQuery = useQuery({
    queryKey: ['admin-health'],
    queryFn: () => apiFetch<{ status: string; checks: Record<string, string> }>('/health/ready'),
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <NavHeader title="System Administration" />
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">System Health</h1>
          <p className="mt-1 text-xs text-slate-600">
            Admin role manages accounts, ambulances, hospitals, and infrastructure health without
            unrestricted access to clinical patient observation notes.
          </p>
          <pre className="mt-3 rounded bg-slate-900 p-3 text-xs text-slate-100">
            {JSON.stringify(healthQuery.data ?? { status: 'loading' }, null, 2)}
          </pre>
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Registered Users</h2>
            {usersQuery.isError && <p className="mt-2 text-xs text-red-700">Sign in as Admin to view users.</p>}
            <ul className="mt-3 space-y-2 text-xs">
              {usersQuery.data?.items.map((u) => (
                <li key={u.id} className="flex justify-between border-b border-slate-100 pb-1">
                  <span>
                    {u.fullName} ({u.email})
                  </span>
                  <span className="font-semibold">{u.roles.map((r) => r.role).join(', ')}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Registered Ambulances</h2>
            <ul className="mt-3 space-y-2 text-xs">
              {ambulancesQuery.data?.items.map((a) => (
                <li key={a.id} className="flex justify-between border-b border-slate-100 pb-1">
                  <span>
                    {a.callSign} ({a.plateNumber})
                  </span>
                  <span className="font-semibold">{a.status}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}

