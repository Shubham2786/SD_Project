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
} from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import React, { useEffect, useRef, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { mobileApiFetch, useMobileAuthStore } from '../src/api';

interface GpsPacket {
  trackingSessionId: string;
  sequenceNumber: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  deviceTimestamp: string;
}

export default function CrewMobileScreen() {
  const queryClient = useQueryClient();
  const user = useMobileAuthStore((s) => s.user);
  const [recs, setRecs] = useState<HospitalRecommendationView[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [symptoms, setSymptoms] = useState('Acute chest discomfort');
  const [pnfReason, setPnfReason] = useState('');
  const [gpsActive, setGpsActive] = useState(false);
  const [buffered, setBuffered] = useState<GpsPacket[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const seqRef = useRef(1);
  const sessionRef = useRef(`mob-crew-${Date.now()}`);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const ambulancesQuery = useQuery({
    queryKey: ['mobile-crew-ambulances'],
    queryFn: () => mobileApiFetch<PaginatedResult<AmbulanceView>>('/ambulances?page=1&pageSize=50'),
    refetchInterval: 8000,
  });

  const casesQuery = useQuery({
    queryKey: ['mobile-crew-emergencies'],
    queryFn: () => mobileApiFetch<PaginatedResult<EmergencyView>>('/emergencies?page=1&pageSize=10'),
    refetchInterval: 4000,
  });

  const myAmb = ambulancesQuery.data?.items.find((a) => a.id === user?.ambulanceId);
  const activeCase = casesQuery.data?.items[0];

  // 5-second GPS loop with offline buffering preserving original device timestamps
  useEffect(() => {
    if (!gpsActive || !myAmb) return;
    const tick = async () => {
      let lat = myAmb.latitude ?? 12.9716;
      let lng = myAmb.longitude ?? 77.5946;
      let acc = 25;
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const pos = await Location.getCurrentPositionAsync({});
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
          acc = pos.coords.accuracy ?? 15;
        }
      } catch {
        // Use fallback last coordinates only on emulator/headless failure
      }

      const packet: GpsPacket = {
        trackingSessionId: sessionRef.current,
        sequenceNumber: seqRef.current++,
        latitude: lat,
        longitude: lng,
        accuracyMeters: acc,
        deviceTimestamp: new Date().toISOString(),
      };

      const queue = [...buffered, packet];
      const unsent: GpsPacket[] = [];
      for (const p of queue) {
        try {
          await mobileApiFetch(`/ambulances/${myAmb.id}/location`, {
            method: 'POST',
            body: JSON.stringify(p),
          });
        } catch {
          unsent.push(p);
        }
      }
      setBuffered(unsent);
    };

    void tick();
    const timer = setInterval(() => void tick(), 5000);
    return () => clearInterval(timer);
  }, [gpsActive, myAmb, buffered]);

  const availabilityMutation = useMutation({
    mutationFn: (status: AmbulanceStatus) =>
      mobileApiFetch(`/ambulances/${myAmb!.id}/availability`, {
        method: 'POST',
        body: JSON.stringify({ status, expectedVersion: myAmb!.version, reason: 'Crew toggle' }),
      }),
    onSuccess: () => {
      setStatusMsg('Availability updated.');
      void queryClient.invalidateQueries({ queryKey: ['mobile-crew-ambulances'] });
    },
    onError: (e) => setStatusMsg(e instanceof Error ? e.message : 'Unable to toggle status'),
  });

  const acceptMutation = useMutation({
    mutationFn: (assign: NonNullable<EmergencyView['activeAssignment']>) =>
      mobileApiFetch(`/assignments/${assign.id}/accept`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: assign.version }),
      }),
    onSuccess: () => {
      setStatusMsg('Assignment accepted.');
      void queryClient.invalidateQueries({ queryKey: ['mobile-crew-emergencies'] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (assign: NonNullable<EmergencyView['activeAssignment']>) =>
      mobileApiFetch(`/assignments/${assign.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: assign.version, reason: 'Crew unavailable' }),
      }),
    onSuccess: () => {
      setStatusMsg('Assignment rejected.');
      void queryClient.invalidateQueries({ queryKey: ['mobile-crew-emergencies'] });
    },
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
      step: string;
      reason?: string;
    }) =>
      mobileApiFetch(`/trips/${tripId}/${step}`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: version, reason }),
      }),
    onSuccess: () => {
      setStatusMsg('Trip status updated.');
      setPnfReason('');
      void queryClient.invalidateQueries({ queryKey: ['mobile-crew-emergencies'] });
    },
    onError: (e) => setStatusMsg(e instanceof Error ? e.message : 'Update failed'),
  });

  const saveObservations = async () => {
    if (!activeCase) return;
    await mobileApiFetch(`/emergencies/${activeCase.id}/observations`, {
      method: 'POST',
      body: JSON.stringify({
        expectedVersion: activeCase.version,
        observedSymptoms: symptoms
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        requiredFacilities: ['ED'],
        requiredResourceType: HospitalResourceType.EMERGENCY_BED,
      }),
    });
    setStatusMsg('Observations saved.');
    void queryClient.invalidateQueries({ queryKey: ['mobile-crew-emergencies'] });
  };

  const fetchHospitals = async (emergencyId: string) => {
    const res = await mobileApiFetch<{ recommendations: HospitalRecommendationView[] }>(
      `/emergencies/${emergencyId}/hospital-recommendations`,
    );
    setRecs(res.recommendations);
  };

  const reserveHospital = async (emergency: EmergencyView, hospitalId: string) => {
    await mobileApiFetch(`/emergencies/${emergency.id}/hospital-reservations`, {
      method: 'POST',
      body: JSON.stringify({
        expectedVersion: emergency.version,
        hospitalId,
        resourceType: HospitalResourceType.EMERGENCY_BED,
      }),
    });
    setStatusMsg('Hospital capacity reserved; awaiting hospital acknowledgment.');
    void queryClient.invalidateQueries({ queryKey: ['mobile-crew-emergencies'] });
  };

  const offerSecLeft = activeCase?.activeAssignment?.expiresAt
    ? Math.max(0, Math.ceil((new Date(activeCase.activeAssignment.expiresAt).getTime() - nowMs) / 1000))
    : 0;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Ambulance Crew Console</Text>

      {myAmb && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {myAmb.callSign} ({myAmb.status})
          </Text>
          <Text style={styles.meta}>
            GPS: {myAmb.isLocationStale ? 'STALE DATA WARNING' : 'Fresh'} · Buffered: {buffered.length}
          </Text>
          <View style={styles.row}>
            <Pressable style={styles.secondaryBtn} onPress={() => setGpsActive((v) => !v)}>
              <Text>{gpsActive ? 'Stop 5s GPS' : 'Start 5s GPS'}</Text>
            </Pressable>
            {myAmb.status === AmbulanceStatus.OFFLINE && (
              <Pressable
                style={styles.primaryBtn}
                onPress={() => availabilityMutation.mutate(AmbulanceStatus.AVAILABLE)}
              >
                <Text style={styles.btnText}>Go Available</Text>
              </Pressable>
            )}
            {myAmb.status === AmbulanceStatus.AVAILABLE && (
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => availabilityMutation.mutate(AmbulanceStatus.OFFLINE)}
              >
                <Text>Go Offline</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}

      {statusMsg && <Text style={styles.info}>{statusMsg}</Text>}

      {!activeCase ? (
        <Text style={styles.meta}>No active emergency assignment.</Text>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {activeCase.emergencyType} — {activeCase.status} (v{activeCase.version})
          </Text>
          <Text style={styles.meta}>
            Location:{' '}
            {activeCase.addressOrLandmark ??
              `${activeCase.latitude.toFixed(4)}, ${activeCase.longitude.toFixed(4)}`}
          </Text>
          {activeCase.callerPhone && (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => void Linking.openURL(`tel:${activeCase.callerPhone}`)}
            >
              <Text>Call Caller: {activeCase.callerPhone}</Text>
            </Pressable>
          )}

          {activeCase.activeAssignment?.status === 'RESERVED' && (
            <View style={{ gap: 8 }}>
              <Text style={{ color: '#8A5A00', fontWeight: '700' }}>
                Offer Expires in: {offerSecLeft}s
              </Text>
              <View style={styles.row}>
                <Pressable
                  style={[styles.primaryBtn, offerSecLeft === 0 && { opacity: 0.5 }]}
                  disabled={offerSecLeft === 0}
                  onPress={() => acceptMutation.mutate(activeCase.activeAssignment!)}
                >
                  <Text style={styles.btnText}>Accept Offer</Text>
                </Pressable>
                <Pressable
                  style={styles.dangerBtn}
                  onPress={() => rejectMutation.mutate(activeCase.activeAssignment!)}
                >
                  <Text style={styles.btnText}>Reject</Text>
                </Pressable>
              </View>
            </View>
          )}

          {activeCase.trip && (
            <View style={styles.actions}>
              {(activeCase.status === EmergencyStatus.DRIVER_ACCEPTED ||
                activeCase.status === EmergencyStatus.EN_ROUTE_TO_PATIENT) && (
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() =>
                    tripStepMutation.mutate({
                      tripId: activeCase.trip!.id,
                      version: activeCase.trip!.version,
                      step: 'arrive-pickup',
                    })
                  }
                >
                  <Text style={styles.btnText}>Mark Arrived at Pickup</Text>
                </Pressable>
              )}

              {activeCase.status === EmergencyStatus.ARRIVED_AT_PICKUP && (
                <>
                  <Pressable
                    style={styles.primaryBtn}
                    onPress={() =>
                      tripStepMutation.mutate({
                        tripId: activeCase.trip!.id,
                        version: activeCase.trip!.version,
                        step: 'pickup',
                      })
                    }
                  >
                    <Text style={styles.btnText}>Confirm Patient Pickup</Text>
                  </Pressable>
                  <TextInput
                    style={styles.input}
                    placeholder="Reason if patient not found..."
                    value={pnfReason}
                    onChangeText={setPnfReason}
                  />
                  <Pressable
                    style={styles.dangerBtn}
                    disabled={pnfReason.trim().length < 5}
                    onPress={() =>
                      tripStepMutation.mutate({
                        tripId: activeCase.trip!.id,
                        version: activeCase.trip!.version,
                        step: 'report-patient-not-found',
                        reason: pnfReason,
                      })
                    }
                  >
                    <Text style={styles.btnText}>Report Patient Not Found</Text>
                  </Pressable>
                </>
              )}

              {(activeCase.status === EmergencyStatus.PATIENT_PICKED_UP ||
                activeCase.status === EmergencyStatus.HOSPITAL_SELECTION_PENDING) && (
                <>
                  <TextInput
                    style={styles.input}
                    value={symptoms}
                    onChangeText={setSymptoms}
                    placeholder="Observed symptoms"
                  />
                  <Pressable style={styles.secondaryBtn} onPress={() => void saveObservations()}>
                    <Text>Save Patient Observations</Text>
                  </Pressable>
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => void fetchHospitals(activeCase.id)}
                  >
                    <Text>Load Ranked Hospitals</Text>
                  </Pressable>
                </>
              )}

              {(activeCase.status === EmergencyStatus.HOSPITAL_CONFIRMED ||
                activeCase.status === EmergencyStatus.EN_ROUTE_TO_HOSPITAL) && (
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() =>
                    tripStepMutation.mutate({
                      tripId: activeCase.trip!.id,
                      version: activeCase.trip!.version,
                      step: 'arrive-hospital',
                    })
                  }
                >
                  <Text style={styles.btnText}>Mark Arrived at Hospital</Text>
                </Pressable>
              )}

              {(activeCase.status === EmergencyStatus.ARRIVED_AT_HOSPITAL ||
                activeCase.status === EmergencyStatus.HANDOVER_PENDING) && (
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() =>
                    tripStepMutation.mutate({
                      tripId: activeCase.trip!.id,
                      version: activeCase.trip!.version,
                      step: 'complete',
                    })
                  }
                >
                  <Text style={styles.btnText}>Complete Handover &amp; Trip</Text>
                </Pressable>
              )}

              <Pressable
                style={styles.dangerBtn}
                onPress={() =>
                  tripStepMutation.mutate({
                    tripId: activeCase.trip!.id,
                    version: activeCase.trip!.version,
                    step: 'report-breakdown',
                    reason: 'Crew reported vehicle breakdown from mobile console',
                  })
                }
              >
                <Text style={styles.btnText}>Report Vehicle Breakdown</Text>
              </Pressable>
            </View>
          )}

          {recs.map((h) => (
            <View key={h.hospitalId} style={styles.recBox}>
              <Text style={styles.cardTitle}>{h.hospitalName}</Text>
              <Text style={styles.meta}>{h.explanation}</Text>
              <Pressable
                style={styles.primaryBtn}
                onPress={() => void reserveHospital(activeCase, h.hospitalId)}
              >
                <Text style={styles.btnText}>Reserve Bed</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, backgroundColor: '#F4F7FB', flexGrow: 1 },
  heading: { fontSize: 22, fontWeight: '700', color: '#0B2545' },
  meta: { fontSize: 13, color: '#475569' },
  info: { padding: 10, backgroundColor: '#EAF6ED', borderRadius: 6, fontSize: 13, color: '#1B7F3B' },
  card: { padding: 14, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#DCE4EE', gap: 10 },
  cardTitle: { fontWeight: '700', fontSize: 15, color: '#0B2545' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actions: { gap: 8 },
  input: { borderWidth: 1, borderColor: '#DCE4EE', borderRadius: 8, padding: 10, backgroundColor: '#fff', minHeight: 44 },
  recBox: { padding: 10, backgroundColor: '#EAF2FF', borderRadius: 8, gap: 6 },
  primaryBtn: { backgroundColor: '#1F5FBF', padding: 12, borderRadius: 8, alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  dangerBtn: { backgroundColor: '#B3261E', padding: 12, borderRadius: 8, alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  secondaryBtn: { borderWidth: 1, borderColor: '#DCE4EE', padding: 12, borderRadius: 8, alignItems: 'center', minHeight: 48, justifyContent: 'center', backgroundColor: '#fff' },
  btnText: { color: '#fff', fontWeight: '700' },
});
