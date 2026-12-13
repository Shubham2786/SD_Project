'use client';

import { EmergencyView, PaginatedResult } from '@smart-ambulance/contracts';
import { EmergencyCategory, LocationSource } from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { ApiClientError, apiFetch } from '@/lib/api';

export default function PatientSosPage() {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<EmergencyCategory>(EmergencyCategory.CARDIAC);
  const [latitude, setLatitude] = useState('12.9716');
  const [longitude, setLongitude] = useState('77.5946');
  const [landmark, setLandmark] = useState('MG Road Metro Station');
  const [description, setDescription] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => `web-sos-${crypto.randomUUID()}`);
  const [createdMsg, setCreatedMsg] = useState<string | null>(null);
  const [trackingLink, setTrackingLink] = useState<string | null>(null);

  const emergenciesQuery = useQuery({
    queryKey: ['my-emergencies'],
    queryFn: () => apiFetch<PaginatedResult<EmergencyView>>('/emergencies?page=1&pageSize=10'),
    refetchInterval: 5000,
  });

  const sosMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ emergency: EmergencyView; idempotentReplay: boolean }>('/emergencies', {
        method: 'POST',
        body: JSON.stringify({
          emergencyType: category,
          latitude: Number(latitude),
          longitude: Number(longitude),
          locationSource: LocationSource.MANUAL_ADDRESS,
          addressOrLandmark: landmark,
          description: description || undefined,
          requiredCapabilities: [],
          idempotencyKey,
        }),
      }),
    onSuccess: (res) => {
      setCreatedMsg(
        `SOS acknowledged by server (${res.emergency.status}, ID: ${res.emergency.id.slice(0, 8)}).`,
      );
      setIdempotencyKey(`web-sos-${crypto.randomUUID()}`);
      void queryClient.invalidateQueries({ queryKey: ['my-emergencies'] });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (emg: EmergencyView) =>
      apiFetch<EmergencyView>(`/emergencies/${emg.id}/cancellation-request`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: emg.version, reason: 'Patient requested cancel' }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-emergencies'] }),
  });

  const shareMutation = useMutation({
    mutationFn: (emergencyId: string) =>
      apiFetch<{ trackingPath: string; expiresAt: string }>('/tracking-links', {
        method: 'POST',
        body: JSON.stringify({ emergencyId, ttlMinutes: 120 }),
      }),
    onSuccess: (res) => setTrackingLink(`${window.location.origin}${res.trackingPath}`),
  });

  const detectGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setLatitude(pos.coords.latitude.toFixed(6));
      setLongitude(pos.coords.longitude.toFixed(6));
    });
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <NavHeader title="Patient SOS Portal" />
      <main className="mx-auto grid max-w-6xl gap-6 px-6 py-8 md:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Trigger Simulated SOS</h1>
          <p className="mt-1 text-xs text-slate-600">
            SOS is never shown as successful until PostgreSQL durably commits the emergency.
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Emergency Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EmergencyCategory)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.values(EmergencyCategory).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Latitude</label>
                <input
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Longitude</label>
                <input
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={detectGps}
              className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Use Browser GPS
            </button>

            <div>
              <label className="block text-xs font-medium text-slate-700">Landmark / Address</label>
              <input
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Optional Notes</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {sosMutation.isError && (
              <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                <p className="font-semibold">
                  SOS NOT ACKNOWLEDGED: {(sosMutation.error as ApiClientError)?.message}
                </p>
                <p className="mt-1">
                  Simulated Phone Fallback: Call <strong>108-SIM-DISPATCH</strong> or retry with the
                  same idempotency key.
                </p>
              </div>
            )}

            {createdMsg && (
              <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                {createdMsg}
              </div>
            )}

            <button
              type="button"
              disabled={sosMutation.isPending}
              onClick={() => sosMutation.mutate()}
              className="w-full rounded bg-red-700 py-3 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {sosMutation.isPending ? 'Sending SOS...' : 'SUBMIT DURABLE SOS'}
            </button>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">My Emergencies</h2>
          {emergenciesQuery.isLoading && <p className="mt-4 text-xs text-slate-500">Loading...</p>}
          {emergenciesQuery.isError && (
            <p className="mt-4 text-xs text-red-700">
              Sign in as a Patient (or Dispatcher) to view emergencies.
            </p>
          )}
          {emergenciesQuery.data?.items.length === 0 && (
            <p className="mt-4 text-xs text-slate-500">No emergencies recorded yet.</p>
          )}

          {trackingLink && (
            <div className="mt-3 rounded border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
              Family Tracking URL:{' '}
              <a href={trackingLink} className="underline" target="_blank" rel="noreferrer">
                {trackingLink}
              </a>
            </div>
          )}

          <div className="mt-4 space-y-3">
            {emergenciesQuery.data?.items.map((emg) => (
              <div key={emg.id} className="rounded border border-slate-200 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    {emg.emergencyType} ({emg.id.slice(0, 8)})
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800">
                    {emg.status} · v{emg.version}
                  </span>
                </div>
                {emg.activeAssignment && (
                  <p className="mt-1 text-slate-600">
                    Ambulance: {emg.activeAssignment.ambulanceCallSign} ({emg.activeAssignment.status})
                  </p>
                )}
                {emg.escalationRequired && (
                  <p className="mt-1 font-medium text-amber-800">
                    Escalation: {emg.escalationReason}
                  </p>
                )}
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => shareMutation.mutate(emg.id)}
                    className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
                  >
                    Create Family Link
                  </button>
                  {emg.status !== 'COMPLETED' && emg.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => cancelMutation.mutate(emg)}
                      className="rounded border border-red-300 px-2 py-1 text-red-700 hover:bg-red-50"
                    >
                      Request Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

