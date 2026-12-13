import { EmergencyView, HospitalRecommendationView, PaginatedResult } from '@smart-ambulance/contracts';
import { HospitalResourceType } from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { mobileApiFetch } from '../src/api';

export default function CrewMobileScreen() {
  const queryClient = useQueryClient();
  const [recs, setRecs] = useState<HospitalRecommendationView[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const casesQuery = useQuery({
    queryKey: ['mobile-crew-emergencies'],
    queryFn: () => mobileApiFetch<PaginatedResult<EmergencyView>>('/emergencies?page=1&pageSize=10'),
    refetchInterval: 4000,
  });

  const activeCase = casesQuery.data?.items[0];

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
    mutationFn: ({ tripId, version, step }: { tripId: string; version: number; step: string }) =>
      mobileApiFetch(`/trips/${tripId}/${step}`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: version }),
      }),
    onSuccess: () => {
      setStatusMsg('Trip status updated.');
      void queryClient.invalidateQueries({ queryKey: ['mobile-crew-emergencies'] });
    },
  });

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

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Ambulance Crew Console</Text>
      {statusMsg && <Text style={styles.info}>{statusMsg}</Text>}

      {!activeCase ? (
        <Text style={styles.meta}>No active emergency assignment.</Text>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {activeCase.emergencyType} — {activeCase.status} (v{activeCase.version})
          </Text>

          {activeCase.activeAssignment?.status === 'RESERVED' && (
            <View style={styles.row}>
              <Pressable
                style={styles.primaryBtn}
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
          )}

          {activeCase.trip && (
            <View style={styles.actions}>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() =>
                  tripStepMutation.mutate({
                    tripId: activeCase.trip!.id,
                    version: activeCase.trip!.version,
                    step: 'arrive-pickup',
                  })
                }
              >
                <Text>Mark Arrived at Pickup</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() =>
                  tripStepMutation.mutate({
                    tripId: activeCase.trip!.id,
                    version: activeCase.trip!.version,
                    step: 'pickup',
                  })
                }
              >
                <Text>Confirm Patient Pickup</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => void fetchHospitals(activeCase.id)}
              >
                <Text>Load Ranked Hospitals</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() =>
                  tripStepMutation.mutate({
                    tripId: activeCase.trip!.id,
                    version: activeCase.trip!.version,
                    step: 'arrive-hospital',
                  })
                }
              >
                <Text>Mark Arrived at Hospital</Text>
              </Pressable>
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
  container: { padding: 20, gap: 12, backgroundColor: '#f8fafc', flexGrow: 1 },
  heading: { fontSize: 22, fontWeight: '700' },
  meta: { fontSize: 13, color: '#475569' },
  info: { padding: 10, backgroundColor: '#dcfce7', borderRadius: 6, fontSize: 13 },
  card: { padding: 14, backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', gap: 10 },
  cardTitle: { fontWeight: '700', fontSize: 15 },
  row: { flexDirection: 'row', gap: 8 },
  actions: { gap: 8 },
  recBox: { padding: 10, backgroundColor: '#f1f5f9', borderRadius: 6, gap: 6 },
  primaryBtn: { backgroundColor: '#0f172a', padding: 12, borderRadius: 8, alignItems: 'center' },
  dangerBtn: { backgroundColor: '#b91c1c', padding: 12, borderRadius: 8, alignItems: 'center' },
  secondaryBtn: { borderWidth: 1, borderColor: '#cbd5e1', padding: 12, borderRadius: 8, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600' },
});

