import { Coordinates } from '@smart-ambulance/types';

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle distance in kilometers between two WGS84 coordinates.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return EARTH_RADIUS_KM * c;
}

/**
 * Estimates approximate travel time in seconds when external routing (OSRM) is unavailable.
 * Uses a conservative urban emergency speed assumption (40 km/h) plus dispatch buffer.
 */
export function estimateApproximateEtaSeconds(
  distanceKm: number,
  averageSpeedKmh = 40,
): number {
  if (distanceKm <= 0) return 30;
  const travelSeconds = Math.ceil((distanceKm / averageSpeedKmh) * 3600);
  return Math.max(30, travelSeconds);
}

