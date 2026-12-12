import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export class GeocodeError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message); }
}
export interface GeoCandidate {
  formatted: string; lat: number; lon: number; confidence: number;
  placeId: string; area?: string; city?: string;
}
const BD = { minLat: 20.5, maxLat: 26.7, minLon: 88.0, maxLon: 92.8 };
const MIN_CONFIDENCE = 0.5;

/** Calls the real Geoapify Geocoding API. Never invents coordinates: errors are thrown instead. */
export async function geocode(text: string): Promise<GeoCandidate[]> {
  const url = new URL('https://api.geoapify.com/v1/geocode/search');
  url.searchParams.set('text', text);
  url.searchParams.set('format', 'json');
  url.searchParams.set('filter', 'countrycode:bd');
  url.searchParams.set('limit', '5');
  url.searchParams.set('lang', 'en');
  url.searchParams.set('apiKey', env.geoapifyKey);

  let res: Response;
  try { res = await fetch(url, { signal: AbortSignal.timeout(8000) }); }
  catch { throw new GeocodeError('Geocoding service is unreachable. Please try again.', 502, 'GEOCODER_UNAVAILABLE'); }
  if (res.status === 401 || res.status === 403) throw new GeocodeError('Geocoding provider rejected our credentials.', 502, 'GEOCODER_AUTH');
  if (res.status === 429) throw new GeocodeError('Geocoding rate limit reached. Try again shortly.', 503, 'GEOCODER_RATE_LIMIT');
  if (!res.ok) throw new GeocodeError(`Geocoding provider error (${res.status}).`, 502, 'GEOCODER_ERROR');

  const data: any = await res.json().catch(() => null);
  const results: any[] = Array.isArray(data?.results) ? data.results : [];
  const candidates = results
    .filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lon)
      && r.lat >= BD.minLat && r.lat <= BD.maxLat && r.lon >= BD.minLon && r.lon <= BD.maxLon
      && (r.rank?.confidence ?? 0) >= MIN_CONFIDENCE)
    .map((r): GeoCandidate => ({
      formatted: String(r.formatted ?? text), lat: r.lat, lon: r.lon, confidence: r.rank.confidence,
      placeId: String(r.place_id ?? ''), area: r.suburb ?? r.neighbourhood ?? r.district, city: r.city ?? r.county,
    }));
  if (!candidates.length)
    throw new GeocodeError('No reliable location was found for this address. Refine it and try again.', 422, 'GEOCODE_NO_MATCH');
  return candidates;
}

export const normalizeAddress = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const hash = (s: string) => crypto.createHash('sha256').update(normalizeAddress(s)).digest('hex');

/** Signed, short-lived proof that THIS doctor confirmed THIS Geoapify result for THIS address text. */
export const signConfirmation = (doctorId: string, addressText: string, c: GeoCandidate) =>
  jwt.sign({ sub: doctorId, addr: hash(addressText), c }, env.jwtSecret, { expiresIn: '15m' });

export function verifyConfirmation(token: string, doctorId: string, addressText: string): GeoCandidate | null {
  try {
    const p = jwt.verify(token, env.jwtSecret) as any;
    return p.sub === doctorId && p.addr === hash(addressText) ? (p.c as GeoCandidate) : null;
  } catch { return null; }
}
