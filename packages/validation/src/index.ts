import { z } from 'zod';
import {
  EmergencyCategory,
  HospitalResourceType,
  LocationSource,
} from '@smart-ambulance/types';

export const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120),
  phone: z.string().min(6).max(32).optional(),
});

export const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(128),
  clientType: z.enum(['web', 'mobile']).default('web'),
});

export const createSosSchema = z.object({
  emergencyType: z.nativeEnum(EmergencyCategory),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  locationAccuracyMeters: z.number().min(0).max(50000).optional(),
  locationSource: z.nativeEnum(LocationSource),
  addressOrLandmark: z.string().max(300).optional(),
  description: z.string().max(1000).optional(),
  patientId: z.string().uuid().optional(),
  patientNameHint: z.string().max(120).optional(),
  requiredCapabilities: z.array(z.string().min(1).max(64)).max(10).default([]),
  idempotencyKey: z.string().min(8).max(128),
});

export const gpsUpdateSchema = z.object({
  trackingSessionId: z.string().min(4).max(128),
  sequenceNumber: z.number().int().nonnegative(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(10000),
  speedKmh: z.number().min(0).max(300).optional(),
  headingDegrees: z.number().min(0).max(360).optional(),
  deviceTimestamp: z.string().datetime(),
});

export const versionedActionSchema = z.object({
  expectedVersion: z.number().int().positive(),
  reason: z.string().min(3).max(500).optional(),
});

export const dispatcherOverrideSchema = z.object({
  expectedVersion: z.number().int().positive(),
  reason: z.string().min(5).max(500),
  action: z.enum([
    'REASSIGN_AMBULANCE',
    'FORCE_CANCEL',
    'RESOLVE_DUPLICATE',
    'RESOLVE_CANCELLATION_REQUEST',
    'FORCE_HANDOVER_CLOSURE',
  ]),
  targetAmbulanceId: z.string().uuid().optional(),
  duplicateOfEmergencyId: z.string().uuid().optional(),
  approveCancellation: z.boolean().optional(),
});

export const patientObservationSchema = z.object({
  expectedVersion: z.number().int().positive(),
  patientAgeEstimate: z.number().int().min(0).max(130).optional(),
  patientGenderHint: z.enum(['FEMALE', 'MALE', 'OTHER', 'UNKNOWN']).optional(),
  observedSymptoms: z.array(z.string().min(1).max(100)).min(1).max(20),
  requiredFacilities: z.array(z.string().min(1).max(64)).max(10).default([]),
  requiredResourceType: z.nativeEnum(HospitalResourceType).default(HospitalResourceType.EMERGENCY_BED),
  notes: z.string().max(1000).optional(),
});

export const createHospitalReservationSchema = z.object({
  expectedVersion: z.number().int().positive(),
  hospitalId: z.string().uuid(),
  resourceType: z.nativeEnum(HospitalResourceType),
});

export const updateHospitalCapacitySchema = z.object({
  expectedVersion: z.number().int().positive(),
  resourceType: z.nativeEnum(HospitalResourceType),
  totalCapacity: z.number().int().min(0).max(10000),
  occupiedCapacity: z.number().int().min(0).max(10000),
  unavailableCapacity: z.number().int().min(0).max(10000),
});

export const createTrackingLinkSchema = z.object({
  emergencyId: z.string().uuid(),
  ttlMinutes: z.number().int().min(5).max(1440).default(120),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateSosInput = z.infer<typeof createSosSchema>;
export type GpsUpdateInput = z.infer<typeof gpsUpdateSchema>;
export type VersionedActionInput = z.infer<typeof versionedActionSchema>;
export type DispatcherOverrideInput = z.infer<typeof dispatcherOverrideSchema>;
export type PatientObservationInput = z.infer<typeof patientObservationSchema>;
export type CreateHospitalReservationInput = z.infer<typeof createHospitalReservationSchema>;
export type UpdateHospitalCapacityInput = z.infer<typeof updateHospitalCapacitySchema>;
export type CreateTrackingLinkInput = z.infer<typeof createTrackingLinkSchema>;

