import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

export type MobileLang = 'en' | 'hi' | 'mr';

export interface MobileDictionary {
  loginTitle: string;
  staffEmailTab: string;
  phoneOtpTab: string;
  signInBtn: string;
  sendOtpBtn: string;
  resendOtp: string;
  verifyOtpBtn: string;
  emailPlaceholder: string;
  passwordPlaceholder: string;
  phonePlaceholder: string;
  otpPlaceholder: string;
  tabHome: string;
  tabTrack: string;
  tabProfile: string;
  catAccident: string;
  catCardiac: string;
  catBreathing: string;
  catPregnancy: string;
  catOther: string;
  forMyselfTap: string;
  forSomeoneElseChecked: string;
  landmarkPlaceholder: string;
  familyPhonePlaceholder: string;
  sosHeading: string;
  manualSos: string;
  sendingSos: string;
  countdown: string;
  cancel: string;
  gpsBtn: string;
  simPinBtn: string;
  fallback: string;
  cancelPending: string;
  needLocation: string;
  activeRecentTitle: string;
  crewConsoleTitle: string;
}

const DICT: Record<MobileLang, MobileDictionary> = {
  en: {
    loginTitle: 'Smart Ambulance Sign In',
    staffEmailTab: 'Staff / Email',
    phoneOtpTab: 'Phone OTP',
    signInBtn: 'Sign In',
    sendOtpBtn: 'Send 6-Digit OTP',
    resendOtp: 'Resend in {{sec}}s',
    verifyOtpBtn: 'Verify OTP',
    emailPlaceholder: 'Email',
    passwordPlaceholder: 'Password',
    phonePlaceholder: 'Mobile phone (+91...)',
    otpPlaceholder: '6-digit OTP',
    tabHome: 'Home',
    tabTrack: 'Track',
    tabProfile: 'Profile',
    catAccident: 'Accident',
    catCardiac: 'Cardiac',
    catBreathing: 'Breathing',
    catPregnancy: 'Pregnancy',
    catOther: 'Other',
    forMyselfTap: 'For myself (tap to switch)',
    forSomeoneElseChecked: 'For someone else',
    landmarkPlaceholder: 'Landmark / Floor (optional)',
    familyPhonePlaceholder: 'Family Contact Phone (optional)',
    sosHeading: 'Patient Emergency SOS',
    manualSos: 'REQUEST AMBULANCE SOS',
    sendingSos: 'SENDING...',
    countdown: 'Sending emergency SOS in',
    cancel: 'Cancel SOS',
    gpsBtn: 'Get Device GPS',
    simPinBtn: 'Sim Pin',
    fallback: 'Phone Fallback: Dial 108-SIM',
    cancelPending: 'Cancellation requested. Waiting for dispatcher confirmation.',
    needLocation: 'Location needed — tap Get Device GPS or enter coordinates.',
    activeRecentTitle: 'Active & Recent Emergencies',
    crewConsoleTitle: 'Ambulance Crew Console',
  },
  hi: {
    loginTitle: 'स्मार्ट एम्बुलेंस साइन इन',
    staffEmailTab: 'स्टाफ / ईमेल',
    phoneOtpTab: 'फ़ोन OTP',
    signInBtn: 'साइन इन करें',
    sendOtpBtn: '6-अंकीय OTP भेजें',
    resendOtp: '{{sec}} सेकंड में पुनः भेजें',
    verifyOtpBtn: 'OTP सत्यापित करें',
    emailPlaceholder: 'ईमेल',
    passwordPlaceholder: 'पासवर्ड',
    phonePlaceholder: 'मोबाइल नंबर (+91...)',
    otpPlaceholder: '6-अंकीय OTP',
    tabHome: 'होम',
    tabTrack: 'ट्रैक करें',
    tabProfile: 'प्रोफ़ाइल',
    catAccident: 'दुर्घटना',
    catCardiac: 'हृदय',
    catBreathing: 'साँस',
    catPregnancy: 'गर्भावस्था',
    catOther: 'अन्य',
    forMyselfTap: 'स्वयं के लिए (बदलने हेतु टैप करें)',
    forSomeoneElseChecked: 'किसी अन्य व्यक्ति के लिए',
    landmarkPlaceholder: 'नज़दीकी स्थान / मंज़िल (वैकल्पिक)',
    familyPhonePlaceholder: 'परिवार संपर्क नंबर (वैकल्पिक)',
    sosHeading: 'मरीज आपातकालीन SOS',
    manualSos: 'एम्बुलेंस SOS भेजें',
    sendingSos: 'भेजा जा रहा है...',
    countdown: 'SOS भेजा जा रहा है',
    cancel: 'रद्द करें',
    gpsBtn: 'GPS लोकेशन लें',
    simPinBtn: 'सिम पिन',
    fallback: 'फ़ोन सहायता: 108-SIM पर कॉल करें',
    cancelPending: 'रद्दीकरण अनुरोध भेजा गया। डिस्पैचर पुष्टि की प्रतीक्षा है।',
    needLocation: 'लोकेशन आवश्यक है — GPS दबाएँ या निर्देशांक दर्ज करें।',
    activeRecentTitle: 'सक्रिय और हाल की आपातकालीन सेवाएँ',
    crewConsoleTitle: 'एम्बुलेंस क्रू कंसोल',
  },
  mr: {
    loginTitle: 'स्मार्ट अ‍ॅम्ब्युलन्स साइन इन',
    staffEmailTab: 'कर्मचारी / ईमेल',
    phoneOtpTab: 'फोन OTP',
    signInBtn: 'साइन इन करा',
    sendOtpBtn: '६-अंकी OTP पाठवा',
    resendOtp: '{{sec}} सेकंदांत पुन्हा पाठवा',
    verifyOtpBtn: 'OTP पडताळणी करा',
    emailPlaceholder: 'ईमेल',
    passwordPlaceholder: 'पासवर्ड',
    phonePlaceholder: 'मोबाईल क्रमांक (+91...)',
    otpPlaceholder: '६-अंकी OTP',
    tabHome: 'मुख्यपृष्ठ',
    tabTrack: 'ट्रॅक करा',
    tabProfile: 'प्रोफाइल',
    catAccident: 'अपघात',
    catCardiac: 'हृदयविकार',
    catBreathing: 'श्वासोच्छवास',
    catPregnancy: 'गर्भारपण',
    catOther: 'इतर',
    forMyselfTap: 'स्वतःसाठी (बदलण्यासाठी टॅप करा)',
    forSomeoneElseChecked: 'इतर व्यक्तीसाठी',
    landmarkPlaceholder: 'जवळची खूण / पत्ता (ऐच्छिक)',
    familyPhonePlaceholder: 'कुटुंब संपर्क क्रमांक (ऐच्छिक)',
    sosHeading: 'रुग्ण आपत्कालीन SOS',
    manualSos: 'अ‍ॅम्ब्युलन्स SOS पाठवा',
    sendingSos: 'पाठवत आहे...',
    countdown: 'SOS पाठवला जात आहे',
    cancel: 'रद्द करा',
    gpsBtn: 'GPS लोकेशन घ्या',
    simPinBtn: 'सिम पिन',
    fallback: 'फोन मदत: 108-SIM वर कॉल करा',
    cancelPending: 'रद्द करण्याची विनंती पाठवली. डिस्पॅचरच्या पुष्टीची प्रतीक्षा आहे.',
    needLocation: 'लोकेशन आवश्यक आहे — GPS वापरा किंवा निर्देशांक टाका.',
    activeRecentTitle: 'सक्रिय आणि अलीकडील आपत्कालीन विनंत्या',
    crewConsoleTitle: 'अ‍ॅम्ब्युलन्स क्रू कंसोल',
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

export function getMobileDict(lang: MobileLang): MobileDictionary {
  return DICT[lang] ?? DICT.en;
}
