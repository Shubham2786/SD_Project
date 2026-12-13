import {
  AmbulanceStatus,
  AssignmentStatus,
  EmergencyCategory,
  EmergencyPriority,
  EmergencyStatus,
  HospitalReservationStatus,
  HospitalResourceType,
  LocationSource,
  Role,
  TripStatus,
} from '@smart-ambulance/types';

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AuthUserView {
  id: string;
  email: string;
  fullName: string;
  roles: Role[];
  hospitalId: string | null;
  ambulanceId: string | null;
}

export interface AuthTokenResponse {
  user: AuthUserView;
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds: number;
}

export interface PatientObservationSummaryView {
  patientAgeEstimate: number | null;
  patientGenderHint: string | null;
  observedSymptoms: string[];
  requiredFacilities: string[];
  requiredResourceType: string;
  notes: string | null;
  createdAt: string;
}

export interface EmergencyView {
  id: string;
  callerId: string;
  patientId: string | null;
  emergencyType: EmergencyCategory;
  basePriority: EmergencyPriority;
  status: EmergencyStatus;
  version: number;
  latitude: number;
  longitude: number;
  locationAccuracyMeters: number | null;
  locationSource: LocationSource;
  addressOrLandmark: string | null;
  description: string | null;
  patientNameHint?: string | null;
  callerPhone?: string | null;
  familyContactPhone?: string | null;
  forSomeoneElse?: boolean;
  patientNotFoundReported?: boolean;
  patientNotFoundReason?: string | null;
  requiredCapabilities: string[];
  escalationRequired: boolean;
  escalationReason: string | null;
  cancellationRequested: boolean;
  noAmbulanceAvailable: boolean;
  hospitalAckOverdue: boolean;
  suspectedDuplicateOfId: string | null;
  activeAssignment: AssignmentSummaryView | null;
  activeHospitalReservation: HospitalReservationView | null;
  trip: TripSummaryView | null;
  latestObservation?: PatientObservationSummaryView | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssignmentSummaryView {
  id: string;
  emergencyId: string;
  ambulanceId: string;
  ambulanceCallSign: string;
  generation: number;
  status: AssignmentStatus;
  expiresAt: string;
  acceptedAt: string | null;
  version: number;
}

export interface TripSummaryView {
  id: string;
  emergencyId: string;
  ambulanceId: string;
  status: TripStatus;
  version: number;
  arrivedPickupAt: string | null;
  pickedUpAt: string | null;
  arrivedHospitalAt: string | null;
  handoverAt: string | null;
  completedAt: string | null;
}

export interface AmbulanceView {
  id: string;
  callSign: string;
  plateNumber: string;
  status: AmbulanceStatus;
  version: number;
  capabilities: string[];
  latitude: number | null;
  longitude: number | null;
  lastLocationAt: string | null;
  isLocationStale: boolean;
  hasReadyCrew: boolean;
  activeEmergencyId: string | null;
}

export interface HospitalCapacityBucketView {
  id: string;
  hospitalId: string;
  resourceType: HospitalResourceType;
  totalCapacity: number;
  occupiedCapacity: number;
  reservedCapacity: number;
  unavailableCapacity: number;
  availableCapacity: number;
  version: number;
  reconciliationConflict: boolean;
  lastUpdatedAt: string;
}

export interface HospitalRecommendationView {
  hospitalId: string;
  hospitalName: string;
  etaSeconds: number;
  etaApproximate: boolean;
  distanceKm: number;
  resourceType: HospitalResourceType;
  availableCapacity: number;
  matchedFacilities: string[];
  score: number;
  explanation: string;
  partnerReportedNotice: string;
  dataUpdatedAt: string;
}

export interface HospitalReservationView {
  id: string;
  emergencyId: string;
  hospitalId: string;
  hospitalName: string;
  resourceType: HospitalResourceType;
  status: HospitalReservationStatus;
  expiresAt: string;
  version: number;
  createdAt: string;
}

export interface PublicTrackingView {
  emergencyId: string;
  status: EmergencyStatus;
  ambulanceCallSign: string | null;
  ambulanceLatitude: number | null;
  ambulanceLongitude: number | null;
  lastLocationAt: string | null;
  isLocationStale: boolean;
  destinationHospitalName: string | null;
  etaApproximateSeconds: number | null;
  expiresAt: string;
}

