import { EmergencyView, PaginatedResult } from '@smart-ambulance/contracts';
import { EmergencyCategory, LocationSource } from '@smart-ambulance/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { mobileApiFetch } from '../src/api';

export default function PatientMobileScreen() {
  const queryClient = useQueryClient();
  const [coords, setCoords] = useState({ latitude: 12.9716, longitude: 77.5946 });
  const [feedback, setFeedback] = useState<string | null>(null);

  const emergenciesQuery = useQuery({
    queryKey: ['mobile-patient-emergencies'],
    queryFn: () => mobileApiFetch<PaginatedResult<EmergencyView>>('/emergencies?page=1&pageSize=10'),
    refetchInterval: 5000,
  });

  const sosMutation = useMutation({
    mutationFn: () =>
      mobileApiFetch<{ emergency: EmergencyView }>('/emergencies', {
        method: 'POST',
        body: JSON.stringify({
          emergencyType: EmergencyCategory.CARDIAC,
          latitude: coords.latitude,
          longitude: coords.longitude,
          locationSource: LocationSource.GPS,
          requiredCapabilities: [],
          idempotencyKey: `mob-sos-${Date.now()}`,
        }),
      }),
    onSuccess: (res) => {
      setFeedback(`SOS Committed (${res.emergency.status})`);
      void queryClient.invalidateQueries({ queryKey: ['mobile-patient-emergencies'] });
    },
    onError: (err) => {
      setFeedback(`NOT ACKNOWLEDGED: ${err instanceof Error ? err.message : 'Network error'}. Fallback: Call 108-SIM.`);
    },
  });

  const refreshGps = async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      setFeedback('Location permission denied; using manual coordinates.');
      return;
    }
    const pos = await Location.getCurrentPositionAsync({});
    setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Patient Emergency SOS</Text>
      <Text style={styles.meta}>
        Location: {coords.latitude.toFixed(4)}, {coords.longitude.toFixed(4)}
      </Text>
      <Pressable style={styles.secondaryBtn} onPress={refreshGps}>
        <Text>Refresh Device GPS</Text>
      </Pressable>
      <Pressable
        style={styles.sosBtn}
        onPress={() => sosMutation.mutate()}
        disabled={sosMutation.isPending}
      >
        <Text style={styles.sosText}>
          {sosMutation.isPending ? 'SENDING SOS...' : 'MANUAL SOS'}
        </Text>
      </Pressable>
      {feedback && <Text style={styles.feedback}>{feedback}</Text>}

      <Text style={styles.subheading}>Active &amp; Recent Emergencies</Text>
      {emergenciesQuery.data?.items.map((item) => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.cardTitle}>
            {item.emergencyType} — {item.status}
          </Text>
          <Text style={styles.meta}>
            Unit: {item.activeAssignment?.ambulanceCallSign ?? 'Awaiting dispatch'}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, backgroundColor: '#f8fafc', flexGrow: 1 },
  heading: { fontSize: 22, fontWeight: '700' },
  subheading: { fontSize: 16, fontWeight: '700', marginTop: 12 },
  meta: { fontSize: 13, color: '#475569' },
  secondaryBtn: { borderWidth: 1, borderColor: '#cbd5e1', padding: 12, borderRadius: 8, alignItems: 'center', backgroundColor: '#fff' },
  sosBtn: { backgroundColor: '#b91c1c', padding: 18, borderRadius: 10, alignItems: 'center' },
  sosText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  feedback: { padding: 10, backgroundColor: '#fef3c7', borderRadius: 6, fontSize: 13 },
  card: { padding: 12, backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontWeight: '700', fontSize: 14 },
});

