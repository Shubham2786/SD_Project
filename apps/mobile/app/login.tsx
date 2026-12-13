import { AuthTokenResponse } from '@smart-ambulance/contracts';
import { Role } from '@smart-ambulance/types';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { mobileApiFetch, useMobileAuthStore } from '../src/api';
import { MobileLang, getMobileDict, useMobileLangStore } from '../src/i18n';

export default function MobileLoginScreen() {
  const router = useRouter();
  const setSession = useMobileAuthStore((s) => s.setSession);
  const { lang, setLang, hydrate } = useMobileLangStore();
  const dict = getMobileDict(lang);

  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [email, setEmail] = useState('patient@demo.local');
  const [password, setPassword] = useState('DemoPass123!');
  const [phone, setPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devHint, setDevHint] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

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

  const onRequestOtp = async () => {
    setError(null);
    try {
      const res = await mobileApiFetch<{ resendCooldownSeconds: number; devOtpPreview?: string }>(
        '/auth/otp/request',
        {
          method: 'POST',
          body: JSON.stringify({ phone, purpose: 'CALLER_AUTH' }),
        },
      );
      setOtpSent(true);
      setCooldown(res.resendCooldownSeconds);
      setDevHint(res.devOtpPreview ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request OTP');
    }
  };

  const onVerifyOtp = async () => {
    setError(null);
    try {
      const res = await mobileApiFetch<AuthTokenResponse>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone, code: otpCode, clientType: 'mobile' }),
      });
      await setSession(res.user, res.accessToken, res.refreshToken);
      router.replace('/patient');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.row}>
        {(['en', 'hi', 'mr'] as MobileLang[]).map((code) => (
          <Pressable
            key={code}
            style={[styles.chip, lang === code && styles.chipActive]}
            onPress={() => void setLang(code)}
          >
            <Text style={lang === code ? styles.chipActiveText : undefined}>{code.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.title}>{dict.loginTitle}</Text>

      <View style={styles.row}>
        <Pressable
          style={[styles.chip, mode === 'password' && styles.chipActive]}
          onPress={() => setMode('password')}
        >
          <Text style={mode === 'password' ? styles.chipActiveText : undefined}>
            {dict.staffEmailTab}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.chip, mode === 'otp' && styles.chipActive]}
          onPress={() => setMode('otp')}
        >
          <Text style={mode === 'otp' ? styles.chipActiveText : undefined}>{dict.phoneOtpTab}</Text>
        </Pressable>
      </View>

      {mode === 'password' ? (
        <>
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
            placeholder={dict.emailPlaceholder}
          />
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder={dict.passwordPlaceholder}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Pressable style={styles.btn} onPress={() => void onLogin()}>
            <Text style={styles.btnText}>{dict.signInBtn}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder={dict.phonePlaceholder}
          />
          <Pressable
            style={[styles.btn, cooldown > 0 && { opacity: 0.5 }]}
            disabled={cooldown > 0 || !phone.trim()}
            onPress={() => void onRequestOtp()}
          >
            <Text style={styles.btnText}>
              {cooldown > 0 ? dict.resendOtp.replace('{{sec}}', String(cooldown)) : dict.sendOtpBtn}
            </Text>
          </Pressable>
          {devHint && <Text style={styles.hint}>Dev Mock OTP: {devHint}</Text>}
          {otpSent && (
            <>
              <TextInput
                style={[styles.input, { marginTop: 12 }]}
                value={otpCode}
                onChangeText={setOtpCode}
                keyboardType="number-pad"
                maxLength={6}
                placeholder={dict.otpPlaceholder}
              />
              <Pressable style={styles.btn} onPress={() => void onVerifyOtp()}>
                <Text style={styles.btnText}>{dict.verifyOtpBtn}</Text>
              </Pressable>
            </>
          )}
          {error && <Text style={styles.error}>{error}</Text>}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, justifyContent: 'center', backgroundColor: '#F4F7FB' },
  title: { fontSize: 22, fontWeight: '700', marginBottom: 16, color: '#0B2545' },
  row: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: { borderWidth: 1, borderColor: '#DCE4EE', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: '#fff', minHeight: 40, justifyContent: 'center' },
  chipActive: { backgroundColor: '#1F5FBF', borderColor: '#1F5FBF' },
  chipActiveText: { color: '#fff', fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#DCE4EE', borderRadius: 8, padding: 12, marginBottom: 12, backgroundColor: '#fff', minHeight: 48 },
  error: { color: '#B3261E', marginBottom: 12, fontWeight: '600' },
  hint: { marginTop: 8, padding: 8, backgroundColor: '#FFF4D6', color: '#8A5A00', borderRadius: 6 },
  btn: { backgroundColor: '#1F5FBF', padding: 14, borderRadius: 10, alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
