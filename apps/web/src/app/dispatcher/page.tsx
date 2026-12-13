'use client';

import {
  AmbulanceView,
  EmergencyView,
  HospitalCapacityBucketView,
  PaginatedResult,
} from '@smart-ambulance/contracts';
import {
  EmergencyCategory,
  HospitalResourceType,
  LocationSource,
} from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Building2,
  PhoneCall,
  Search,
  Truck,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { MapContainer, MapMarker } from '@/components/operational-map';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/form-controls';
import { Modal } from '@/components/ui/modal';
import {
  AlertBanner,
  DataFreshnessBadge,
  EmergencyTypeChip,
  StatusBadge,
} from '@/components/ui/status-indicators';
import { useToast } from '@/components/ui/toast';
import { ApiClientError, apiFetch } from '@/lib/api';
import { useTranslation } from '@/lib/i18n';
import {
  presentAmbulanceStatus,
  presentEmergencyStatus,
} from '@/lib/presentation';
import { useRealtimeSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/auth-store';

interface HospitalRow {
  id: string;
  code: string;
  name: string;
  latitude: number;
  longitude: number;
  facilities: string[];
  capacities: HospitalCapacityBucketView[];
}

interface StateHistoryEntry {
  id: string;
  fromState: string | null;
  toState: string;
  actorRole: string;
  reason: string | null;
  version: number;
  createdAt: string;
}

export default function DispatcherPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { dict } = useTranslation();
  const accessToken = useAuthStore((s) => s.accessToken);

  const [tab, setTab] = useState<'queue' | 'audit' | 'health'>('queue');
  const [selectedEmergency, setSelectedEmergency] = useState<EmergencyView | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [manualAmbulanceId, setManualAmbulanceId] = useState('');
  const [manualHospitalId, setManualHospitalId] = useState('');
  const [dupTargetId, setDupTargetId] = useState('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Phone SOS modal (W-03)
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [callerPhone, setCallerPhone] = useState('');
  const [patientHint, setPatientHint] = useState('');
  const [phoneCategory, setPhoneCategory] = useState<EmergencyCategory>(
    EmergencyCategory.GENERAL_MEDICAL,
  );
  const [phoneLat, setPhoneLat] = useState('12.9716');
  const [phoneLng, setPhoneLng] = useState('77.5946');
  const [phoneLandmark, setPhoneLandmark] = useState('');
  const [phoneNotes, setPhoneNotes] = useState('');

  // Audit filters (W-04)
  const [auditPage, setAuditPage] = useState(1);
  const [auditEmergencyId, setAuditEmergencyId] = useState('');
  const [auditAction, setAuditAction] = useState('');
  const [auditOutcome, setAuditOutcome] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const auditSearchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && tab === 'audit' && document.activeElement !== auditSearchRef.current) {
        e.preventDefault();
        auditSearchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab]);

  const { status: wsStatus } = useRealtimeSocket(
    accessToken,
    ['dispatcher:DEFAULT'],
    () => {
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-ambulances'] });
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-hospitals'] });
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

  const hospitalsQuery = useQuery({
    queryKey: ['dispatcher-hospitals'],
    queryFn: () => apiFetch<HospitalRow[]>('/hospitals'),
    refetchInterval: 8000,
  });

  const historyQuery = useQuery({
    queryKey: ['emergency-history', selectedEmergency?.id],
    queryFn: () => apiFetch<StateHistoryEntry[]>(`/emergencies/${selectedEmergency!.id}/history`),
    enabled: Boolean(selectedEmergency),
  });

  const auditParams = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set('page', String(auditPage));
    sp.set('pageSize', '20');
    if (auditEmergencyId.trim()) sp.set('emergencyId', auditEmergencyId.trim());
    if (auditAction.trim()) sp.set('action', auditAction.trim());
    if (auditOutcome.trim()) sp.set('outcome', auditOutcome.trim());
    if (auditFrom) sp.set('from', new Date(auditFrom).toISOString());
    if (auditTo) sp.set('to', new Date(auditTo).toISOString());
    return sp.toString();
  }, [auditPage, auditEmergencyId, auditAction, auditOutcome, auditFrom, auditTo]);

  const auditQuery = useQuery({
    queryKey: ['dispatcher-audit', auditParams],
    queryFn: () =>
      apiFetch<
        PaginatedResult<{
          id: string;
          action: string;
          actorId: string | null;
          actorRole: string;
          resourceType: string;
          emergencyId: string | null;
          createdAt: string;
          overrideReason?: string | null;
        }>
      >(`/audit?${auditParams}`),
    enabled: tab === 'audit',
  });

  const healthQuery = useQuery({
    queryKey: ['dispatcher-health'],
    queryFn: () =>
      apiFetch<{ status: string; checks: Record<string, string>; timestamp: string }>('/health/ready'),
    enabled: tab === 'health',
  });

  const autoAllocateMutation = useMutation({
    mutationFn: (emergencyId: string) =>
      apiFetch<{ allocated: boolean; reason?: string }>(`/emergencies/${emergencyId}/allocate`, {
        method: 'POST',
        body: JSON.stringify({ strategy: 'LOWEST_ETA' }),
      }),
    onSuccess: (res) => {
      const msg = res.allocated
        ? 'Ambulance reserved via two-stage allocator.'
        : `Not allocated: ${res.reason}`;
      setActionMsg(msg);
      pushToast(msg, res.allocated ? 'success' : 'warning');
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-ambulances'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const manualAssignMutation = useMutation({
    mutationFn: (emg: EmergencyView) =>
      apiFetch(`/emergencies/${emg.id}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          ambulanceId: manualAmbulanceId,
          expectedVersion: emg.version,
          reason: overrideReason.trim(),
        }),
      }),
    onSuccess: () => {
      setActionMsg('Manual ambulance reservation committed.');
      setSelectedEmergency(null);
      setOverrideReason('');
      pushToast('Manual ambulance reservation committed.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-ambulances'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const hospitalAssignMutation = useMutation({
    mutationFn: (emg: EmergencyView) =>
      apiFetch(`/emergencies/${emg.id}/hospital-reservations`, {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: emg.version,
          hospitalId: manualHospitalId,
          resourceType: HospitalResourceType.EMERGENCY_BED,
        }),
      }),
    onSuccess: () => {
      setSelectedEmergency(null);
      pushToast('Hospital reservation assigned/changed by dispatcher.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const overrideMutation = useMutation({
    mutationFn: ({
      emg,
      action,
      approveCancellation,
      duplicateOfEmergencyId,
    }: {
      emg: EmergencyView;
      action:
        | 'FORCE_CANCEL'
        | 'REASSIGN_AMBULANCE'
        | 'RESOLVE_CANCELLATION_REQUEST'
        | 'RESOLVE_DUPLICATE'
        | 'FORCE_HANDOVER_CLOSURE'
        | 'CLOSE_PATIENT_NOT_FOUND'
        | 'CLOSE_UNFULFILLED';
      approveCancellation?: boolean;
      duplicateOfEmergencyId?: string;
    }) =>
      apiFetch(`/emergencies/${emg.id}/override`, {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: emg.version,
          reason: overrideReason.trim(),
          action,
          approveCancellation,
          duplicateOfEmergencyId,
        }),
      }),
    onSuccess: (_data, vars) => {
      setActionMsg(`Dispatcher override ${vars.action} committed cleanly.`);
      setSelectedEmergency(null);
      setOverrideReason('');
      pushToast(`Override ${vars.action} committed.`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-ambulances'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const phoneSosMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ emergency: EmergencyView }>('/emergencies', {
        method: 'POST',
        body: JSON.stringify({
          emergencyType: phoneCategory,
          latitude: Number(phoneLat),
          longitude: Number(phoneLng),
          locationSource: LocationSource.DISPATCHER_CALL,
          callerPhone: callerPhone.trim(),
          patientNameHint: patientHint.trim() || undefined,
          addressOrLandmark: phoneLandmark.trim() || undefined,
          description: phoneNotes.trim() || undefined,
          requiredCapabilities: [],
          idempotencyKey: `disp-call-${crypto.randomUUID()}`,
        }),
      }),
    onSuccess: (res) => {
      setPhoneModalOpen(false);
      setCallerPhone('');
      setPatientHint('');
      setPhoneLandmark('');
      setPhoneNotes('');
      pushToast(`Phone SOS #${res.emergency.id.slice(0, 8)} registered & queued.`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['dispatcher-emergencies'] });
    },
    onError: (e: ApiClientError) => pushToast(e.message, 'emergency'),
  });

  const emergencies = emergenciesQuery.data?.items ?? [];
  const activeCases = emergencies.filter(
    (e) => e.status !== 'COMPLETED' && e.status !== 'CANCELLED',
  );
  const escalated = activeCases.filter(
    (e) =>
      e.escalationRequired ||
      e.cancellationRequested ||
      e.hospitalAckOverdue ||
      e.noAmbulanceAvailable ||
      e.patientNotFoundReported,
  );
  const availableAmbulancesCount =
    ambulancesQuery.data?.items.filter((a) => a.status === 'AVAILABLE').length ?? 0;

  const markers: MapMarker[] = [
    ...emergencies
      .filter((e) => e.status !== 'COMPLETED' && e.status !== 'CANCELLED')
      .map((e) => ({
        id: e.id,
        latitude: e.latitude,
        longitude: e.longitude,
        label: `#${e.id.slice(0, 8)} · ${e.emergencyType} (${e.status})`,
        kind: 'EMERGENCY' as const,
      })),
    ...(ambulancesQuery.data?.items ?? [])
      .filter((a) => a.latitude !== null && a.longitude !== null)
      .map((a) => ({
        id: a.id,
        latitude: a.latitude!,
        longitude: a.longitude!,
        label: `${a.callSign} (${a.status})`,
        kind: 'AMBULANCE' as const,
        stale: a.isLocationStale,
      })),
    ...(hospitalsQuery.data ?? []).map((h) => ({
      id: h.id,
      latitude: h.latitude,
      longitude: h.longitude,
      label: h.name,
      kind: 'HOSPITAL' as const,
    })),
  ];

  const reasonValid = overrideReason.trim().length >= 5;

  return (
    <div className="min-h-screen bg-surface-app pb-10">
      <NavHeader title={dict.dispatcherPortalTitle} wsStatus={wsStatus} />
      <main id="main-content" className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label={dict.dispatcherPortalTitle}>
            {(
              [
                { id: 'queue', label: dict.dispatcherQueueTab },
                { id: 'audit', label: dict.dispatcherAuditTab },
                { id: 'health', label: dict.dispatcherHealthTab },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`min-h-[40px] rounded-[8px] px-4 py-1.5 text-xs font-semibold ${
                  tab === t.id
                    ? 'bg-[#1F5FBF] text-white'
                    : 'border border-surface-border bg-surface-card text-ink-primary hover:bg-brand-primarySoft'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {actionMsg && (
              <span className="rounded-[8px] border border-surface-border bg-surface-card px-3 py-1.5 text-xs font-medium text-ink-primary">
                {actionMsg}
              </span>
            )}
            <Button
              variant="emergency"
              size="md"
              leftIcon={<PhoneCall className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setPhoneModalOpen(true)}
            >
              {dict.dispatcherPhoneSosBtn}
            </Button>
          </div>
        </div>

        {tab === 'queue' && (
          <>
            {/* W-01 Command Centre Summary KPIs */}
            <section
              aria-label="Operational Summary"
              className="grid grid-cols-2 gap-3 sm:grid-cols-4"
            >
              <div className="rounded-[12px] border border-surface-border bg-surface-card p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                  <Activity className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                  <span>Active Emergencies</span>
                </div>
                <div className="mt-1 text-2xl font-extrabold text-ink-primary">
                  {activeCases.length}
                </div>
              </div>
              <div className="rounded-[12px] border border-surface-border bg-surface-card p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                  <AlertTriangle className="h-4 w-4 text-brand-warning" aria-hidden="true" />
                  <span>Escalated / Overdue</span>
                </div>
                <div className="mt-1 text-2xl font-extrabold text-brand-warning">
                  {escalated.length}
                </div>
              </div>
              <div className="rounded-[12px] border border-surface-border bg-surface-card p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                  <Truck className="h-4 w-4 text-brand-success" aria-hidden="true" />
                  <span>Available Ambulances</span>
                </div>
                <div className="mt-1 text-2xl font-extrabold text-brand-success">
                  {availableAmbulancesCount} / {ambulancesQuery.data?.items.length ?? 0}
                </div>
              </div>
              <div className="rounded-[12px] border border-surface-border bg-surface-card p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                  <Building2 className="h-4 w-4 text-brand-healthcare" aria-hidden="true" />
                  <span>Partner Hospitals</span>
                </div>
                <div className="mt-1 text-2xl font-extrabold text-ink-primary">
                  {hospitalsQuery.data?.length ?? 0}
                </div>
              </div>
            </section>

            {escalated.length > 0 && (
              <section className="rounded-[12px] border border-brand-warning/40 bg-brand-warningSoft p-4">
                <h2 className="text-sm font-bold text-brand-warning">
                  Escalation &amp; Overdue Coordination ({escalated.length})
                </h2>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {escalated.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setSelectedEmergency(e)}
                      className="rounded-[10px] border border-brand-warning/30 bg-surface-card p-3 text-left text-xs hover:border-brand-primary"
                    >
                      <div className="font-bold text-ink-primary">
                        #{e.id.slice(0, 8)} · {e.emergencyType} · {e.status}
                      </div>
                      <div className="mt-0.5 text-brand-warning">
                        {e.escalationReason ?? 'Cancellation / coordination review required'}
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <MapContainer markers={markers} heightClass="h-80" />

            <div className="grid gap-6 lg:grid-cols-3">
              <section className="min-w-0 rounded-[12px] border border-surface-border bg-surface-card p-4 shadow-sm lg:col-span-2">
                <h2 className="text-base font-bold text-ink-primary">
                  Active &amp; Recent Emergencies
                </h2>
                {emergenciesQuery.isLoading && (
                  <p className="mt-3 text-xs text-ink-secondary">Loading...</p>
                )}
                {emergenciesQuery.isError && (
                  <p className="mt-3 text-xs text-brand-emergency">
                    Sign in as Dispatcher to view operational emergencies.
                  </p>
                )}
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-surface-border text-ink-secondary">
                        <th className="py-2">Case</th>
                        <th className="py-2">State</th>
                        <th className="py-2">Flags</th>
                        <th className="py-2">Unit / Hospital</th>
                        <th className="py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {emergencies.map((e) => {
                        const pres = presentEmergencyStatus(e.status, dict);
                        return (
                          <tr key={e.id} className="border-b border-surface-border">
                            <td className="py-2.5 pr-2">
                              <EmergencyTypeChip category={e.emergencyType} dict={dict} />
                              <div className="mt-1 font-mono text-[11px] text-ink-muted">
                                #{e.id.slice(0, 8)} · P{e.basePriority}
                              </div>
                            </td>
                            <td className="py-2.5 pr-2">
                              <StatusBadge label={pres.label} tone={pres.tone} />
                              <div className="mt-1 font-mono text-[11px] text-ink-muted">
                                {e.status} · v{e.version}
                              </div>
                            </td>
                            <td className="py-2.5 pr-2 space-y-1">
                              {e.escalationRequired && (
                                <span className="mr-1 inline-block rounded bg-brand-warningSoft px-1.5 py-0.5 font-semibold text-brand-warning">
                                  ESCALATED
                                </span>
                              )}
                              {e.suspectedDuplicateOfId && (
                                <span className="mr-1 inline-block rounded bg-brand-primarySoft px-1.5 py-0.5 font-semibold text-brand-primary">
                                  DUP_FLAG
                                </span>
                              )}
                              {e.cancellationRequested && (
                                <span className="mr-1 inline-block rounded bg-brand-emergencySoft px-1.5 py-0.5 font-semibold text-brand-emergency">
                                  CANCEL_REQ
                                </span>
                              )}
                              {e.patientNotFoundReported && (
                                <span className="inline-block rounded bg-brand-warningSoft px-1.5 py-0.5 font-semibold text-brand-warning">
                                  PATIENT_NOT_FOUND
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-2 text-ink-primary">
                              <div>{e.activeAssignment?.ambulanceCallSign ?? '—'}</div>
                              {e.activeHospitalReservation && (
                                <div className="text-[11px] text-brand-healthcare">
                                  {e.activeHospitalReservation.hospitalName}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 space-x-1 whitespace-nowrap">
                              {e.status === 'QUEUED' && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() => autoAllocateMutation.mutate(e.id)}
                                >
                                  Allocate
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setSelectedEmergency(e)}
                              >
                                Manage
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="min-w-0 space-y-6">
                <section className="rounded-[12px] border border-surface-border bg-surface-card p-4 shadow-sm">
                  <h2 className="text-base font-bold text-ink-primary">
                    Ambulances &amp; GPS Freshness
                  </h2>
                  <div className="mt-3 space-y-2">
                    {ambulancesQuery.data?.items.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-[10px] border border-surface-border bg-surface-app p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span className="text-ink-primary">{a.callSign}</span>
                          <StatusBadge {...presentAmbulanceStatus(a.status)} />
                        </div>
                        <div className="mt-1 text-ink-secondary">
                          Caps: {a.capabilities.join(', ') || 'Standard'}
                        </div>
                        <div className="mt-1">
                          <DataFreshnessBadge
                            lastUpdatedAt={a.lastLocationAt}
                            isStale={a.isLocationStale}
                            labelPrefix="GPS"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-[12px] border border-surface-border bg-surface-card p-4 shadow-sm">
                  <h2 className="text-base font-bold text-ink-primary">
                    Hospital Capacity Summary
                  </h2>
                  <div className="mt-3 space-y-2">
                    {hospitalsQuery.data?.map((h) => (
                      <div
                        key={h.id}
                        className="rounded-[10px] border border-surface-border bg-surface-app p-2.5 text-xs space-y-1"
                      >
                        <div className="font-bold text-ink-primary">{h.name}</div>
                        <div className="text-ink-muted">
                          Facilities: {h.facilities.join(', ') || 'ED'}
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {h.capacities.map((c) => (
                            <span
                              key={c.id}
                              className="rounded border border-surface-border bg-surface-card px-2 py-0.5 font-semibold text-ink-primary"
                            >
                              {c.resourceType}: {c.availableCapacity}/{c.totalCapacity}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          </>
        )}

        {/* W-04 Filterable Read-Only Audit Trail */}
        {tab === 'audit' && (
          <section className="rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink-primary">Append-Only Audit Trail</h2>
              <span className="text-xs text-ink-muted">
                Read-only immutable ledger · Press `/` to focus action search
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Input
                ref={auditSearchRef}
                id="audit-action"
                label="Action Filter"
                placeholder="e.g. SOS_CREATED"
                value={auditAction}
                onChange={(e) => {
                  setAuditPage(1);
                  setAuditAction(e.target.value);
                }}
              />
              <Input
                id="audit-emg"
                label="Request UUID"
                placeholder="Emergency ID"
                value={auditEmergencyId}
                onChange={(e) => {
                  setAuditPage(1);
                  setAuditEmergencyId(e.target.value);
                }}
              />
              <Input
                id="audit-outcome"
                label="Outcome / Reason"
                placeholder="Search reason..."
                value={auditOutcome}
                onChange={(e) => {
                  setAuditPage(1);
                  setAuditOutcome(e.target.value);
                }}
              />
              <Input
                id="audit-from"
                label="From Date"
                type="date"
                value={auditFrom}
                onChange={(e) => {
                  setAuditPage(1);
                  setAuditFrom(e.target.value);
                }}
              />
              <Input
                id="audit-to"
                label="To Date"
                type="date"
                value={auditTo}
                onChange={(e) => {
                  setAuditPage(1);
                  setAuditTo(e.target.value);
                }}
              />
            </div>

            <div className="space-y-2 text-xs">
              {auditQuery.data?.items.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border py-2"
                >
                  <div>
                    <span className="font-bold text-ink-primary">{ev.action}</span> ·{' '}
                    <span className="text-ink-secondary">
                      {ev.resourceType} ({ev.actorRole})
                    </span>
                    {ev.emergencyId && (
                      <span className="ml-2 font-mono text-ink-muted">
                        #{ev.emergencyId.slice(0, 8)}
                      </span>
                    )}
                    {ev.overrideReason && (
                      <span className="ml-2 font-medium text-brand-warning">
                        Reason: {ev.overrideReason}
                      </span>
                    )}
                  </div>
                  <span className="text-ink-muted">
                    {new Date(ev.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-ink-secondary">
                Page {auditPage} · Total {auditQuery.data?.total ?? 0} event(s)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={auditPage <= 1}
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!auditQuery.data || auditPage * 20 >= auditQuery.data.total}
                  onClick={() => setAuditPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </section>
        )}

        {tab === 'health' && (
          <section className="rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm text-xs">
            <h2 className="text-base font-bold text-ink-primary">Readiness Probe</h2>
            <pre className="mt-3 overflow-x-auto rounded-[10px] bg-slate-900 p-4 text-slate-100">
              {JSON.stringify(healthQuery.data ?? {}, null, 2)}
            </pre>
          </section>
        )}
      </main>

      {/* W-02 Request Details & Override Modal */}
      <Modal
        open={Boolean(selectedEmergency)}
        title={
          selectedEmergency
            ? `Manage Emergency #${selectedEmergency.id.slice(0, 8)}`
            : 'Manage Emergency'
        }
        description={
          selectedEmergency
            ? `Status: ${selectedEmergency.status} · Version: v${selectedEmergency.version}`
            : undefined
        }
        onClose={() => setSelectedEmergency(null)}
        maxWidthClass="max-w-2xl"
      >
        {selectedEmergency && (
          <div className="space-y-4 text-xs">
            <div className="rounded-[10px] border border-surface-border bg-surface-app p-3 space-y-1">
              <div>
                <strong>Caller Phone:</strong> {selectedEmergency.callerPhone ?? 'Not recorded'} ·{' '}
                <strong>Source:</strong> {selectedEmergency.locationSource}
              </div>
              <div>
                <strong>Location:</strong>{' '}
                {selectedEmergency.addressOrLandmark ??
                  `${selectedEmergency.latitude.toFixed(5)}, ${selectedEmergency.longitude.toFixed(5)}`}
              </div>
              {selectedEmergency.patientNotFoundReported && (
                <div className="font-semibold text-brand-warning">
                  Crew Reported Patient Not Found: {selectedEmergency.patientNotFoundReason}
                </div>
              )}
            </div>

            {/* State Transition Timeline */}
            <div>
              <h3 className="font-bold text-ink-primary">Lifecycle Timeline</h3>
              <div className="mt-1.5 max-h-36 overflow-y-auto rounded-[8px] border border-surface-border p-2.5 space-y-1">
                {historyQuery.data?.map((h) => (
                  <div key={h.id} className="flex justify-between gap-2 text-[11px]">
                    <span>
                      <strong>{h.toState}</strong> ({h.actorRole}) {h.reason ? `— ${h.reason}` : ''}
                    </span>
                    <span className="text-ink-muted">
                      {new Date(h.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <Textarea
              id="override-reason"
              label="Audited Reason (Required — minimum 5 characters)"
              rows={2}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="State concrete operational justification for any assignment or override..."
            />

            {!reasonValid && (
              <p className="text-[11px] font-medium text-brand-warning">
                Enter at least 5 characters in the Audited Reason field to unlock override actions.
              </p>
            )}

            {selectedEmergency.status === 'QUEUED' && (
              <div className="space-y-2 border-t border-surface-border pt-3">
                <Select
                  id="manual-amb"
                  label="Manual Ambulance Assignment"
                  value={manualAmbulanceId}
                  onChange={(e) => setManualAmbulanceId(e.target.value)}
                >
                  <option value="">Select an available ambulance...</option>
                  {ambulancesQuery.data?.items
                    .filter((a) => a.status === 'AVAILABLE')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.callSign} ({a.capabilities.join(', ')})
                      </option>
                    ))}
                </Select>
                <Button
                  variant="primary"
                  size="md"
                  className="w-full"
                  disabled={!manualAmbulanceId || !reasonValid}
                  loading={manualAssignMutation.isPending}
                  onClick={() => manualAssignMutation.mutate(selectedEmergency)}
                >
                  Assign Selected Ambulance
                </Button>
              </div>
            )}

            {['HOSPITAL_SELECTION_PENDING', 'HOSPITAL_RESERVED', 'HOSPITAL_CONFIRMED', 'PATIENT_PICKED_UP'].includes(
              selectedEmergency.status,
            ) && (
              <div className="space-y-2 border-t border-surface-border pt-3">
                <Select
                  id="manual-hosp"
                  label="Assign / Change Destination Hospital"
                  value={manualHospitalId}
                  onChange={(e) => setManualHospitalId(e.target.value)}
                >
                  <option value="">Select hospital...</option>
                  {hospitalsQuery.data?.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </Select>
                <Button
                  variant="healthcare"
                  size="md"
                  className="w-full"
                  disabled={!manualHospitalId}
                  loading={hospitalAssignMutation.isPending}
                  onClick={() => hospitalAssignMutation.mutate(selectedEmergency)}
                >
                  Reserve / Change Hospital
                </Button>
              </div>
            )}

            {selectedEmergency.suspectedDuplicateOfId && (
              <div className="space-y-2 border-t border-surface-border pt-3">
                <Input
                  id="dup-id"
                  label="Primary Emergency UUID (to cancel this as duplicate)"
                  value={dupTargetId || selectedEmergency.suspectedDuplicateOfId}
                  onChange={(e) => setDupTargetId(e.target.value)}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!reasonValid}
                  onClick={() =>
                    overrideMutation.mutate({
                      emg: selectedEmergency,
                      action: 'RESOLVE_DUPLICATE',
                      duplicateOfEmergencyId:
                        dupTargetId || selectedEmergency.suspectedDuplicateOfId!,
                    })
                  }
                >
                  Confirm &amp; Close Duplicate
                </Button>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-surface-border pt-3">
              <Button
                variant="secondary"
                size="sm"
                disabled={!reasonValid}
                onClick={() =>
                  overrideMutation.mutate({
                    emg: selectedEmergency,
                    action: 'REASSIGN_AMBULANCE',
                  })
                }
              >
                Release &amp; Requeue
              </Button>
              {selectedEmergency.cancellationRequested && (
                <>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={!reasonValid}
                    onClick={() =>
                      overrideMutation.mutate({
                        emg: selectedEmergency,
                        action: 'RESOLVE_CANCELLATION_REQUEST',
                        approveCancellation: true,
                      })
                    }
                  >
                    Approve Cancellation
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!reasonValid}
                    onClick={() =>
                      overrideMutation.mutate({
                        emg: selectedEmergency,
                        action: 'RESOLVE_CANCELLATION_REQUEST',
                        approveCancellation: false,
                      })
                    }
                  >
                    Deny Cancel Request
                  </Button>
                </>
              )}
              {selectedEmergency.status === 'ARRIVED_AT_PICKUP' && (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={!reasonValid}
                  onClick={() =>
                    overrideMutation.mutate({
                      emg: selectedEmergency,
                      action: 'CLOSE_PATIENT_NOT_FOUND',
                    })
                  }
                >
                  Verify &amp; Close Patient Not Found
                </Button>
              )}
              {['PATIENT_PICKED_UP', 'HOSPITAL_SELECTION_PENDING', 'HOSPITAL_RESERVED', 'HOSPITAL_CONFIRMED', 'EN_ROUTE_TO_HOSPITAL', 'ARRIVED_AT_HOSPITAL', 'HANDOVER_PENDING'].includes(
                selectedEmergency.status,
              ) && (
                <Button
                  variant="healthcare"
                  size="sm"
                  disabled={!reasonValid}
                  onClick={() =>
                    overrideMutation.mutate({
                      emg: selectedEmergency,
                      action: 'FORCE_HANDOVER_CLOSURE',
                    })
                  }
                >
                  Force Handover Closure
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                disabled={!reasonValid}
                onClick={() =>
                  overrideMutation.mutate({
                    emg: selectedEmergency,
                    action: 'FORCE_CANCEL',
                  })
                }
              >
                Force Cancel
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* W-03 Dispatcher Phone Request Modal */}
      <Modal
        open={phoneModalOpen}
        title="Register Emergency from Phone Call"
        description="Creates an emergency through the same server-enforced SOS & priority queue pipeline."
        onClose={() => setPhoneModalOpen(false)}
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              id="call-phone"
              label="Caller Phone Number"
              required
              placeholder="+91..."
              value={callerPhone}
              onChange={(e) => setCallerPhone(e.target.value)}
            />
            <Input
              id="call-patient"
              label="Patient Name Hint (optional)"
              value={patientHint}
              onChange={(e) => setPatientHint(e.target.value)}
            />
          </div>

          <Select
            id="call-cat"
            label="Emergency Category"
            value={phoneCategory}
            onChange={(e) => setPhoneCategory(e.target.value as EmergencyCategory)}
          >
            {Object.values(EmergencyCategory).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <MapContainer
            heightClass="h-48"
            selectable
            center={[Number(phoneLat) || 12.9716, Number(phoneLng) || 77.5946]}
            selectedPin={{
              latitude: Number(phoneLat) || 12.9716,
              longitude: Number(phoneLng) || 77.5946,
            }}
            markers={[]}
            onSelectLocation={(lat, lng) => {
              setPhoneLat(String(lat));
              setPhoneLng(String(lng));
            }}
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              id="call-lat"
              label="Pickup Latitude"
              value={phoneLat}
              onChange={(e) => setPhoneLat(e.target.value)}
            />
            <Input
              id="call-lng"
              label="Pickup Longitude"
              value={phoneLng}
              onChange={(e) => setPhoneLng(e.target.value)}
            />
          </div>

          <Input
            id="call-landmark"
            label="Landmark / Address"
            value={phoneLandmark}
            onChange={(e) => setPhoneLandmark(e.target.value)}
          />
          <Textarea
            id="call-notes"
            rows={2}
            label="Dispatcher Call Notes"
            value={phoneNotes}
            onChange={(e) => setPhoneNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setPhoneModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="emergency"
              disabled={!callerPhone.trim()}
              loading={phoneSosMutation.isPending}
              onClick={() => phoneSosMutation.mutate()}
            >
              Register Phone SOS
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
