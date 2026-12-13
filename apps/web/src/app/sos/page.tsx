'use client';

import { EmergencyView, PaginatedResult } from '@smart-ambulance/contracts';
import { EmergencyCategory, LocationSource } from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  CheckCircle2,
  Home,
  MapPin,
  PhoneCall,
  Share2,
  User as UserIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { MapContainer } from '@/components/operational-map';
import { BottomNavigation } from '@/components/ui/app-shell';
import { Button } from '@/components/ui/button';
import {
  CountdownRing,
  EmergencyCard,
  StatusStepper,
} from '@/components/ui/emergency-widgets';
import { Input, Textarea } from '@/components/ui/form-controls';
import { ConfirmationDialog, Modal } from '@/components/ui/modal';
import { AlertBanner, LocationStatus } from '@/components/ui/status-indicators';
import { useToast } from '@/components/ui/toast';
import { ApiClientError, apiFetch } from '@/lib/api';
import { useTranslation } from '@/lib/i18n';
import { CALLER_EMERGENCY_CATEGORIES } from '@/lib/presentation';
import { useRealtimeSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/auth-store';

interface PatientProfileDto {
  id: string;
  bloodGroup: string | null;
  allergies: string | null;
  medicalNotes: string | null;
  emergencyContacts: Array<{
    id: string;
    name: string;
    relationship: string;
    phone: string;
  }>;
}

export default function PatientSosPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const { dict } = useTranslation();

  const [activeTab, setActiveTab] = useState<'home' | 'track' | 'profile'>('home');
  const [category, setCategory] = useState<EmergencyCategory>(EmergencyCategory.GENERAL_MEDICAL);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [locationSource, setLocationSource] = useState<LocationSource>(LocationSource.MANUAL_ADDRESS);
  const [locationError, setLocationError] = useState<string | null>(null);

  const [forSomeoneElse, setForSomeoneElse] = useState(false);
  const [familyContactPhone, setFamilyContactPhone] = useState('');
  const [landmark, setLandmark] = useState('');
  const [description, setDescription] = useState('');

  // Keep a single idempotencyKey per draft & retries until server acknowledges commit
  const [idempotencyKey, setIdempotencyKey] = useState(() => `web-sos-${crypto.randomUUID()}`);
  const [createdMsg, setCreatedMsg] = useState<string | null>(null);
  const [trackingLink, setTrackingLink] = useState<string | null>(null);

  // 5-second SOS countdown (C-05)
  const [countdownOpen, setCountdownOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Cancellation confirmation modal (C-07)
  const [cancelTarget, setCancelTarget] = useState<EmergencyView | null>(null);

  // Profile fields (C-03)
  const [bloodGroup, setBloodGroup] = useState('');
  const [allergies, setAllergies] = useState('');
  const [medicalNotes, setMedicalNotes] = useState('');
  const [ecName, setEcName] = useState('');
  const [ecRel, setEcRel] = useState('');
  const [ecPhone, setEcPhone] = useState('');

  const parsedLat = latitude.trim() === '' ? null : Number(latitude);
  const parsedLng = longitude.trim() === '' ? null : Number(longitude);
  const coordsValid =
    parsedLat !== null &&
    parsedLng !== null &&
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const hasSessionHint =
    Boolean(user || accessToken) ||
    (typeof document !== 'undefined' && document.cookie.includes('sa_csrf='));

  const emergenciesQuery = useQuery({
    queryKey: ['my-emergencies'],
    queryFn: () => apiFetch<PaginatedResult<EmergencyView>>('/emergencies?page=1&pageSize=10'),
    enabled: hasSessionHint,
    refetchInterval: 8000,
  });

  const activeEmergencies = emergenciesQuery.data?.items ?? [];
  const emergencyRooms = useMemo(
    () =>
      activeEmergencies
        .filter((e) => e.status !== 'COMPLETED' && e.status !== 'CANCELLED')
        .map((e) => `emergency:${e.id}`),
    [activeEmergencies],
  );

  const { status: wsStatus } = useRealtimeSocket(accessToken, emergencyRooms, () => {
    void queryClient.invalidateQueries({ queryKey: ['my-emergencies'] });
  });

  const profileQuery = useQuery({
    queryKey: ['patient-profile'],
    queryFn: () => apiFetch<PatientProfileDto>('/patients/me'),
    enabled: activeTab === 'profile' && hasSessionHint,
  });

  useEffect(() => {
    if (profileQuery.data) {
      setBloodGroup(profileQuery.data.bloodGroup ?? '');
      setAllergies(profileQuery.data.allergies ?? '');
      setMedicalNotes(profileQuery.data.medicalNotes ?? '');
    }
  }, [profileQuery.data]);

  const sosMutation = useMutation({
    mutationFn: () => {
      if (!coordsValid || parsedLat === null || parsedLng === null) {
        throw new Error(dict.locationErrorFallback);
      }
      return apiFetch<{ emergency: EmergencyView; idempotentReplay: boolean }>('/emergencies', {
        method: 'POST',
        body: JSON.stringify({
          emergencyType: category,
          latitude: parsedLat,
          longitude: parsedLng,
          locationAccuracyMeters: accuracyMeters ?? undefined,
          locationSource,
          addressOrLandmark: landmark.trim() || undefined,
          description: description.trim() || undefined,
          familyContactPhone: familyContactPhone.trim() || undefined,
          forSomeoneElse,
          requiredCapabilities: [],
          idempotencyKey,
        }),
      });
    },
    onSuccess: (res) => {
      setCreatedMsg(
        `SOS acknowledged by server (${res.emergency.status}, ID: ${res.emergency.id.slice(0, 8)}).`,
      );
      setIdempotencyKey(`web-sos-${crypto.randomUUID()}`);
      pushToast('SOS request durably saved on server.', 'success');
      setActiveTab('track');
      void queryClient.invalidateQueries({ queryKey: ['my-emergencies'] });
    },
    onError: (err) => {
      pushToast(err instanceof Error ? err.message : dict.networkOfflineError, 'emergency');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (emg: EmergencyView) =>
      apiFetch<EmergencyView>(`/emergencies/${emg.id}/cancellation-request`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: emg.version, reason: 'Patient requested cancel' }),
      }),
    onSuccess: (updated) => {
      setCancelTarget(null);
      if (updated.cancellationRequested) {
        pushToast(dict.cancelPendingDispatcher, 'warning');
      } else {
        pushToast('Emergency request cancelled.', 'success');
      }
      void queryClient.invalidateQueries({ queryKey: ['my-emergencies'] });
    },
    onError: (err: ApiClientError) => {
      setCancelTarget(null);
      pushToast(err.message, 'emergency');
    },
  });

  const shareMutation = useMutation({
    mutationFn: (emergencyId: string) =>
      apiFetch<{ trackingPath: string; expiresAt: string }>('/tracking-links', {
        method: 'POST',
        body: JSON.stringify({ emergencyId, ttlMinutes: 120 }),
      }),
    onSuccess: (res) => {
      setTrackingLink(`${window.location.origin}${res.trackingPath}`);
      pushToast('Expiring family tracking link created.', 'success');
    },
  });

  const saveProfileMutation = useMutation({
    mutationFn: () =>
      apiFetch('/patients/me', {
        method: 'PUT',
        body: JSON.stringify({
          bloodGroup: bloodGroup.trim() || undefined,
          allergies: allergies.trim() || undefined,
          medicalNotes: medicalNotes.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      pushToast('Profile saved.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['patient-profile'] });
    },
  });

  const addContactMutation = useMutation({
    mutationFn: () =>
      apiFetch('/patients/me/contacts', {
        method: 'POST',
        body: JSON.stringify({ name: ecName, relationship: ecRel, phone: ecPhone }),
      }),
    onSuccess: () => {
      setEcName('');
      setEcRel('');
      setEcPhone('');
      pushToast('Emergency contact added.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['patient-profile'] });
    },
  });

  const detectGps = () => {
    setLocationError(null);
    if (!navigator.geolocation) {
      setLocationError(dict.locationErrorFallback);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setAccuracyMeters(pos.coords.accuracy);
        setLocationSource(LocationSource.GPS);
        pushToast('GPS location captured.', 'success');
      },
      () => {
        setLocationError(dict.locationErrorFallback);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const stopCountdown = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setCountdownOpen(false);
    setSecondsLeft(5);
  };

  useEffect(() => {
    if (!countdownOpen) return;
    if (secondsLeft <= 0) {
      setCountdownOpen(false);
      sosMutation.mutate();
      return;
    }
    const id = setTimeout(() => {
      setSecondsLeft((s) => s - 1);
    }, 1000);
    timerRef.current = id;
    return () => clearTimeout(id);
  }, [countdownOpen, secondsLeft]);

  const beginSosCountdown = () => {
    if (countdownOpen || sosMutation.isPending) return;
    if (!coordsValid) {
      setLocationError(dict.locationErrorFallback);
      return;
    }
    setLocationError(null);
    setSecondsLeft(5);
    setCountdownOpen(true);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([120, 80, 120]);
    }
  };

  return (
    <div className="min-h-screen bg-surface-app pb-20 sm:pb-8">
      <NavHeader title={dict.navSos} wsStatus={wsStatus} />

      <main id="main-content" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="hidden gap-2 rounded-[10px] border border-surface-border bg-surface-card p-1 sm:inline-flex" role="tablist" aria-label="Caller Sections">
            {(
              [
                { id: 'home', label: dict.navHome },
                { id: 'track', label: `${dict.navTrack} (${activeEmergencies.length})` },
                { id: 'profile', label: dict.navProfile },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setActiveTab(t.id)}
                className={`min-h-[38px] rounded-[8px] px-4 py-1.5 text-sm font-semibold ${
                  activeTab === t.id
                    ? 'bg-[#1F5FBF] text-white'
                    : 'text-ink-secondary hover:bg-surface-app hover:text-ink-primary'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <a
            href="tel:108"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] border border-brand-emergency/40 bg-brand-emergencySoft px-3.5 py-2 text-xs font-bold text-brand-emergency"
          >
            <PhoneCall className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{dict.phoneFallbackLabel}</span>
          </a>
        </div>

        {createdMsg && (
          <div className="mb-4">
            <AlertBanner tone="success" title={dict.serverConfirmedTitle} description={createdMsg} />
          </div>
        )}

        {activeTab === 'home' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm sm:p-6">
              <h1 className="text-2xl font-bold text-ink-primary">{dict.sosTitle}</h1>
              <p className="mt-1 text-sm text-ink-secondary">{dict.sosSubtitle}</p>

              <div className="mt-4">
                <LocationStatus
                  source={locationSource}
                  latitude={parsedLat}
                  longitude={parsedLng}
                  accuracyMeters={accuracyMeters}
                  labelReady={dict.locationStatusReady}
                  labelMissing={dict.locationStatusMissing}
                />
              </div>

              {locationError && (
                <div className="mt-3">
                  <AlertBanner tone="warning" title={dict.locationRequiredTitle} description={locationError} />
                </div>
              )}

              <div className="mt-4 space-y-4">
                <div>
                  <span className="block text-sm font-medium text-ink-primary">
                    {dict.emergencyTypeLabel}
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label={dict.emergencyTypeLabel}>
                    {CALLER_EMERGENCY_CATEGORIES.map((item) => {
                      const active = category === item.category;
                      return (
                        <button
                          key={item.category}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setCategory(item.category)}
                          className={`min-h-[48px] rounded-[10px] border px-3 py-2 text-left text-xs font-bold transition-colors ${
                            active
                              ? 'border-[#1F5FBF] bg-brand-primarySoft text-brand-primary'
                              : 'border-surface-border bg-surface-app text-ink-primary hover:bg-brand-primarySoft/40'
                          }`}
                        >
                          {dict[item.labelKey]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Input
                    id="sos-lat"
                    label={dict.latitudeLabel}
                    placeholder="e.g. 12.971600"
                    value={latitude}
                    onChange={(e) => {
                      setLatitude(e.target.value);
                      setLocationSource(LocationSource.MANUAL_ADDRESS);
                    }}
                  />
                  <Input
                    id="sos-lng"
                    label={dict.longitudeLabel}
                    placeholder="e.g. 77.594600"
                    value={longitude}
                    onChange={(e) => {
                      setLongitude(e.target.value);
                      setLocationSource(LocationSource.MANUAL_ADDRESS);
                    }}
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="md"
                    leftIcon={<MapPin className="h-4 w-4" aria-hidden="true" />}
                    onClick={detectGps}
                  >
                    {dict.locationDetectBtn}
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      setLatitude('12.971600');
                      setLongitude('77.594600');
                      setAccuracyMeters(null);
                      setLocationSource(LocationSource.MANUAL_ADDRESS);
                      setLandmark((v) => v || 'Simulated Pickup Pin — Bengaluru Central');
                    }}
                    className="min-h-[44px] rounded-[10px] border border-dashed border-surface-border px-3 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-app"
                  >
                    {dict.fillDemoCoordsBtn}
                  </button>
                </div>

                <Input
                  id="sos-landmark"
                  label={dict.landmarkLabel}
                  placeholder="Building, intersection, or floor"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    id="sos-family-phone"
                    label={dict.familyContactLabel}
                    type="tel"
                    placeholder="+91..."
                    value={familyContactPhone}
                    onChange={(e) => setFamilyContactPhone(e.target.value)}
                  />
                  <label className="flex min-h-[48px] cursor-pointer items-center gap-2 rounded-[8px] border border-surface-border bg-surface-app px-3 py-2 text-xs font-medium text-ink-primary sm:mt-6">
                    <input
                      type="checkbox"
                      checked={forSomeoneElse}
                      onChange={(e) => setForSomeoneElse(e.target.checked)}
                      className="h-4 w-4"
                    />
                    <span>{dict.forSomeoneElseLabel}</span>
                  </label>
                </div>

                <Textarea
                  id="sos-notes"
                  rows={2}
                  label={dict.notesLabel}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />

                {sosMutation.isError && (
                  <AlertBanner
                    tone="emergency"
                    title={dict.sosNotAcknowledgedTitle}
                    description={`${(sosMutation.error as ApiClientError)?.message ?? dict.networkOfflineError} ${dict.phoneFallbackLabel}`}
                  />
                )}

                {createdMsg && (
                  <AlertBanner tone="success" title={dict.serverConfirmedTitle} description={createdMsg} />
                )}

                <Button
                  type="button"
                  variant="emergency"
                  size="touch"
                  className="w-full py-4 text-lg font-extrabold tracking-wide"
                  disabled={sosMutation.isPending}
                  onClick={beginSosCountdown}
                >
                  {sosMutation.isPending ? dict.sosSending : dict.sosButton}
                </Button>
              </div>
            </section>

            <section className="rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-bold text-ink-primary">{dict.interactivePinTitle}</h2>
              <p className="mt-1 text-sm text-ink-secondary">{dict.interactivePinSubtitle}</p>
              <div className="mt-4">
                <MapContainer
                  heightClass="h-96"
                  selectable
                  center={coordsValid && parsedLat !== null && parsedLng !== null ? [parsedLat, parsedLng] : [12.9716, 77.5946]}
                  selectedPin={
                    coordsValid && parsedLat !== null && parsedLng !== null
                      ? { latitude: parsedLat, longitude: parsedLng }
                      : null
                  }
                  markers={[]}
                  onSelectLocation={(lat, lng) => {
                    setLatitude(String(lat));
                    setLongitude(String(lng));
                    setAccuracyMeters(null);
                    setLocationSource(LocationSource.MAP_PIN);
                    setLocationError(null);
                  }}
                />
              </div>
            </section>
          </div>
        )}

        {activeTab === 'track' && (
          <section className="space-y-4">
            {trackingLink && (
              <div className="rounded-[12px] border border-brand-primary/40 bg-brand-primarySoft p-4 text-sm text-ink-primary">
                <span className="font-bold">{dict.familyUrlPrefix}: </span>
                <a href={trackingLink} className="underline" target="_blank" rel="noreferrer">
                  {trackingLink}
                </a>
              </div>
            )}

            {(!hasSessionHint || emergenciesQuery.isError) && (
              <AlertBanner
                tone="warning"
                title={dict.signInRequiredTitle}
                description={dict.signInPatientHint}
              />
            )}

            {activeEmergencies.length === 0 && !emergenciesQuery.isLoading && (
              <div className="rounded-[12px] border border-surface-border bg-surface-card p-6 text-sm text-ink-secondary">
                {dict.noEmergenciesYet}
              </div>
            )}

            {activeEmergencies.map((emg) => (
              <EmergencyCard key={emg.id} emergency={emg} dict={dict}>
                <div className="space-y-3">
                  <StatusStepper status={emg.status} dict={dict} />

                  {emg.cancellationRequested && emg.status !== 'CANCELLED' && (
                    <AlertBanner
                      tone="warning"
                      title={dict.cancelPendingDispatcher}
                      description={dict.cancelPendingDesc}
                    />
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="md"
                      leftIcon={<Share2 className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => shareMutation.mutate(emg.id)}
                    >
                      {dict.shareFamilyBtn}
                    </Button>
                    {emg.status !== 'COMPLETED' && emg.status !== 'CANCELLED' && (
                      <Button
                        variant="danger"
                        size="md"
                        onClick={() => setCancelTarget(emg)}
                      >
                        {dict.cancelRequestBtn}
                      </Button>
                    )}
                  </div>
                </div>
              </EmergencyCard>
            ))}
          </section>
        )}

        {activeTab === 'profile' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-ink-primary">{dict.medicalProfileHeading}</h2>
              <Input
                id="prof-blood"
                label={dict.bloodGroupLabel}
                placeholder="e.g. O+"
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
              />
              <Input
                id="prof-allergies"
                label={dict.allergiesLabel}
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
              />
              <Textarea
                id="prof-notes"
                rows={3}
                label={dict.medicalNotesLabel}
                value={medicalNotes}
                onChange={(e) => setMedicalNotes(e.target.value)}
              />
              <Button
                variant="primary"
                size="touch"
                loading={saveProfileMutation.isPending}
                onClick={() => saveProfileMutation.mutate()}
              >
                {dict.saveProfileBtn}
              </Button>
            </section>

            <section className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-ink-primary">{dict.emergencyContactsHeading}</h2>
              <div className="space-y-2">
                {profileQuery.data?.emergencyContacts.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-[8px] border border-surface-border bg-surface-app px-3 py-2 text-sm"
                  >
                    <div>
                      <span className="font-bold text-ink-primary">{c.name}</span>{' '}
                      <span className="text-ink-secondary">({c.relationship})</span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-brand-primary">
                      {c.phone}
                    </span>
                  </div>
                ))}
              </div>
              <div className="border-t border-surface-border pt-4 space-y-3">
                <Input
                  id="new-ec-name"
                  label={dict.ecNameLabel}
                  value={ecName}
                  onChange={(e) => setEcName(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    id="new-ec-rel"
                    label={dict.ecRelationLabel}
                    value={ecRel}
                    onChange={(e) => setEcRel(e.target.value)}
                  />
                  <Input
                    id="new-ec-phone"
                    label={dict.ecPhoneLabel}
                    type="tel"
                    value={ecPhone}
                    onChange={(e) => setEcPhone(e.target.value)}
                  />
                </div>
                <Button
                  variant="healthcare"
                  size="md"
                  disabled={!ecName.trim() || !ecPhone.trim()}
                  loading={addContactMutation.isPending}
                  onClick={() => addContactMutation.mutate()}
                >
                  {dict.addEmergencyContactBtn}
                </Button>
              </div>
            </section>
          </div>
        )}
      </main>

      <Modal
        open={countdownOpen}
        title={dict.sosCountdownTitle}
        description={dict.sosCountdownHint}
        onClose={stopCountdown}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-5 py-2">
          <CountdownRing
            secondsRemaining={secondsLeft}
            totalSeconds={5}
            label={`${secondsLeft}s`}
            hint={dict.sosCountdownHint}
            urgent
          />
          <Button
            variant="secondary"
            size="touch"
            className="w-full border-brand-emergency text-brand-emergency"
            onClick={stopCountdown}
          >
            {dict.cancelCountdown}
          </Button>
        </div>
      </Modal>

      <ConfirmationDialog
        open={Boolean(cancelTarget)}
        title={dict.cancelConfirmTitle}
        description={dict.cancelConfirmBody}
        confirmLabel={dict.cancelRequestBtn}
        variant="danger"
        loading={cancelMutation.isPending}
        onConfirm={() => cancelTarget && cancelMutation.mutate(cancelTarget)}
        onCancel={() => setCancelTarget(null)}
      />

      <BottomNavigation
        items={[
          {
            id: 'home',
            label: dict.navHome,
            icon: <Home className="h-4 w-4" aria-hidden="true" />,
            active: activeTab === 'home',
            onClick: () => setActiveTab('home'),
          },
          {
            id: 'track',
            label: dict.navTrack,
            icon: <Activity className="h-4 w-4" aria-hidden="true" />,
            active: activeTab === 'track',
            onClick: () => setActiveTab('track'),
          },
          {
            id: 'profile',
            label: dict.navProfile,
            icon: <UserIcon className="h-4 w-4" aria-hidden="true" />,
            active: activeTab === 'profile',
            onClick: () => setActiveTab('profile'),
          },
        ]}
      />
    </div>
  );
}
