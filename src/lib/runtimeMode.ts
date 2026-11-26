let cachedStaticMode: boolean | null = null;

export function resolveAssetPath(assetPath: string): string {
  const clean = assetPath.replace(/^\/+/, '');
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${clean}`;
}

export function isBuildStaticMode(): boolean {
  return import.meta.env.VITE_STATIC_MODE === 'true';
}

export function isStaticRuntimeSync(): boolean {
  if (isBuildStaticMode()) return true;
  if (cachedStaticMode !== null) return cachedStaticMode;
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
    return true;
  }
  return false;
}

export async function isStaticRuntime(): Promise<boolean> {
  if (isBuildStaticMode()) {
    return true;
  }
  if (cachedStaticMode !== null) {
    return cachedStaticMode;
  }

  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
    cachedStaticMode = true;
    return true;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      cachedStaticMode = true;
      return true;
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) {
      cachedStaticMode = true;
      return true;
    }
    const payload = await res.json();
    cachedStaticMode = !(payload && payload.ok === true);
    return cachedStaticMode;
  } catch {
    cachedStaticMode = true;
    return true;
  }
}
