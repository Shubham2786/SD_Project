import {
  AmbulanceStatus,
  EmergencyCategory,
  EmergencyStatus,
  HospitalReservationStatus,
} from '@smart-ambulance/types';
import { TranslationDictionary } from './i18n';

export type BadgeTone = 'primary' | 'emergency' | 'success' | 'warning' | 'healthcare' | 'neutral';

export interface StatusPresentation {
  label: string;
  tone: BadgeTone;
  stepIndex: number;
}

export const CALLER_EMERGENCY_CATEGORIES: Array<{
  category: EmergencyCategory;
  labelKey: keyof Pick<
    TranslationDictionary,
    'catAccident' | 'catCardiac' | 'catBreathing' | 'catPregnancy' | 'catOther'
  >;
}> = [
  { category: EmergencyCategory.ACCIDENT, labelKey: 'catAccident' },
  { category: EmergencyCategory.CARDIAC, labelKey: 'catCardiac' },
  { category: EmergencyCategory.RESPIRATORY, labelKey: 'catBreathing' },
  { category: EmergencyCategory.OBSTETRIC, labelKey: 'catPregnancy' },
  { category: EmergencyCategory.GENERAL_MEDICAL, labelKey: 'catOther' },
];

export function presentEmergencyStatus(
  status: EmergencyStatus,
  dict?: TranslationDictionary,
): StatusPresentation {
  switch (status) {
    case EmergencyStatus.RECEIVED:
    case EmergencyStatus.QUEUED:
      return {
        label: dict?.statusWaiting ?? 'Finding an ambulance',
        tone: 'warning',
        stepIndex: 0,
      };
    case EmergencyStatus.AMBULANCE_RESERVED:
      return {
        label: dict?.statusDriverWaiting ?? 'Waiting for driver',
        tone: 'warning',
        stepIndex: 1,
      };
    case EmergencyStatus.DRIVER_ACCEPTED:
    case EmergencyStatus.EN_ROUTE_TO_PATIENT:
      return {
        label: dict?.statusOnTheWay ?? 'Ambulance on the way',
        tone: 'primary',
        stepIndex: 2,
      };
    case EmergencyStatus.ARRIVED_AT_PICKUP:
    case EmergencyStatus.PATIENT_PICKED_UP:
      return {
        label: dict?.statusWithPatient ?? 'Crew is with the patient',
        tone: 'healthcare',
        stepIndex: 3,
      };
    case EmergencyStatus.HOSPITAL_SELECTION_PENDING:
    case EmergencyStatus.HOSPITAL_RESERVED:
      return {
        label: dict?.statusSelectingHospital ?? 'Selecting hospital',
        tone: 'warning',
        stepIndex: 4,
      };
    case EmergencyStatus.HOSPITAL_CONFIRMED:
    case EmergencyStatus.EN_ROUTE_TO_HOSPITAL:
      return {
        label: dict?.statusHeadingHospital ?? 'Heading to hospital',
        tone: 'primary',
        stepIndex: 5,
      };
    case EmergencyStatus.ARRIVED_AT_HOSPITAL:
    case EmergencyStatus.HANDOVER_PENDING:
      return {
        label: dict?.statusAtHospital ?? 'Arrived at hospital',
        tone: 'healthcare',
        stepIndex: 6,
      };
    case EmergencyStatus.COMPLETED:
      return {
        label: dict?.statusCompleted ?? 'Patient handed over',
        tone: 'success',
        stepIndex: 7,
      };
    case EmergencyStatus.CANCELLED:
      return {
        label: dict?.statusCancelled ?? 'Request cancelled',
        tone: 'emergency',
        stepIndex: -1,
      };
  }
}

export function presentAmbulanceStatus(
  status: AmbulanceStatus,
  dict?: TranslationDictionary,
): { label: string; tone: BadgeTone } {
  switch (status) {
    case AmbulanceStatus.AVAILABLE:
      return { label: dict?.ambAvailable ?? 'Available', tone: 'success' };
    case AmbulanceStatus.OFFLINE:
      return { label: dict?.ambOffline ?? 'Offline', tone: 'neutral' };
    case AmbulanceStatus.RESERVED:
      return { label: dict?.ambReserved ?? 'Offer Pending', tone: 'warning' };
    case AmbulanceStatus.ASSIGNED:
    case AmbulanceStatus.EN_ROUTE_TO_PATIENT:
    case AmbulanceStatus.AT_PICKUP:
      return { label: dict?.ambEnRoutePickup ?? 'En Route / Pickup', tone: 'primary' };
    case AmbulanceStatus.TRANSPORTING:
      return { label: dict?.ambTransporting ?? 'Transporting Patient', tone: 'healthcare' };
    case AmbulanceStatus.AT_HOSPITAL:
    case AmbulanceStatus.HANDOVER_PENDING:
      return { label: dict?.ambAtHospital ?? 'At Hospital', tone: 'healthcare' };
    case AmbulanceStatus.OUT_OF_SERVICE:
      return { label: dict?.ambOutOfService ?? 'Out of Service', tone: 'emergency' };
  }
}

export function presentReservationStatus(
  status: HospitalReservationStatus,
  dict?: TranslationDictionary,
): {
  label: string;
  tone: BadgeTone;
} {
  switch (status) {
    case HospitalReservationStatus.PENDING_ACKNOWLEDGMENT:
      return { label: dict?.resPending ?? 'Awaiting Confirmation', tone: 'warning' };
    case HospitalReservationStatus.CONFIRMED:
      return { label: dict?.resConfirmed ?? 'Confirmed', tone: 'success' };
    case HospitalReservationStatus.REJECTED:
    case HospitalReservationStatus.EXPIRED:
      return { label: dict?.resDeclinedExpired ?? 'Declined / Expired', tone: 'emergency' };
    case HospitalReservationStatus.RELEASED:
      return { label: dict?.resReleased ?? 'Released', tone: 'neutral' };
    case HospitalReservationStatus.CONSUMED:
      return { label: dict?.resConsumed ?? 'Admitted / Consumed', tone: 'healthcare' };
  }
}

export function presentEmergencyCategory(
  category: EmergencyCategory,
  dict?: TranslationDictionary,
): { label: string; tone: BadgeTone } {
  switch (category) {
    case EmergencyCategory.CARDIAC:
    case EmergencyCategory.STROKE:
      return { label: dict?.catCardiac ?? category, tone: 'emergency' };
    case EmergencyCategory.ACCIDENT:
    case EmergencyCategory.TRAUMA:
      return { label: dict?.catAccident ?? 'Accident / Trauma', tone: 'warning' };
    case EmergencyCategory.RESPIRATORY:
      return { label: dict?.catBreathing ?? 'Breathing', tone: 'warning' };
    case EmergencyCategory.OBSTETRIC:
      return { label: dict?.catPregnancy ?? 'Pregnancy', tone: 'healthcare' };
    case EmergencyCategory.GENERAL_MEDICAL:
      return { label: dict?.catOther ?? 'Other / General', tone: 'primary' };
  }
}
