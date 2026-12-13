'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form-controls';
import { AlertBanner } from '@/components/ui/status-indicators';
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
    <div className="min-h-screen bg-surface-app pb-10">
      <NavHeader title="System Design Simulation Playground (Dev Only)" />
      <main id="main-content" className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <AlertBanner
          tone="warning"
          title="DEVELOPMENT-ONLY SIMULATION CONTROLS"
          description="Isolated from operational dispatch and disabled in production environments."
        />

        <section className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm">
          <h1 className="text-xl font-bold text-ink-primary">
            Concurrency &amp; Invariant Verification Playground
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Executes real concurrent SOS submissions and two-stage atomic PostgreSQL allocations,
            then verifies database partial unique indexes and capacity constraints.
          </p>

          <div className="mt-4 flex flex-wrap items-end gap-4">
            <div className="w-56">
              <Input
                id="burst-count"
                label="Simultaneous SOS Burst Size (1–100)"
                type="number"
                min={1}
                max={100}
                value={burstCount}
                onChange={(e) => setBurstCount(Number(e.target.value))}
              />
            </div>

            <Button
              variant="primary"
              size="touch"
              loading={burstMutation.isPending}
              onClick={() => burstMutation.mutate()}
            >
              {burstMutation.isPending ? 'Running Concurrent Burst...' : 'Run Concurrent SOS Burst'}
            </Button>
          </div>

          {burstMutation.isError && (
            <p className="mt-3 text-xs text-brand-emergency">
              {(burstMutation.error as ApiClientError)?.message}
            </p>
          )}

          {burstMutation.data && (
            <div className="mt-5 rounded-[10px] border border-surface-border bg-surface-app p-4 text-xs">
              <div className="font-bold text-ink-primary">Measured Execution Results</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                <div>Requests: {burstMutation.data.requestedCount}</div>
                <div>Reserved: {burstMutation.data.allocatedCount}</div>
                <div>Queued/Escalated: {burstMutation.data.queuedOrEscalatedCount}</div>
                <div>Elapsed: {burstMutation.data.durationMs} ms</div>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm">
          <h2 className="text-base font-bold text-ink-primary">Live PostgreSQL Invariant Check</h2>
          {invariantsQuery.isError && (
            <p className="mt-2 text-xs text-brand-emergency">
              Sign in as Dispatcher or Admin in development mode to run invariant audits.
            </p>
          )}
          {invariantsQuery.data && (
            <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-[8px] border border-surface-border bg-surface-app p-3">
                Double-Booked Ambulances: <strong>{invariantsQuery.data.doubleBookedAmbulances}</strong>
              </div>
              <div className="rounded-[8px] border border-surface-border bg-surface-app p-3">
                Double-Assigned Emergencies:{' '}
                <strong>{invariantsQuery.data.doubleAssignedEmergencies}</strong>
              </div>
              <div className="rounded-[8px] border border-surface-border bg-surface-app p-3">
                Double Hospital Reservations:{' '}
                <strong>{invariantsQuery.data.doubleHospitalReservations}</strong>
              </div>
              <div className="rounded-[8px] border border-surface-border bg-surface-app p-3">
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
