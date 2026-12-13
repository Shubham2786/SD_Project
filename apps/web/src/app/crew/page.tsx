'use client';

import {
  AmbulanceView,
  EmergencyView,
  HospitalRecommendationView,
  PaginatedResult,
} from '@smart-ambulance/contracts';
import {
  AmbulanceStatus,
  EmergencyStatus,
  HospitalResourceType,
  Role,
} from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  ClipboardList,
  MapPin,
  Navigation,
  Phone,
  Radio,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { MapContainer, MapMarker } from '@/components/operational-map';
import { Button } from '@/components/ui/button';
import { CountdownRing, StatusStepper } from '@/components/ui/emergency-widgets';
import { Input, Select, Textarea } from '@/components/ui/form-controls';
import { Modal } from '@/components/ui/modal';
import {
  AlertBanner,
  DataFreshnessBadge,
  StatusBadge,
} from '@/components/ui/status-indicators';
import { useToast } from '@/components/ui/toast';
import { ApiClientError, apiFetch } from '@/lib/api';
import { useTranslation } from '@/lib/i18n';
import {
  presentAmbulanceStatus,
  presentEmergencyStatus,
  presentReservationStatus,
} from '@/lib/presentation';
import { useRealtimeSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/auth-store';

interface BufferedGpsPacket {
  trackingSessionId: string;
  sequenceNumber: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  deviceTimestamp: string;
}

export default function CrewConsolePage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const { dict, t } = useTranslation();

  const [recs, setRecs] = useState<HospitalRecommendationView[]>([]);
  const [symptomsInput, setSymptomsInput] = useState('Chest discomfort, dizziness');
  const [reqFacilities, setReqFacilities] = useState<string[]>(['ED']);
  const [resourceType, setResourceType] = useState<HospitalResourceType>(
    HospitalResourceType.EMERGENCY_BED,
  );
  const [obsNotes, setObsNotes] = useState('');
  const [ageEstimate, setAgeEstimate] = useState('');

  // Modal state for Patient Not Found & Breakdown
  const [pnfOpen, setPnfOpen] = useState(false);
  const [pnfReason, setPnfReason] = useState('');
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [breakdownReason, setBreakdownReason] = useState('');

  // GPS tracking & offline buffer (D-GPS)
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [gpsBuffer, setGpsBuffer] = useState<BufferedGpsPacket[]>([]);
  const [lastGpsSentAt, setLastGpsSentAt] = useState<string | null>(null);
  const seqRef = useRef(1);
  const sessionIdRef = useRef(`crew-web-${Date.now()}`);

  // Server offer countdown timer synced to expiresAt
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const ambulancesQuery = useQuery({
    queryKey: ['crew-ambulances'],
    queryFn: () => apiFetch<PaginatedResult<AmbulanceView>>('/ambulances?page=1&pageSize=100'),
    refetchInterval: 8000,
  });

  const casesQuery = useQuery({
    queryKey: ['crew-emergencies'],
    queryFn: () => apiFetch<PaginatedResult<EmergencyView>>('/emergencies?page=1&pageSize=10'),
    refetchInterval: 5000,
  });

  const myAmbulance = useMemo(
    () =>
      ambulancesQuery.data?.items.find((a) => a.id === user?.ambulanceId) ??
      (user?.roles.includes(Role.DISPATCHER) ? ambulancesQuery.data?.items[0] : undefined),
    [ambulancesQuery.data, user],
  );

  const activeCase = casesQuery.data?.items[0];
  const rooms = useMemo(() => {
    const list: string[] = [];
    if (myAmbulance?.id) list.push(`ambulance:${myAmbulance.id}`);
    if (activeCase?.id) list.push(`emergency:${activeCase.id}`);
    return list;
  }, [myAmbulance?.id, activeCase?.id]);

  const { status: wsStatus } = useRealtimeSocket(accessToken, rooms, () => {
    void queryClient.invalidateQueries({ queryKey: ['crew-emergencies'] });
    void queryClient.invalidateQueries({ queryKey: ['crew-ambulances'] });
  });

  // GPS periodic emitter with offline queue flush
  useEffect(() => {
    if (!gpsEnabled || !myAmbulance) return;
    const sendOrBuffer = async () => {
      const coords =
        typeof navigator !== 'undefined' && navigator.geolocation
          ? await new Promise<{ lat: number; lng: number; acc: number }>((resolve) => {
              navigator.geolocation.getCurrentPosition(
                (p) =>
                  resolve({
                    lat: p.coords.latitude,
                    lng: p.coords.longitude,
                    acc: p.coords.accuracy,
                  }),
                () =>
                  resolve({
                    lat: myAmbulance.latitude ?? 12.9716,
                    lng: myAmbulance.longitude ?? 77.5946,
                    acc: 25,
                  }),
                { timeout: 3000 },
              );
            })
          : {
              lat: myAmbulance.latitude ?? 12.9716,
              lng: myAmbulance.longitude ?? 77.5946,
              acc: 25,
            };

      const packet: BufferedGpsPacket = {
        trackingSessionId: sessionIdRef.current,
        sequenceNumber: seqRef.current++,
        latitude: coords.lat,
        longitude: coords.lng,
        accuracyMeters: coords.acc,
        deviceTimestamp: new Date().toISOString(),
      };

      const pending = [...gpsBuffer, packet];
      const remaining: BufferedGpsPacket[] = [];
      for (const pkt of pending) {
        try {
          await apiFetch(`/ambulances/${myAmbulance.id}/location`, {
            method: 'POST',
            body: JSON.stringify(pkt),
          });
          setLastGpsSentAt(new Date().toISOString());
        } catch {
          remaining.push(pkt);
        }
      }
      setGpsBuffer(remaining);
    };

    void sendOrBuffer();
    const interval = setInterval(() => void sendOrBuffer(), 5000);
    return () => clearInterval(interval);
  }, [gpsEnabled, myAmbulance, gpsBuffer]);

  const availabilityMutation = useMutation({
    mutationFn: (targetStatus: AmbulanceStatus) =>
      apiFetch(`/ambulances/${myAmbulance!.id}/availability`, {
        method: 'POST',
        body: JSON.stringify({
          status: targetStatus,
          expectedVersion: myAmbulance!.version,
          reason: `Crew toggled status to ${targetStatus}`,
        }),
      }),
    onSuccess: () => {
      pushToast('Ambulance availability updated.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['crew-ambulances'] });
    },
    onError: (err: ApiClientError) => pushToast(err.message, 'emergency'),
  });

  const acceptMutation = useMutation({
    mutationFn: (assign: NonNullable<EmergencyView['activeAssignment']>) =>
      apiFetch(`/assignments/${assign.id}/accept`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: assign.version }),
      }),
    onSuccess: () => {
      pushToast('Assignment accepted. Proceed to pickup location.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['crew-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['crew-ambulances'] });
    },
    onError: (err: ApiClientError) => pushToast(err.message, 'emergency'),
  });

  const rejectMutation = useMutation({
    mutationFn: (assign: NonNullable<EmergencyView['activeAssignment']>) =>
      apiFetch(`/assignments/${assign.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: assign.version, reason: 'Crew unavailable' }),
      }),
    onSuccess: () => {
      pushToast('Offer rejected and re-queued.', 'warning');
      void queryClient.invalidateQueries({ queryKey: ['crew-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['crew-ambulances'] });
    },
    onError: (err: ApiClientError) => pushToast(err.message, 'emergency'),
  });

  const tripStepMutation = useMutation({
    mutationFn: ({
      tripId,
      version,
      step,
      reason,
    }: {
      tripId: string;
      version: number;
      step:
        | 'arrive-pickup'
        | 'pickup'
        | 'arrive-hospital'
        | 'handover'
        | 'complete'
        | 'report-patient-not-found'
        | 'report-breakdown';
      reason?: string;
    }) =>
      apiFetch(`/trips/${tripId}/${step}`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: version, reason }),
      }),
    onSuccess: (_data, vars) => {
      setPnfOpen(false);
      setBreakdownOpen(false);
      setPnfReason('');
      setBreakdownReason('');
      pushToast(`Trip step "${vars.step}" committed.`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['crew-emergencies'] });
      void queryClient.invalidateQueries({ queryKey: ['crew-ambulances'] });
    },
    onError: (err: ApiClientError) => pushToast(err.message, 'emergency'),
  });

  const observationMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/emergencies/${activeCase!.id}/observations`, {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: activeCase!.version,
          patientAgeEstimate: ageEstimate ? Number(ageEstimate) : undefined,
          observedSymptoms: symptomsInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          requiredFacilities: reqFacilities,
          requiredResourceType: resourceType,
          notes: obsNotes.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      pushToast('Observations recorded cleanly.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['crew-emergencies'] });
    },
    onError: (err: ApiClientError) => pushToast(err.message, 'emergency'),
  });

  const loadRecommendations = async () => {
    if (!activeCase) return;
    try {
      const res = await apiFetch<{
        status: string;
        recommendations: HospitalRecommendationView[];
      }>(
        `/emergencies/${activeCase.id}/hospital-recommendations?facilities=${encodeURIComponent(reqFacilities.join(','))}&resourceType=${resourceType}`,
      );
      setRecs(res.recommendations);
      if (res.status === 'NO_SUITABLE_HOSPITAL') {
        pushToast('No hospital met requirements; case escalated to dispatcher.', 'warning');
      } else {
        pushToast(`Loaded ${res.recommendations.length} ranked hospital(s).`, 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to fetch hospitals', 'emergency');
    }
  };

  const reserveHospitalMutation = useMutation({
    mutationFn: (hospitalId: string) =>
      apiFetch(`/emergencies/${activeCase!.id}/hospital-reservations`, {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: activeCase!.version,
          hospitalId,
          resourceType,
        }),
      }),
    onSuccess: () => {
      pushToast('Hospital bed reserved; awaiting staff acknowledgment.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['crew-emergencies'] });
    },
    onError: (err: ApiClientError) => pushToast(err.message, 'emergency'),
  });

  const mapMarkers: MapMarker[] = [];
  if (myAmbulance?.latitude != null && myAmbulance.longitude != null) {
    mapMarkers.push({
      id: myAmbulance.id,
      latitude: myAmbulance.latitude,
      longitude: myAmbulance.longitude,
      label: myAmbulance.callSign,
      kind: 'AMBULANCE',
      stale: myAmbulance.isLocationStale,
    });
  }
  if (activeCase) {
    mapMarkers.push({
      id: activeCase.id,
      latitude: activeCase.latitude,
      longitude: activeCase.longitude,
      label: `Pickup (${activeCase.emergencyType})`,
      kind: 'EMERGENCY',
    });
  }

  const offerRemainingSec = activeCase?.activeAssignment?.expiresAt
    ? Math.max(
        0,
        Math.ceil((new Date(activeCase.activeAssignment.expiresAt).getTime() - nowMs) / 1000),
      )
    : 0;

  return (
    <div className="min-h-screen bg-surface-app pb-10">
      <NavHeader title={dict.crewPortalTitle} wsStatus={wsStatus} />
      <main id="main-content" className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Vehicle & Availability Header (D-01) */}
        <section className="rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
                {dict.crewPortalTitle}
              </h1>
              {myAmbulance ? (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                  <span className="font-bold text-ink-primary">
                    {myAmbulance.callSign} ({myAmbulance.plateNumber})
                  </span>
                  <StatusBadge {...presentAmbulanceStatus(myAmbulance.status, dict)} />
                  <DataFreshnessBadge
                    lastUpdatedAt={lastGpsSentAt ?? myAmbulance.lastLocationAt}
                    isStale={myAmbulance.isLocationStale}
                    labelPrefix="GPS"
                  />
                  {gpsBuffer.length > 0 && (
                    <StatusBadge
                      label={`${gpsBuffer.length} ${dict.crewQueuedPackets}`}
                      tone="warning"
                    />
                  )}
                </div>
              ) : (
                <p className="mt-1 text-sm text-ink-secondary">
                  Sign in as Crew (`crew1@demo.local`) to manage vehicle availability and trips.
                </p>
              )}
            </div>

            {myAmbulance && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={gpsEnabled ? 'healthcare' : 'secondary'}
                  size="md"
                  leftIcon={<Radio className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setGpsEnabled((v) => !v)}
                >
                  {gpsEnabled ? dict.crewStopGps : dict.crewStartGps}
                </Button>

                {myAmbulance.status === AmbulanceStatus.OFFLINE && (
                  <Button
                    variant="success"
                    size="touch"
                    loading={availabilityMutation.isPending}
                    onClick={() => availabilityMutation.mutate(AmbulanceStatus.AVAILABLE)}
                  >
                    {dict.crewGoAvailable}
                  </Button>
                )}
                {myAmbulance.status === AmbulanceStatus.AVAILABLE && (
                  <Button
                    variant="secondary"
                    size="touch"
                    loading={availabilityMutation.isPending}
                    onClick={() => availabilityMutation.mutate(AmbulanceStatus.OFFLINE)}
                  >
                    {dict.crewGoOffline}
                  </Button>
                )}
              </div>
            )}
          </div>
        </section>

        {casesQuery.isError && (
          <AlertBanner
            tone="warning"
            title="Authentication Required"
            description="Sign in with a Crew or Dispatcher account to view active vehicle assignments."
          />
        )}

        {!activeCase && !casesQuery.isError && (
          <div className="rounded-[12px] border border-surface-border bg-surface-card p-6 text-center text-sm text-ink-secondary">
            No active emergency assigned right now. Ensure your vehicle is marked Available and GPS is fresh.
          </div>
        )}

        {activeCase && (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Left column: Navigation Map & Single Primary Lifecycle Action */}
            <section className="space-y-4 rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-ink-primary">
                  Case #{activeCase.id.slice(0, 8)} · {activeCase.emergencyType}
                </h2>
                <StatusBadge {...presentEmergencyStatus(activeCase.status, dict)} />
              </div>

              <StatusStepper status={activeCase.status} dict={dict} />

              {/* Incoming Offer Card with server-synced 30s countdown (D-02) */}
              {activeCase.activeAssignment?.status === 'RESERVED' && (
                <div className="rounded-[12px] border-2 border-brand-warning bg-brand-warningSoft p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-bold text-ink-primary">
                        {dict.crewIncomingOfferTitle}
                      </div>
                      <p className="text-xs text-ink-secondary">
                        Pickup:{' '}
                        {activeCase.addressOrLandmark ??
                          `${activeCase.latitude.toFixed(4)}, ${activeCase.longitude.toFixed(4)}`}
                      </p>
                    </div>
                    <CountdownRing
                      secondsRemaining={offerRemainingSec}
                      totalSeconds={30}
                      label={
                        offerRemainingSec > 0
                          ? t('crewExpiresIn', { sec: offerRemainingSec })
                          : dict.resDeclinedExpired
                      }
                      urgent={offerRemainingSec <= 10}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      variant="success"
                      size="touch"
                      disabled={offerRemainingSec === 0}
                      loading={acceptMutation.isPending}
                      onClick={() => acceptMutation.mutate(activeCase.activeAssignment!)}
                    >
                      {dict.crewAcceptOffer}
                    </Button>
                    <Button
                      variant="danger"
                      size="touch"
                      loading={rejectMutation.isPending}
                      onClick={() => rejectMutation.mutate(activeCase.activeAssignment!)}
                    >
                      {dict.crewRejectOffer}
                    </Button>
                  </div>
                </div>
              )}

              <MapContainer
                heightClass="h-64"
                center={[activeCase.latitude, activeCase.longitude]}
                markers={mapMarkers}
              />

              {/* Authorized destination & caller tap-to-call (D-03) */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-surface-border bg-surface-app p-3 text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 font-bold text-ink-primary">
                    <Navigation className="h-3.5 w-3.5 text-brand-primary" aria-hidden="true" />
                    <span>
                      {activeCase.addressOrLandmark ??
                        `${activeCase.latitude.toFixed(5)}, ${activeCase.longitude.toFixed(5)}`}
                    </span>
                  </div>
                  {activeCase.description && (
                    <div className="text-ink-secondary">Notes: {activeCase.description}</div>
                  )}
                </div>
                {activeCase.callerPhone && (
                  <a
                    href={`tel:${activeCase.callerPhone}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] bg-[#1F5FBF] px-3 py-2 font-semibold text-white"
                  >
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    <span>Call {activeCase.callerPhone}</span>
                  </a>
                )}
              </div>

              {/* Single Prominent Next Valid Transition + Exception Actions (D-03, D-04) */}
              {activeCase.trip && (
                <div className="space-y-3 border-t border-surface-border pt-3">
                  {(activeCase.status === EmergencyStatus.DRIVER_ACCEPTED ||
                    activeCase.status === EmergencyStatus.EN_ROUTE_TO_PATIENT) && (
                    <Button
                      variant="primary"
                      size="touch"
                      className="w-full"
                      leftIcon={<MapPin className="h-5 w-5" aria-hidden="true" />}
                      loading={tripStepMutation.isPending}
                      onClick={() =>
                        tripStepMutation.mutate({
                          tripId: activeCase.trip!.id,
                          version: activeCase.trip!.version,
                          step: 'arrive-pickup',
                        })
                      }
                    >
                      Mark Arrived at Pickup
                    </Button>
                  )}

                  {activeCase.status === EmergencyStatus.ARRIVED_AT_PICKUP && (
                    <div className="space-y-2">
                      <Button
                        variant="success"
                        size="touch"
                        className="w-full"
                        loading={tripStepMutation.isPending}
                        onClick={() =>
                          tripStepMutation.mutate({
                            tripId: activeCase.trip!.id,
                            version: activeCase.trip!.version,
                            step: 'pickup',
                          })
                        }
                      >
                        Confirm Patient Pickup
                      </Button>
                      <Button
                        variant="secondary"
                        size="md"
                        className="w-full border-brand-warning text-brand-warning"
                        leftIcon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setPnfOpen(true)}
                      >
                        Report Patient Not Found
                      </Button>
                    </div>
                  )}

                  {(activeCase.status === EmergencyStatus.HOSPITAL_CONFIRMED ||
                    activeCase.status === EmergencyStatus.EN_ROUTE_TO_HOSPITAL) && (
                    <Button
                      variant="healthcare"
                      size="touch"
                      className="w-full"
                      loading={tripStepMutation.isPending}
                      onClick={() =>
                        tripStepMutation.mutate({
                          tripId: activeCase.trip!.id,
                          version: activeCase.trip!.version,
                          step: 'arrive-hospital',
                        })
                      }
                    >
                      Mark Arrived at Hospital
                    </Button>
                  )}

                  {activeCase.status === EmergencyStatus.ARRIVED_AT_HOSPITAL && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Button
                        variant="secondary"
                        size="touch"
                        loading={tripStepMutation.isPending}
                        onClick={() =>
                          tripStepMutation.mutate({
                            tripId: activeCase.trip!.id,
                            version: activeCase.trip!.version,
                            step: 'handover',
                            reason: 'Crew confirmed arrival for handover',
                          })
                        }
                      >
                        Record Handover
                      </Button>
                      <Button
                        variant="success"
                        size="touch"
                        loading={tripStepMutation.isPending}
                        onClick={() =>
                          tripStepMutation.mutate({
                            tripId: activeCase.trip!.id,
                            version: activeCase.trip!.version,
                            step: 'complete',
                          })
                        }
                      >
                        Complete Trip &amp; Release
                      </Button>
                    </div>
                  )}

                  {activeCase.status === EmergencyStatus.HANDOVER_PENDING && (
                    <Button
                      variant="success"
                      size="touch"
                      className="w-full"
                      loading={tripStepMutation.isPending}
                      onClick={() =>
                        tripStepMutation.mutate({
                          tripId: activeCase.trip!.id,
                          version: activeCase.trip!.version,
                          step: 'complete',
                        })
                      }
                    >
                      Complete Handover &amp; Trip Closure
                    </Button>
                  )}

                  {activeCase.status !== EmergencyStatus.COMPLETED &&
                    activeCase.status !== EmergencyStatus.CANCELLED && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-brand-emergency"
                        leftIcon={<Wrench className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setBreakdownOpen(true)}
                      >
                        Report Vehicle Breakdown
                      </Button>
                    )}
                </div>
              )}
            </section>

            {/* Right column: Observations & Hospital Selection (D-04, D-05) */}
            <section className="space-y-4 rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-5 w-5 text-brand-healthcare" aria-hidden="true" />
                <h2 className="text-lg font-bold text-ink-primary">
                  Patient Observations &amp; Hospital Matching
                </h2>
              </div>

              {activeCase.activeHospitalReservation && (
                <div className="rounded-[10px] border border-brand-healthcare/40 bg-brand-healthcareSoft p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-ink-primary">
                      {activeCase.activeHospitalReservation.hospitalName}
                    </span>
                    <StatusBadge
                      {...presentReservationStatus(activeCase.activeHospitalReservation.status)}
                    />
                  </div>
                  <div className="text-ink-secondary">
                    Resource: {activeCase.activeHospitalReservation.resourceType} · Deadline:{' '}
                    {new Date(activeCase.activeHospitalReservation.expiresAt).toLocaleTimeString()}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    id="obs-age"
                    label="Approx Age (optional)"
                    type="number"
                    min={0}
                    max={120}
                    value={ageEstimate}
                    onChange={(e) => setAgeEstimate(e.target.value)}
                  />
                  <Select
                    id="obs-res-type"
                    label="Required Resource"
                    value={resourceType}
                    onChange={(e) => setResourceType(e.target.value as HospitalResourceType)}
                  >
                    {Object.values(HospitalResourceType).map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </div>

                <Input
                  id="obs-symptoms"
                  label="Observed Symptoms (comma-separated)"
                  value={symptomsInput}
                  onChange={(e) => setSymptomsInput(e.target.value)}
                />

                <div>
                  <span className="block text-sm font-medium text-ink-primary">
                    Required Hospital Facilities
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {['ED', 'ICU', 'TRAUMA', 'CT_SCAN', 'CARDIAC_CATH', 'MATERNITY'].map((fac) => {
                      const active = reqFacilities.includes(fac);
                      return (
                        <button
                          key={fac}
                          type="button"
                          onClick={() =>
                            setReqFacilities((prev) =>
                              prev.includes(fac) ? prev.filter((x) => x !== fac) : [...prev, fac],
                            )
                          }
                          className={`rounded-[8px] border px-2.5 py-1 text-xs font-semibold ${
                            active
                              ? 'border-[#0F766E] bg-brand-healthcareSoft text-brand-healthcare'
                              : 'border-surface-border bg-surface-app text-ink-secondary'
                          }`}
                        >
                          {fac}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Textarea
                  id="obs-notes"
                  rows={2}
                  label="Handover Notes (optional)"
                  value={obsNotes}
                  onChange={(e) => setObsNotes(e.target.value)}
                />

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="md"
                    disabled={
                      activeCase.status !== EmergencyStatus.PATIENT_PICKED_UP &&
                      activeCase.status !== EmergencyStatus.HOSPITAL_SELECTION_PENDING
                    }
                    loading={observationMutation.isPending}
                    onClick={() => observationMutation.mutate()}
                  >
                    Save Observations
                  </Button>
                  <Button
                    variant="healthcare"
                    size="md"
                    leftIcon={<Building2 className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void loadRecommendations()}
                  >
                    Find Ranked Hospitals
                  </Button>
                </div>
              </div>

              {recs.length > 0 && (
                <div className="space-y-2.5 border-t border-surface-border pt-3">
                  <p className="text-xs text-ink-muted">
                    Partner-reported capacities; reserving holds 1 bed awaiting hospital acknowledgment.
                  </p>
                  {recs.map((h) => (
                    <div
                      key={h.hospitalId}
                      className="rounded-[10px] border border-surface-border bg-surface-app p-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-ink-primary">{h.hospitalName}</span>
                        <DataFreshnessBadge lastUpdatedAt={h.dataUpdatedAt} />
                      </div>
                      <div className="text-ink-secondary">{h.explanation}</div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-brand-success">
                          {h.availableCapacity} bed(s) · ETA ~{Math.ceil(h.etaSeconds / 60)} min
                        </span>
                        <Button
                          variant="primary"
                          size="sm"
                          loading={reserveHospitalMutation.isPending}
                          onClick={() => reserveHospitalMutation.mutate(h.hospitalId)}
                        >
                          {activeCase.activeHospitalReservation ? 'Switch Hospital' : 'Reserve Bed'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <Modal
        open={pnfOpen}
        title="Report Patient Not Found"
        description="This escalates the case to Dispatcher verification and logs an immutable audit event."
        onClose={() => setPnfOpen(false)}
      >
        <div className="space-y-4">
          <Textarea
            id="pnf-reason"
            label="Reason / On-Site Findings (required)"
            rows={3}
            value={pnfReason}
            onChange={(e) => setPnfReason(e.target.value)}
            placeholder="e.g. Searched landmark area for 5 mins; caller unreachable."
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPnfOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={pnfReason.trim().length < 5}
              loading={tripStepMutation.isPending}
              onClick={() =>
                activeCase?.trip &&
                tripStepMutation.mutate({
                  tripId: activeCase.trip.id,
                  version: activeCase.trip.version,
                  step: 'report-patient-not-found',
                  reason: pnfReason.trim(),
                })
              }
            >
              Escalate to Dispatcher
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={breakdownOpen}
        title="Report Vehicle Breakdown"
        description="Marks vehicle OUT_OF_SERVICE and safely returns pre-pickup cases to the dispatch queue."
        onClose={() => setBreakdownOpen(false)}
      >
        <div className="space-y-4">
          <Textarea
            id="bd-reason"
            label="Vehicle Issue Details (required)"
            rows={3}
            value={breakdownReason}
            onChange={(e) => setBreakdownReason(e.target.value)}
            placeholder="e.g. Engine warning / flat tire near intersection."
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setBreakdownOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={breakdownReason.trim().length < 5}
              loading={tripStepMutation.isPending}
              onClick={() =>
                activeCase?.trip &&
                tripStepMutation.mutate({
                  tripId: activeCase.trip.id,
                  version: activeCase.trip.version,
                  step: 'report-breakdown',
                  reason: breakdownReason.trim(),
                })
              }
            >
              Confirm Breakdown
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
