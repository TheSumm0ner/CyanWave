import type {
  PlaylistDoc,
  SourceType,
  SyncSourceType,
  TrackItem,
} from '../types';
import { getAuthHeaders } from './authClient';
import {
  isStaticRuntime,
  isStaticRuntimeSync,
  resolveAssetPath,
} from './runtimeMode';
import {
  encodePortableShareHash,
  staticAddTrackToPlaylist,
  staticCreatePlaylist,
  staticDeletePlaylist,
  staticDeleteTrack,
  staticGetSharedPlaylist,
  staticListOwnerPlaylists,
  staticListOwnerPlaylistTracks,
  staticReorderTracks,
  staticSyncPlaylistTracks,
  staticUpdatePlaylist,
  staticUpdateTrackMetadata,
} from './staticDb';

export const STARTER_PLAYLIST: PlaylistDoc = {
  id: 'starter-cyanwave',
  name: 'Sesión Nocturna',
  description: 'Selección instrumental precargada lista para reproducir.',
  ownerId: 'local-demo',
  ownerName: 'CyanWave',
  isPublicShare: true,
  trackCount: 4,
  syncSourceType: 'none',
  syncSourceUrl: '',
};

export const STARTER_TRACKS: TrackItem[] = [
  {
    id: 'starter-1',
    playlistId: 'starter-cyanwave',
    ownerId: 'local-demo',
    isPublicShare: true,
    title: 'Horizonte Pacífico',
    artist: 'Camilo Soler',
    album: 'Nocturnos de Costa',
    albumArt: resolveAssetPath(
      'src/assets/images/album_cover_neon_horizon_1794857714447.jpg'
    ),
    year: '2026',
    genre: 'Ambient Synth',
    codec: 'WAV · 22.1 kHz',
    sourceType: 'demo',
    sourceUrl: '/api/demo-track/neon-horizon',
    mimeType: 'audio/wav',
    duration: 32,
    order: 0,
    hasId3: true,
  },
  {
    id: 'starter-2',
    playlistId: 'starter-cyanwave',
    ownerId: 'local-demo',
    isPublicShare: true,
    title: 'Cinta de Medianoche',
    artist: 'Estación Nocturna',
    album: 'Frecuencia 92 FM',
    albumArt: resolveAssetPath(
      'src/assets/images/album_cover_midnight_fm_1794857715032.jpg'
    ),
    year: '2026',
    genre: 'Downtempo',
    codec: 'WAV · 22.1 kHz',
    sourceType: 'demo',
    sourceUrl: '/api/demo-track/midnight-fm',
    mimeType: 'audio/wav',
    duration: 36,
    order: 1,
    hasId3: true,
  },
  {
    id: 'starter-3',
    playlistId: 'starter-cyanwave',
    ownerId: 'local-demo',
    isPublicShare: true,
    title: 'Eco de Concreto',
    artist: 'Valeria Montes',
    album: 'Geometría Solar',
    albumArt: resolveAssetPath(
      'src/assets/images/album_cover_solar_echo_1794857715327.jpg'
    ),
    year: '2026',
    genre: 'Minimal Electronic',
    codec: 'WAV · 22.1 kHz',
    sourceType: 'demo',
    sourceUrl: '/api/demo-track/solar-echo',
    mimeType: 'audio/wav',
    duration: 30,
    order: 2,
    hasId3: true,
  },
  {
    id: 'starter-4',
    playlistId: 'starter-cyanwave',
    ownerId: 'local-demo',
    isPublicShare: true,
    title: 'Estática en Vinilo',
    artist: 'Dúo Meridiano',
    album: 'Aluminio Negro',
    albumArt: resolveAssetPath(
      'src/assets/images/album_cover_velvet_static_1794857715326.jpg'
    ),
    year: '2026',
    genre: 'Lo-Fi Instrumental',
    codec: 'WAV · 22.1 kHz',
    sourceType: 'demo',
    sourceUrl: '/api/demo-track/velvet-static',
    mimeType: 'audio/wav',
    duration: 34,
    order: 3,
    hasId3: true,
  },
];

export function getPublicShareBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const url = new URL(window.location.href);
    if (url.hostname.startsWith('ais-dev-')) {
      url.hostname = url.hostname.replace(/^ais-dev-/, 'ais-pre-');
    }
    return `${url.origin}${url.pathname}`;
  } catch {
    return window.location.origin;
  }
}

export function buildPublicShareUrl(
  playlistId: string,
  staticShare?: { playlist: PlaylistDoc; tracks: TrackItem[] }
): string {
  const baseUrl = getPublicShareBaseUrl();
  const baseWithQuery = `${baseUrl}?share=${encodeURIComponent(playlistId)}`;
  if (staticShare && isStaticRuntimeSync()) {
    const encoded = encodePortableShareHash(
      staticShare.playlist,
      staticShare.tracks
    );
    return `${baseWithQuery}#s=${encoded}`;
  }
  return baseWithQuery;
}

async function parseErrorResponse(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (data && typeof data.error === 'string' && data.error) {
      return data.error;
    }
  } catch {
    // Ignore JSON parse errors
  }
  return fallback;
}

export async function fetchOwnerPlaylists(): Promise<PlaylistDoc[]> {
  if (await isStaticRuntime()) {
    return staticListOwnerPlaylists();
  }
  const res = await fetch('/api/playlists', {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'No se pudieron cargar las playlists.'));
  }
  const data = await res.json();
  return Array.isArray(data.playlists) ? data.playlists : [];
}

