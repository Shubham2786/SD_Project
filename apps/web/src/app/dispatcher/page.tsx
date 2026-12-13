'use client';

import { AmbulanceView, EmergencyView, PaginatedResult } from '@smart-ambulance/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { MapMarker, OperationalMap } from '@/components/operational-map';
import { ApiClientError, apiFetch } from '@/lib/api';
import { useRealtimeSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/auth-store';

export default function DispatcherPage() {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const [selectedEmergency, setSelectedEmergency] = useState<EmergencyView | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [manualAmbulanceId, setManualAmbulanceId] = useState('');
  const [tab, setTab] = useState<'queue' | 'audit' | 'health'>('queue');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const { status: wsStatus } = useRealtimeSocket(
    accessToken,
    ['dispatcher:DEFAULT'],
    () => {
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-ambulances'] });
    },
  );

  const emergenciesQuery = useQuery({
    queryKey: ['dispatcher-emergencies'],
    queryFn: () => apiFetch<PaginatedResult<EmergencyView>>('/emergencies?page=1&pageSize=50'),
    refetchInterval: 5000,
  });

  const ambulancesQuery = useQuery({
    queryKey: ['dispatcher-ambulances'],
    queryFn: () => apiFetch<PaginatedResult<AmbulanceView>>('/ambulances?page=1&pageSize=100'),
    refetchInterval: 5000,
  });

  const auditQuery = useQuery({
    queryKey: ['dispatcher-audit'],
    queryFn: () =>
      apiFetch<PaginatedResult<{ id: string; action: string; actorRole: string; resourceType: string; createdAt: string; overrideReason?: string }>>('/audit?page=1&pageSize=25'),
    enabled: tab === 'audit',
  });

  const healthQuery = useQuery({
    queryKey: ['dispatcher-health'],
    queryFn: () => apiFetch<{ status: string; checks: Record<string, string>; timestamp: string }>('/health/ready'),
    enabled: tab === 'health',
  });

  const autoAllocateMutation = useMutation({
    mutationFn: (emergencyId: string) =>
      apiFetch<{ allocated: boolean; reason?: string }>(`/emergencies/${emergencyId}/allocate`, {
        method: 'POST',
        body: JSON.stringify({ strategy: 'LOWEST_ETA' }),
      }),
    onSuccess: (res) => {
      setActionMsg(res.allocated ? 'Ambulance reserved via two-stage allocator.' : `Not allocated: ${res.reason}`);
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-ambulances'] });
    },
    onError: (e: ApiClientError) => setActionMsg(e.message),
  });

  const manualAssignMutation = useMutation({
    mutationFn: (emg: EmergencyView) =>
      apiFetch(`/emergencies/${emg.id}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          ambulanceId: manualAmbulanceId,
          expectedVersion: emg.version,
          reason: overrideReason || 'Dispatcher manual allocation',
        }),
      }),
    onSuccess: () => {
      setActionMsg('Manual ambulance reservation committed.');
      setSelectedEmergency(null);
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-ambulances'] });
    },
    onError: (e: ApiClientError) => setActionMsg(e.message),
  });

  const overrideMutation = useMutation({
    mutationFn: ({
      emg,
      action,
      approveCancellation,
    }: {
      emg: EmergencyView;
      action: 'FORCE_CANCEL' | 'REASSIGN_AMBULANCE' | 'RESOLVE_CANCELLATION_REQUEST';
      approveCancellation?: boolean;
    }) =>
      apiFetch(`/emergencies/${emg.id}/override`, {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: emg.version,
          reason: overrideReason || 'Dispatcher operational resolution',
          action,
          approveCancellation,
        }),
      }),
    onSuccess: () => {
      setActionMsg('Dispatcher override committed and audited.');
      setSelectedEmergency(null);
      setOverrideReason('');
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-ambulances'] });
    },
    onError: (e: ApiClientError) => setActionMsg(e.message),
  });

  const markers: MapMarker[] = [
    ...(emergenciesQuery.data?.items
      .filter((e) => e.status !== 'COMPLETED' && e.status !== 'CANCELLED')
      .map(
        (e): MapMarker => ({
          id: e.id,
          latitude: e.latitude,
          longitude: e.longitude,
          label: `${e.emergencyType} (${e.status})`,
          kind: 'EMERGENCY',
        }),
      ) ?? []),
    ...(ambulancesQuery.data?.items
      .filter((a) => a.latitude !== null && a.longitude !== null)
      .map(
        (a): MapMarker => ({
          id: a.id,
          latitude: a.latitude!,
          longitude: a.longitude!,
          label: `${a.callSign} (${a.status})`,
          kind: 'AMBULANCE',
          stale: a.isLocationStale,
        }),
      ) ?? []),
  ];

  const escalations =
    emergenciesQuery.data?.items.filter((e) => e.escalationRequired || e.cancellationRequested) ?? [];

  return (
    <div className="min-h-screen bg-slate-50">
      <NavHeader title="Dispatcher Operations Console" wsStatus={wsStatus} />
      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex gap-2">
            {(['queue', 'audit', 'health'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded px-3 py-1.5 text-xs font-semibold uppercase ${
                  tab === t ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          {actionMsg && (
            <div className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800">
              {actionMsg}
            </div>
          )}
        </div>

        {tab === 'queue' && (
          <>
            {escalations.length > 0 && (
              <section className="rounded-lg border border-amber-300 bg-amber-50 p-4">
                <h2 className="text-sm font-bold text-amber-950">
                  Escalation &amp; Exception Queue ({escalations.length})
                </h2>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {escalations.map((e) => (
                    <div key={e.id} className="rounded border border-amber-200 bg-white p-3 text-xs">
                      <div className="font-semibold">
                        {e.emergencyType} · {e.status} · v{e.version}
                      </div>
                      <div className="text-amber-900">
                        {e.escalationReason ?? 'Cancellation / coordination review required'}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <OperationalMap markers={markers} />

            <div className="grid gap-6 lg:grid-cols-3">
              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
                <h2 className="text-sm font-bold text-slate-900">Active &amp; Recent Emergencies</h2>
                {emergenciesQuery.isLoading && <p className="mt-3 text-xs text-slate-500">Loading...</p>}
                {emergenciesQuery.isError && (
                  <p className="mt-3 text-xs text-red-700">
                    Sign in as Dispatcher to view operational emergencies.
                  </p>
                )}
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2">Category</th>
                        <th className="py-2">State</th>
                        <th className="py-2">Flags</th>
                        <th className="py-2">Unit</th>
                        <th className="py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {emergenciesQuery.data?.items.map((e) => (
                        <tr key={e.id} className="border-b border-slate-100">
                          <td className="py-2 font-medium">
                            {e.emergencyType}
                            <div className="text-[11px] text-slate-500">{e.id.slice(0, 8)} · P{e.basePriority}</div>
                          </td>
                          <td className="py-2">
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">{e.status}</span>
                            <span className="ml-1 text-slate-500">v{e.version}</span>
                          </td>
                          <td className="py-2">
                            {e.escalationRequired && (
                              <span className="mr-1 rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">ESCALATED</span>
                            )}
                            {e.suspectedDuplicateOfId && (
                              <span className="mr-1 rounded bg-purple-100 px-1.5 py-0.5 text-purple-900">DUP_FLAG</span>
                            )}
                            {e.cancellationRequested && (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-900">CANCEL_REQ</span>
                            )}
                          </td>
                          <td className="py-2">{e.activeAssignment?.ambulanceCallSign ?? '—'}</td>
                          <td className="py-2 space-x-1">
                            {e.status === 'QUEUED' && (
                              <button
                                type="button"
                                onClick={() => autoAllocateMutation.mutate(e.id)}
                                className="rounded bg-slate-900 px-2 py-1 text-white hover:bg-slate-800"
                              >
                                Allocate
                              </button>
                            )}
                            {e.status !== 'COMPLETED' && e.status !== 'CANCELLED' && (
                              <button
                                type="button"
                                onClick={() => setSelectedEmergency(e)}
                                className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
                              >
                                Manage
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-sm font-bold text-slate-900">Ambulances &amp; GPS Freshness</h2>
                <div className="mt-3 space-y-2">
                  {ambulancesQuery.data?.items.map((a) => (
                    <div key={a.id} className="rounded border border-slate-200 p-2.5 text-xs">
                      <div className="flex items-center justify-between font-semibold">
                        <span>{a.callSign}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5">{a.status}</span>
                      </div>
                      <div className="mt-1 text-slate-600">Caps: {a.capabilities.join(', ')}</div>
                      <div className={`mt-1 ${a.isLocationStale ? 'font-semibold text-amber-800' : 'text-slate-500'}`}>
                        GPS: {a.isLocationStale ? 'STALE DATA WARNING' : 'Fresh'} ·{' '}
                        {a.lastLocationAt ? new Date(a.lastLocationAt).toLocaleTimeString() : 'Never'}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {selectedEmergency && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg">
                  <h3 className="text-base font-bold text-slate-900">
                    Dispatcher Intervention ({selectedEmergency.id.slice(0, 8)})
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">
                    State: {selectedEmergency.status} · Version: {selectedEmergency.version}
                  </p>

                  <div className="mt-4 space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Mandatory Audit Reason
                      </label>
                      <input
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        placeholder="Explain operational override decision"
                        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>

                    {selectedEmergency.status === 'QUEUED' && (
                      <div className="space-y-2 border-t border-slate-200 pt-3">
                        <label className="block text-xs font-medium text-slate-700">
                          Manual Ambulance Selection
                        </label>
                        <select
                          value={manualAmbulanceId}
                          onChange={(e) => setManualAmbulanceId(e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                        >
                          <option value="">Select an available ambulance...</option>
                          {ambulancesQuery.data?.items
                            .filter((a) => a.status === 'AVAILABLE')
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.callSign} ({a.capabilities.join(', ')})
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          disabled={!manualAmbulanceId}
                          onClick={() => manualAssignMutation.mutate(selectedEmergency)}
                          className="w-full rounded bg-blue-700 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          Assign Selected Ambulance
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3">
                      <button
                        type="button"
                        onClick={() =>
                          overrideMutation.mutate({
                            emg: selectedEmergency,
                            action: 'REASSIGN_AMBULANCE',
                          })
                        }
                        className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-100"
                      >
                        Release &amp; Requeue
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          overrideMutation.mutate({
                            emg: selectedEmergency,
                            action: 'FORCE_CANCEL',
                          })
                        }
                        className="rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                      >
                        Force Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedEmergency(null)}
                        className="ml-auto rounded border border-slate-300 px-3 py-1.5 text-xs"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'audit' && (
          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Append-Only Audit Trail</h2>
            <div className="mt-3 space-y-2 text-xs">
              {auditQuery.data?.items.map((ev) => (
                <div key={ev.id} className="flex items-center justify-between border-b border-slate-100 py-1.5">
                  <div>
                    <span className="font-semibold">{ev.action}</span> · {ev.resourceType} ({ev.actorRole})
                    {ev.overrideReason && <span className="ml-2 text-amber-800">Reason: {ev.overrideReason}</span>}
                  </div>
                  <span className="text-slate-500">{new Date(ev.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === 'health' && (
          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm text-xs">
            <h2 className="text-sm font-bold text-slate-900">Readiness Probe</h2>
            <pre className="mt-3 rounded bg-slate-900 p-3 text-slate-100">
              {JSON.stringify(healthQuery.data ?? {}, null, 2)}
            </pre>
          </section>
        )}
      </main>
    </div>
  );
}

