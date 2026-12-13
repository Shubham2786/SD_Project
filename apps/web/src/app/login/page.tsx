'use client';

import { AuthTokenResponse } from '@smart-ambulance/contracts';
import { Role } from '@smart-ambulance/types';
import { KeyRound, Phone, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { NavHeader } from '@/components/nav-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form-controls';
import { AlertBanner } from '@/components/ui/status-indicators';
import { useToast } from '@/components/ui/toast';
import { ApiClientError, apiFetch } from '@/lib/api';
import { getDictionary } from '@/lib/i18n';
import { useAuthStore } from '@/store/auth-store';
import { useUiStore } from '@/store/ui-store';

const DEMO_ACCOUNTS = [
  { label: 'Patient', email: 'patient@demo.local' },
  { label: 'Dispatcher', email: 'dispatcher@demo.local' },
  { label: 'Hospital Staff', email: 'hospital@demo.local' },
  { label: 'System Admin', email: 'admin@demo.local' },
  { label: 'Crew-1', email: 'crew1@demo.local' },
];

export default function LoginPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const setSession = useAuthStore((s) => s.setSession);
  const lang = useUiStore((s) => s.language);
  const dict = getDictionary(lang);

  const [authMethod, setAuthMethod] = useState<'password' | 'otp'>('password');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('dispatcher@demo.local');
  const [password, setPassword] = useState('DemoPass123!');
  const [fullName, setFullName] = useState('');

  // Phone OTP state
  const [phone, setPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [otpFullName, setOtpFullName] = useState('');
  const [ecName, setEcName] = useState('');
  const [ecRelation, setEcRelation] = useState('');
  const [ecPhone, setEcPhone] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setInterval(() => {
      setCooldownSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownSec]);

  const routeByRole = (roles: Role[]) => {
    if (roles.includes(Role.DISPATCHER)) return '/dispatcher';
    if (roles.includes(Role.CREW)) return '/crew';
    if (roles.includes(Role.HOSPITAL_STAFF)) return '/hospital';
    if (roles.includes(Role.ADMIN)) return '/admin';
    return '/sos';
  };

  const onPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data =
        mode === 'login'
          ? await apiFetch<AuthTokenResponse>('/auth/login', {
              method: 'POST',
              body: JSON.stringify({ email, password, clientType: 'web' }),
            })
          : await apiFetch<AuthTokenResponse>('/auth/register', {
              method: 'POST',
              body: JSON.stringify({ email, password, fullName }),
            });
      setSession(data.user, data.accessToken);
      setRedirecting(true);
      router.push(routeByRole(data.user.roles));
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reach API server. Verify the API service is running.',
      );
      setLoading(false);
    }
  };

  const handleRequestOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        challengeId: string;
        phone: string;
        expiresInSeconds: number;
        resendCooldownSeconds: number;
        devOtpPreview?: string;
      }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone, purpose: 'CALLER_AUTH' }),
      });
      setOtpSent(true);
      setCooldownSec(res.resendCooldownSeconds);
      setDevOtpPreview(res.devOtpPreview ?? null);
      pushToast('6-digit OTP requested via SMS adapter.', 'success');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to send OTP request.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<AuthTokenResponse>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({
          phone,
          code: otpCode,
          fullName: otpFullName.trim() || undefined,
          emergencyContact:
            ecName.trim() && ecPhone.trim()
              ? {
                  name: ecName.trim(),
                  relationship: ecRelation.trim() || 'Family',
                  phone: ecPhone.trim(),
                }
              : undefined,
          clientType: 'web',
        }),
      });
      setSession(data.user, data.accessToken);
      setRedirecting(true);
      router.push(routeByRole(data.user.roles));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to verify OTP code.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-app">
      <NavHeader title="Authentication" />
      <main id="main-content" className="mx-auto max-w-md px-4 py-8 sm:px-6 sm:py-10">
        <div className="rounded-[12px] border border-surface-border bg-surface-card p-6 shadow-sm">
          <div className="mb-4 flex gap-2 rounded-[10px] border border-surface-border bg-surface-app p-1" role="tablist" aria-label="Authentication method">
            <button
              type="button"
              role="tab"
              aria-selected={authMethod === 'password'}
              onClick={() => {
                setAuthMethod('password');
                setError(null);
              }}
              className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-[8px] text-xs font-semibold ${
                authMethod === 'password'
                  ? 'bg-[#1F5FBF] text-white'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{dict.passwordTabLabel}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMethod === 'otp'}
              onClick={() => {
                setAuthMethod('otp');
                setError(null);
              }}
              className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-[8px] text-xs font-semibold ${
                authMethod === 'otp'
                  ? 'bg-[#1F5FBF] text-white'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{dict.otpTabLabel}</span>
            </button>
          </div>

          {authMethod === 'password' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <h1 className="text-xl font-bold text-ink-primary">
                  {mode === 'login' ? 'Sign In' : 'Patient Registration'}
                </h1>
                <button
                  type="button"
                  onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
                  className="text-xs font-semibold text-brand-primary hover:underline"
                >
                  {mode === 'login' ? 'Create Patient Account' : 'Back to Sign In'}
                </button>
              </div>

              {mode === 'login' && (
                <div className="mt-4">
                  <p className="text-xs font-medium text-ink-secondary">
                    Demo Simulation Accounts (Password: DemoPass123!):
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <button
                        key={acc.email}
                        type="button"
                        onClick={() => {
                          setEmail(acc.email);
                          setPassword('DemoPass123!');
                        }}
                        className="rounded-[8px] border border-surface-border bg-surface-app px-2.5 py-1.5 text-xs font-medium text-ink-primary hover:bg-brand-primarySoft"
                      >
                        {acc.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={onPasswordSubmit} className="mt-5 space-y-4">
                {mode === 'register' && (
                  <Input
                    id="fullName"
                    label="Full Name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                )}

                <Input
                  id="email"
                  label="Email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />

                <Input
                  id="password"
                  label="Password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />

                {error && <AlertBanner tone="emergency" title="Sign-In Error" description={error} />}

                <Button
                  type="submit"
                  variant="primary"
                  size="touch"
                  className="w-full"
                  loading={loading || redirecting}
                >
                  {redirecting
                    ? 'Signed in! Opening portal...'
                    : loading
                      ? 'Signing in...'
                      : mode === 'login'
                        ? 'Sign In'
                        : 'Register & Sign In'}
                </Button>
              </form>
            </>
          ) : (
            <>
              <h1 className="text-xl font-bold text-ink-primary">Caller Phone OTP</h1>
              <p className="mt-1 text-xs text-ink-secondary">
                Register or sign in quickly with SMS OTP verification. Mock SMS provider is enabled
                in development.
              </p>

              <form onSubmit={handleVerifyOtp} className="mt-4 space-y-4">
                <Input
                  id="otpPhone"
                  label={dict.phoneLabel}
                  type="tel"
                  placeholder="+919876543210"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={!phone.trim() || cooldownSec > 0 || loading}
                    onClick={() => void handleRequestOtp()}
                    className="w-full"
                  >
                    {cooldownSec > 0 ? `Resend OTP in ${cooldownSec}s` : dict.sendOtpBtn}
                  </Button>
                </div>

                {devOtpPreview && (
                  <div className="rounded-[10px] border border-brand-warning/40 bg-brand-warningSoft p-3 text-xs text-brand-warning">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        Development Mock SMS Preview: <code className="font-bold">{devOtpPreview}</code>
                      </span>
                      <button
                        type="button"
                        onClick={() => setOtpCode(devOtpPreview)}
                        className="rounded border border-brand-warning px-2 py-0.5 font-semibold hover:bg-white/40"
                      >
                        Autofill
                      </button>
                    </div>
                  </div>
                )}

                {otpSent && (
                  <>
                    <Input
                      id="otpCode"
                      label={dict.otpLabel}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="6-digit OTP"
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    />
                    <Input
                      id="otpName"
                      label="Your Name (optional for new account)"
                      value={otpFullName}
                      onChange={(e) => setOtpFullName(e.target.value)}
                    />
                    <div className="rounded-[10px] border border-surface-border bg-surface-app p-3 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
                        <ShieldCheck className="h-4 w-4 text-brand-healthcare" aria-hidden="true" />
                        <span>Optional Emergency Contact</span>
                      </div>
                      <Input
                        id="ecName"
                        label="Contact Name"
                        value={ecName}
                        onChange={(e) => setEcName(e.target.value)}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          id="ecRel"
                          label="Relationship"
                          placeholder="Spouse / Parent"
                          value={ecRelation}
                          onChange={(e) => setEcRelation(e.target.value)}
                        />
                        <Input
                          id="ecPhone"
                          label="Contact Phone"
                          type="tel"
                          value={ecPhone}
                          onChange={(e) => setEcPhone(e.target.value)}
                        />
                      </div>
                    </div>
                  </>
                )}

                {error && <AlertBanner tone="emergency" title="OTP Verification Error" description={error} />}

                {otpSent && (
                  <Button
                    type="submit"
                    variant="primary"
                    size="touch"
                    className="w-full"
                    disabled={otpCode.length !== 6}
                    loading={loading || redirecting}
                  >
                    {dict.verifyOtpBtn}
                  </Button>
                )}
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
