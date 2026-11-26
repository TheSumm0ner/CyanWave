import type {
  AuthUser,
  PlaylistDoc,
  SourceType,
  SyncSourceType,
  TrackItem,
} from '../types';
import { resolveAssetPath } from './runtimeMode';

const DB_NAME = 'cyanwave_gh_pages_v1';
const DB_VERSION = 1;
const PBKDF2_ITERATIONS = 120000;

interface StoredUser {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  role: 'admin' | 'user';
  createdAt: string;
}

interface StoredPlaylist {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  isPublicShare: boolean;
  syncSourceType: SyncSourceType;
  syncSourceUrl: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredTrack {
  id: string;
  playlistId: string;
  artworkHash: string | null;
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  codec: string;
  sourceType: SourceType;
  sourceUrl: string;
  mimeType: string;
  duration: number;
  order: number;
  hasId3: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoredArtwork {
  hash: string;
  dataUrl: string;
}

export interface StaticTrackInput {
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

// Active session held strictly in memory (never in localStorage/sessionStorage).
let memoryUser: AuthUser | null = null;
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('users')) {
        const users = db.createObjectStore('users', { keyPath: 'id' });
        users.createIndex('by_username', 'username', { unique: true });
      }
      if (!db.objectStoreNames.contains('playlists')) {
        const playlists = db.createObjectStore('playlists', { keyPath: 'id' });
        playlists.createIndex('by_owner', 'ownerId', { unique: false });
      }
      if (!db.objectStoreNames.contains('tracks')) {
        const tracks = db.createObjectStore('tracks', { keyPath: 'id' });
        tracks.createIndex('by_playlist', 'playlistId', { unique: false });
      }
      if (!db.objectStoreNames.contains('artworks')) {
        db.createObjectStore('artworks', { keyPath: 'hash' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('No se pudo abrir IndexedDB.'));
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error en IndexedDB.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Transacción fallida.'));
    tx.onabort = () => reject(tx.error || new Error('Transacción cancelada.'));
  });
}

function makeId(prefix: string): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function hashPasswordWebCrypto(password: string): Promise<string> {
  if (!crypto?.subtle) {
    throw new Error('Se requiere HTTPS o localhost para cifrar contraseñas.');
  }
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`;
}

async function verifyPasswordWebCrypto(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (!crypto?.subtle) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 50000) return false;
  const salt = fromBase64(parts[2]);
  const expected = fromBase64(parts[3]);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    expected.length * 8
  );
  const actual = new Uint8Array(bits);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual[i] ^ expected[i];
  }
  return diff === 0;
}

async function sha256Hex(text: string): Promise<string> {
  if (crypto?.subtle) {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(text)
    );
    return Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, '0')
    ).join('');
  }
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) - h + text.charCodeAt(i)) | 0;
  }
  return `f_${Math.abs(h).toString(16)}_${text.length}`;
}

function clampString(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

export function sanitizeStaticMediaUrl(
  raw: unknown,
  allowRelativeDemo = false
): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (allowRelativeDemo && /^\/api\/demo-track\/[a-z0-9-]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeStaticAlbumArt(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(?:\.?\/)?src\/assets\/images\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(trimmed)) {
    const rel = trimmed.replace(/^\.?\//, '');
    return resolveAssetPath(rel);
  }
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed
    ) &&
    trimmed.length <= 200000
  ) {
    return trimmed;
  }
  return sanitizeStaticMediaUrl(trimmed, false) || '';
}

function getStarterSeeds(): StaticTrackInput[] {
  return [
    {
      title: 'Horizonte Pacífico',
      artist: 'Camilo Soler',
      album: 'Nocturnos de Costa',
      albumArt: resolveAssetPath('src/assets/images/album_cover_neon_horizon_1794857714447.jpg'),
      year: '2026',
      genre: 'Ambient Synth',
      codec: 'WAV · 22.1 kHz',
      sourceType: 'demo',
      sourceUrl: '/api/demo-track/neon-horizon',
      mimeType: 'audio/wav',
      duration: 32,
      hasId3: true,
    },
    {
      title: 'Cinta de Medianoche',
      artist: 'Estación Nocturna',
      album: 'Frecuencia 92 FM',
      albumArt: resolveAssetPath('src/assets/images/album_cover_midnight_fm_1794857715032.jpg'),
      year: '2026',
      genre: 'Downtempo',
      codec: 'WAV · 22.1 kHz',
      sourceType: 'demo',
      sourceUrl: '/api/demo-track/midnight-fm',
      mimeType: 'audio/wav',
      duration: 36,
      hasId3: true,
    },
    {
      title: 'Eco de Concreto',
      artist: 'Valeria Montes',
      album: 'Geometría Solar',
      albumArt: resolveAssetPath('src/assets/images/album_cover_solar_echo_1794857715327.jpg'),
      year: '2026',
      genre: 'Minimal Electronic',
      codec: 'WAV · 22.1 kHz',
      sourceType: 'demo',
      sourceUrl: '/api/demo-track/solar-echo',
      mimeType: 'audio/wav',
      duration: 30,
      hasId3: true,
    },
    {
      title: 'Estática en Vinilo',
      artist: 'Dúo Meridiano',
      album: 'Aluminio Negro',
      albumArt: resolveAssetPath('src/assets/images/album_cover_velvet_static_1794857715326.jpg'),
      year: '2026',
      genre: 'Lo-Fi Instrumental',
      codec: 'WAV · 22.1 kHz',
      sourceType: 'demo',
      sourceUrl: '/api/demo-track/velvet-static',
      mimeType: 'audio/wav',
      duration: 34,
      hasId3: true,
    },
  ];
}

export async function staticRegisterUser(input: {
  username: string;
  displayName?: string;
  password: string;
}): Promise<AuthUser> {
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    throw new Error(
      'El usuario debe tener entre 3 y 32 caracteres (letras, números, ".", "_" o "-").'
    );
  }
  if (input.password.length < 8 || input.password.length > 128) {
    throw new Error('La contraseña debe tener entre 8 y 128 caracteres.');
  }
  const displayName =
    clampString(input.displayName || username, 80) || username;
  const passwordHash = await hashPasswordWebCrypto(input.password);

  const db = await openDb();
  const tx = db.transaction('users', 'readwrite');
  const store = tx.objectStore('users');
  const existing = await reqToPromise(store.index('by_username').get(username));
  if (existing) {
    throw new Error(
      'Ese nombre de usuario ya está registrado. Elige otro o inicia sesión.'
    );
  }
  const allCount = await reqToPromise(store.count());
  const stored: StoredUser = {
    id: makeId('usr'),
    username,
    displayName,
    passwordHash,
    role: allCount === 0 ? 'admin' : 'user',
    createdAt: new Date().toISOString(),
  };
  await reqToPromise(store.add(stored));
  await txDone(tx);

  const user: AuthUser = {
    id: stored.id,
    username: stored.username,
    displayName: stored.displayName,
    role: stored.role,
  };
  memoryUser = user;
  return user;
}

export async function staticLoginUser(input: {
  username: string;
  password: string;
}): Promise<AuthUser> {
  const username = input.username.trim().toLowerCase();
  if (!username || !input.password) {
    throw new Error('Usuario o contraseña incorrectos.');
  }

  const db = await openDb();
  const tx = db.transaction('users', 'readonly');
  const row = (await reqToPromise(
    tx.objectStore('users').index('by_username').get(username)
  )) as StoredUser | undefined;

  if (!row) {
    throw new Error('Usuario o contraseña incorrectos.');
  }
  const ok = await verifyPasswordWebCrypto(input.password, row.passwordHash);
  if (!ok) {
    throw new Error('Usuario o contraseña incorrectos.');
  }

  const user: AuthUser = {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    role: row.role,
  };
  memoryUser = user;
  return user;
}

export function staticGetCurrentUser(): AuthUser | null {
  return memoryUser;
}

export function staticLogoutUser(): void {
  memoryUser = null;
}

function requireMemoryUser(): AuthUser {
  if (!memoryUser) {
    throw new Error('Sesión requerida. Inicia sesión para continuar.');
  }
  return memoryUser;
}

export async function staticListOwnerPlaylists(): Promise<PlaylistDoc[]> {
  const user = requireMemoryUser();
  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks'], 'readonly');
  const playlists = (await reqToPromise(
    tx.objectStore('playlists').index('by_owner').getAll(user.id)
  )) as StoredPlaylist[];
  const trackIndex = tx.objectStore('tracks').index('by_playlist');

  const docs: PlaylistDoc[] = [];
  for (const pl of playlists) {
    const count = await reqToPromise(trackIndex.count(pl.id));
    docs.push({
      id: pl.id,
      name: pl.name,
      description: pl.description,
      ownerId: pl.ownerId,
      ownerName: user.displayName,
      isPublicShare: pl.isPublicShare,
      trackCount: count,
      syncSourceType: pl.syncSourceType,
      syncSourceUrl: pl.syncSourceUrl,
      createdAt: pl.createdAt,
      updatedAt: pl.updatedAt,
    });
  }
  docs.sort((a, b) => a.name.localeCompare(b.name));
  return docs;
}

export async function staticCreatePlaylist(
  name: string,
  description: string,
  isPublicShare: boolean,
  seedStarterTracks: boolean
): Promise<PlaylistDoc> {
  const user = requireMemoryUser();
  const now = new Date().toISOString();
  const pl: StoredPlaylist = {
    id: makeId('pl'),
    ownerId: user.id,
    name: clampString(name, 120) || 'Nueva Playlist',
    description: clampString(description, 400),
    isPublicShare,
    syncSourceType: 'none',
    syncSourceUrl: '',
    createdAt: now,
    updatedAt: now,
  };

  const seeds = seedStarterTracks ? getStarterSeeds() : [];
  const artPairs: Array<{ hash: string; dataUrl: string }> = [];
  const trackRows: StoredTrack[] = [];

  for (let i = 0; i < seeds.length; i++) {
    const t = seeds[i];
    const safeArt = sanitizeStaticAlbumArt(t.albumArt);
    let artHash: string | null = null;
    if (safeArt) {
      artHash = await sha256Hex(safeArt);
      artPairs.push({ hash: artHash, dataUrl: safeArt });
    }
    trackRows.push({
      id: makeId('tr'),
      playlistId: pl.id,
      artworkHash: artHash,
      title: t.title,
      artist: t.artist,
      album: t.album,
      year: t.year,
      genre: t.genre,
      codec: t.codec,
      sourceType: t.sourceType,
      sourceUrl: t.sourceUrl,
      mimeType: t.mimeType,
      duration: t.duration,
      order: i,
      hasId3: t.hasId3,
      createdAt: now,
      updatedAt: now,
    });
  }

  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks', 'artworks'], 'readwrite');
  await reqToPromise(tx.objectStore('playlists').add(pl));
  const artStore = tx.objectStore('artworks');
  for (const art of artPairs) {
    await reqToPromise(artStore.put(art));
  }
  const trackStore = tx.objectStore('tracks');
  for (const tr of trackRows) {
    await reqToPromise(trackStore.add(tr));
  }
  await txDone(tx);

  return {
    id: pl.id,
    name: pl.name,
    description: pl.description,
    ownerId: pl.ownerId,
    ownerName: user.displayName,
    isPublicShare: pl.isPublicShare,
    trackCount: trackRows.length,
    syncSourceType: pl.syncSourceType,
    syncSourceUrl: pl.syncSourceUrl,
    createdAt: pl.createdAt,
    updatedAt: pl.updatedAt,
  };
}

export async function staticUpdatePlaylist(
  playlistId: string,
  updates: { name?: string; description?: string; isPublicShare?: boolean }
): Promise<PlaylistDoc> {
  const user = requireMemoryUser();
  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks'], 'readwrite');
  const plStore = tx.objectStore('playlists');
  const existing = (await reqToPromise(plStore.get(playlistId))) as
    | StoredPlaylist
    | undefined;
  if (!existing || existing.ownerId !== user.id) {
    throw new Error('Playlist no encontrada.');
  }

  const next: StoredPlaylist = {
    ...existing,
    name:
      updates.name !== undefined
        ? clampString(updates.name, 120) || 'Sin nombre'
        : existing.name,
    description:
      updates.description !== undefined
        ? clampString(updates.description, 400)
        : existing.description,
    isPublicShare:
      updates.isPublicShare !== undefined
        ? updates.isPublicShare
        : existing.isPublicShare,
    updatedAt: new Date().toISOString(),
  };

  await reqToPromise(plStore.put(next));
  const count = await reqToPromise(
    tx.objectStore('tracks').index('by_playlist').count(playlistId)
  );
  await txDone(tx);

  return {
    id: next.id,
    name: next.name,
    description: next.description,
    ownerId: next.ownerId,
    ownerName: user.displayName,
    isPublicShare: next.isPublicShare,
    trackCount: count,
    syncSourceType: next.syncSourceType,
    syncSourceUrl: next.syncSourceUrl,
    createdAt: next.createdAt,
    updatedAt: next.updatedAt,
  };
}

export async function staticDeletePlaylist(playlistId: string): Promise<void> {
  const user = requireMemoryUser();
  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks'], 'readwrite');
  const existing = (await reqToPromise(
    tx.objectStore('playlists').get(playlistId)
  )) as StoredPlaylist | undefined;
  if (!existing || existing.ownerId !== user.id) {
    throw new Error('Playlist no encontrada.');
  }
  const trackStore = tx.objectStore('tracks');
  const rows = (await reqToPromise(
    trackStore.index('by_playlist').getAll(playlistId)
  )) as StoredTrack[];
  for (const r of rows) {
    await reqToPromise(trackStore.delete(r.id));
  }
  await reqToPromise(tx.objectStore('playlists').delete(playlistId));
  await txDone(tx);
}

export async function staticListOwnerPlaylistTracks(
  playlistId: string
): Promise<TrackItem[]> {
  const user = requireMemoryUser();
  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks', 'artworks'], 'readonly');
  const pl = (await reqToPromise(
    tx.objectStore('playlists').get(playlistId)
  )) as StoredPlaylist | undefined;
  if (!pl || pl.ownerId !== user.id) {
    throw new Error('Playlist no encontrada.');
  }

  const rows = (await reqToPromise(
    tx.objectStore('tracks').index('by_playlist').getAll(playlistId)
  )) as StoredTrack[];
  rows.sort((a, b) => a.order - b.order);

  const artStore = tx.objectStore('artworks');
  const artCache = new Map<string, string>();
  const items: TrackItem[] = [];

  for (const r of rows) {
    let albumArt = '';
    if (r.artworkHash) {
      if (artCache.has(r.artworkHash)) {
        albumArt = artCache.get(r.artworkHash) || '';
      } else {
        const art = (await reqToPromise(artStore.get(r.artworkHash))) as
          | StoredArtwork
          | undefined;
        albumArt = art?.dataUrl || '';
        artCache.set(r.artworkHash, albumArt);
      }
    }
    items.push({
      id: r.id,
      playlistId: r.playlistId,
      ownerId: pl.ownerId,
      isPublicShare: pl.isPublicShare,
      title: r.title,
      artist: r.artist,
      album: r.album,
      albumArt,
      year: r.year,
      genre: r.genre,
      codec: r.codec,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      mimeType: r.mimeType,
      duration: r.duration,
      order: r.order,
      hasId3: r.hasId3,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    });
  }

  return items;
}

export async function staticAddTrackToPlaylist(
  playlistId: string,
  raw: StaticTrackInput
): Promise<TrackItem> {
  const user = requireMemoryUser();
  const safeUrl = sanitizeStaticMediaUrl(raw.sourceUrl, raw.sourceType === 'demo');
  if (!safeUrl) {
    throw new Error('URL de pista inválida o no permitida.');
  }
  const safeArt = sanitizeStaticAlbumArt(raw.albumArt);
  const artHash = safeArt ? await sha256Hex(safeArt) : null;

  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks', 'artworks'], 'readwrite');
  const plStore = tx.objectStore('playlists');
  const pl = (await reqToPromise(plStore.get(playlistId))) as
    | StoredPlaylist
    | undefined;
  if (!pl || pl.ownerId !== user.id) {
    throw new Error('Playlist no encontrada.');
  }

  const trackStore = tx.objectStore('tracks');
  const existing = (await reqToPromise(
    trackStore.index('by_playlist').getAll(playlistId)
  )) as StoredTrack[];
  if (existing.length >= 500) {
    throw new Error('La playlist alcanzó el límite de 500 pistas.');
  }
  const maxOrder = existing.reduce((m, t) => Math.max(m, t.order), -1);
  const now = new Date().toISOString();

  const row: StoredTrack = {
    id: makeId('tr'),
    playlistId,
    artworkHash: artHash,
    title: clampString(raw.title, 200) || 'Pista sin título',
    artist: clampString(raw.artist, 200) || 'Artista desconocido',
    album: clampString(raw.album, 200) || 'Sencillo',
    year: clampString(raw.year, 32),
    genre: clampString(raw.genre, 100),
    codec: clampString(raw.codec, 100),
    sourceType: raw.sourceType,
    sourceUrl: safeUrl,
    mimeType: clampString(raw.mimeType, 100) || 'audio/mpeg',
    duration: Math.max(0, Math.min(86400, Math.round(Number(raw.duration) || 0))),
    order: maxOrder + 1,
    hasId3: Boolean(raw.hasId3),
    createdAt: now,
    updatedAt: now,
  };

  if (artHash && safeArt) {
    await reqToPromise(tx.objectStore('artworks').put({ hash: artHash, dataUrl: safeArt }));
  }
  await reqToPromise(trackStore.add(row));
  await reqToPromise(plStore.put({ ...pl, updatedAt: now }));
  await txDone(tx);

  return {
    id: row.id,
    playlistId,
    ownerId: pl.ownerId,
    isPublicShare: pl.isPublicShare,
    title: row.title,
    artist: row.artist,
    album: row.album,
    albumArt: safeArt,
    year: row.year,
    genre: row.genre,
    codec: row.codec,
    sourceType: row.sourceType,
    sourceUrl: row.sourceUrl,
    mimeType: row.mimeType,
    duration: row.duration,
    order: row.order,
    hasId3: row.hasId3,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function staticSyncPlaylistTracks(
  playlistId: string,
  incoming: StaticTrackInput[],
  syncMeta: {
    syncSourceType: SyncSourceType;
    syncSourceUrl: string;
    mode: 'replace' | 'append';
  }
): Promise<void> {
  const user = requireMemoryUser();

  const prepared: Array<{ row: Omit<StoredTrack, 'id' | 'order'>; artUrl: string }> = [];
  const now = new Date().toISOString();

  for (const raw of incoming) {
    const safeUrl = sanitizeStaticMediaUrl(raw.sourceUrl, raw.sourceType === 'demo');
    if (!safeUrl) continue;
    const safeArt = sanitizeStaticAlbumArt(raw.albumArt);
    const artHash = safeArt ? await sha256Hex(safeArt) : null;
    prepared.push({
      artUrl: safeArt,
      row: {
        playlistId,
        artworkHash: artHash,
        title: clampString(raw.title, 200) || 'Pista sin título',
        artist: clampString(raw.artist, 200) || 'Artista desconocido',
        album: clampString(raw.album, 200) || 'Archivo',
        year: clampString(raw.year, 32),
        genre: clampString(raw.genre, 100),
        codec: clampString(raw.codec, 100),
        sourceType: raw.sourceType,
        sourceUrl: safeUrl,
        mimeType: clampString(raw.mimeType, 100) || 'audio/mpeg',
        duration: Math.max(0, Math.min(86400, Math.round(Number(raw.duration) || 0))),
        hasId3: Boolean(raw.hasId3),
        createdAt: now,
        updatedAt: now,
      },
    });
  }

  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks', 'artworks'], 'readwrite');
  const plStore = tx.objectStore('playlists');
  const pl = (await reqToPromise(plStore.get(playlistId))) as
    | StoredPlaylist
    | undefined;
  if (!pl || pl.ownerId !== user.id) {
    throw new Error('Playlist no encontrada.');
  }

  const trackStore = tx.objectStore('tracks');
  const existing = (await reqToPromise(
    trackStore.index('by_playlist').getAll(playlistId)
  )) as StoredTrack[];

  let startOrder = 0;
  let existingCount = 0;
  if (syncMeta.mode === 'replace') {
    for (const old of existing) {
      await reqToPromise(trackStore.delete(old.id));
    }
  } else {
    existingCount = existing.length;
    startOrder = existing.reduce((m, t) => Math.max(m, t.order), -1) + 1;
  }

  const capacity = Math.max(0, 500 - existingCount);
  const toInsert = prepared.slice(0, capacity);
  const artStore = tx.objectStore('artworks');
  const savedArts = new Set<string>();

  for (let i = 0; i < toInsert.length; i++) {
    const item = toInsert[i];
    if (item.row.artworkHash && item.artUrl && !savedArts.has(item.row.artworkHash)) {
      await reqToPromise(
        artStore.put({ hash: item.row.artworkHash, dataUrl: item.artUrl })
      );
      savedArts.add(item.row.artworkHash);
    }
    await reqToPromise(
      trackStore.add({
        ...item.row,
        id: makeId('tr'),
        order: startOrder + i,
      })
    );
  }

  const safeSyncUrl =
    syncMeta.syncSourceType === 'none'
      ? ''
      : sanitizeStaticMediaUrl(syncMeta.syncSourceUrl, false) || '';

  await reqToPromise(
    plStore.put({
      ...pl,
      syncSourceType: syncMeta.syncSourceType,
      syncSourceUrl: safeSyncUrl,
      updatedAt: now,
    })
  );
  await txDone(tx);
}

export async function staticUpdateTrackMetadata(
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
  const user = requireMemoryUser();
  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks'], 'readwrite');
  const pl = (await reqToPromise(
    tx.objectStore('playlists').get(playlistId)
  )) as StoredPlaylist | undefined;
  if (!pl || pl.ownerId !== user.id) {
    throw new Error('Playlist no encontrada.');
  }
  const trackStore = tx.objectStore('tracks');
  const existing = (await reqToPromise(trackStore.get(trackId))) as
    | StoredTrack
    | undefined;
  if (!existing || existing.playlistId !== playlistId) {
    throw new Error('Pista no encontrada.');
  }

  await reqToPromise(
    trackStore.put({
      ...existing,
      title: clampString(updates.title, 200) || 'Pista sin título',
      artist: clampString(updates.artist, 200) || 'Artista desconocido',
      album: clampString(updates.album, 200) || 'Sencillo',
      year: clampString(updates.year, 32),
      genre: clampString(updates.genre, 100),
      updatedAt: new Date().toISOString(),
    })
  );
  await txDone(tx);
}

export async function staticReorderTracks(
  playlistId: string,
  orderedTracks: TrackItem[]
): Promise<void> {
  const user = requireMemoryUser();
  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks'], 'readwrite');
  const pl = (await reqToPromise(
    tx.objectStore('playlists').get(playlistId)
  )) as StoredPlaylist | undefined;
  if (!pl || pl.ownerId !== user.id) {
    throw new Error('Playlist no encontrada.');
  }
  const trackStore = tx.objectStore('tracks');
  const existing = (await reqToPromise(
    trackStore.index('by_playlist').getAll(playlistId)
  )) as StoredTrack[];
  const byId = new Map(existing.map((r) => [r.id, r]));

  for (let i = 0; i < orderedTracks.length; i++) {
    const row = byId.get(orderedTracks[i].id);
    if (row && row.order !== i) {
      await reqToPromise(
        trackStore.put({ ...row, order: i, updatedAt: new Date().toISOString() })
      );
    }
  }
  await txDone(tx);
}

export async function staticDeleteTrack(
  playlistId: string,
  trackId: string
): Promise<void> {
  const user = requireMemoryUser();
  const db = await openDb();
  const tx = db.transaction(['playlists', 'tracks'], 'readwrite');
  const pl = (await reqToPromise(
    tx.objectStore('playlists').get(playlistId)
  )) as StoredPlaylist | undefined;
  if (!pl || pl.ownerId !== user.id) {
    throw new Error('Playlist no encontrada.');
  }
  const trackStore = tx.objectStore('tracks');
  await reqToPromise(trackStore.delete(trackId));
  const remaining = (await reqToPromise(
    trackStore.index('by_playlist').getAll(playlistId)
  )) as StoredTrack[];
  remaining.sort((a, b) => a.order - b.order);
  for (let i = 0; i < remaining.length; i++) {
    if (remaining[i].order !== i) {
      await reqToPromise(trackStore.put({ ...remaining[i], order: i }));
    }
  }
  await txDone(tx);
}

interface PortableSharePayload {
  v: 1;
  id: string;
  name: string;
  description: string;
  ownerName: string;
  tracks: Array<{
    t: string; // title
    a: string; // artist
    b: string; // album
    y: string; // year
    g: string; // genre
    c: string; // codec
    st: SourceType;
    u: string; // sourceUrl
    m: string; // mimeType
    d: number; // duration
    h: boolean; // hasId3
    img?: string; // http/asset cover only (omit large base64)
  }>;
}

function encodeBase64UrlUtf8(jsonStr: string): string {
  const bytes = new TextEncoder().encode(jsonStr);
  return toBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decodeBase64UrlUtf8(encoded: string): string {
  const padLen = (4 - (encoded.length % 4)) % 4;
  const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  const bytes = fromBase64(b64);
  return new TextDecoder().decode(bytes);
}

export function encodePortableShareHash(
  playlist: PlaylistDoc,
  tracks: TrackItem[]
): string {
  const payload: PortableSharePayload = {
    v: 1,
    id: playlist.id,
    name: playlist.name,
    description: playlist.description,
    ownerName: playlist.ownerName,
    tracks: tracks.slice(0, 60).map((t) => ({
      t: t.title,
      a: t.artist,
      b: t.album,
      y: t.year,
      g: t.genre,
      c: t.codec,
      st: t.sourceType,
      u: t.sourceUrl,
      m: t.mimeType,
      d: t.duration,
      h: t.hasId3,
      img:
        t.albumArt && !t.albumArt.startsWith('data:')
          ? t.albumArt
          : undefined,
    })),
  };
  return encodeBase64UrlUtf8(JSON.stringify(payload));
}

function decodePortableShareHash(hashStr: string): {
  playlist: PlaylistDoc;
  tracks: TrackItem[];
} | null {
  try {
    const clean = hashStr.replace(/^#/, '');
    const params = new URLSearchParams(clean);
    const raw = params.get('s');
    if (!raw || raw.length > 65536) return null;
    const parsed = JSON.parse(decodeBase64UrlUtf8(raw)) as PortableSharePayload;
    if (!parsed || parsed.v !== 1 || !parsed.id || !Array.isArray(parsed.tracks)) {
      return null;
    }

    const tracks: TrackItem[] = [];
    parsed.tracks.forEach((item, idx) => {
      const safeUrl = sanitizeStaticMediaUrl(item.u, item.st === 'demo');
      if (!safeUrl) return;
      tracks.push({
        id: `sh_${idx}`,
        playlistId: String(parsed.id),
        ownerId: '',
        isPublicShare: true,
        title: clampString(item.t, 200) || 'Pista',
        artist: clampString(item.a, 200) || 'Artista desconocido',
        album: clampString(item.b, 200) || 'Álbum',
        albumArt: sanitizeStaticAlbumArt(item.img || ''),
        year: clampString(item.y, 32),
        genre: clampString(item.g, 100),
        codec: clampString(item.c, 100),
        sourceType: item.st === 'archive' || item.st === 'demo' ? item.st : 'url',
        sourceUrl: safeUrl,
        mimeType: clampString(item.m, 100) || 'audio/mpeg',
        duration: Math.max(0, Math.min(86400, Number(item.d) || 0)),
        order: idx,
        hasId3: Boolean(item.h),
      });
    });

    const playlist: PlaylistDoc = {
      id: clampString(parsed.id, 128),
      name: clampString(parsed.name, 120) || 'Playlist compartida',
      description: clampString(parsed.description, 400),
      ownerId: '',
      ownerName: clampString(parsed.ownerName, 80) || 'CyanWave',
      isPublicShare: true,
      trackCount: tracks.length,
      syncSourceType: 'none',
      syncSourceUrl: '',
    };

    return { playlist, tracks };
  } catch {
    return null;
  }
}

export async function staticGetSharedPlaylist(playlistId: string): Promise<{
  playlist: PlaylistDoc;
  tracks: TrackItem[];
}> {
  if (typeof window !== 'undefined' && window.location.hash) {
    const fromHash = decodePortableShareHash(window.location.hash);
    if (fromHash && (!playlistId || fromHash.playlist.id === playlistId)) {
      return fromHash;
    }
  }

  const db = await openDb();
  const tx = db.transaction(['playlists', 'users', 'tracks', 'artworks'], 'readonly');
  const pl = (await reqToPromise(
    tx.objectStore('playlists').get(playlistId)
  )) as StoredPlaylist | undefined;

  if (!pl || !pl.isPublicShare) {
    throw new Error(
      'Esta playlist no existe en este navegador o el enlace compartido fue desactivado.'
    );
  }

  const owner = (await reqToPromise(
    tx.objectStore('users').get(pl.ownerId)
  )) as StoredUser | undefined;
  const rows = (await reqToPromise(
    tx.objectStore('tracks').index('by_playlist').getAll(playlistId)
  )) as StoredTrack[];
  rows.sort((a, b) => a.order - b.order);

  const artStore = tx.objectStore('artworks');
  const tracks: TrackItem[] = [];
  for (const r of rows) {
    let albumArt = '';
    if (r.artworkHash) {
      const art = (await reqToPromise(artStore.get(r.artworkHash))) as
        | StoredArtwork
        | undefined;
      albumArt = art?.dataUrl || '';
    }
    tracks.push({
      id: r.id,
      playlistId: r.playlistId,
      ownerId: '',
      isPublicShare: true,
      title: r.title,
      artist: r.artist,
      album: r.album,
      albumArt,
      year: r.year,
      genre: r.genre,
      codec: r.codec,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      mimeType: r.mimeType,
      duration: r.duration,
      order: r.order,
      hasId3: r.hasId3,
    });
  }

  return {
    playlist: {
      id: pl.id,
      name: pl.name,
      description: pl.description,
      ownerId: '',
      ownerName: owner?.displayName || 'CyanWave',
      isPublicShare: true,
      trackCount: tracks.length,
      syncSourceType: pl.syncSourceType,
      syncSourceUrl: pl.syncSourceUrl,
    },
    tracks,
  };
}
