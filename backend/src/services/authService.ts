import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { INDIA_STATES_CATALOG } from '../data/indiaCatalog.js';

export type UserRole = 'admin' | 'volunteer' | 'user';

export interface AuthSessionUser {
  userId: string;
  role: UserRole;
  name: string;
  email?: string;
  phone?: string;
  locationName?: string;
  stateName?: string;
  districtId?: string;
  lat?: number;
  lng?: number;
  iat: number;
  exp: number;
}

const DEMO_ACCOUNTS: Record<
  'admin' | 'volunteer',
  { username: string; password: string; name: string; userId: string }
> = {
  admin: {
    username: 'admin',
    password: process.env.ADMIN_PASSWORD ?? 'admin123',
    name: 'Cmdr. S. Mukherjee (Admin)',
    userId: 'usr-admin-01',
  },
  volunteer: {
    username: 'volunteer',
    password: process.env.VOLUNTEER_PASSWORD ?? 'volunteer123',
    name: 'R. Sen (Field Volunteer)',
    userId: 'usr-vol-01',
  },
};

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signAuthToken(user: Omit<AuthSessionUser, 'iat' | 'exp'>): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: AuthSessionUser = {
    ...user,
    iat: now,
    exp: now + 60 * 60 * 24, // 24 hours
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', env.AUTH_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifyAuthToken(token: string): AuthSessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', env.AUTH_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as AuthSessionUser;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function authenticateStaffLogin(
  role: 'admin' | 'volunteer',
  username: string,
  password: string
): AuthSessionUser | null {
  const account = DEMO_ACCOUNTS[role];
  if (
    username.trim().toLowerCase() !== account.username ||
    password !== account.password
  ) {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  return {
    userId: account.userId,
    role,
    name: account.name,
    iat: now,
    exp: now + 86400,
  };
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export async function resolveUserLocation(params: {
  locationName?: string;
  lat?: number;
  lng?: number;
}): Promise<{
  locationName: string;
  stateName: string;
  districtId: string;
  lat: number;
  lng: number;
}> {
  let lat = params.lat;
  let lng = params.lng;
  let resolvedName = params.locationName?.trim() || '';

  // 1. If lat/lng not provided, try matching catalog first, then Open-Meteo Geocoding
  if ((lat === undefined || lng === undefined) && resolvedName) {
    const norm = resolvedName.toLowerCase();
    for (const state of INDIA_STATES_CATALOG) {
      const match = state.districts.find(
        (d) =>
          d.districtId.toLowerCase() === norm ||
          d.name.toLowerCase() === norm ||
          d.name.toLowerCase().includes(norm)
      );
      if (match) {
        return {
          locationName: match.name,
          stateName: state.name,
          districtId: match.districtId,
          lat: match.lat,
          lng: match.lng,
        };
      }
    }

    try {
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        resolvedName
      )}&count=3&language=en&format=json`;
      const res = await fetch(geoUrl, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{
            name: string;
            admin1?: string;
            country_code?: string;
            latitude: number;
            longitude: number;
          }>;
        };
        const indiaHit =
          data.results?.find((r) => r.country_code === 'IN') ?? data.results?.[0];
        if (indiaHit) {
          lat = indiaHit.latitude;
          lng = indiaHit.longitude;
          resolvedName = indiaHit.admin1
            ? `${indiaHit.name}, ${indiaHit.admin1}`
            : indiaHit.name;
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Default to Darjeeling if nothing resolved
  const finalLat = lat ?? 27.041;
  const finalLng = lng ?? 88.2663;

  // Find nearest catalog district for alert/weather correlation
  let nearestDistrictId = 'darjeeling';
  let nearestStateName = 'West Bengal';
  let nearestDistrictName = 'Darjeeling';
  let bestDist = Infinity;

  for (const state of INDIA_STATES_CATALOG) {
    for (const d of state.districts) {
      const dist = haversineKm(finalLat, finalLng, d.lat, d.lng);
      if (dist < bestDist) {
        bestDist = dist;
        nearestDistrictId = d.districtId;
        nearestStateName = state.name;
        nearestDistrictName = d.name;
      }
    }
  }

  return {
    locationName: resolvedName || nearestDistrictName,
    stateName: nearestStateName,
    districtId: nearestDistrictId,
    lat: Number(finalLat.toFixed(4)),
    lng: Number(finalLng.toFixed(4)),
  };
}
