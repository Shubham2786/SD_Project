'use client';

import { PublicTrackingView } from '@smart-ambulance/contracts';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { OperationalMap } from '@/components/operational-map';
import { ApiClientError, apiFetch } from '@/lib/api';

export default function FamilyTrackingPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? '';

  const trackingQuery = useQuery({
    queryKey: ['public-tracking', token],
    queryFn: () => apiFetch<PublicTrackingView>(`/public/tracking/${encodeURIComponent(token)}`),
    refetchInterval: 5000,
    retry: false,
  });

  const data = trackingQuery.data;

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
          LIMITED FAMILY TRACKING VIEW
        </span>
        <h1 className="mt-3 text-xl font-bold text-slate-900">Emergency Trip Progress</h1>

        {trackingQuery.isLoading && <p className="mt-4 text-sm text-slate-500">Loading tracking status...</p>}

        {trackingQuery.isError && (
          <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            {(trackingQuery.error as ApiClientError)?.message ??
              'This tracking link is invalid, expired, or has been revoked.'}
          </div>
        )}

        {data && (
          <div className="mt-5 space-y-4">
            <div className="grid gap-3 rounded border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
              <div>
                <div className="text-slate-500">Current Phase</div>
                <div className="mt-0.5 text-sm font-bold text-slate-900">{data.status}</div>
              </div>
              <div>
                <div className="text-slate-500">Assigned Ambulance</div>
                <div className="mt-0.5 text-sm font-bold text-slate-900">
                  {data.ambulanceCallSign ?? 'Pending Allocation'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Destination Hospital</div>
                <div className="mt-0.5 font-semibold text-slate-800">
                  {data.destinationHospitalName ?? 'Not yet selected'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Approximate ETA</div>
                <div className="mt-0.5 font-semibold text-slate-800">
                  {data.etaApproximateSeconds ? `~${Math.ceil(data.etaApproximateSeconds / 60)} min (approx)` : '—'}
                </div>
              </div>
            </div>

            {data.isLocationStale && (
              <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                STALE GPS WARNING: Showing last-known ambulance location (
                {data.lastLocationAt ? new Date(data.lastLocationAt).toLocaleTimeString() : 'unavailable'}).
              </div>
            )}

            {data.ambulanceLatitude !== null && data.ambulanceLongitude !== null && (
              <OperationalMap
                center={[data.ambulanceLatitude, data.ambulanceLongitude]}
                markers={[
                  {
                    id: 'tracked-amb',
                    latitude: data.ambulanceLatitude,
                    longitude: data.ambulanceLongitude,
                    label: data.ambulanceCallSign ?? 'Ambulance',
                    kind: 'AMBULANCE',
                    stale: data.isLocationStale,
                  },
                ]}
              />
            )}
          </div>
        )}
      </div>
    </main>
  );
}

