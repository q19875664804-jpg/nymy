// Cross-runtime (Cloudflare Workers + Node 22+) authentication helpers using Web Crypto API

export const SESSION_COOKIE_NAME = 'nymy_session';
export const SESSION_TTL_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000; // 30 days sliding auto-login
export const SESSION_TTL_SHORT_MS = 24 * 60 * 60 * 1000; // 24 hours when "remember me" is unchecked
export const PBKDF2_ITERATIONS = 100_000;

export const USERNAME_RE = /^[a-zA-Z0-9_\u4e00-\u9fa5-]{2,24}$/;
export const FARM_ID_RE = /^[a-zA-Z0-9_-]{3,48}$/;

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return new Uint8Array(0);
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function generateRandomHex(byteLength = 16): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function normalizeUsername(
  raw: unknown
): { ok: true; username: string; usernameLower: string } | { ok: false; error: string } {
  const username = typeof raw === 'string' ? raw.trim() : '';
  if (!username) {
    return { ok: false, error: '请输入用户名' };
  }
  if (!USERNAME_RE.test(username)) {
    return { ok: false, error: '用户名需为 2~24 位中英文、数字、下划线或短横线' };
  }
  return { ok: true, username, usernameLower: username.toLowerCase() };
}

export function validatePassword(
  raw: unknown
): { ok: true; password: string } | { ok: false; error: string } {
  const password = typeof raw === 'string' ? raw : '';
  if (password.length < 4) {
    return { ok: false, error: '密码长度至少为 4 位' };
  }
  if (password.length > 64) {
    return { ok: false, error: '密码长度不能超过 64 位' };
  }
  return { ok: true, password };
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPassword(
  password: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = hexToBytes(saltHex);
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derived));
}

export async function verifyPassword(
  password: string,
  saltHex: string,
  expectedHashHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<boolean> {
  const actual = await hashPassword(password, saltHex, iterations);
  return timingSafeEqualHex(actual, expectedHashHex);
}

export async function deriveUserFarmId(usernameLower: string): Promise<string> {
  const digest = await sha256Hex(`nymy-farm:${usernameLower}`);
  return `u_${digest.slice(0, 14)}`;
}

export function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) {
      const v = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(v);
      } catch {
        return v;
      }
    }
  }
  return null;
}

export function buildSessionCookie(token: string, maxAgeSec: number, secure: boolean): string {
  const segs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`
  ];
  if (secure) segs.push('Secure');
  return segs.join('; ');
}

export function extractSessionToken(
  authHeader: string | null,
  cookieHeader: string | null,
  queryToken?: string | null
): string | null {
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const tok = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (tok.length >= 16) return tok;
  }
  const fromCookie = parseCookie(cookieHeader, SESSION_COOKIE_NAME);
  if (fromCookie && fromCookie.length >= 16) return fromCookie;
  if (queryToken && queryToken.trim().length >= 16) return queryToken.trim();
  return null;
}

export function resolveSessionTtlMs(remember: boolean): number {
  return remember ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_SHORT_MS;
}
