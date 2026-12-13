import { SupportedLanguage } from '@/store/ui-store';

export interface TranslationDictionary {
  appName: string;
  simulationNotice: string;
  navHome: string;
  navSos: string;
  navTrack: string;
  navProfile: string;
  navCrew: string;
  navDispatcher: string;
  navHospital: string;
  navAdmin: string;
  navSimulation: string;
  signIn: string;
  signOut: string;
  sosButton: string;
  sosTitle: string;
  sosSubtitle: string;
  sosSending: string;
  sosCountdownTitle: string;
  sosCountdownHint: string;
  cancelCountdown: string;
  locationStatusReady: string;
  locationStatusMissing: string;
  locationDetectBtn: string;
  locationErrorFallback: string;
  phoneFallbackLabel: string;
  emergencyTypeLabel: string;
  catAccident: string;
  catCardiac: string;
  catBreathing: string;
  catPregnancy: string;
  catOther: string;
  forSomeoneElseLabel: string;
  familyContactLabel: string;
  landmarkLabel: string;
  notesLabel: string;
  statusWaiting: string;
  statusDriverWaiting: string;
  statusOnTheWay: string;
  statusWithPatient: string;
  statusSelectingHospital: string;
  statusHeadingHospital: string;
  statusAtHospital: string;
  statusCompleted: string;
  statusCancelled: string;
  cancelRequestBtn: string;
  cancelConfirmTitle: string;
  cancelConfirmBody: string;
  cancelPendingDispatcher: string;
  shareFamilyBtn: string;
  networkOfflineError: string;
  otpTabLabel: string;
  passwordTabLabel: string;
  sendOtpBtn: string;
  verifyOtpBtn: string;
  phoneLabel: string;
  otpLabel: string;
}

const EN: TranslationDictionary = {
  appName: 'Smart Ambulance Sim',
  simulationNotice: 'ACADEMIC SIMULATION ONLY — NOT FOR REAL EMERGENCIES',
  navHome: 'Home',
  navSos: 'Patient SOS',
  navTrack: 'Track',
  navProfile: 'Profile',
  navCrew: 'Ambulance Crew',
  navDispatcher: 'Dispatcher',
  navHospital: 'Hospital',
  navAdmin: 'Admin',
  navSimulation: 'Simulation',
  signIn: 'Sign In',
  signOut: 'Logout',
  sosButton: 'REQUEST AMBULANCE SOS',
  sosTitle: 'Emergency SOS Dispatch',
  sosSubtitle:
    'SOS confirms only after server acknowledgment. A 5-second countdown prevents accidental triggers.',
  sosSending: 'Submitting SOS to server...',
  sosCountdownTitle: 'Sending emergency SOS in',
  sosCountdownHint: 'Press Cancel immediately if triggered by mistake.',
  cancelCountdown: 'Cancel SOS Countdown',
  locationStatusReady: 'Location ready',
  locationStatusMissing: 'Location needed — use GPS, tap the map, or enter an address.',
  locationDetectBtn: 'Use Device GPS',
  locationErrorFallback:
    "We couldn't access your location. Tap the map to place a pin or enter the address manually.",
  phoneFallbackLabel: 'Emergency Phone Fallback: Dial 108-SIM-DISPATCH',
  emergencyTypeLabel: 'Emergency Type',
  catAccident: 'Accident / Trauma',
  catCardiac: 'Cardiac',
  catBreathing: 'Breathing',
  catPregnancy: 'Pregnancy',
  catOther: 'Other / General',
  forSomeoneElseLabel: 'Requesting help for someone else (bystander)',
  familyContactLabel: 'Optional Family Contact Number',
  landmarkLabel: 'Landmark or Street Address (Optional)',
  notesLabel: 'Brief Notes / Visible Condition (Optional)',
  statusWaiting: 'Finding an ambulance',
  statusDriverWaiting: 'Waiting for driver',
  statusOnTheWay: 'Ambulance on the way',
  statusWithPatient: 'Crew is with the patient',
  statusSelectingHospital: 'Selecting hospital',
  statusHeadingHospital: 'Heading to hospital',
  statusAtHospital: 'Arrived at hospital',
  statusCompleted: 'Patient handed over',
  statusCancelled: 'Request cancelled',
  cancelRequestBtn: 'Request Cancel',
  cancelConfirmTitle: 'Cancel Emergency Request?',
  cancelConfirmBody:
    'If an ambulance has not accepted yet, the request cancels immediately. After acceptance, the dispatcher will review.',
  cancelPendingDispatcher: 'Cancellation requested. Waiting for dispatcher confirmation.',
  shareFamilyBtn: 'Create Family Link',
  networkOfflineError: 'No connection. You can still call 108-SIM-DISPATCH or retry.',
  otpTabLabel: 'Phone OTP',
  passwordTabLabel: 'Email & Password',
  sendOtpBtn: 'Send 6-Digit OTP',
  verifyOtpBtn: 'Verify & Continue',
  phoneLabel: 'Mobile Phone Number',
  otpLabel: '6-Digit OTP Code',
};

