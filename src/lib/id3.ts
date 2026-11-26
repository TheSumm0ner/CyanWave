import type {
  ArchiveInspectResponse,
  ArchiveSearchItem,
  Id3InspectResult,
} from '../types';
import { getAuthHeaders } from './authClient';
import { isStaticRuntime, resolveAssetPath } from './runtimeMode';
import {
  staticInspectArchiveLibrary,
  staticInspectAudioUrl,
  staticSearchArchiveLibraries,
} from './staticId3';

export const DEFAULT_ALBUM_ART = resolveAssetPath(
  'src/assets/images/default_cd_minimal_1795535790019.jpg'
);

export async function resizeAlbumArtDataUrl(
  dataUrl: string,
  maxDim = 320
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return '';
  if (dataUrl.length < 40000) return dataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.82);
        resolve(compressed.length <= 150000 ? compressed : '');
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

export async function inspectAudioUrl(url: string): Promise<Id3InspectResult> {
  if (await isStaticRuntime()) {
    const result = await staticInspectAudioUrl(url);
    const compactArt = result.pictureDataUrl
      ? await resizeAlbumArtDataUrl(result.pictureDataUrl)
      : '';
    return {
      ...result,
      pictureDataUrl: compactArt,
    };
  }

  const res = await fetch('/api/inspect-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify({ url }),
  });

  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload.error || 'No se pudo analizar la URL de audio.');
  }

  const compactArt = payload.pictureDataUrl
    ? await resizeAlbumArtDataUrl(payload.pictureDataUrl)
    : '';

  return {
    title: payload.title || 'Pista sin título',
    artist: payload.artist || 'Artista desconocido',
    album: payload.album || 'Álbum desconocido',
    year: payload.year || '',
    genre: payload.genre || '',
    codec: payload.codec || 'MP3',
    duration: Number(payload.duration) || 0,
    mimeType: payload.mimeType || 'audio/mpeg',
    pictureDataUrl: compactArt,
    hasId3: Boolean(payload.hasId3),
  };
}

export async function inspectArchiveLibrary(
  input: string
): Promise<ArchiveInspectResponse> {
  if (await isStaticRuntime()) {
    return staticInspectArchiveLibrary(input);
  }

  const res = await fetch('/api/archive-inspect', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify({ input }),
  });

  const payload = (await res.json()) as ArchiveInspectResponse & { error?: string };
  if (!res.ok) {
    throw new Error(
      payload.error || 'No se pudo extraer los archivos MP3 de Archive.org.'
    );
  }

  const coverCache = new Map<string, Promise<string>>();
  const compressedTracks = await Promise.all(
    (payload.tracks || []).map(async (track) => {
      if (!track.albumArt) {
        return { ...track, albumArt: '' };
      }
      let cached = coverCache.get(track.albumArt);
      if (!cached) {
        cached = resizeAlbumArtDataUrl(track.albumArt);
        coverCache.set(track.albumArt, cached);
      }
      return {
        ...track,
        albumArt: await cached,
      };
    })
  );

  return {
    ...payload,
    tracks: compressedTracks,
  };
}

export async function searchArchiveLibraries(
  query: string
): Promise<ArchiveSearchItem[]> {
  if (await isStaticRuntime()) {
    return staticSearchArchiveLibraries(query);
  }

  const res = await fetch(
    `/api/archive-search?q=${encodeURIComponent(query.trim())}`,
    {
      headers: getAuthHeaders(),
    }
  );
  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload.error || 'Error buscando en Archive.org.');
  }
  return Array.isArray(payload.results) ? payload.results : [];
}
