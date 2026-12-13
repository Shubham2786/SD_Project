'use client';

import { PublicTrackingView } from '@smart-ambulance/contracts';
import { useQuery } from '@tanstack/react-query';
import { Building2, Clock, ShieldCheck, Truck } from 'lucide-react';
import { useParams } from 'next/navigation';
import { LanguageSwitcher, ThemeToggle } from '@/components/ui/app-shell';
import { OperationalMap } from '@/components/operational-map';
import { StatusStepper } from '@/components/ui/emergency-widgets';
import { AlertBanner, DataFreshnessBadge, StatusBadge } from '@/components/ui/status-indicators';
import { ApiClientError, apiFetch } from '@/lib/api';
import { useTranslation } from '@/lib/i18n';
import { presentEmergencyStatus } from '@/lib/presentation';

export default function FamilyTrackingPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? '';
  const { dict, t, formatTime } = useTranslation();

  const trackingQuery = useQuery({
    queryKey: ['public-tracking', token],
    queryFn: () => apiFetch<PublicTrackingView>(`/public/tracking/${encodeURIComponent(token)}`),
    refetchInterval: 5000,
    retry: false,
  });

  const data = trackingQuery.data;
  const statusPres = data ? presentEmergencyStatus(data.status, dict) : null;

  return (
    <div className="min-h-screen bg-surface-app">
      <header className="border-b border-surface-border bg-surface-card px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-brand-healthcare/40 bg-brand-healthcareSoft px-3 py-1 text-xs font-bold text-brand-healthcare">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>{dict.familyBadge}</span>
          </span>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="rounded-[12px] border border-surface-border bg-surface-card p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">
                {dict.familyHeading}
              </h1>
              <p className="mt-1 text-xs text-ink-secondary">{dict.simulationNotice}</p>
            </div>
            {statusPres && <StatusBadge label={statusPres.label} tone={statusPres.tone} />}
          </div>

          {trackingQuery.isLoading && (
            <p className="mt-6 text-sm text-ink-secondary">{dict.familyLoading}</p>
          )}

          {trackingQuery.isError && (
            <div className="mt-5">
              <AlertBanner
                tone="emergency"
                title={dict.familyUnavailableTitle}
                description={
                  (trackingQuery.error as ApiClientError)?.message ?? dict.familyUnavailableDesc
                }
              />
            </div>
          )}

          {data && (
            <div className="mt-6 space-y-5">
              <StatusStepper status={data.status} dict={dict} />

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-[10px] border border-surface-border bg-surface-app p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                    <Clock className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                    <span>{dict.familyApproxEta}</span>
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-ink-primary">
                    {data.etaApproximateSeconds
                      ? `~${Math.ceil(data.etaApproximateSeconds / 60)} min`
                      : dict.familyCalculatingEta}
                  </div>
                </div>

                <div className="rounded-[10px] border border-surface-border bg-surface-app p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                    <Truck className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                    <span>{dict.familyAssignedAmbulance}</span>
                  </div>
                  <div className="mt-1 text-lg font-bold text-ink-primary">
                    {data.ambulanceCallSign ?? dict.familyAwaitingAmbulance}
                  </div>
                  <div className="mt-1">
                    <DataFreshnessBadge
                      lastUpdatedAt={data.lastLocationAt}
                      isStale={data.isLocationStale}
                      labelPrefix="GPS"
                    />
                  </div>
                </div>

                <div className="rounded-[10px] border border-surface-border bg-surface-app p-4 sm:col-span-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                    <Building2 className="h-4 w-4 text-brand-healthcare" aria-hidden="true" />
                    <span>{dict.familyDestHospital}</span>
                  </div>
                  <div className="mt-1 text-base font-bold text-ink-primary">
                    {data.destinationHospitalName ?? dict.familyHospitalTbd}
                  </div>
                </div>
              </div>

              {data.isLocationStale && (
                <AlertBanner
                  tone="warning"
                  title={dict.familyStaleWarningTitle}
                  description={t('familyStaleWarningDesc', {
                    time: data.lastLocationAt ? formatTime(data.lastLocationAt) : dict.neverLabel,
                  })}
                />
              )}

              {data.ambulanceLatitude !== null && data.ambulanceLongitude !== null && (
                <OperationalMap
                  heightClass="h-72"
                  center={[data.ambulanceLatitude, data.ambulanceLongitude]}
                  markers={[
                    {
                      id: 'tracked-amb',
                      latitude: data.ambulanceLatitude,
                      longitude: data.ambulanceLongitude,
                      label: data.ambulanceCallSign ?? dict.ambulanceWord,
                      kind: 'AMBULANCE',
                      stale: data.isLocationStale,
                    },
                  ]}
                />
              )}

              <p className="text-xs text-ink-muted">{dict.familyPrivacyNotice}</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