export async function fetchOwnerPlaylistTracks(
  playlistId: string
): Promise<TrackItem[]> {
  if (await isStaticRuntime()) {
    return staticListOwnerPlaylistTracks(playlistId);
  }
  const res = await fetch(
    `/api/playlists/${encodeURIComponent(playlistId)}/tracks`,
    {
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'No se pudieron cargar las pistas.'));
  }
  const data = await res.json();
  return Array.isArray(data.tracks) ? data.tracks : [];
}

export async function fetchSharedPlaylist(playlistId: string): Promise<{
  playlist: PlaylistDoc;
  tracks: TrackItem[];
}> {
  if (await isStaticRuntime()) {
    return staticGetSharedPlaylist(playlistId);
  }
  const res = await fetch(`/api/shared/${encodeURIComponent(playlistId)}`);
  if (!res.ok) {
    throw new Error(
      await parseErrorResponse(
        res,
        'Esta playlist no existe o el administrador ha desactivado el enlace compartido.'
      )
    );
  }
  const data = await res.json();
  return {
    playlist: data.playlist as PlaylistDoc,
    tracks: Array.isArray(data.tracks) ? (data.tracks as TrackItem[]) : [],
  };
}

export async function createPlaylist(
  name: string,
  description: string,
  isPublicShare = true,
  seedStarterTracks = false
): Promise<PlaylistDoc> {
  if (await isStaticRuntime()) {
    return staticCreatePlaylist(name, description, isPublicShare, seedStarterTracks);
  }
  const res = await fetch('/api/playlists', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify({
      name,
      description,
      isPublicShare,
      seedStarterTracks,
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'No se pudo crear la playlist.'));
  }
  const data = await res.json();
  return data.playlist as PlaylistDoc;
}

export async function updatePlaylistDetails(
  playlistId: string,
  updates: { name: string; description: string }
): Promise<PlaylistDoc> {
  if (await isStaticRuntime()) {
    return staticUpdatePlaylist(playlistId, updates);
  }
  const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorResponse(res, 'No se pudo actualizar la playlist.')
    );
  }
  const data = await res.json();
  return data.playlist as PlaylistDoc;
}

export async function togglePlaylistShare(
  playlistId: string,
  isPublicShare: boolean
): Promise<PlaylistDoc> {
  if (await isStaticRuntime()) {
    return staticUpdatePlaylist(playlistId, { isPublicShare });
  }
  const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify({ isPublicShare }),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorResponse(res, 'No se pudo cambiar la visibilidad de la playlist.')
    );
  }
  const data = await res.json();
  return data.playlist as PlaylistDoc;
}

export async function deletePlaylistAndTracks(playlistId: string): Promise<void> {
  if (await isStaticRuntime()) {
    return staticDeletePlaylist(playlistId);
  }
  const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'No se pudo eliminar la playlist.'));
  }
}

export interface NewTrackInput {
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  year: string;
  genre: string;
  codec: string;
  sourceType: SourceType;
  sourceUrl: string;
  mimeType: string;
  duration: number;
  hasId3: boolean;
}

export async function addTrackToPlaylist(
  playlistId: string,
  input: NewTrackInput
): Promise<TrackItem> {
  if (await isStaticRuntime()) {
    return staticAddTrackToPlaylist(playlistId, input);
  }
  const res = await fetch(
    `/api/playlists/${encodeURIComponent(playlistId)}/tracks`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(input),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'No se pudo añadir la pista.'));
  }
  const data = await res.json();
  return data.track as TrackItem;
}

export async function syncPlaylistWithTracks(
  playlistId: string,
  incomingTracks: NewTrackInput[],
  syncMeta: {
    syncSourceType: SyncSourceType;
    syncSourceUrl: string;
    mode: 'replace' | 'append';
  }
): Promise<void> {
  if (await isStaticRuntime()) {
    return staticSyncPlaylistTracks(playlistId, incomingTracks, syncMeta);
  }
  const res = await fetch(
    `/api/playlists/${encodeURIComponent(playlistId)}/sync`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        tracks: incomingTracks,
        syncSourceType: syncMeta.syncSourceType,
        syncSourceUrl: syncMeta.syncSourceUrl,
        mode: syncMeta.mode,
      }),
    }
  );
  if (!res.ok) {
    throw new Error(
      await parseErrorResponse(res, 'No se pudo sincronizar la playlist.')
    );
  }
}

export async function updateTrackMetadata(
  playlistId: string,
  trackId: string,
  updates: {
    title: string;
    artist: string;
    album: string;
    year: string;
    genre: string;
  }
): Promise<void> {
  if (await isStaticRuntime()) {
    return staticUpdateTrackMetadata(playlistId, trackId, updates);
  }
  const res = await fetch(
    `/api/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(
      trackId
    )}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(updates),
    }
  );
  if (!res.ok) {
    throw new Error(
      await parseErrorResponse(res, 'No se pudieron actualizar los metadatos.')
    );
  }
}

export async function reorderPlaylistTracks(
  playlistId: string,
  orderedTracks: TrackItem[]
): Promise<void> {
  if (await isStaticRuntime()) {
    return staticReorderTracks(playlistId, orderedTracks);
  }
  const res = await fetch(
    `/api/playlists/${encodeURIComponent(playlistId)}/tracks/reorder`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        trackIds: orderedTracks.map((t) => t.id),
      }),
    }
  );
  if (!res.ok) {
    throw new Error(
      await parseErrorResponse(res, 'No se pudo reordenar la lista de pistas.')
    );
  }
}

export async function deleteTrackFromPlaylist(
  playlistId: string,
  trackId: string
): Promise<void> {
  if (await isStaticRuntime()) {
    return staticDeleteTrack(playlistId, trackId);
  }
  const res = await fetch(
    `/api/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(
      trackId
    )}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'No se pudo eliminar la pista.'));
  }
}
