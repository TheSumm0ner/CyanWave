import type { AuthUser } from '../types';
import { isStaticRuntime } from './runtimeMode';
import {
  staticGetCurrentUser,
  staticLoginUser,
  staticLogoutUser,
  staticRegisterUser,
} from './staticDb';

// Session token is held strictly in JS memory (never localStorage or sessionStorage).
let memorySessionToken: string | null = null;

export function getSessionToken(): string | null {
  return memorySessionToken;
}

export function clearSessionToken(): void {
  memorySessionToken = null;
}

export function getAuthHeaders(): Record<string, string> {
  if (!memorySessionToken) return {};
  return {
    Authorization: `Bearer ${memorySessionToken}`,
  };
}

export async function registerUser(input: {
  username: string;
  displayName?: string;
  password: string;
}): Promise<AuthUser> {
  if (await isStaticRuntime()) {
    return staticRegisterUser(input);
  }

  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: input.username.trim().toLowerCase(),
      displayName: (input.displayName || '').trim(),
      password: input.password,
    }),
  });

  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload.error || 'No se pudo crear la cuenta.');
  }

  memorySessionToken = payload.token || null;
  return payload.user as AuthUser;
}

export async function loginUser(input: {
  username: string;
  password: string;
}): Promise<AuthUser> {
  if (await isStaticRuntime()) {
    return staticLoginUser(input);
  }

  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: input.username.trim().toLowerCase(),
      password: input.password,
    }),
  });

  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload.error || 'Usuario o contraseña incorrectos.');
  }

  memorySessionToken = payload.token || null;
  return payload.user as AuthUser;
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  if (await isStaticRuntime()) {
    return staticGetCurrentUser();
  }

  if (!memorySessionToken) return null;
  const res = await fetch('/api/auth/me', {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    memorySessionToken = null;
    return null;
  }
  const payload = await res.json();
  return (payload.user as AuthUser) || null;
}

export async function logoutUser(): Promise<void> {
  if (await isStaticRuntime()) {
    staticLogoutUser();
    return;
  }

  const token = memorySessionToken;
  memorySessionToken = null;
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Session already cleared locally
  }
}
