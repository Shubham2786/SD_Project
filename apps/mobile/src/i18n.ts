import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

export type MobileLang = 'en' | 'hi' | 'mr';

const DICT = {
  en: {
    sosHeading: 'Patient Emergency SOS',
    manualSos: 'REQUEST AMBULANCE SOS',
    countdown: 'Sending emergency SOS in',
    cancel: 'Cancel SOS',
    gpsBtn: 'Get Device GPS',
    fallback: 'Phone Fallback: Dial 108-SIM',
    cancelPending: 'Cancellation requested. Waiting for dispatcher confirmation.',
    needLocation: 'Location needed — tap Get Device GPS or enter coordinates.',
  },
  hi: {
    sosHeading: 'मरीज आपातकालीन SOS',
    manualSos: 'एम्बुलेंस SOS भेजें',
    countdown: 'SOS भेजा जा रहा है',
    cancel: 'रद्द करें',
    gpsBtn: 'GPS लोकेशन लें',
    fallback: 'फ़ोन सहायता: 108-SIM पर कॉल करें',
    cancelPending: 'रद्दीकरण अनुरोध भेजा गया। डिस्पॅचर पुष्टि की प्रतीक्षा है।',
    needLocation: 'लोकेशन आवश्यक है — GPS दबाएँ या निर्देशांक दर्ज करें।',
  },
  mr: {
    sosHeading: 'रुग्ण आपत्कालीन SOS',
    manualSos: 'अ‍ॅम्ब्युलन्स SOS पाठवा',
    countdown: 'SOS पाठवला जात आहे',
    cancel: 'रद्द करा',
    gpsBtn: 'GPS लोकेशन घ्या',
    fallback: 'फोन मदत: 108-SIM वर कॉल करा',
    cancelPending: 'रद्द करण्याची विनंती पाठवली. डिस्पॅचरच्या पुष्टीची प्रतीक्षा आहे.',
    needLocation: 'लोकेशन आवश्यक आहे — GPS वापरा किंवा निर्देशांक टाका.',
  },
};

export const useMobileLangStore = create<{
  lang: MobileLang;
  setLang: (lang: MobileLang) => Promise<void>;
  hydrate: () => Promise<void>;
}>((set) => ({
  lang: 'en',
  setLang: async (lang) => {
    try {
      await SecureStore.setItemAsync('sa_lang', lang);
    } catch {
      // Ignore secure store errors in test harness
    }
    set({ lang });
  },
  hydrate: async () => {
    try {
      const saved = await SecureStore.getItemAsync('sa_lang');
      if (saved === 'en' || saved === 'hi' || saved === 'mr') {
        set({ lang: saved });
      }
    } catch {
      // Ignore
    }
  },
}));

export function getMobileDict(lang: MobileLang) {
  return DICT[lang] ?? DICT.en;
}
