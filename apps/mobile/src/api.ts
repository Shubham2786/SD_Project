import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { AuthUserView } from '@smart-ambulance/contracts';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface MobileAuthState {
  user: AuthUserView | null;
  accessToken: string | null;
  setSession: (user: AuthUserView, accessToken: string, refreshToken?: string) => Promise<void>;
  clearSession: () => Promise<void>;
}

export const useMobileAuthStore = create<MobileAuthState>((set) => ({
  user: null,
  accessToken: null,
  setSession: async (user, accessToken, refreshToken) => {
    await SecureStore.setItemAsync('sa_access_token', accessToken);
    if (refreshToken) {
      await SecureStore.setItemAsync('sa_refresh_token', refreshToken);
    }
    set({ user, accessToken });
  },
  clearSession: async () => {
    await SecureStore.deleteItemAsync('sa_access_token');
    await SecureStore.deleteItemAsync('sa_refresh_token');
    set({ user: null, accessToken: null });
  },
}));

export async function mobileApiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = useMobileAuthStore.getState().accessToken;
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    throw new Error(String(data.message ?? `HTTP ${res.status}`));
  }
  return data as T;
}

