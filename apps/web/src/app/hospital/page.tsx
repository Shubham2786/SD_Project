'use client';

import { EmergencyView, HospitalCapacityBucketView, PaginatedResult } from '@smart-ambulance/contracts';
import { HospitalResourceType } from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { ApiClientError, apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';

interface HospitalRow {
  id: string;
  code: string;
  name: string;
  facilities: string[];
  capacities: HospitalCapacityBucketView[];
}

export default function HospitalStaffPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const [feedback, setFeedback] = useState<string | null>(null);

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

  const capacityMutation = useMutation({
    mutationFn: (bucket: HospitalCapacityBucketView & { newTotal: number; newOccupied: number }) =>
      apiFetch(`/hospitals/${bucket.hospitalId}/capacity`, {
        method: 'PATCH',
        body: JSON.stringify({
          expectedVersion: bucket.version,
          resourceType: bucket.resourceType as HospitalResourceType,
          totalCapacity: bucket.newTotal,
          occupiedCapacity: bucket.newOccupied,
          unavailableCapacity: bucket.unavailableCapacity,
        }),
      }),
    onSuccess: () => {
      setFeedback('Capacity bucket updated safely (active reservations preserved).');
      void queryClient.invalidateQueries({ queryKey: ['hospitals-list'] });
    },
    onError: (e: ApiClientError) => setFeedback(e.message),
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
      setFeedback('Hospital reservation updated.');
      void queryClient.invalidateQueries({ queryKey: ['hospital-cases'] });
      void queryClient.invalidateQueries({ queryKey: ['hospitals-list'] });
    },
    onError: (e: ApiClientError) => setFeedback(e.message),
  });

  const handoverAckMutation = useMutation({
    mutationFn: ({ tripId, version }: { tripId: string; version: number }) =>
      apiFetch(`/trips/${tripId}/handover`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: version, reason: 'Hospital staff acknowledged arrival' }),
      }),
    onSuccess: () => {
      setFeedback('Patient handover acknowledged.');
      void queryClient.invalidateQueries({ queryKey: ['hospital-cases'] });
    },
    onError: (e: ApiClientError) => setFeedback(e.message),
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <NavHeader title="Hospital Staff Portal" />
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {feedback && (
          <div className="rounded border border-slate-300 bg-white p-3 text-xs text-slate-900">
            {feedback}
          </div>
        )}

        <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            {myHospital ? myHospital.name : 'Hospital Capacity Management'}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Active reserved beds cannot be overwritten; reducing total capacity below commitments
            triggers a reconciliation conflict.
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {myHospital?.capacities.map((bucket) => (
              <div key={bucket.id} className="rounded border border-slate-200 p-4 text-xs">
                <div className="font-bold text-slate-900">{bucket.resourceType}</div>
                <div className="mt-2 space-y-1 text-slate-700">
                  <div>Total: {bucket.totalCapacity}</div>
                  <div>Occupied: {bucket.occupiedCapacity}</div>
                  <div>Reserved: {bucket.reservedCapacity}</div>
                  <div className="font-semibold text-emerald-800">
                    Available: {bucket.availableCapacity}
                  </div>
                </div>
                {bucket.reconciliationConflict && (
                  <div className="mt-2 rounded bg-red-100 px-2 py-1 font-semibold text-red-900">
                    RECONCILIATION CONFLICT
                  </div>
                )}
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      capacityMutation.mutate({
                        ...bucket,
                        newTotal: bucket.totalCapacity + 1,
                        newOccupied: bucket.occupiedCapacity,
                      })
                    }
                    className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
                  >
                    +1 Total Bed
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      capacityMutation.mutate({
                        ...bucket,
                        newTotal: Math.max(0, bucket.totalCapacity - 1),
                        newOccupied: bucket.occupiedCapacity,
                      })
                    }
                    className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
                  >
                    -1 Total Bed
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Incoming Reservations &amp; Arrivals</h2>
          {casesQuery.isError && (
            <p className="mt-2 text-xs text-red-700">
              Sign in as Hospital Staff to manage incoming reservations.
            </p>
          )}
          <div className="mt-4 space-y-3">
            {casesQuery.data?.items.map((emg) => {
              const res = emg.activeHospitalReservation;
              return (
                <div key={emg.id} className="rounded border border-slate-200 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {emg.emergencyType} ({emg.id.slice(0, 8)}) · {emg.status}
                    </span>
                    {res && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">
                        {res.resourceType}: {res.status} (v{res.version})
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {res?.status === 'PENDING_ACKNOWLEDGMENT' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            resActionMutation.mutate({
                              id: res.id,
                              version: res.version,
                              action: 'accept',
                            })
                          }
                          className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                        >
                          Accept Reservation
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            resActionMutation.mutate({
                              id: res.id,
                              version: res.version,
                              action: 'reject',
                            })
                          }
                          className="rounded border border-red-300 px-3 py-1.5 text-red-700 hover:bg-red-50"
                        >
                          Reject Reservation
                        </button>
                      </>
                    )}
                    {emg.trip && emg.status === 'ARRIVED_AT_HOSPITAL' && (
                      <button
                        type="button"
                        onClick={() =>
                          handoverAckMutation.mutate({
                            tripId: emg.trip!.id,
                            version: emg.trip!.version,
                          })
                        }
                        className="rounded bg-slate-900 px-3 py-1.5 font-semibold text-white"
                      >
                        Acknowledge Arrival &amp; Handover
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}

