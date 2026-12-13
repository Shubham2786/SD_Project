'use client';

import {
  EmergencyView,
  HospitalCapacityBucketView,
  PaginatedResult,
} from '@smart-ambulance/contracts';
import { HospitalResourceType } from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, Building2, CheckCircle2, Clock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { Button } from '@/components/ui/button';
import { CapacityStepper } from '@/components/ui/form-controls';
import {
  AlertBanner,
  DataFreshnessBadge,
  EmergencyTypeChip,
  StatusBadge,
} from '@/components/ui/status-indicators';
import { useToast } from '@/components/ui/toast';
import { ApiClientError, apiFetch } from '@/lib/api';
import { useTranslation } from '@/lib/i18n';
import { presentEmergencyStatus, presentReservationStatus } from '@/lib/presentation';
import { useRealtimeSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/auth-store';

interface HospitalRow {
  id: string;
  code: string;
  name: string;
  facilities: string[];
  capacities: HospitalCapacityBucketView[];
}

const KNOWN_FACILITIES = ['ED', 'ICU', 'TRAUMA', 'CT_SCAN', 'CARDIAC_CATH', 'MATERNITY'];

export default function HospitalStaffPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { dict } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const prevPendingCountRef = useRef(0);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const hospitalsQuery = useQuery({
    queryKey: ['hospitals-list'],
    queryFn: () => apiFetch<HospitalRow[]>('/hospitals'),
    refetchInterval: 5000,
  });

  const casesQuery = useQuery({
    queryKey: ['hospital-cases'],
    queryFn: () => apiFetch<PaginatedResult<EmergencyView>>('/emergencies?page=1&pageSize=25'),
    refetchInterval: 5000,
  });

  const myHospital =
    hospitalsQuery.data?.find((h) => h.id === user?.hospitalId) ?? hospitalsQuery.data?.[0];

  const { status: wsStatus } = useRealtimeSocket(
    accessToken,
    myHospital ? [`hospital:${myHospital.id}`] : [],
    () => {
      void queryClient.invalidateQueries({ queryKey: ['hospital-cases'] });
      void queryClient.invalidateQueries({ queryKey: ['hospitals-list'] });
    },
  );

  const incomingCases = casesQuery.data?.items ?? [];
  const pendingReservations = incomingCases.filter(
    (c) => c.activeHospitalReservation?.status === 'PENDING_ACKNOWLEDGMENT',
  );
  const otherCases = incomingCases.filter(
    (c) => c.activeHospitalReservation?.status !== 'PENDING_ACKNOWLEDGMENT',
  );

  // Optional accessible sound cue on new urgent reservation (never sound-only)
  useEffect(() => {
    if (pendingReservations.length > prevPendingCountRef.current && soundEnabled) {
      try {
        const AudioCtx = window.AudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 660;
          gain.gain.value = 0.08;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.18);
        }
      } catch {
        // Ignore audio context block
      }
    }
    prevPendingCountRef.current = pendingReservations.length;
  }, [pendingReservations.length, soundEnabled]);

  const capacityMutation = useMutation({
    mutationFn: (bucket: {
      hospitalId: string;
      resourceType: HospitalResourceType;
      version: number;
      totalCapacity: number;
      occupiedCapacity: number;
      unavailableCapacity: number;
    }) =>
      apiFetch(`/hospitals/${bucket.hospitalId}/capacity`, {
        method: 'PATCH',
        body: JSON.stringify({
          expectedVersion: bucket.version,
          resourceType: bucket.resourceType,
          totalCapacity: bucket.totalCapacity,
          occupiedCapacity: bucket.occupiedCapacity,
          unavailableCapacity: bucket.unavailableCapacity,
        }),
      }),
    onSuccess: () => {
      const msg = 'Capacity bucket updated safely (active reservations preserved).';
      setFeedback(msg);
      pushToast(msg, 'success');
      void queryClient.invalidateQueries({ queryKey: ['hospitals-list'] });
    },
    onError: (e: ApiClientError) => {
      setFeedback(e.message);
      pushToast(e.message, 'emergency');
    },
  });

  const facilitiesMutation = useMutation({
    mutationFn: ({ hospitalId, facilities }: { hospitalId: string; facilities: string[] }) =>
      apiFetch(`/hospitals/${hospitalId}/facilities`, {
        method: 'PATCH',
        body: JSON.stringify({ facilities }),
      }),
    onSuccess: () => {
      pushToast('Hospital facilities updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['hospitals-list'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const resActionMutation = useMutation({
    mutationFn: ({
      id,
      version,
      action,
    }: {
      id: string;
      version: number;
      action: 'accept' | 'reject';
    }) =>
      apiFetch(`/hospital-reservations/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: version,
          reason: action === 'reject' ? 'Staff rejected capacity reservation' : undefined,
        }),
      }),
    onSuccess: () => {
      const msg = 'Hospital reservation updated.';
      setFeedback(msg);
      pushToast(msg, 'success');
      void queryClient.invalidateQueries({ queryKey: ['hospital-cases'] });
      void queryClient.invalidateQueries({ queryKey: ['hospitals-list'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const handoverAckMutation = useMutation({
    mutationFn: ({ tripId, version }: { tripId: string; version: number }) =>
      apiFetch(`/trips/${tripId}/handover`, {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: version,
          reason: 'Hospital staff acknowledged arrival',
        }),
      }),
    onSuccess: () => {
      const msg = 'Patient handover acknowledged.';
      setFeedback(msg);
      pushToast(msg, 'success');
      void queryClient.invalidateQueries({ queryKey: ['hospital-cases'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const renderCaseCard = (emg: EmergencyView, urgent: boolean) => {
    const res = emg.activeHospitalReservation;
    const secLeft = res
      ? Math.max(0, Math.ceil((new Date(res.expiresAt).getTime() - nowMs) / 1000))
      : 0;
    const statusPres = presentEmergencyStatus(emg.status, dict);

    return (
      <article
        key={emg.id}
        className={`rounded-[12px] border p-4 text-xs shadow-sm space-y-3 ${
          urgent
            ? 'border-brand-warning bg-brand-warningSoft/50'
            : 'border-surface-border bg-surface-card'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <EmergencyTypeChip category={emg.emergencyType} dict={dict} />
            <span className="font-mono text-ink-muted">#{emg.id.slice(0, 8)}</span>
            <StatusBadge label={statusPres.label} tone={statusPres.tone} />
          </div>

          {res && (
            <div className="flex items-center gap-2">
              <StatusBadge {...presentReservationStatus(res.status, dict)} />
              {urgent && (
                <span className="inline-flex items-center gap-1 rounded bg-brand-emergencySoft px-2 py-0.5 font-bold text-brand-emergency">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  <span>{secLeft}s to respond</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-2 text-ink-secondary sm:grid-cols-2">
          <div>
            <strong>Unit:</strong> {emg.activeAssignment?.ambulanceCallSign ?? 'Assigned Unit'}
          </div>
          <div>
            <strong>Patient Note:</strong> {emg.patientNameHint ?? 'Identity withheld / emergency'}
          </div>
          {emg.latestObservation && (
            <div className="sm:col-span-2 rounded-[8px] border border-surface-border bg-surface-app p-2.5 text-ink-primary">
              <div>
                <strong>Observed Symptoms:</strong>{' '}
                {emg.latestObservation.observedSymptoms.join(', ')}
                {emg.latestObservation.patientAgeEstimate != null &&
                  ` · Approx Age ${emg.latestObservation.patientAgeEstimate}`}
              </div>
              {emg.latestObservation.notes && (
                <div className="mt-0.5 text-ink-secondary">Notes: {emg.latestObservation.notes}</div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {res?.status === 'PENDING_ACKNOWLEDGMENT' && (
            <>
              <Button
                variant="success"
                size="md"
                onClick={() =>
                  resActionMutation.mutate({
                    id: res.id,
                    version: res.version,
                    action: 'accept',
                  })
                }
              >
                {dict.hospitalAcceptResBtn}
              </Button>
              <Button
                variant="danger"
                size="md"
                onClick={() =>
                  resActionMutation.mutate({
                    id: res.id,
                    version: res.version,
                    action: 'reject',
                  })
                }
              >
                {dict.hospitalDeclineResBtn}
              </Button>
            </>
          )}

          {emg.trip && emg.status === 'ARRIVED_AT_HOSPITAL' && (
            <Button
              variant="healthcare"
              size="md"
              leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() =>
                handoverAckMutation.mutate({
                  tripId: emg.trip!.id,
                  version: emg.trip!.version,
                })
              }
            >
              {dict.hospitalAckHandoverBtn}
            </Button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-screen bg-surface-app pb-10">
      <NavHeader title={dict.hospitalPortalTitle} wsStatus={wsStatus} />
      <main id="main-content" className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {feedback && <AlertBanner tone="primary" title={dict.hospitalPortalTitle} description={feedback} />}

        {/* Pinned Urgent Incoming Reservations (H-01) */}
        <section className="rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
                {dict.hospitalUrgentAlertsTitle}
              </h1>
              <p className="mt-0.5 text-xs text-ink-secondary">
                {pendingReservations.length} urgent reservation(s) awaiting acknowledgment
              </p>
            </div>
            <Button
              variant={soundEnabled ? 'healthcare' : 'secondary'}
              size="sm"
              leftIcon={
                soundEnabled ? (
                  <Bell className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <BellOff className="h-4 w-4" aria-hidden="true" />
                )
              }
              onClick={() => setSoundEnabled((s) => !s)}
            >
              {soundEnabled ? dict.hospitalSoundOn : dict.hospitalSoundOff}
            </Button>
          </div>

          {casesQuery.isError && (
            <p className="mt-3 text-xs text-brand-emergency">
              Sign in as Hospital Staff to manage incoming reservations.
            </p>
          )}

          <div className="mt-4 space-y-3">
            {pendingReservations.map((emg) => renderCaseCard(emg, true))}
            {otherCases.map((emg) => renderCaseCard(emg, false))}
            {incomingCases.length === 0 && !casesQuery.isError && (
              <p className="text-sm text-ink-secondary">No active incoming cases assigned.</p>
            )}
          </div>
        </section>

        {/* Hospital Capacity & Facility Toggles (H-02) */}
        <section className="rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-brand-healthcare" aria-hidden="true" />
              <h2 className="text-lg font-bold text-ink-primary">
                {myHospital ? myHospital.name : 'Hospital Capacity Management'}
              </h2>
            </div>
            <p className="text-xs text-ink-secondary">
              Active reserved beds cannot be overwritten; lowering capacity below commitments flags a
              reconciliation conflict.
            </p>
          </div>

          {myHospital && (
            <div className="rounded-[10px] border border-surface-border bg-surface-app p-4 space-y-2">
              <div className="text-xs font-bold text-ink-primary">Available Partner Facilities</div>
              <div className="flex flex-wrap gap-2">
                {KNOWN_FACILITIES.map((fac) => {
                  const enabled = myHospital.facilities.includes(fac);
                  return (
                    <button
                      key={fac}
                      type="button"
                      aria-pressed={enabled}
                      disabled={facilitiesMutation.isPending}
                      onClick={() => {
                        const next = enabled
                          ? myHospital.facilities.filter((f) => f !== fac)
                          : [...myHospital.facilities, fac];
                        facilitiesMutation.mutate({ hospitalId: myHospital.id, facilities: next });
                      }}
                      className={`min-h-[36px] rounded-[8px] border px-3 py-1 text-xs font-semibold ${
                        enabled
                          ? 'border-[#0F766E] bg-brand-healthcareSoft text-brand-healthcare'
                          : 'border-surface-border bg-surface-card text-ink-secondary'
                      }`}
                    >
                      {fac} {enabled ? '✓' : '+'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            {myHospital?.capacities.map((bucket) => (
              <div
                key={bucket.id}
                className="rounded-[12px] border border-surface-border bg-surface-app p-4 text-xs space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink-primary">{bucket.resourceType}</span>
                  <DataFreshnessBadge lastUpdatedAt={bucket.lastUpdatedAt} />
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-[8px] border border-surface-border bg-surface-card p-2.5">
                  <div>
                    Reserved: <strong>{bucket.reservedCapacity}</strong>
                  </div>
                  <div className="font-bold text-brand-success">
                    Available: {bucket.availableCapacity}
                  </div>
                </div>

                {bucket.reconciliationConflict && (
                  <AlertBanner
                    tone="emergency"
                    title="RECONCILIATION CONFLICT"
                    description="Reported capacity is below active commitments."
                  />
                )}

                <div className="space-y-2">
                  <CapacityStepper
                    label="Total"
                    value={bucket.totalCapacity}
                    disabled={capacityMutation.isPending}
                    onChange={(val) =>
                      capacityMutation.mutate({
                        hospitalId: bucket.hospitalId,
                        resourceType: bucket.resourceType,
                        version: bucket.version,
                        totalCapacity: val,
                        occupiedCapacity: bucket.occupiedCapacity,
                        unavailableCapacity: bucket.unavailableCapacity,
                      })
                    }
                  />
                  <CapacityStepper
                    label="Occupied"
                    value={bucket.occupiedCapacity}
                    disabled={capacityMutation.isPending}
                    onChange={(val) =>
                      capacityMutation.mutate({
                        hospitalId: bucket.hospitalId,
                        resourceType: bucket.resourceType,
                        version: bucket.version,
                        totalCapacity: bucket.totalCapacity,
                        occupiedCapacity: val,
                        unavailableCapacity: bucket.unavailableCapacity,
                      })
                    }
                  />
                  <CapacityStepper
                    label="Unavailable"
                    value={bucket.unavailableCapacity}
                    disabled={capacityMutation.isPending}
                    onChange={(val) =>
                      capacityMutation.mutate({
                        hospitalId: bucket.hospitalId,
                        resourceType: bucket.resourceType,
                        version: bucket.version,
                        totalCapacity: bucket.totalCapacity,
                        occupiedCapacity: bucket.occupiedCapacity,
                        unavailableCapacity: val,
                      })
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
