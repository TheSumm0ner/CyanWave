import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { Request, Response, NextFunction } from 'express';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function scryptAsync(
  password: string,
  salt: Buffer,
  keylen: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      keylen,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      }
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (
    !Number.isInteger(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    n < 16384 ||
    r < 1 ||
    p < 1
  ) {
    return false;
  }
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  if (salt.length < 16 || expected.length !== SCRYPT_KEYLEN) {
    return false;
  }

  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expected.length, { N: n, r, p }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });

  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

const DUMMY_SALT = crypto.randomBytes(16);
export async function dummyVerifyPassword(password: string): Promise<void> {
  try {
    await scryptAsync(password || 'dummy-password-check', DUMMY_SALT, SCRYPT_KEYLEN);
  } catch {
    // Ignore
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,32}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function validateDisplayName(
  raw: unknown,
  fallbackUsername: string
): string | null {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallbackUsername;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 1 || trimmed.length > 80) return null;
  return trimmed;
}

export function validatePassword(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < 8 || raw.length > 128) return null;
  return raw;
}

export function validateSafeId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(trimmed)) return null;
  return trimmed;
}

export function clampString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

export function sanitizeMediaUrl(
  raw: unknown,
  allowRelativeDemo = false
): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  if (
    allowRelativeDemo &&
    /^\/api\/demo-track\/[a-z0-9-]+$/i.test(trimmed)
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeAlbumArt(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (/^\/src\/assets\/images\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(trimmed)) {
    return trimmed;
  }

  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed
    ) &&
    trimmed.length <= 200000
  ) {
    return trimmed;
  }

  const safeHttp = sanitizeMediaUrl(trimmed, false);
  return safeHttp || '';
}

export function sanitizeLuceneTerm(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\x00-\x1f\x7f"\\(){}[\]:^~!*?+\-&|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [o1, o2, o3] = parts;
  if (o1 === 0) return true; // 0.0.0.0/8
  if (o1 === 10) return true; // 10.0.0.0/8
  if (o1 === 100 && o2 >= 64 && o2 <= 127) return true; // 100.64.0.0/10 CGNAT
  if (o1 === 127) return true; // 127.0.0.0/8 loopback
  if (o1 === 169 && o2 === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (o1 === 172 && o2 >= 16 && o2 <= 31) return true; // 172.16.0.0/12
  if (o1 === 192 && o2 === 0 && o3 === 0) return true; // 192.0.0.0/24
  if (o1 === 192 && o2 === 0 && o3 === 2) return true; // TEST-NET-1
  if (o1 === 192 && o2 === 168) return true; // 192.168.0.0/16
  if (o1 === 198 && (o2 === 18 || o2 === 19)) return true; // benchmarking
  if (o1 === 198 && o2 === 51 && o3 === 100) return true; // TEST-NET-2
  if (o1 === 203 && o2 === 0 && o3 === 113) return true; // TEST-NET-3
  if (o1 >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(cleaned);
  if (version === 4) {
    return isPrivateIpv4(cleaned);
  }
  if (version === 6) {
    const bare = cleaned.split('%')[0];
    if (bare === '::' || bare === '::1') return true;
    if (bare.startsWith('::ffff:')) {
      const mapped = bare.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) {
        return isPrivateIpv4(mapped);
      }
      // Hex form e.g. ::ffff:7f00:0001
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateIpv4(ipv4);
        }
      }
      return true;
    }
    const firstWord = bare.split(':')[0] || '';
    const firstVal = parseInt(firstWord, 16);
    if (!Number.isFinite(firstVal)) return true;
    // fc00::/7 (Unique local)
    if ((firstVal & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (Link-local)
    if ((firstVal & 0xffc0) === 0xfe80) return true;
    // ff00::/8 (Multicast)
    if ((firstVal & 0xff00) === 0xff00) return true;
    // 2001:db8::/32 (Documentation)
    if (bare.startsWith('2001:db8:') || bare.startsWith('2001:0db8:')) return true;
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(urlStr: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error('URL inválida.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Solo se permiten URLs HTTP o HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('No se permiten credenciales incrustadas en la URL.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('El destino de la URL no está permitido.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('No se permiten direcciones IP privadas o reservadas.');
    }
    return parsed;
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('No se pudo resolver el dominio de la URL.');
  }

  if (!resolved || resolved.length === 0) {
    throw new Error('El dominio no devolvió direcciones IP válidas.');
  }

  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error('El dominio apunta a una dirección IP no permitida.');
    }
  }

  return parsed;
}

export async function safeFetchWithRedirects(
  urlStr: string,
  init: RequestInit = {},
  maxRedirects = 3
): Promise<{ response: globalThis.Response; finalUrl: string }> {
  let currentUrl = urlStr;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertSafePublicUrl(currentUrl);
    const res = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
    });

    if (
      res.status === 301 ||
      res.status === 302 ||
      res.status === 303 ||
      res.status === 307 ||
      res.status === 308
    ) {
      const location = res.headers.get('location');
      // Cancel unread body before following redirect
      await res.body?.cancel().catch(() => {});
      if (!location) {
        throw new Error('Redirección inválida sin cabecera Location.');
      }
      if (hop === maxRedirects) {
        throw new Error('Demasiadas redirecciones al consultar el enlace.');
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return { response: res, finalUrl: currentUrl };
  }

  throw new Error('No se pudo completar la solicitud de red.');
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(windowMs: number, maxRequests: number) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (buckets.size > 5000) {
      for (const [key, bucket] of buckets.entries()) {
        if (bucket.resetAt <= now) buckets.delete(key);
      }
    }

    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip) || 'unknown';
    const key = `${req.path}:${ip}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: `Demasiados intentos. Espera ${retrySec} segundos e inténtalo de nuevo.`,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
