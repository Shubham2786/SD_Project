'use client';

import { AuthUserView } from '@smart-ambulance/contracts';
import { create } from 'zustand';

interface AuthState {
  user: AuthUserView | null;
  accessToken: string | null;
  setSession: (user: AuthUserView, accessToken: string) => void;
  clearSession: () => void;
}

/**
 * Keeps only ephemeral in-memory session metadata; refresh tokens stay in HttpOnly cookies.
 */
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  setSession: (user, accessToken) => set({ user, accessToken }),
  clearSession: () => set({ user: null, accessToken: null }),
}));