const HI: TranslationDictionary = {
  ...EN,
  appName: 'स्मार्ट एम्बुलेंस सिम',
  simulationNotice: 'केवल शैक्षणिक सिमुलेशन — वास्तविक आपातकाल के लिए नहीं',
  navHome: 'होम',
  navSos: 'मरीज SOS',
  navTrack: 'ट्रैक करें',
  navProfile: 'प्रोफ़ाइल',
  navCrew: 'एम्बुलेंस क्रू',
  navDispatcher: 'डिस्पैचर',
  navHospital: 'अस्पताल',
  navAdmin: 'एडमिन',
  navSimulation: 'सिमुलेशन',
  signIn: 'साइन इन',
  signOut: 'लॉगआउट',
  sosButton: 'एम्बुलेंस SOS भेजें',
  sosTitle: 'आपातकालीन SOS सहायता',
  sosSubtitle: 'गलती से दबने से रोकने के लिए 5-सेकंड का काउंटडाउन। सर्वर पुष्टि के बाद ही SOS दर्ज होगा।',
  sosSending: 'SOS सर्वर पर भेजा जा रहा है...',
  sosCountdownTitle: 'आपातकालीन SOS भेजा जा रहा है',
  sosCountdownHint: 'गलती होने पर तुरंत रद्द करें दबाएँ।',
  cancelCountdown: 'काउंटडाउन रद्द करें',
  locationStatusReady: 'लोकेशन तैयार है',
  locationStatusMissing: 'लोकेशन आवश्यक है — GPS उपयोग करें, मैप पर पिन लगाएँ, या पता लिखें।',
  locationDetectBtn: 'GPS लोकेशन लें',
  locationErrorFallback: 'लोकेशन प्राप्त नहीं हो सकी। कृपया मैप पर पिन लगाएँ या पता दर्ज करें।',
  phoneFallbackLabel: 'फ़ोन सहायता: 108-SIM-DISPATCH पर कॉल करें',
  emergencyTypeLabel: 'आपातकाल का प्रकार',
  catAccident: 'दुर्घटना / चोट',
  catCardiac: 'हृदय संबंधी',
  catBreathing: 'साँस की तकलीफ',
  catPregnancy: 'गर्भावस्था',
  catOther: 'अन्य / सामान्य',
  forSomeoneElseLabel: 'किसी अन्य व्यक्ति के लिए मदद माँग रहे हैं',
  familyContactLabel: 'परिवार संपर्क नंबर (वैकल्पिक)',
  landmarkLabel: 'नज़दीकी स्थान / पता (वैकल्पिक)',
  notesLabel: 'संक्षिप्त विवरण (वैकल्पिक)',
  statusWaiting: 'एम्बुलेंस खोजी जा रही है',
  statusDriverWaiting: 'ड्राइवर की पुष्टि की प्रतीक्षा',
  statusOnTheWay: 'एम्बुलेंस रास्ते में है',
  statusWithPatient: 'टीम मरीज के पास है',
  statusSelectingHospital: 'अस्पताल चुना जा रहा है',
  statusHeadingHospital: 'अस्पताल की ओर रवाना',
  statusAtHospital: 'अस्पताल पहुँच गए',
  statusCompleted: 'मरीज को अस्पताल सौंपा गया',
  statusCancelled: 'अनुरोध रद्द किया गया',
  cancelRequestBtn: 'रद्द करने का अनुरोध',
  cancelConfirmTitle: 'आपातकालीन अनुरोध रद्द करें?',
  cancelConfirmBody: 'ड्राइवर की स्वीकृति से पहले यह तुरंत रद्द होगा; स्वीकृति के बाद डिस्पैचर समीक्षा करेगा।',
  cancelPendingDispatcher: 'रद्दीकरण अनुरोध भेजा गया। डिस्पैचर पुष्टि की प्रतीक्षा है।',
  shareFamilyBtn: 'परिवार ट्रैकिंग लिंक बनाएँ',
  networkOfflineError: 'नेटवर्क उपलब्ध नहीं है। कृपया 108-SIM-DISPATCH पर कॉल करें या पुनः प्रयास करें।',
  otpTabLabel: 'फ़ोन OTP',
  passwordTabLabel: 'ईमेल और पासवर्ड',
  sendOtpBtn: '6-अंकीय OTP भेजें',
  verifyOtpBtn: 'सत्यापित करें और आगे बढ़ें',
  phoneLabel: 'मोबाइल फ़ोन नंबर',
  otpLabel: '6-अंकीय OTP कोड',
};

