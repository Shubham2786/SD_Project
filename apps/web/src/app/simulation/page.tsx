'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { ApiClientError, apiFetch } from '@/lib/api';

interface InvariantReport {
  checkedAt: string;
  doubleBookedAmbulances: number;
  doubleAssignedEmergencies: number;
  doubleHospitalReservations: number;
  negativeOrOverbookedCapacities: number;
  allInvariantsHold: boolean;
}

export default function SimulationPlaygroundPage() {
  const [burstCount, setBurstCount] = useState(20);

  const invariantsQuery = useQuery({
    queryKey: ['sim-invariants'],
    queryFn: () => apiFetch<InvariantReport>('/simulation/invariants'),
  });

  const burstMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        scenario: string;
        requestedCount: number;
        allocatedCount: number;
        queuedOrEscalatedCount: number;
        durationMs: number;
        invariants: InvariantReport;
      }>('/simulation/scenarios/concurrent-sos', {
        method: 'POST',
        body: JSON.stringify({ count: burstCount }),
      }),
    onSuccess: () => void invariantsQuery.refetch(),
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <NavHeader title="System Design Simulation Playground (Dev Only)" />
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            Concurrency &amp; Invariant Verification Playground
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Executes real concurrent SOS submissions and two-stage atomic PostgreSQL allocations,
            then verifies database partial unique indexes and capacity constraints.
          </p>

          <div className="mt-4 flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Simultaneous SOS Burst Size (1–100)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={burstCount}
                onChange={(e) => setBurstCount(Number(e.target.value))}
                className="mt-1 w-40 rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="button"
              disabled={burstMutation.isPending}
              onClick={() => burstMutation.mutate()}
              className="rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {burstMutation.isPending ? 'Running Concurrent Burst...' : 'Run Concurrent SOS Burst'}
            </button>
          </div>

          {burstMutation.isError && (
            <p className="mt-3 text-xs text-red-700">
              {(burstMutation.error as ApiClientError)?.message}
            </p>
          )}

          {burstMutation.data && (
            <div className="mt-5 rounded border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="font-bold text-slate-900">Measured Execution Results</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                <div>Requests: {burstMutation.data.requestedCount}</div>
                <div>Reserved: {burstMutation.data.allocatedCount}</div>
                <div>Queued/Escalated: {burstMutation.data.queuedOrEscalatedCount}</div>
                <div>Elapsed: {burstMutation.data.durationMs} ms</div>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Live PostgreSQL Invariant Check</h2>
          {invariantsQuery.isError && (
            <p className="mt-2 text-xs text-red-700">
              Sign in as Dispatcher or Admin in development mode to run invariant audits.
            </p>
          )}
          {invariantsQuery.data && (
            <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded border border-slate-200 p-3">
                Double-Booked Ambulances: <strong>{invariantsQuery.data.doubleBookedAmbulances}</strong>
              </div>
              <div className="rounded border border-slate-200 p-3">
                Double-Assigned Emergencies:{' '}
                <strong>{invariantsQuery.data.doubleAssignedEmergencies}</strong>
              </div>
              <div className="rounded border border-slate-200 p-3">
                Double Hospital Reservations:{' '}
                <strong>{invariantsQuery.data.doubleHospitalReservations}</strong>
              </div>
              <div className="rounded border border-slate-200 p-3">
                Negative/Overbooked Capacities:{' '}
                <strong>{invariantsQuery.data.negativeOrOverbookedCapacities}</strong>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

