import { AVG_SPEED_KMH, HANDOFF_MINUTES } from './types.js';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle Haversine distance in kilometers between two lat/lng coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

/**
 * Computes travel time in minutes assuming 20 km/h city speed + 4 min handoff.
 */
export function computeTravelMinutes(distanceKm: number): number {
  const rawMinutes = (Math.max(0, distanceKm) / AVG_SPEED_KMH) * 60 + HANDOFF_MINUTES;
  return Math.round(rawMinutes);
}

/**
 * Total delivery ETA = prep time + travel time.
 */
export function computeEtaMinutes(prepMinutes: number, distanceKm: number): number {
  return Math.max(1, Math.round(prepMinutes) + computeTravelMinutes(distanceKm));
}

export function median(values: number[]): number {
  if (values.length === 0) return 15;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return Math.round(sorted[mid]);
}
