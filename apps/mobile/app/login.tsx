import { AuthTokenResponse } from '@smart-ambulance/contracts';
import { Role } from '@smart-ambulance/types';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { mobileApiFetch, useMobileAuthStore } from '../src/api';

export default function MobileLoginScreen() {
  const router = useRouter();
  const setSession = useMobileAuthStore((s) => s.setSession);
  const [email, setEmail] = useState('patient@demo.local');
  const [password, setPassword] = useState('DemoPass123!');
  const [error, setError] = useState<string | null>(null);

  const onLogin = async () => {
    setError(null);
    try {
      const res = await mobileApiFetch<AuthTokenResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, clientType: 'mobile' }),
      });
      await setSession(res.user, res.accessToken, res.refreshToken);
      if (res.user.roles.includes(Role.CREW)) {
        router.replace('/crew');
      } else {
        router.replace('/patient');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Smart Ambulance Sign In</Text>
      <View style={styles.row}>
        <Pressable style={styles.chip} onPress={() => setEmail('patient@demo.local')}>
          <Text>Patient Demo</Text>
        </Pressable>
        <Pressable style={styles.chip} onPress={() => setEmail('crew1@demo.local')}>
          <Text>Crew Demo</Text>
        </Pressable>
      </View>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        placeholder="Email"
      />
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        placeholder="Password"
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <Pressable style={styles.btn} onPress={onLogin}>
        <Text style={styles.btnText}>Sign In</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, justifyContent: 'center', backgroundColor: '#f8fafc' },
  title: { fontSize: 22, fontWeight: '700', marginBottom: 16 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: { borderWidth: 1, borderColor: '#cbd5e1', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: '#fff' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 12, marginBottom: 12, backgroundColor: '#fff' },
  error: { color: '#b91c1c', marginBottom: 12 },
  btn: { backgroundColor: '#0f172a', padding: 14, borderRadius: 8, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600' },
});

