'use client';

import { create } from 'zustand';

export type SupportedLanguage = 'en' | 'hi' | 'mr';
export type ThemeMode = 'light' | 'dark';

interface UiPreferencesState {
  language: SupportedLanguage;
  theme: ThemeMode;
  hydrated: boolean;
  setLanguage: (lang: SupportedLanguage) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  hydrateFromStorage: () => void;
}

export const useUiStore = create<UiPreferencesState>((set, get) => ({
  language: 'en',
  theme: 'light',
  hydrated: false,
  setLanguage: (language) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('sa_lang', language);
        document.documentElement.lang = language;
      } catch {
        // Ignore storage unavailability
      }
    }
    set({ language });
  },
  setTheme: (theme) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('sa_theme', theme);
        document.documentElement.classList.toggle('dark', theme === 'dark');
      } catch {
        // Ignore storage unavailability
      }
    }
    set({ theme });
  },
  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },
  hydrateFromStorage: () => {
    if (get().hydrated || typeof window === 'undefined') return;
    let language: SupportedLanguage = 'en';
    let theme: ThemeMode = 'light';
    try {
      const savedLang = window.localStorage.getItem('sa_lang');
      if (savedLang === 'en' || savedLang === 'hi' || savedLang === 'mr') {
        language = savedLang;
      } else if (typeof navigator !== 'undefined' && navigator.language) {
        const navLang = navigator.language.toLowerCase();
        if (navLang.startsWith('mr')) {
          language = 'mr';
        } else if (navLang.startsWith('hi')) {
          language = 'hi';
        }
      }
      const savedTheme = window.localStorage.getItem('sa_theme');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        theme = savedTheme;
      }
      document.documentElement.lang = language;
      document.documentElement.dataset.theme = theme;
      document.documentElement.classList.toggle('dark', theme === 'dark');
    } catch {
      // Ignore storage unavailability
    }
    set({ language, theme, hydrated: true });
  },
}));
