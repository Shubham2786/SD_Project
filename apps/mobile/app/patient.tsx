import { EmergencyView, PaginatedResult } from '@smart-ambulance/contracts';
import { EmergencyCategory, LocationSource } from '@smart-ambulance/types';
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
  Vibration,
  View,
} from 'react-native';
import { mobileApiFetch } from '../src/api';
import { MobileDictionary, getMobileDict, useMobileLangStore } from '../src/i18n';

const CATEGORIES: Array<{
  code: EmergencyCategory;
  labelKey: keyof Pick<
    MobileDictionary,
    'catAccident' | 'catCardiac' | 'catBreathing' | 'catPregnancy' | 'catOther'
  >;
}> = [
  { code: EmergencyCategory.ACCIDENT, labelKey: 'catAccident' },
  { code: EmergencyCategory.CARDIAC, labelKey: 'catCardiac' },
  { code: EmergencyCategory.RESPIRATORY, labelKey: 'catBreathing' },
  { code: EmergencyCategory.OBSTETRIC, labelKey: 'catPregnancy' },
  { code: EmergencyCategory.GENERAL_MEDICAL, labelKey: 'catOther' },
];

export default function PatientMobileScreen() {
  const queryClient = useQueryClient();
  const lang = useMobileLangStore((s) => s.lang);
  const dict = getMobileDict(lang);

  const [tab, setTab] = useState<'home' | 'track' | 'profile'>('home');
  const [category, setCategory] = useState<EmergencyCategory>(EmergencyCategory.GENERAL_MEDICAL);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number; accuracy?: number } | null>(null);
  const [source, setSource] = useState<LocationSource>(LocationSource.MANUAL_ADDRESS);
  const [forSomeoneElse, setForSomeoneElse] = useState(false);
  const [familyPhone, setFamilyPhone] = useState('');
  const [landmark, setLandmark] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `mob-sos-${Date.now()}`);

  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const emergenciesQuery = useQuery({
    queryKey: ['mobile-patient-emergencies'],
    queryFn: () => mobileApiFetch<PaginatedResult<EmergencyView>>('/emergencies?page=1&pageSize=10'),
    refetchInterval: 5000,
  });

  const sosMutation = useMutation({
    mutationFn: () => {
      if (!coords) throw new Error(dict.needLocation);
      return mobileApiFetch<{ emergency: EmergencyView }>('/emergencies', {
        method: 'POST',
        body: JSON.stringify({
          emergencyType: category,
          latitude: coords.latitude,
          longitude: coords.longitude,
          locationAccuracyMeters: coords.accuracy,
          locationSource: source,
          addressOrLandmark: landmark.trim() || undefined,
          familyContactPhone: familyPhone.trim() || undefined,
          forSomeoneElse,
          requiredCapabilities: [],
          idempotencyKey,
        }),
      });
    },
    onSuccess: (res) => {
      setFeedback(`SOS Committed (${res.emergency.status})`);
      setIdempotencyKey(`mob-sos-${Date.now()}`);
      setTab('track');
      void queryClient.invalidateQueries({ queryKey: ['mobile-patient-emergencies'] });
    },
    onError: (err) => {
      setFeedback(
        `NOT ACKNOWLEDGED: ${err instanceof Error ? err.message : 'Network error'}. ${dict.fallback}`,
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (emg: EmergencyView) =>
      mobileApiFetch<EmergencyView>(`/emergencies/${emg.id}/cancellation-request`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: emg.version, reason: 'Caller requested cancel' }),
      }),
    onSuccess: (updated) => {
      setFeedback(updated.cancellationRequested ? dict.cancelPending : 'Emergency cancelled.');
      void queryClient.invalidateQueries({ queryKey: ['mobile-patient-emergencies'] });
    },
  });

  const refreshGps = async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      setFeedback('Location permission denied. Enter landmark/simulation coordinates manually.');
      return;
    }
    const pos = await Location.getCurrentPositionAsync({});
    setCoords({
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? undefined,
    });
    setSource(LocationSource.GPS);
  };

  const startCountdown = () => {
    if (!coords) {
      setFeedback(dict.needLocation);
      return;
    }
    if (countdownSec !== null || sosMutation.isPending) return;
    Vibration.vibrate([120, 80, 120]);
    setCountdownSec(5);
    timerRef.current = setInterval(() => {
      setCountdownSec((prev) => {
        if (prev === null || prev <= 1) {
          if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
          }
          sosMutation.mutate();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const cancelCountdown = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCountdownSec(null);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.row}>
        {(
          [
            { id: 'home', label: dict.tabHome },
            { id: 'track', label: dict.tabTrack },
            { id: 'profile', label: dict.tabProfile },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.id}
            style={[styles.tabBtn, tab === t.id && styles.tabBtnActive]}
            onPress={() => setTab(t.id)}
          >
            <Text style={tab === t.id ? styles.tabActiveText : styles.tabText}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'home' && (
        <>
          <Text style={styles.heading}>{dict.sosHeading}</Text>

          <Text style={styles.meta}>
            {coords
              ? `Location (${source}): ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
              : dict.needLocation}
          </Text>

          <View style={styles.row}>
            <Pressable style={styles.secondaryBtn} onPress={() => void refreshGps()}>
              <Text>{dict.gpsBtn}</Text>
            </Pressable>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => {
                setCoords({ latitude: 12.9716, longitude: 77.5946 });
                setSource(LocationSource.MANUAL_ADDRESS);
              }}
            >
              <Text>{dict.simPinBtn}</Text>
            </Pressable>
          </View>

          <View style={styles.chipWrap}>
            {CATEGORIES.map((c) => (
              <Pressable
                key={c.code}
                style={[styles.chip, category === c.code && styles.chipActive]}
                onPress={() => setCategory(c.code)}
              >
                <Text style={category === c.code ? styles.tabActiveText : undefined}>
                  {dict[c.labelKey]}
                </Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            style={styles.secondaryBtn}
            onPress={() => setForSomeoneElse((v) => !v)}
          >
            <Text>
              {forSomeoneElse ? `✓ ${dict.forSomeoneElseChecked}` : dict.forMyselfTap}
            </Text>
          </Pressable>

          <TextInput
            style={styles.input}
            placeholder={dict.landmarkPlaceholder}
            value={landmark}
            onChangeText={setLandmark}
          />
          <TextInput
            style={styles.input}
            placeholder={dict.familyPhonePlaceholder}
            keyboardType="phone-pad"
            value={familyPhone}
            onChangeText={setFamilyPhone}
          />

          {countdownSec !== null ? (
            <View style={styles.countdownBox}>
              <Text style={styles.countdownNum}>{countdownSec}s</Text>
              <Text style={styles.meta}>{dict.countdown}</Text>
              <Pressable style={styles.secondaryBtn} onPress={cancelCountdown}>
                <Text style={{ color: '#B3261E', fontWeight: '700' }}>{dict.cancel}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              style={styles.sosBtn}
              onPress={startCountdown}
              disabled={sosMutation.isPending}
            >
              <Text style={styles.sosText}>
                {sosMutation.isPending ? dict.sendingSos : dict.manualSos}
              </Text>
            </Pressable>
          )}

          <Pressable style={styles.fallbackBtn} onPress={() => void Linking.openURL('tel:108')}>
            <Text style={styles.fallbackText}>{dict.fallback}</Text>
          </Pressable>
        </>
      )}

      {tab === 'track' && (
        <>
          <Text style={styles.subheading}>{dict.activeRecentTitle}</Text>
          {emergenciesQuery.data?.items.map((item) => (
            <View key={item.id} style={styles.card}>
              <Text style={styles.cardTitle}>
                {item.emergencyType} — {item.status}
              </Text>
              <Text style={styles.meta}>
                Unit: {item.activeAssignment?.ambulanceCallSign ?? 'Finding an ambulance'}
              </Text>
              {item.cancellationRequested && item.status !== 'CANCELLED' && (
                <Text style={styles.warn}>{dict.cancelPending}</Text>
              )}
              {item.status !== 'COMPLETED' && item.status !== 'CANCELLED' && (
                <Pressable style={styles.cancelBtn} onPress={() => cancelMutation.mutate(item)}>
                  <Text style={styles.sosText}>Request Cancel</Text>
                </Pressable>
              )}
            </View>
          ))}
        </>
      )}

      {tab === 'profile' && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Emergency Profile</Text>
          <Text style={styles.meta}>
            Use the web or `/patients/me` profile settings to update blood group and emergency contacts.
          </Text>
        </View>
      )}

      {feedback && <Text style={styles.feedback}>{feedback}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, backgroundColor: '#F4F7FB', flexGrow: 1 },
  heading: { fontSize: 22, fontWeight: '700', color: '#0B2545' },
  subheading: { fontSize: 16, fontWeight: '700', color: '#0B2545' },
  meta: { fontSize: 14, color: '#475569' },
  row: { flexDirection: 'row', gap: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#DCE4EE', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: '#fff', minHeight: 40, justifyContent: 'center' },
  chipActive: { backgroundColor: '#1F5FBF', borderColor: '#1F5FBF' },
  tabBtn: { flex: 1, borderWidth: 1, borderColor: '#DCE4EE', padding: 10, borderRadius: 8, alignItems: 'center', backgroundColor: '#fff', minHeight: 44, justifyContent: 'center' },
  tabBtnActive: { backgroundColor: '#1F5FBF', borderColor: '#1F5FBF' },
  tabText: { fontWeight: '700', color: '#0B2545' },
  tabActiveText: { fontWeight: '700', color: '#fff' },
  input: { borderWidth: 1, borderColor: '#DCE4EE', borderRadius: 8, padding: 12, backgroundColor: '#fff', minHeight: 48 },
  secondaryBtn: { borderWidth: 1, borderColor: '#DCE4EE', padding: 12, borderRadius: 8, alignItems: 'center', backgroundColor: '#fff', minHeight: 48, justifyContent: 'center' },
  sosBtn: { backgroundColor: '#B3261E', padding: 18, borderRadius: 12, alignItems: 'center', minHeight: 56, justifyContent: 'center' },
  sosText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  fallbackBtn: { padding: 12, borderRadius: 8, backgroundColor: '#FDECEA', borderWidth: 1, borderColor: '#B3261E', alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  fallbackText: { color: '#B3261E', fontWeight: '700' },
  countdownBox: { padding: 16, borderRadius: 12, backgroundColor: '#FDECEA', borderWidth: 2, borderColor: '#B3261E', alignItems: 'center', gap: 8 },
  countdownNum: { fontSize: 36, fontWeight: '800', color: '#B3261E' },
  feedback: { padding: 10, backgroundColor: '#FFF4D6', borderRadius: 6, fontSize: 13, color: '#8A5A00' },
  warn: { color: '#8A5A00', fontWeight: '700', marginTop: 4 },
  card: { padding: 12, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#DCE4EE', gap: 6 },
  cardTitle: { fontWeight: '700', fontSize: 15, color: '#0B2545' },
  cancelBtn: { marginTop: 6, backgroundColor: '#B3261E', padding: 12, borderRadius: 8, alignItems: 'center', minHeight: 48, justifyContent: 'center' },
});
