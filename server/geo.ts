export const CITY_COORDS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, defaultAddress: '100 Feet Rd, Indiranagar, Bengaluru' },
  Mumbai: { lat: 19.0760, lng: 72.8777, defaultAddress: 'Linking Rd, Bandra West, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.2090, defaultAddress: 'Connaught Place, New Delhi' },
  Hyderabad: { lat: 17.3850, lng: 78.4867, defaultAddress: 'Jubilee Hills Rd No 36, Hyderabad' },
  Chennai: { lat: 13.0827, lng: 80.2707, defaultAddress: 'Cathedral Rd, Gopalapuram, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, defaultAddress: 'FC Road, Shivajinagar, Pune' },
};

export function normalizeCity(city?: string): string {
  if (!city) return 'Bengaluru';
  const c = city.trim().toLowerCase();
  if (c === 'bangalore' || c === 'bengaluru' || c === 'blr') return 'Bengaluru';
  if (c === 'bombay' || c === 'mumbai') return 'Mumbai';
  if (c === 'new delhi' || c === 'delhi' || c === 'ncr') return 'Delhi';
  if (c === 'hyderabad' || c === 'hyd') return 'Hyderabad';
  if (c === 'chennai' || c === 'madras') return 'Chennai';
  if (c === 'pune') return 'Pune';
  return city.trim();
}

export function getCityDefaultCoords(city?: string): { lat: number; lng: number; defaultAddress: string; city: string } {
  const norm = normalizeCity(city);
  const found = CITY_COORDS[norm];
  if (found) return { ...found, city: norm };
  return { ...CITY_COORDS.Bengaluru, city: norm || 'Bengaluru' };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Computes travel time in minutes from distance (roughly 3.2 min/km + 4 min dispatch buffer).
 * Capped reasonably so urban deliveries reflect realistic 8-30 min travel times.
 */
export function computeTravelMinutes(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const km = haversineKm(lat1, lng1, lat2, lng2);
  return Math.max(5, Math.min(35, Math.round(km * 3.2 + 4)));
}

export function computeDeliveryEta(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number,
): { travel_minutes: number; prep_minutes: number; eta_minutes: number; distance_km: number } {
  const distance_km = Number(haversineKm(userLat, userLng, restLat, restLng).toFixed(2));
  const travel_minutes = computeTravelMinutes(userLat, userLng, restLat, restLng);
  return {
    distance_km,
    travel_minutes,
    prep_minutes: prepMinutes,
    eta_minutes: prepMinutes + travel_minutes,
  };
}
