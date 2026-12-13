'use client';

import { AmbulanceView, PaginatedResult } from '@smart-ambulance/contracts';
import { Role } from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form-controls';
import { AlertBanner, StatusBadge } from '@/components/ui/status-indicators';
import { useToast } from '@/components/ui/toast';
import { ApiClientError, apiFetch } from '@/lib/api';
import { useTranslation } from '@/lib/i18n';
import { presentAmbulanceStatus } from '@/lib/presentation';

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  roles: { role: string }[];
}

interface HospitalRow {
  id: string;
  code: string;
  name: string;
  address: string;
  facilities: string[];
}

interface ConfigRow {
  key: string;
  value: unknown;
  description: string;
  updatedAt: string;
}

export default function AdminPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { dict } = useTranslation();
  const [userSearch, setUserSearch] = useState('');

  // Create Staff User
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('DemoPass123!');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<Role>(Role.CREW);

  // Register Ambulance
  const [callSign, setCallSign] = useState('');
  const [plateNumber, setPlateNumber] = useState('');

  // Register Hospital
  const [hospCode, setHospCode] = useState('');
  const [hospName, setHospName] = useState('');
  const [hospAddr, setHospAddr] = useState('');

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<PaginatedResult<AdminUserRow>>('/users?page=1&pageSize=50'),
  });

  const ambulancesQuery = useQuery({
    queryKey: ['admin-ambulances'],
    queryFn: () => apiFetch<PaginatedResult<AmbulanceView>>('/ambulances?page=1&pageSize=50'),
  });

  const hospitalsQuery = useQuery({
    queryKey: ['admin-hospitals'],
    queryFn: () => apiFetch<HospitalRow[]>('/hospitals'),
  });

  const configQuery = useQuery({
    queryKey: ['admin-config'],
    queryFn: () => apiFetch<{ items: ConfigRow[] }>('/configuration'),
  });

  const healthQuery = useQuery({
    queryKey: ['admin-health'],
    queryFn: () => apiFetch<{ status: string; checks: Record<string, string> }>('/health/ready'),
  });

  const createUserMutation = useMutation({
    mutationFn: () =>
      apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify({
          email: newEmail,
          password: newPassword,
          fullName: newName,
          role: newRole,
        }),
      }),
    onSuccess: () => {
      setNewEmail('');
      setNewName('');
      pushToast('Staff account created.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const toggleUserMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/users/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => {
      pushToast('User status updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const createAmbulanceMutation = useMutation({
    mutationFn: () =>
      apiFetch('/ambulances', {
        method: 'POST',
        body: JSON.stringify({
          callSign,
          plateNumber,
          baseLatitude: 12.9716,
          baseLongitude: 77.5946,
          capabilities: ['BASIC_LIFE_SUPPORT'],
        }),
      }),
    onSuccess: () => {
      setCallSign('');
      setPlateNumber('');
      pushToast('Ambulance registered.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-ambulances'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const createHospitalMutation = useMutation({
    mutationFn: () =>
      apiFetch('/hospitals', {
        method: 'POST',
        body: JSON.stringify({
          code: hospCode,
          name: hospName,
          address: hospAddr,
          latitude: 12.9716,
          longitude: 77.5946,
          facilities: ['ED', 'ICU'],
        }),
      }),
    onSuccess: () => {
      setHospCode('');
      setHospName('');
      setHospAddr('');
      pushToast('Hospital onboarded.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-hospitals'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const filteredUsers =
    usersQuery.data?.items.filter(
      (u) =>
        !userSearch.trim() ||
        u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
        u.email.toLowerCase().includes(userSearch.toLowerCase()),
    ) ?? [];

  return (
    <div className="min-h-screen bg-surface-app pb-10">
      <NavHeader title={dict.adminPortalTitle} />
      <main id="main-content" className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <section className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm">
          <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
            {dict.adminHealthHeading}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Admin role manages accounts, ambulances, hospitals, and configuration without
            unrestricted access to clinical patient observation notes.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-[10px] bg-slate-900 p-4 text-xs text-slate-100">
            {JSON.stringify(healthQuery.data ?? { status: 'loading' }, null, 2)}
          </pre>
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Users Management */}
          <section className="min-w-0 rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-ink-primary">{dict.adminUsersHeading}</h2>
            {usersQuery.isError && (
              <AlertBanner
                tone="warning"
                title="Admin Sign-In Required"
                description="Sign in as System Admin (`admin@demo.local`) to manage users."
              />
            )}
            <Input
              id="admin-user-search"
              label="Filter Users"
              placeholder="Search name or email..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />
            <div className="max-h-60 overflow-y-auto space-y-2 text-xs">
              {filteredUsers.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border pb-2"
                >
                  <div>
                    <div className="font-semibold text-ink-primary">
                      {u.fullName} ({u.email})
                    </div>
                    <div className="text-ink-muted">{u.roles.map((r) => r.role).join(', ')}</div>
                  </div>
                  <Button
                    size="sm"
                    variant={u.isActive ? 'secondary' : 'success'}
                    onClick={() => toggleUserMutation.mutate({ id: u.id, isActive: !u.isActive })}
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              ))}
            </div>

            <div className="border-t border-surface-border pt-4 space-y-3">
              <div className="text-xs font-bold text-ink-primary">Create Staff Account</div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  id="new-u-name"
                  label="Full Name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <Input
                  id="new-u-email"
                  label="Email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                />
                <Input
                  id="new-u-pass"
                  label="Password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <Select
                  id="new-u-role"
                  label="Role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as Role)}
                >
                  {Object.values(Role).map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                variant="primary"
                size="md"
                disabled={!newEmail.trim() || !newName.trim()}
                loading={createUserMutation.isPending}
                onClick={() => createUserMutation.mutate()}
              >
                Create Account
              </Button>
            </div>
          </section>

          {/* Ambulances Management */}
          <section className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-ink-primary">{dict.adminAmbulancesHeading}</h2>
            <div className="max-h-60 overflow-y-auto space-y-2 text-xs">
              {ambulancesQuery.data?.items.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between border-b border-surface-border pb-2"
                >
                  <div>
                    <div className="font-semibold text-ink-primary">
                      {a.callSign} ({a.plateNumber})
                    </div>
                    <div className="text-ink-muted">{a.capabilities.join(', ')}</div>
                  </div>
                  <StatusBadge {...presentAmbulanceStatus(a.status, dict)} />
                </div>
              ))}
            </div>

            <div className="border-t border-surface-border pt-4 space-y-3">
              <div className="text-xs font-bold text-ink-primary">Register New Ambulance</div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  id="amb-callsign"
                  label="Call Sign"
                  placeholder="AMB-DELTA-04"
                  value={callSign}
                  onChange={(e) => setCallSign(e.target.value)}
                />
                <Input
                  id="amb-plate"
                  label="Plate Number"
                  placeholder="KA-01-SA-0004"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                />
              </div>
              <Button
                variant="primary"
                size="md"
                disabled={!callSign.trim() || !plateNumber.trim()}
                loading={createAmbulanceMutation.isPending}
                onClick={() => createAmbulanceMutation.mutate()}
              >
                Register Ambulance
              </Button>
            </div>
          </section>

          {/* Hospitals Onboarding */}
          <section className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-ink-primary">Registered Partner Hospitals</h2>
            <div className="max-h-52 overflow-y-auto space-y-2 text-xs">
              {hospitalsQuery.data?.map((h) => (
                <div key={h.id} className="border-b border-surface-border pb-2">
                  <div className="font-semibold text-ink-primary">
                    {h.name} ({h.code})
                  </div>
                  <div className="text-ink-muted">{h.facilities.join(', ')}</div>
                </div>
              ))}
            </div>
            <div className="border-t border-surface-border pt-4 space-y-2">
              <div className="text-xs font-bold text-ink-primary">Onboard Partner Hospital</div>
              <div className="grid gap-2 sm:grid-cols-3">
                <Input
                  id="h-code"
                  label="Code"
                  placeholder="HOSP-NORTH"
                  value={hospCode}
                  onChange={(e) => setHospCode(e.target.value)}
                />
                <Input
                  id="h-name"
                  label="Hospital Name"
                  value={hospName}
                  onChange={(e) => setHospName(e.target.value)}
                />
                <Input
                  id="h-addr"
                  label="Address"
                  value={hospAddr}
                  onChange={(e) => setHospAddr(e.target.value)}
                />
              </div>
              <Button
                variant="healthcare"
                size="md"
                disabled={!hospCode.trim() || !hospName.trim() || !hospAddr.trim()}
                loading={createHospitalMutation.isPending}
                onClick={() => createHospitalMutation.mutate()}
              >
                Register Hospital
              </Button>
            </div>
          </section>

          {/* Operational Settings */}
          <section className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm space-y-3">
            <h2 className="text-lg font-bold text-ink-primary">Operational Settings</h2>
            <p className="text-xs text-ink-secondary">
              Simulation controls remain isolated in `/simulation` (development-only) and do not
              alter production configuration records.
            </p>
            {configQuery.data?.items.length === 0 && (
              <p className="text-xs text-ink-muted">Using default environment SLA windows (30s driver offer, 60s hospital ack, 15s GPS stale).</p>
            )}
            <div className="space-y-2 text-xs">
              {configQuery.data?.items.map((cfg) => (
                <div
                  key={cfg.key}
                  className="flex justify-between rounded-[8px] border border-surface-border bg-surface-app p-2.5"
                >
                  <div>
                    <div className="font-bold text-ink-primary">{cfg.key}</div>
                    <div className="text-ink-muted">{cfg.description}</div>
                  </div>
                  <code className="font-mono font-semibold text-brand-primary">
                    {JSON.stringify(cfg.value)}
                  </code>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
