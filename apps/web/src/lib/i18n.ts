'use client';

import { useCallback, useMemo } from 'react';
import { SupportedLanguage, useUiStore } from '@/store/ui-store';

export const LOCALE_TAGS: Record<SupportedLanguage, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
};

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
  themeLight: string;
  themeDark: string;
  languageSelectionAria: string;
  openMenuAria: string;
  closeMenuAria: string;
  closeDialogAria: string;
  keepActiveBtn: string;
  wsLabel: string;
  wsConnected: string;
  wsConnecting: string;
  wsDisconnected: string;
  updatedLabel: string;
  staleLabel: string;
  neverLabel: string;
  staleGpsBadge: string;
  selectedPinLabel: string;
  mapTapHint: string;
  mapEngineGoogle: string;
  mapEngineLeafletFallback: string;
  mapDefaultAria: string;
  // Home
  homePortalTitle: string;
  homeHeading: string;
  homeSubtitle: string;
  portalSignInTitle: string;
  portalSignInDesc: string;
  portalSosTitle: string;
  portalSosDesc: string;
  portalCrewTitle: string;
  portalCrewDesc: string;
  portalDispatcherTitle: string;
  portalDispatcherDesc: string;
  portalHospitalTitle: string;
  portalHospitalDesc: string;
  portalAdminTitle: string;
  portalAdminDesc: string;
  portalSimTitle: string;
  portalSimDesc: string;
  // Login & OTP
  authPageTitle: string;
  signInHeading: string;
  patientRegHeading: string;
  createPatientAccount: string;
  backToSignIn: string;
  demoAccountsHeading: string;
  emailLabel: string;
  passwordLabel: string;
  fullNameLabel: string;
  optionalFullNameLabel: string;
  signingInText: string;
  createAccountBtn: string;
  otpTabLabel: string;
  passwordTabLabel: string;
  sendOtpBtn: string;
  resendOtpCooldown: string;
  verifyOtpBtn: string;
  phoneLabel: string;
  otpLabel: string;
  otpRequestedToast: string;
  otpDevPreviewLabel: string;
  optionalEcHeading: string;
  ecNameLabel: string;
  ecRelationLabel: string;
  ecPhoneLabel: string;
  // SOS & Patient
  sosButton: string;
  sosTitle: string;
  sosSubtitle: string;
  sosSending: string;
  sosCountdownTitle: string;
  sosCountdownHint: string;
  cancelCountdown: string;
  locationRequiredTitle: string;
  locationStatusReady: string;
  locationStatusMissing: string;
  locationDetectBtn: string;
  fillDemoCoordsBtn: string;
  locationErrorFallback: string;
  phoneFallbackLabel: string;
  emergencyTypeLabel: string;
  latitudeLabel: string;
  longitudeLabel: string;
  catAccident: string;
  catCardiac: string;
  catBreathing: string;
  catPregnancy: string;
  catOther: string;
  forSomeoneElseLabel: string;
  familyContactLabel: string;
  landmarkLabel: string;
  notesLabel: string;
  interactivePinTitle: string;
  interactivePinSubtitle: string;
  serverConfirmedTitle: string;
  sosNotAcknowledgedTitle: string;
  familyUrlPrefix: string;
  signInRequiredTitle: string;
  signInPatientHint: string;
  noEmergenciesYet: string;
  cancelPendingDesc: string;
  medicalProfileHeading: string;
  bloodGroupLabel: string;
  allergiesLabel: string;
  medicalNotesLabel: string;
  saveProfileBtn: string;
  emergencyContactsHeading: string;
  addEmergencyContactBtn: string;
  // Status labels
  statusWaiting: string;
  statusDriverWaiting: string;
  statusOnTheWay: string;
  statusWithPatient: string;
  statusSelectingHospital: string;
  statusHeadingHospital: string;
  statusAtHospital: string;
  statusCompleted: string;
  statusCancelled: string;
  // Ambulance & Reservation statuses
  ambAvailable: string;
  ambOffline: string;
  ambReserved: string;
  ambEnRoutePickup: string;
  ambTransporting: string;
  ambAtHospital: string;
  ambOutOfService: string;
  resPending: string;
  resConfirmed: string;
  resDeclinedExpired: string;
  resReleased: string;
  resConsumed: string;
  // Card & Actions
  ambulanceWord: string;
  hospitalWord: string;
  dispatcherAttentionDefault: string;
  cancelRequestBtn: string;
  cancelConfirmTitle: string;
  cancelConfirmBody: string;
  cancelPendingDispatcher: string;
  shareFamilyBtn: string;
  networkOfflineError: string;
  // Family Tracking
  familyBadge: string;
  familyHeading: string;
  familyLoading: string;
  familyUnavailableTitle: string;
  familyUnavailableDesc: string;
  familyApproxEta: string;
  familyCalculatingEta: string;
  familyAssignedAmbulance: string;
  familyAwaitingAmbulance: string;
  familyDestHospital: string;
  familyHospitalTbd: string;
  familyStaleWarningTitle: string;
  familyStaleWarningDesc: string;
  familyPrivacyNotice: string;
  // Crew Console
  crewPortalTitle: string;
  crewAvailabilityHeading: string;
  crewGoAvailable: string;
  crewGoOffline: string;
  crewStartGps: string;
  crewStopGps: string;
  crewQueuedPackets: string;
  crewIncomingOfferTitle: string;
  crewExpiresIn: string;
  crewAcceptOffer: string;
  crewRejectOffer: string;
  crewActiveCaseTitle: string;
  crewCallCaller: string;
  crewReportPatientNotFound: string;
  crewReportBreakdown: string;
  crewObservationsHeading: string;
  crewHospitalRecsHeading: string;
  crewLoadHospitalsBtn: string;
  crewReserveHospitalBtn: string;
  crewCompleteTripBtn: string;
  // Dispatcher Console
  dispatcherPortalTitle: string;
  dispatcherQueueTab: string;
  dispatcherAuditTab: string;
  dispatcherHealthTab: string;
  dispatcherPhoneSosBtn: string;
  dispatcherLiveMapHeading: string;
  dispatcherHospitalsSummary: string;
  dispatcherManualAssignBtn: string;
  dispatcherReasonLabel: string;
  dispatcherAuditHeading: string;
  // Hospital Console
  hospitalPortalTitle: string;
  hospitalUrgentAlertsTitle: string;
  hospitalSoundOn: string;
  hospitalSoundOff: string;
  hospitalBedsTitle: string;
  hospitalFacilitiesTitle: string;
  hospitalAcceptResBtn: string;
  hospitalDeclineResBtn: string;
  hospitalAckHandoverBtn: string;
  // Admin & Simulation
  adminPortalTitle: string;
  adminHealthHeading: string;
  adminUsersHeading: string;
  adminAmbulancesHeading: string;
  adminHospitalsHeading: string;
  adminConfigHeading: string;
  simPortalTitle: string;
  simWarningTitle: string;
  simRunBurstBtn: string;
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
  themeLight: 'Light',
  themeDark: 'Dark',
  languageSelectionAria: 'Language selection',
  openMenuAria: 'Open navigation menu',
  closeMenuAria: 'Close navigation menu',
  closeDialogAria: 'Close dialog',
  keepActiveBtn: 'Keep Active',
  wsLabel: 'Live',
  wsConnected: 'CONNECTED',
  wsConnecting: 'CONNECTING',
  wsDisconnected: 'DISCONNECTED',
  updatedLabel: 'Updated',
  staleLabel: 'Stale',
  neverLabel: 'Never',
  staleGpsBadge: 'STALE GPS',
  selectedPinLabel: 'Selected Pickup Pin',
  mapTapHint: 'Tap or click anywhere on the map to place the exact pickup pin manually.',
  mapEngineGoogle: 'Map: Google Maps JS API',
  mapEngineLeafletFallback: 'Map: OpenStreetMap (Leaflet fallback)',
  mapDefaultAria: 'Live operational map',
  homePortalTitle: 'Portal Home',
  homeHeading: 'Smart Ambulance & Emergency Response System',
  homeSubtitle:
    'Role-based coordination console for Patients, Ambulance Crews, Dispatchers, Hospital Staff, System Administrators, and authorized Family Tracking links.',
  portalSignInTitle: 'Sign In to Role Console',
  portalSignInDesc: 'Caller Phone OTP or Email/Password staff authentication.',
  portalSosTitle: 'Patient & Bystander SOS',
  portalSosDesc: '5-second SOS countdown, GPS / map pin, live ambulance tracking & family links.',
  portalCrewTitle: 'Ambulance Crew Console',
  portalCrewDesc: 'Availability toggle, 30s offer countdown, pickup handover, patient notes & hospitals.',
  portalDispatcherTitle: 'Dispatcher Console',
  portalDispatcherDesc: 'Priority queue, live map, phone SOS entry, manual overrides & audit filters.',
  portalHospitalTitle: 'Hospital Staff Portal',
  portalHospitalDesc: 'Incoming reservation alerts, countdowns, facility toggles & capacity steppers.',
  portalAdminTitle: 'System Administration',
  portalAdminDesc: 'Users, fleet, hospital onboarding, operational settings & health diagnostics.',
  portalSimTitle: 'System Design Simulation Playground (Dev)',
  portalSimDesc: 'Concurrent SOS burst testing & live PostgreSQL invariant verification.',
  authPageTitle: 'Authentication',
  signInHeading: 'Sign In',
  patientRegHeading: 'Patient Registration',
  createPatientAccount: 'Create Patient Account',
  backToSignIn: 'Back to Sign In',
  demoAccountsHeading: 'Demo Simulation Accounts (Password: DemoPass123!):',
  emailLabel: 'Email',
  passwordLabel: 'Password',
  fullNameLabel: 'Full Name',
  optionalFullNameLabel: 'Full Name (for new caller account)',
  signingInText: 'Signing in...',
  createAccountBtn: 'Create Account',
  otpTabLabel: 'Phone OTP',
  passwordTabLabel: 'Email & Password',
  sendOtpBtn: 'Send 6-Digit OTP',
  resendOtpCooldown: 'Resend OTP in {{sec}}s',
  verifyOtpBtn: 'Verify & Continue',
  phoneLabel: 'Mobile Phone Number',
  otpLabel: '6-Digit OTP Code',
  otpRequestedToast: '6-digit OTP requested via SMS adapter.',
  otpDevPreviewLabel: 'Development Mock SMS OTP Preview',
  optionalEcHeading: 'Optional Emergency Contact Onboarding',
  ecNameLabel: 'Contact Name',
  ecRelationLabel: 'Relationship',
  ecPhoneLabel: 'Contact Phone',
  sosButton: 'REQUEST AMBULANCE SOS',
  sosTitle: 'Emergency SOS Dispatch',
  sosSubtitle:
    'SOS confirms only after server acknowledgment. A 5-second countdown prevents accidental triggers.',
  sosSending: 'Submitting SOS to server...',
  sosCountdownTitle: 'Sending emergency SOS in',
  sosCountdownHint: 'Press Cancel immediately if triggered by mistake.',
  cancelCountdown: 'Cancel SOS Countdown',
  locationRequiredTitle: 'Location Required',
  locationStatusReady: 'Location ready',
  locationStatusMissing: 'Location needed — use GPS, tap the map, or enter an address.',
  locationDetectBtn: 'Use Device GPS',
  fillDemoCoordsBtn: 'Fill Demo Coords (Simulation Only)',
  locationErrorFallback:
    "We couldn't access your location. Tap the map to place a pin or enter the address manually.",
  phoneFallbackLabel: 'Emergency Phone Fallback: Dial 108-SIM-DISPATCH',
  emergencyTypeLabel: 'Emergency Type',
  latitudeLabel: 'Latitude',
  longitudeLabel: 'Longitude',
  catAccident: 'Accident / Trauma',
  catCardiac: 'Cardiac',
  catBreathing: 'Breathing',
  catPregnancy: 'Pregnancy',
  catOther: 'Other / General',
  forSomeoneElseLabel: 'Requesting help for someone else (bystander)',
  familyContactLabel: 'Optional Family Contact Number',
  landmarkLabel: 'Landmark or Street Address (Optional)',
  notesLabel: 'Brief Notes / Visible Condition (Optional)',
  interactivePinTitle: 'Interactive Pickup Pin Map',
  interactivePinSubtitle: 'Place the pickup pin accurately if device GPS is unavailable.',
  serverConfirmedTitle: 'Server Confirmed',
  sosNotAcknowledgedTitle: 'SOS NOT ACKNOWLEDGED',
  familyUrlPrefix: 'Family Tracking URL',
  signInRequiredTitle: 'Sign in required',
  signInPatientHint: 'Sign in as a Patient (OTP or Email/Password) to view active SOS requests.',
  noEmergenciesYet: 'No emergencies recorded yet. Return to Home to raise an SOS when needed.',
  cancelPendingDesc:
    'Your request remains active until an authorized dispatcher confirms or releases the unit.',
  medicalProfileHeading: 'Medical Profile & Notes',
  bloodGroupLabel: 'Blood Group',
  allergiesLabel: 'Known Allergies',
  medicalNotesLabel: 'Medical History Notes',
  saveProfileBtn: 'Save Medical Profile',
  emergencyContactsHeading: 'Emergency Contacts',
  addEmergencyContactBtn: 'Add Emergency Contact',
  statusWaiting: 'Finding an ambulance',
  statusDriverWaiting: 'Waiting for driver',
  statusOnTheWay: 'Ambulance on the way',
  statusWithPatient: 'Crew is with the patient',
  statusSelectingHospital: 'Selecting hospital',
  statusHeadingHospital: 'Heading to hospital',
  statusAtHospital: 'Arrived at hospital',
  statusCompleted: 'Patient handed over',
  statusCancelled: 'Request cancelled',
  ambAvailable: 'Available',
  ambOffline: 'Offline',
  ambReserved: 'Offer Pending',
  ambEnRoutePickup: 'En Route / Pickup',
  ambTransporting: 'Transporting Patient',
  ambAtHospital: 'At Hospital',
  ambOutOfService: 'Out of Service',
  resPending: 'Awaiting Confirmation',
  resConfirmed: 'Confirmed',
  resDeclinedExpired: 'Declined / Expired',
  resReleased: 'Released',
  resConsumed: 'Admitted / Consumed',
  ambulanceWord: 'Ambulance',
  hospitalWord: 'Hospital',
  dispatcherAttentionDefault: 'Dispatcher attention required',
  cancelRequestBtn: 'Request Cancel',
  cancelConfirmTitle: 'Cancel Emergency Request?',
  cancelConfirmBody:
    'If an ambulance has not accepted yet, the request cancels immediately. After acceptance, the dispatcher will review.',
  cancelPendingDispatcher: 'Cancellation requested. Waiting for dispatcher confirmation.',
  shareFamilyBtn: 'Create Family Link',
  networkOfflineError: 'No connection. You can still call 108-SIM-DISPATCH or retry.',
  familyBadge: 'LIMITED FAMILY TRACKING VIEW',
  familyHeading: 'Emergency Trip Progress',
  familyLoading: 'Loading live trip status...',
  familyUnavailableTitle: 'Tracking Link Unavailable',
  familyUnavailableDesc:
    'This tracking link has expired, been revoked, or the emergency trip has closed.',
  familyApproxEta: 'Approximate ETA',
  familyCalculatingEta: 'Calculating',
  familyAssignedAmbulance: 'Assigned Ambulance',
  familyAwaitingAmbulance: 'Awaiting Ambulance',
  familyDestHospital: 'Destination Hospital',
  familyHospitalTbd: 'To be selected by crew after pickup',
  familyStaleWarningTitle: 'Stale GPS Warning',
  familyStaleWarningDesc: 'Showing last-known ambulance location ({{time}}).',
  familyPrivacyNotice:
    'Privacy notice: For caller privacy, this public link omits patient identity, phone numbers, and clinical observations, and expires automatically upon trip closure.',
  crewPortalTitle: 'Ambulance Crew Console',
  crewAvailabilityHeading: 'Crew & Vehicle Readiness',
  crewGoAvailable: 'Go Available',
  crewGoOffline: 'Go Offline',
  crewStartGps: 'Start GPS Updates',
  crewStopGps: 'Stop GPS Updates',
  crewQueuedPackets: 'Buffered Offline GPS Packets',
  crewIncomingOfferTitle: 'Incoming Assignment Offer',
  crewExpiresIn: 'Expires in {{sec}}s',
  crewAcceptOffer: 'Accept Offer',
  crewRejectOffer: 'Reject Offer',
  crewActiveCaseTitle: 'Active Emergency Case',
  crewCallCaller: 'Call Caller',
  crewReportPatientNotFound: 'Report Patient Not Found',
  crewReportBreakdown: 'Report Vehicle Breakdown',
  crewObservationsHeading: 'Patient Observations & Facility Requirements',
  crewHospitalRecsHeading: 'Ranked Hospital Recommendations',
  crewLoadHospitalsBtn: 'Load Ranked Hospitals',
  crewReserveHospitalBtn: 'Reserve Hospital Bed',
  crewCompleteTripBtn: 'Confirm Handover & Complete Trip',
  dispatcherPortalTitle: 'Dispatcher Command Centre',
  dispatcherQueueTab: 'Emergency Queue & Map',
  dispatcherAuditTab: 'Audit Log',
  dispatcherHealthTab: 'System Health',
  dispatcherPhoneSosBtn: 'New Phone SOS',
  dispatcherLiveMapHeading: 'Live Operational Map',
  dispatcherHospitalsSummary: 'Partner Hospital Capacities',
  dispatcherManualAssignBtn: 'Manual Assign',
  dispatcherReasonLabel: 'Explicit Override Reason (min 5 chars)',
  dispatcherAuditHeading: 'Read-Only Immutable Audit Log',
  hospitalPortalTitle: 'Hospital Operations Portal',
  hospitalUrgentAlertsTitle: 'Urgent Incoming Reservation Requests',
  hospitalSoundOn: 'Sound Alerts ON',
  hospitalSoundOff: 'Sound Alerts OFF',
  hospitalBedsTitle: 'Bed Capacity Controls',
  hospitalFacilitiesTitle: 'Partner Hospital Facilities',
  hospitalAcceptResBtn: 'Accept Reservation',
  hospitalDeclineResBtn: 'Decline Reservation',
  hospitalAckHandoverBtn: 'Acknowledge Handover',
  adminPortalTitle: 'System Administration',
  adminHealthHeading: 'System Health & Privilege Boundaries',
  adminUsersHeading: 'Registered Users',
  adminAmbulancesHeading: 'Registered Ambulances',
  adminHospitalsHeading: 'Partner Hospitals',
  adminConfigHeading: 'Operational Configuration',
  simPortalTitle: 'System Design Simulation Playground (Dev Only)',
  simWarningTitle: 'DEVELOPMENT-ONLY SIMULATION CONTROLS',
  simRunBurstBtn: 'Run Concurrent SOS Burst',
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
  themeLight: 'लाइट',
  themeDark: 'डार्क',
  languageSelectionAria: 'भाषा चुनें',
  openMenuAria: 'मेनू खोलें',
  closeMenuAria: 'मेनू बंद करें',
  closeDialogAria: 'डायलॉग बंद करें',
  keepActiveBtn: 'सक्रिय रखें',
  wsLabel: 'लाइव',
  wsConnected: 'कनेक्टेड',
  wsConnecting: 'कनेक्ट हो रहा है',
  wsDisconnected: 'डिस्कनेक्टेड',
  updatedLabel: 'अपडेट',
  staleLabel: 'पुराना डेटा',
  neverLabel: 'कभी नहीं',
  staleGpsBadge: 'पुराना GPS',
  selectedPinLabel: 'चयनित पिकअप पिन',
  mapTapHint: 'सटीक पिकअप पिन लगाने के लिए नक्शे पर कहीं भी टैप या क्लिक करें।',
  mapEngineGoogle: 'मानचित्र: Google Maps JS API',
  mapEngineLeafletFallback: 'मानचित्र: OpenStreetMap (Leaflet विकल्प)',
  mapDefaultAria: 'लाइव संचालन मानचित्र',
  homePortalTitle: 'पोर्टल होम',
  homeHeading: 'स्मार्ट एम्बुलेंस और आपातकालीन प्रतिक्रिया प्रणाली',
  homeSubtitle:
    'मरीजों, एम्बुलेंस क्रू, डिस्पैचर, अस्पताल स्टाफ, सिस्टम एडमिन और अधिकृत परिवार ट्रैकिंग लिंक के लिए भूमिका-आधारित समन्वय कंसोल।',
  portalSignInTitle: 'रोल कंसोल में साइन इन करें',
  portalSignInDesc: 'कॉलर फ़ोन OTP या स्टाफ ईमेल/पासवर्ड प्रमाणीकरण।',
  portalSosTitle: 'मरीज और सहायक SOS',
  portalSosDesc: '5-सेकंड SOS काउंटडाउन, GPS / मैप पिन, लाइव एम्बुलेंस ट्रैकिंग और परिवार लिंक।',
  portalCrewTitle: 'एम्बुलेंस क्रू कंसोल',
  portalCrewDesc: 'उपलब्धता नियंत्रण, 30s ऑफर काउंटडाउन, पिकअप हैंडओवर, मरीज नोट्स और अस्पताल।',
  portalDispatcherTitle: 'डिस्पैचर कंसोल',
  portalDispatcherDesc: 'प्राथमिकता कतार, लाइव मैप, फ़ोन SOS प्रविष्टि, ओवरराइड और ऑडिट लॉग।',
  portalHospitalTitle: 'अस्पताल स्टाफ पोर्टल',
  portalHospitalDesc: 'आने वाले आरक्षण अलर्ट, काउंटडाउन, सुविधा टॉगल और बेड क्षमता नियंत्रण।',
  portalAdminTitle: 'सिस्टम प्रशासन',
  portalAdminDesc: 'उपयोगकर्ता, एम्बुलेंस, अस्पताल पंजीकरण, सेटिंग्स और स्वास्थ्य जांच।',
  portalSimTitle: 'सिस्टम डिज़ाइन सिमुलेशन प्लेग्राउंड (डेव)',
  portalSimDesc: 'समवर्ती SOS परीक्षण और PostgreSQL अखंडता जांच।',
  authPageTitle: 'प्रमाणीकरण',
  signInHeading: 'साइन इन',
  patientRegHeading: 'मरीज पंजीकरण',
  createPatientAccount: 'नया मरीज खाता बनाएँ',
  backToSignIn: 'साइन इन पर वापस जाएँ',
  demoAccountsHeading: 'डेमो सिमुलेशन खाते (पासवर्ड: DemoPass123!):',
  emailLabel: 'ईमेल',
  passwordLabel: 'पासवर्ड',
  fullNameLabel: 'पूरा नाम',
  optionalFullNameLabel: 'पूरा नाम (नए कॉलर खाते के लिए)',
  signingInText: 'साइन इन हो रहा है...',
  createAccountBtn: 'खाता बनाएँ',
  otpTabLabel: 'फ़ोन OTP',
  passwordTabLabel: 'ईमेल और पासवर्ड',
  sendOtpBtn: '6-अंकीय OTP भेजें',
  resendOtpCooldown: '{{sec}} सेकंड में पुनः भेजें',
  verifyOtpBtn: 'सत्यापित करें और आगे बढ़ें',
  phoneLabel: 'मोबाइल फ़ोन नंबर',
  otpLabel: '6-अंकीय OTP कोड',
  otpRequestedToast: 'SMS एडॉप्टर द्वारा 6-अंकीय OTP भेजा गया।',
  otpDevPreviewLabel: 'डेवलपमेंट मॉक SMS OTP पूर्वावलोकन',
  optionalEcHeading: 'वैकल्पिक आपातकालीन संपर्क जोड़ें',
  ecNameLabel: 'संपर्क का नाम',
  ecRelationLabel: 'रिश्ता',
  ecPhoneLabel: 'संपर्क फ़ोन',
  sosButton: 'एम्बुलेंस SOS भेजें',
  sosTitle: 'आपातकालीन SOS सहायता',
  sosSubtitle: 'गलती से दबने से रोकने के लिए 5-सेकंड का काउंटडाउन। सर्वर पुष्टि के बाद ही SOS दर्ज होगा।',
  sosSending: 'SOS सर्वर पर भेजा जा रहा है...',
  sosCountdownTitle: 'आपातकालीन SOS भेजा जा रहा है',
  sosCountdownHint: 'गलती होने पर तुरंत रद्द करें दबाएँ।',
  cancelCountdown: 'काउंटडाउन रद्द करें',
  locationRequiredTitle: 'लोकेशन आवश्यक है',
  locationStatusReady: 'लोकेशन तैयार है',
  locationStatusMissing: 'लोकेशन आवश्यक है — GPS उपयोग करें, मैप पर पिन लगाएँ, या पता लिखें।',
  locationDetectBtn: 'GPS लोकेशन लें',
  fillDemoCoordsBtn: 'डेमो निर्देशांक भरें (केवल सिमुलेशन)',
  locationErrorFallback: 'लोकेशन प्राप्त नहीं हो सकी। कृपया मैप पर पिन लगाएँ या पता दर्ज करें।',
  phoneFallbackLabel: 'फ़ोन सहायता: 108-SIM-DISPATCH पर कॉल करें',
  emergencyTypeLabel: 'आपातकाल का प्रकार',
  latitudeLabel: 'अक्षांश (Latitude)',
  longitudeLabel: 'देशांतर (Longitude)',
  catAccident: 'दुर्घटना / चोट',
  catCardiac: 'हृदय संबंधी',
  catBreathing: 'साँस की तकलीफ',
  catPregnancy: 'गर्भावस्था',
  catOther: 'अन्य / सामान्य',
  forSomeoneElseLabel: 'किसी अन्य व्यक्ति के लिए मदद माँग रहे हैं',
  familyContactLabel: 'परिवार संपर्क नंबर (वैकल्पिक)',
  landmarkLabel: 'नज़दीकी स्थान / पता (वैकल्पिक)',
  notesLabel: 'संक्षिप्त विवरण (वैकल्पिक)',
  interactivePinTitle: 'इंटरैक्टिव पिकअप पिन मानचित्र',
  interactivePinSubtitle: 'GPS उपलब्ध न होने पर मानचित्र पर सटीक पिन लगाएँ।',
  serverConfirmedTitle: 'सर्वर द्वारा पुष्टि हुई',
  sosNotAcknowledgedTitle: 'SOS सर्वर द्वारा दर्ज नहीं हुआ',
  familyUrlPrefix: 'परिवार ट्रैकिंग लिंक',
  signInRequiredTitle: 'साइन इन आवश्यक है',
  signInPatientHint: 'सक्रिय SOS देखने के लिए मरीज के रूप में साइन इन करें।',
  noEmergenciesYet: 'अभी तक कोई आपातकालीन अनुरोध दर्ज नहीं है।',
  cancelPendingDesc: 'डिस्पैचर द्वारा पुष्टि या यूनिट मुक्त होने तक आपका अनुरोध सक्रिय रहेगा।',
  medicalProfileHeading: 'चिकित्सा प्रोफ़ाइल और नोट्स',
  bloodGroupLabel: 'रक्त समूह (Blood Group)',
  allergiesLabel: 'एलर्जी',
  medicalNotesLabel: 'चिकित्सा इतिहास नोट्स',
  saveProfileBtn: 'चिकित्सा प्रोफ़ाइल सहेजें',
  emergencyContactsHeading: 'आपातकालीन संपर्क',
  addEmergencyContactBtn: 'आपातकालीन संपर्क जोड़ें',
  statusWaiting: 'एम्बुलेंस खोजी जा रही है',
  statusDriverWaiting: 'ड्राइवर की पुष्टि की प्रतीक्षा',
  statusOnTheWay: 'एम्बुलेंस रास्ते में है',
  statusWithPatient: 'टीम मरीज के पास है',
  statusSelectingHospital: 'अस्पताल चुना जा रहा है',
  statusHeadingHospital: 'अस्पताल की ओर रवाना',
  statusAtHospital: 'अस्पताल पहुँच गए',
  statusCompleted: 'मरीज को अस्पताल सौंपा गया',
  statusCancelled: 'अनुरोध रद्द किया गया',
  ambAvailable: 'उपलब्ध',
  ambOffline: 'ऑफ़लाइन',
  ambReserved: 'ऑफर लंबित',
  ambEnRoutePickup: 'पिकअप के रास्ते में',
  ambTransporting: 'मरीज को ले जा रही है',
  ambAtHospital: 'अस्पताल में',
  ambOutOfService: 'सेवा से बाहर',
  resPending: 'पुष्टि की प्रतीक्षा',
  resConfirmed: 'पुष्टिकृत',
  resDeclinedExpired: 'अस्वीकृत / समाप्त',
  resReleased: 'मुक्त किया गया',
  resConsumed: 'भर्ती / पूर्ण',
  ambulanceWord: 'एम्बुलेंस',
  hospitalWord: 'अस्पताल',
  dispatcherAttentionDefault: 'डिस्पैचर के ध्यान की आवश्यकता है',
  cancelRequestBtn: 'रद्द करने का अनुरोध',
  cancelConfirmTitle: 'आपातकालीन अनुरोध रद्द करें?',
  cancelConfirmBody: 'ड्राइवर की स्वीकृति से पहले यह तुरंत रद्द होगा; स्वीकृति के बाद डिस्पैचर समीक्षा करेगा।',
  cancelPendingDispatcher: 'रद्दीकरण अनुरोध भेजा गया। डिस्पैचर पुष्टि की प्रतीक्षा है।',
  shareFamilyBtn: 'परिवार ट्रैकिंग लिंक बनाएँ',
  networkOfflineError: 'नेटवर्क उपलब्ध नहीं है। कृपया 108-SIM-DISPATCH पर कॉल करें या पुनः प्रयास करें।',
  familyBadge: 'सीमित परिवार ट्रैकिंग दृश्य',
  familyHeading: 'आपातकालीन यात्रा प्रगति',
  familyLoading: 'लाइव स्थिति लोड हो रही है...',
  familyUnavailableTitle: 'ट्रैकिंग लिंक उपलब्ध नहीं',
  familyUnavailableDesc: 'यह लिंक समाप्त हो गया है, निरस्त कर दिया गया है, या यात्रा पूरी हो चुकी है।',
  familyApproxEta: 'अनुमानित पहुँच समय (ETA)',
  familyCalculatingEta: 'गणना हो रही है',
  familyAssignedAmbulance: 'आवंटित एम्बुलेंस',
  familyAwaitingAmbulance: 'एम्बुलेंस की प्रतीक्षा',
  familyDestHospital: 'गंतव्य अस्पताल',
  familyHospitalTbd: 'पिकअप के बाद क्रू द्वारा चुना जाएगा',
  familyStaleWarningTitle: 'पुराना GPS चेतावनी',
  familyStaleWarningDesc: 'अंतिम ज्ञात एम्बुलेंस स्थान दिखाया जा रहा है ({{time}})।',
  familyPrivacyNotice:
    'गोपनीयता सूचना: यह सार्वजनिक लिंक मरीज का नाम, फ़ोन नंबर और नैदानिक टिप्पणियाँ नहीं दिखाता और यात्रा समाप्त होते ही बंद हो जाता है।',
  crewPortalTitle: 'एम्बुलेंस क्रू कंसोल',
  crewAvailabilityHeading: 'क्रू और वाहन स्थिति',
  crewGoAvailable: 'उपलब्ध हों',
  crewGoOffline: 'ऑफ़लाइन हों',
  crewStartGps: 'GPS अपडेट शुरू करें',
  crewStopGps: 'GPS अपडेट रोकें',
  crewQueuedPackets: 'ऑफ़लाइन कतार में GPS पैकेट',
  crewIncomingOfferTitle: 'नया असाइनमेंट ऑफर',
  crewExpiresIn: '{{sec}} सेकंड में समाप्त',
  crewAcceptOffer: 'ऑफर स्वीकार करें',
  crewRejectOffer: 'अस्वीकार करें',
  crewActiveCaseTitle: 'सक्रिय आपातकालीन केस',
  crewCallCaller: 'कॉलर को फ़ोन करें',
  crewReportPatientNotFound: 'मरीज नहीं मिला रिपोर्ट करें',
  crewReportBreakdown: 'वाहन खराबी रिपोर्ट करें',
  crewObservationsHeading: 'मरीज की स्थिति और आवश्यक सुविधाएँ',
  crewHospitalRecsHeading: 'अनुशंसित अस्पताल सूची',
  crewLoadHospitalsBtn: 'अस्पताल सुझाव लोड करें',
  crewReserveHospitalBtn: 'अस्पताल बेड आरक्षित करें',
  crewCompleteTripBtn: 'हैंडओवर पुष्टि और यात्रा समाप्त करें',
  dispatcherPortalTitle: 'डिस्पैचर कमांड सेंटर',
  dispatcherQueueTab: 'आपातकालीन कतार और मैप',
  dispatcherAuditTab: 'ऑडिट लॉग',
  dispatcherHealthTab: 'सिस्टम स्वास्थ्य',
  dispatcherPhoneSosBtn: 'नया फ़ोन SOS',
  dispatcherLiveMapHeading: 'लाइव संचालन मानचित्र',
  dispatcherHospitalsSummary: 'पार्टनर अस्पताल क्षमता',
  dispatcherManualAssignBtn: 'मैनुअल आवंटन',
  dispatcherReasonLabel: 'स्पष्ट कारण लिखें (कम से कम 5 अक्षर)',
  dispatcherAuditHeading: 'केवल-पठनीय ऑडिट लॉग',
  hospitalPortalTitle: 'अस्पताल संचालन पोर्टल',
  hospitalUrgentAlertsTitle: 'तत्काल आने वाले आरक्षण अनुरोध',
  hospitalSoundOn: 'ध्वनि अलर्ट चालू',
  hospitalSoundOff: 'ध्वनि अलर्ट बंद',
  hospitalBedsTitle: 'बेड क्षमता नियंत्रण',
  hospitalFacilitiesTitle: 'अस्पताल सुविधाएँ',
  hospitalAcceptResBtn: 'आरक्षण स्वीकार करें',
  hospitalDeclineResBtn: 'आरक्षण अस्वीकार करें',
  hospitalAckHandoverBtn: 'हैंडओवर स्वीकार करें',
  adminPortalTitle: 'सिस्टम प्रशासन',
  adminHealthHeading: 'सिस्टम स्वास्थ्य और अधिकार सीमाएँ',
  adminUsersHeading: 'पंजीकृत उपयोगकर्ता',
  adminAmbulancesHeading: 'पंजीकृत एम्बुलेंस',
  adminHospitalsHeading: 'पार्टनर अस्पताल',
  adminConfigHeading: 'परिचालन कॉन्फ़िगरेशन',
  simPortalTitle: 'सिस्टम डिज़ाइन सिमुलेशन प्लेग्राउंड (केवल डेव)',
  simWarningTitle: 'केवल डेवलपमेंट सिमुलेशन नियंत्रण',
  simRunBurstBtn: 'समवर्ती SOS बर्स्ट चलाएँ',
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
  themeLight: 'लाईट',
  themeDark: 'डार्क',
  languageSelectionAria: 'भाषा निवडा',
  openMenuAria: 'मेनू उघडा',
  closeMenuAria: 'मेनू बंद करा',
  closeDialogAria: 'डायलॉग बंद करा',
  keepActiveBtn: 'सक्रिय ठेवा',
  wsLabel: 'लाईव्ह',
  wsConnected: 'जोडलेले',
  wsConnecting: 'जोडत आहे',
  wsDisconnected: 'संपर्क तुटला',
  updatedLabel: 'अद्ययावत',
  staleLabel: 'जुना डेटा',
  neverLabel: 'कधीही नाही',
  staleGpsBadge: 'जुने GPS',
  selectedPinLabel: 'निवडलेला पिकअप पिन',
  mapTapHint: 'अचूक पिकअप पिन लावण्यासाठी नकाशावर कोठेही टॅप किंवा क्लिक करा.',
  mapEngineGoogle: 'नकाशा: Google Maps JS API',
  mapEngineLeafletFallback: 'नकाशा: OpenStreetMap (Leaflet पर्याय)',
  mapDefaultAria: 'लाईव्ह संचालन नकाशा',
  homePortalTitle: 'पोर्टल मुख्यपृष्ठ',
  homeHeading: 'स्मार्ट अ‍ॅम्ब्युलन्स आणि आपत्कालीन प्रतिसाद प्रणाली',
  homeSubtitle:
    'रुग्ण, अ‍ॅम्ब्युलन्स क्रू, डिस्पॅचर, रुग्णालय कर्मचारी, सिस्टम अ‍ॅडमिन आणि अधिकृत कुटुंब ट्रॅकिंग लिंकसाठी भूमिका-आधारित समन्वय प्रणाली.',
  portalSignInTitle: 'भूमिका कंसोलमध्ये साइन इन करा',
  portalSignInDesc: 'रुग्ण फोन OTP किंवा कर्मचारी ईमेल/पासवर्ड लॉगिन.',
  portalSosTitle: 'रुग्ण आणि मदतनीस SOS',
  portalSosDesc: '५-सेकंद SOS उलटगणती, GPS / नकाशा पिन, लाईव्ह ट्रॅकिंग आणि कुटुंब लिंक.',
  portalCrewTitle: 'अ‍ॅम्ब्युलन्स क्रू कंसोल',
  portalCrewDesc: 'उपलब्धता नियंत्रण, ३० से ऑफर टायमर, रुग्ण नोंद आणि रुग्णालय निवड.',
  portalDispatcherTitle: 'डिस्पॅचर कंसोल',
  portalDispatcherDesc: 'प्राधान्य रांग, लाईव्ह नकाशा, फोन SOS नोंद, ओव्हरराईड आणि ऑडिट लॉग.',
  portalHospitalTitle: 'रुग्णालय कर्मचारी पोर्टल',
  portalHospitalDesc: 'येणारे आरक्षण अलर्ट, टायमर, सुविधा बटणे आणि बेड क्षमता नियंत्रण.',
  portalAdminTitle: 'सिस्टम प्रशासन',
  portalAdminDesc: 'वापरकर्ते, अ‍ॅम्ब्युलन्स, रुग्णालय नोंदणी, सेटिंग्ज आणि सिस्टम आरोग्य.',
  portalSimTitle: 'सिस्टम डिझाइन सिम्युलेशन प्लेग्राउंड (डेव्ह)',
  portalSimDesc: 'एकाच वेळी SOS चाचणी आणि PostgreSQL नियम पडताळणी.',
  authPageTitle: 'प्रमाणीकरण',
  signInHeading: 'साइन इन',
  patientRegHeading: 'रुग्ण नोंदणी',
  createPatientAccount: 'नवीन रुग्ण खाते तयार करा',
  backToSignIn: 'साइन इनवर परत जा',
  demoAccountsHeading: 'डेमो सिम्युलेशन खाती (पासवर्ड: DemoPass123!):',
  emailLabel: 'ईमेल',
  passwordLabel: 'पासवर्ड',
  fullNameLabel: 'पूर्ण नाव',
  optionalFullNameLabel: 'पूर्ण नाव (नवीन खात्यासाठी)',
  signingInText: 'साइन इन होत आहे...',
  createAccountBtn: 'खाते तयार करा',
  otpTabLabel: 'फोन OTP',
  passwordTabLabel: 'ईमेल आणि पासवर्ड',
  sendOtpBtn: '६-अंकी OTP पाठवा',
  resendOtpCooldown: '{{sec}} सेकंदांत पुन्हा पाठवा',
  verifyOtpBtn: 'पडताळणी करून पुढे जा',
  phoneLabel: 'मोबाईल क्रमांक',
  otpLabel: '६-अंकी OTP कोड',
  otpRequestedToast: 'SMS अ‍ॅडॉप्टरद्वारे ६-अंकी OTP पाठवला.',
  otpDevPreviewLabel: 'डेव्हलपमेंट मॉक SMS OTP पूर्वावलोकन',
  optionalEcHeading: 'ऐच्छिक आपत्कालीन संपर्क जोडा',
  ecNameLabel: 'संपर्काचे नाव',
  ecRelationLabel: 'नाते',
  ecPhoneLabel: 'संपर्क फोन',
  sosButton: 'अ‍ॅम्ब्युलन्स SOS पाठवा',
  sosTitle: 'आपत्कालीन SOS मदत',
  sosSubtitle: 'चुकीने दाबले जाऊ नये म्हणून ५ सेकंदांची उलटगणती. सर्व्हर पुष्टीनंतरच SOS नोंदवला जाईल.',
  sosSending: 'SOS सर्व्हरकडे पाठवत आहे...',
  sosCountdownTitle: 'आपत्कालीन SOS पाठवला जात आहे',
  sosCountdownHint: 'चूक झाल्यास लगेच रद्द करा दाबा.',
  cancelCountdown: 'उलटगणती रद्द करा',
  locationRequiredTitle: 'लोकेशन आवश्यक आहे',
  locationStatusReady: 'लोकेशन तयार आहे',
  locationStatusMissing: 'लोकेशन आवश्यक आहे — GPS वापरा, नकाशावर पिन लावा किंवा पत्ता टाका.',
  locationDetectBtn: 'GPS लोकेशन घ्या',
  fillDemoCoordsBtn: 'डेमो निर्देशांक भरा (केवळ सिम्युलेशन)',
  locationErrorFallback: 'लोकेशन मिळू शकले नाही. कृपया नकाशावर पिन लावा किंवा पत्ता लिहा.',
  phoneFallbackLabel: 'फोन मदत: 108-SIM-DISPATCH वर कॉल करा',
  emergencyTypeLabel: 'आपत्कालीन प्रकार',
  latitudeLabel: 'अक्षांश (Latitude)',
  longitudeLabel: 'रेखांश (Longitude)',
  catAccident: 'अपघात / दुखापत',
  catCardiac: 'हृदयाशी संबंधित',
  catBreathing: 'श्वासोच्छवासाचा त्रास',
  catPregnancy: 'गर्भारपण',
  catOther: 'इतर / सामान्य',
  forSomeoneElseLabel: 'इतर व्यक्तीसाठी मदत मागत आहे',
  familyContactLabel: 'कुटुंबाचा संपर्क क्रमांक (ऐच्छिक)',
  landmarkLabel: 'जवळची खूण / पत्ता (ऐच्छिक)',
  notesLabel: 'थोडक्यात माहिती (ऐच्छिक)',
  interactivePinTitle: 'इंटरअ‍ॅक्टिव्ह पिकअप पिन नकाशा',
  interactivePinSubtitle: 'GPS उपलब्ध नसल्यास नकाशावर अचूक पिन लावा.',
  serverConfirmedTitle: 'सर्व्हरने पुष्टी केली',
  sosNotAcknowledgedTitle: 'SOS सर्व्हरवर नोंदला गेला नाही',
  familyUrlPrefix: 'कुटुंब ट्रॅकिंग लिंक',
  signInRequiredTitle: 'साइन इन आवश्यक आहे',
  signInPatientHint: 'सक्रिय SOS पाहण्यासाठी रुग्ण म्हणून साइन इन करा.',
  noEmergenciesYet: 'अद्याप कोणतीही आपत्कालीन विनंती नाही.',
  cancelPendingDesc: 'डिस्पॅचर पुष्टी करेपर्यंत किंवा युनिट मुक्त होईपर्यंत विनंती सक्रिय राहील.',
  medicalProfileHeading: 'वैद्यकीय माहिती व नोंदी',
  bloodGroupLabel: 'रक्तगट (Blood Group)',
  allergiesLabel: 'अ‍ॅलर्जी',
  medicalNotesLabel: 'वैद्यकीय इतिहास नोंदी',
  saveProfileBtn: 'वैद्यकीय प्रोफाइल जतन करा',
  emergencyContactsHeading: 'आपत्कालीन संपर्क',
  addEmergencyContactBtn: 'आपत्कालीन संपर्क जोडा',
  statusWaiting: 'अ‍ॅम्ब्युलन्स शोधत आहे',
  statusDriverWaiting: 'ड्रायव्हरच्या प्रतिसादाची प्रतीक्षा',
  statusOnTheWay: 'अ‍ॅम्ब्युलन्स येत आहे',
  statusWithPatient: 'पथक रुग्णाजवळ आहे',
  statusSelectingHospital: 'रुग्णालय निवडत आहे',
  statusHeadingHospital: 'रुग्णालयाकडे रवाना',
  statusAtHospital: 'रुग्णालयात पोहोचले',
  statusCompleted: 'रुग्णाला रुग्णालयात सुपूर्द केले',
  statusCancelled: 'विनंती रद्द केली',
  ambAvailable: 'उपलब्ध',
  ambOffline: 'ऑफलाइन',
  ambReserved: 'ऑफर प्रलंबित',
  ambEnRoutePickup: 'पिकअपसाठी रवाना',
  ambTransporting: 'रुग्णाला नेत आहे',
  ambAtHospital: 'रुग्णालयात',
  ambOutOfService: 'सेवेबाहेर',
  resPending: 'पुष्टीची प्रतीक्षा',
  resConfirmed: 'निश्चित झाले',
  resDeclinedExpired: 'नाकारले / मुदत संपली',
  resReleased: 'मुक्त केले',
  resConsumed: 'दाखल / पूर्ण',
  ambulanceWord: 'अ‍ॅम्ब्युलन्स',
  hospitalWord: 'रुग्णालय',
  dispatcherAttentionDefault: 'डिस्पॅचरच्या लक्ष देण्याची आवश्यकता आहे',
  cancelRequestBtn: 'रद्द करण्याची विनंती',
  cancelConfirmTitle: 'आपत्कालीन विनंती रद्द करायची का?',
  cancelConfirmBody: 'ड्रायव्हरने स्वीकारण्यापूर्वी लगेच रद्द होईल; त्यानंतर डिस्पॅचर मंजुरी आवश्यक आहे.',
  cancelPendingDispatcher: 'रद्द करण्याची विनंती पाठवली. डिस्पॅचरच्या पुष्टीची प्रतीक्षा आहे.',
  shareFamilyBtn: 'कुटुंबासाठी ट्रॅकिंग लिंक तयार करा',
  networkOfflineError: 'इंटरनेट उपलब्ध नाही. 108-SIM-DISPATCH वर कॉल करा किंवा पुन्हा प्रयत्न करा.',
  familyBadge: 'मर्यादित कुटुंब ट्रॅकिंग दृश्य',
  familyHeading: 'आपत्कालीन प्रवास प्रगती',
  familyLoading: 'लाईव्ह स्थिती लोड होत आहे...',
  familyUnavailableTitle: 'ट्रॅकिंग लिंक उपलब्ध नाही',
  familyUnavailableDesc: 'ही लिंक कालबाह्य झाली आहे, रद्द केली आहे किंवा प्रवास पूर्ण झाला आहे.',
  familyApproxEta: 'अंदाजे पोहोच वेळ (ETA)',
  familyCalculatingEta: 'मोजत आहे',
  familyAssignedAmbulance: 'नियुक्त अ‍ॅम्ब्युलन्स',
  familyAwaitingAmbulance: 'अ‍ॅम्ब्युलन्सची प्रतीक्षा',
  familyDestHospital: 'गंतव्य रुग्णालय',
  familyHospitalTbd: 'पिकअपनंतर क्रूद्वारे निवडले जाईल',
  familyStaleWarningTitle: 'जुने GPS चेतावणी',
  familyStaleWarningDesc: 'अखेरचे ज्ञात अ‍ॅम्ब्युलन्स स्थान दाखवत आहे ({{time}}).',
  familyPrivacyNotice:
    'गोपनीयता सूचना: ही सार्वजनिक लिंक रुग्णाचे नाव, फोन क्रमांक व वैद्यकीय नोंदी दाखवत नाही आणि प्रवास संपताच बंद होते.',
  crewPortalTitle: 'अ‍ॅम्ब्युलन्स क्रू कंसोल',
  crewAvailabilityHeading: 'क्रू आणि वाहन सज्जता',
  crewGoAvailable: 'उपलब्ध व्हा',
  crewGoOffline: 'ऑफलाइन व्हा',
  crewStartGps: 'GPS अपडेट सुरू करा',
  crewStopGps: 'GPS अपडेट थांबवा',
  crewQueuedPackets: 'ऑफलाइन रांगेतील GPS पॅकेट्स',
  crewIncomingOfferTitle: 'नवीन काम ऑफर',
  crewExpiresIn: '{{sec}} सेकंदांत मुदत संपेल',
  crewAcceptOffer: 'स्वीकारा',
  crewRejectOffer: 'नाकारा',
  crewActiveCaseTitle: 'सक्रिय आपत्कालीन केस',
  crewCallCaller: 'कॉलरला फोन करा',
  crewReportPatientNotFound: 'रुग्ण आढळला नाही नोंदवा',
  crewReportBreakdown: 'वाहन बिघाड नोंदवा',
  crewObservationsHeading: 'रुग्ण निरीक्षणे व आवश्यक सुविधा',
  crewHospitalRecsHeading: 'शिफारस केलेली रुग्णालये',
  crewLoadHospitalsBtn: 'रुग्णालय यादी लोड करा',
  crewReserveHospitalBtn: 'रुग्णालय बेड आरक्षित करा',
  crewCompleteTripBtn: 'हँडओव्हर पुष्टी आणि फेरी पूर्ण करा',
  dispatcherPortalTitle: 'डिस्पॅचर कमांड सेंटर',
  dispatcherQueueTab: 'आपत्कालीन रांग व नकाशा',
  dispatcherAuditTab: 'ऑडिट लॉग',
  dispatcherHealthTab: 'सिस्टम आरोग्य',
  dispatcherPhoneSosBtn: 'नवीन फोन SOS',
  dispatcherLiveMapHeading: 'लाईव्ह संचालन नकाशा',
  dispatcherHospitalsSummary: 'भागीदार रुग्णालय क्षमता',
  dispatcherManualAssignBtn: 'मॅन्युअल नियुक्ती',
  dispatcherReasonLabel: 'स्पष्ट कारण लिहा (किमान ५ अक्षरे)',
  dispatcherAuditHeading: 'केवळ-वाचनीय ऑडिट लॉग',
  hospitalPortalTitle: 'रुग्णालय संचालन पोर्टल',
  hospitalUrgentAlertsTitle: 'तातडीच्या येणाऱ्या आरक्षण विनंत्या',
  hospitalSoundOn: 'ध्वनी अलर्ट सुरू',
  hospitalSoundOff: 'ध्वनी अलर्ट बंद',
  hospitalBedsTitle: 'बेड क्षमता नियंत्रण',
  hospitalFacilitiesTitle: 'रुग्णालय सुविधा',
  hospitalAcceptResBtn: 'आरक्षण स्वीकारा',
  hospitalDeclineResBtn: 'आरक्षण नाकारा',
  hospitalAckHandoverBtn: 'हँडओव्हर स्वीकारा',
  adminPortalTitle: 'सिस्टम प्रशासन',
  adminHealthHeading: 'सिस्टम आरोग्य व अधिकार मर्यादा',
  adminUsersHeading: 'नोंदणीकृत वापरकर्ते',
  adminAmbulancesHeading: 'नोंदणीकृत अ‍ॅम्ब्युलन्स',
  adminHospitalsHeading: 'भागीदार रुग्णालये',
  adminConfigHeading: 'परिचालन सेटिंग्ज',
  simPortalTitle: 'सिस्टम डिझाइन सिम्युलेशन प्लेग्राउंड (केवळ डेव्ह)',
  simWarningTitle: 'केवळ डेव्हलपमेंट सिम्युलेशन नियंत्रणे',
  simRunBurstBtn: 'समवर्ती SOS बर्स्ट चालवा',
};