const MR: TranslationDictionary = {
  ...EN,
  appName: 'स्मार्ट अ‍ॅम्ब्युलन्स सिम',
  simulationNotice: 'केवळ शैक्षणिक सिम्युलेशन — प्रत्यक्ष आपत्कालीन सेवेसाठी नाही',
  navHome: 'मुख्यपृष्ठ',
  navSos: 'रुग्ण SOS',
  navTrack: 'ट्रॅक करा',
  navProfile: 'प्रोफाइल',
  navCrew: 'अ‍ॅम्ब्युलन्स क्रू',
  navDispatcher: 'डिस्पॅचर',
  navHospital: 'रुग्णालय',
  navAdmin: 'अ‍ॅडमिन',
  navSimulation: 'सिम्युलेशन',
  signIn: 'साइन इन',
  signOut: 'लॉगआउट',
  sosButton: 'अ‍ॅम्ब्युलन्स SOS पाठवा',
  sosTitle: 'आपत्कालीन SOS मदत',
  sosSubtitle: 'चुकीने दाबले जाऊ नये म्हणून ५ सेकंदांची उलटगणती. सर्व्हर पुष्टीनंतरच SOS नोंदवला जाईल.',
  sosSending: 'SOS सर्व्हरकडे पाठवत आहे...',
  sosCountdownTitle: 'आपत्कालीन SOS पाठवला जात आहे',
  sosCountdownHint: 'चूक झाल्यास लगेच रद्द करा दाबा.',
  cancelCountdown: 'उलटगणती रद्द करा',
  locationStatusReady: 'लोकेशन तयार आहे',
  locationStatusMissing: 'लोकेशन आवश्यक आहे — GPS वापरा, नकाशावर पिन लावा किंवा पत्ता टाका.',
  locationDetectBtn: 'GPS लोकेशन घ्या',
  locationErrorFallback: 'लोकेशन मिळू शकले नाही. कृपया नकाशावर पिन लावा किंवा पत्ता लिहा.',
  phoneFallbackLabel: 'फोन मदत: 108-SIM-DISPATCH वर कॉल करा',
  emergencyTypeLabel: 'आपत्कालीन प्रकार',
  catAccident: 'अपघात / दुखापत',
  catCardiac: 'हृदयाशी संबंधित',
  catBreathing: 'श्वासोच्छवासाचा त्रास',
  catPregnancy: 'गर्भारपण',
  catOther: 'इतर / सामान्य',
  forSomeoneElseLabel: 'इतर व्यक्तीसाठी मदत मागत आहे',
  familyContactLabel: 'कुटुंबाचा संपर्क क्रमांक (ऐच्छिक)',
  landmarkLabel: 'जवळची खूण / पत्ता (ऐच्छिक)',
  notesLabel: 'थोडक्यात माहिती (ऐच्छिक)',
  statusWaiting: 'अ‍ॅम्ब्युलन्स शोधत आहे',
  statusDriverWaiting: 'ड्रायव्हरच्या प्रतिसादाची प्रतीक्षा',
  statusOnTheWay: 'अ‍ॅम्ब्युलन्स येत आहे',
  statusWithPatient: 'पथक रुग्णाजवळ आहे',
  statusSelectingHospital: 'रुग्णालय निवडत आहे',
  statusHeadingHospital: 'रुग्णालयाकडे रवाना',
  statusAtHospital: 'रुग्णालयात पोहोचले',
  statusCompleted: 'रुग्णाला रुग्णालयात सुपूर्द केले',
  statusCancelled: 'विनंती रद्द केली',
  cancelRequestBtn: 'रद्द करण्याची विनंती',
  cancelConfirmTitle: 'आपत्कालीन विनंती रद्द करायची का?',
  cancelConfirmBody: 'ड्रायव्हरने स्वीकारण्यापूर्वी लगेच रद्द होईल; त्यानंतर डिस्पॅचर मंजुरी आवश्यक आहे.',
  cancelPendingDispatcher: 'रद्द करण्याची विनंती पाठवली. डिस्पॅचरच्या पुष्टीची प्रतीक्षा आहे.',
  shareFamilyBtn: 'कुटुंबासाठी ट्रॅकिंग लिंक तयार करा',
  networkOfflineError: 'इंटरनेट उपलब्ध नाही. 108-SIM-DISPATCH वर कॉल करा किंवा पुन्हा प्रयत्न करा.',
  otpTabLabel: 'फोन OTP',
  passwordTabLabel: 'ईमेल आणि पासवर्ड',
  sendOtpBtn: '६-अंकी OTP पाठवा',
  verifyOtpBtn: 'पडताळणी करून पुढे जा',
  phoneLabel: 'मोबाईल क्रमांक',
  otpLabel: '६-अंकी OTP कोड',
};

const DICTIONARIES: Record<SupportedLanguage, TranslationDictionary> = {
  en: EN,
  hi: HI,
  mr: MR,
};

export function getDictionary(lang: SupportedLanguage): TranslationDictionary {
  return DICTIONARIES[lang] ?? EN;
}