const DICTIONARIES: Record<SupportedLanguage, TranslationDictionary> = {
  en: EN,
  hi: HI,
  mr: MR,
};

export function getDictionary(lang: SupportedLanguage): TranslationDictionary {
  return DICTIONARIES[lang] ?? EN;
}

export function translateKey(
  lang: SupportedLanguage,
  key: keyof TranslationDictionary,
  vars?: Record<string, string | number>,
): string {
  const dict = getDictionary(lang);
  let template = dict[key] ?? EN[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      template = template.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
    }
  }
  return template;
}

export function useTranslation() {
  const language = useUiStore((s) => s.language);
  const setLanguage = useUiStore((s) => s.setLanguage);
  const hydrated = useUiStore((s) => s.hydrated);
  const dict = useMemo(() => getDictionary(language), [language]);
  const localeTag = LOCALE_TAGS[language] ?? 'en-IN';

  const t = useCallback(
    (key: keyof TranslationDictionary, vars?: Record<string, string | number>) =>
      translateKey(language, key, vars),
    [language],
  );

  const formatTime = useCallback(
    (isoOrDate: string | Date) => {
      const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
      return d.toLocaleTimeString(localeTag);
    },
    [localeTag],
  );

  const formatDateTime = useCallback(
    (isoOrDate: string | Date) => {
      const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
      return d.toLocaleString(localeTag);
    },
    [localeTag],
  );

  return { language, setLanguage, hydrated, dict, t, localeTag, formatTime, formatDateTime };
}
