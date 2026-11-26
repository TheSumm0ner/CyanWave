import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  clampString,
  generateSessionToken,
  hashSessionToken,
  sanitizeAlbumArt,
  sanitizeMediaUrl,
} from './security.ts';

export interface UserRow {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  role: 'admin' | 'user';
  createdAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'user';
}

export interface PlaylistRecord {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  isPublicShare: boolean;
  trackCount: number;
  syncSourceType: 'none' | 'mp3_url' | 'archive_org';
  syncSourceUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface TrackRecord {
  id: string;
  playlistId: string;
  ownerId: string;
  isPublicShare: boolean;
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  year: string;
  genre: string;
  codec: string;
  sourceType: 'url' | 'archive' | 'demo';
  sourceUrl: string;
  mimeType: string;
  duration: number;
  order: number;
  hasId3: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NewTrackPayload {
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  year: string;
  genre: string;
  codec: string;
  sourceType: 'url' | 'archive' | 'demo';
  sourceUrl: string;
  mimeType: string;
  duration: number;
  hasId3: boolean;
}

const STARTER_TRACKS_SEED: NewTrackPayload[] = [
  {
    title: 'Horizonte Pacífico',
    artist: 'Camilo Soler',
    album: 'Nocturnos de Costa',
    albumArt: '/src/assets/images/album_cover_neon_horizon_1794857714447.jpg',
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
    albumArt: '/src/assets/images/album_cover_midnight_fm_1794857715032.jpg',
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
    albumArt: '/src/assets/images/album_cover_solar_echo_1794857715327.jpg',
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
    albumArt: '/src/assets/images/album_cover_velvet_static_1794857715326.jpg',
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

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'cyanwave.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS artworks (
    hash TEXT PRIMARY KEY,
    data_url TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS playlists (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_public_share INTEGER NOT NULL DEFAULT 1 CHECK (is_public_share IN (0, 1)),
    sync_source_type TEXT NOT NULL DEFAULT 'none' CHECK (sync_source_type IN ('none', 'mp3_url', 'archive_org')),
    sync_source_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tracks (
    id TEXT PRIMARY KEY,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    artwork_hash TEXT REFERENCES artworks(hash) ON DELETE SET NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL DEFAULT 'Artista desconocido',
    album TEXT NOT NULL DEFAULT 'Sencillo',
    year TEXT NOT NULL DEFAULT '',
    genre TEXT NOT NULL DEFAULT '',
    codec TEXT NOT NULL DEFAULT '',
    source_type TEXT NOT NULL CHECK (source_type IN ('url', 'archive', 'demo')),
    source_url TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'audio/mpeg',
    duration INTEGER NOT NULL DEFAULT 0 CHECK (duration >= 0 AND duration <= 86400),
    position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    has_id3 INTEGER NOT NULL DEFAULT 0 CHECK (has_id3 IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
  CREATE INDEX IF NOT EXISTS idx_playlists_owner_id ON playlists(owner_id);
  CREATE INDEX IF NOT EXISTS idx_tracks_playlist_pos ON tracks(playlist_id, position);
  CREATE INDEX IF NOT EXISTS idx_tracks_artwork_hash ON tracks(artwork_hash);
`);

function makeSafeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors
    }
    throw err;
  }
}

function upsertArtwork(rawAlbumArt: string): string | null {
  const safeArt = sanitizeAlbumArt(rawAlbumArt);
  if (!safeArt) return null;
  const hash = crypto.createHash('sha256').update(safeArt).digest('hex');
  db.prepare(
    `INSERT OR IGNORE INTO artworks (hash, data_url) VALUES (?, ?)`
  ).run(hash, safeArt);
  return hash;
}

function cleanupOrphanArtworks(): void {
  db.prepare(
    `DELETE FROM artworks
     WHERE hash NOT IN (
       SELECT DISTINCT artwork_hash FROM tracks WHERE artwork_hash IS NOT NULL
     )`
  ).run();
}

export function createUserAccount(
  username: string,
  displayName: string,
  passwordHash: string
): PublicUser {
  return withTransaction(() => {
    const existing = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(username) as { id: string } | undefined;
    if (existing) {
      throw new Error('USERNAME_TAKEN');
    }

    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as {
      cnt: number;
    };
    const role: 'admin' | 'user' = countRow.cnt === 0 ? 'admin' : 'user';
    const id = makeSafeId('usr');

    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, role)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, username, displayName, passwordHash, role);

    return {
      id,
      username,
      displayName,
      role,
    };
  });
}

export function findUserByUsername(username: string): UserRow | null {
  const row = db
    .prepare(
      `SELECT id, username, display_name, password_hash, role, created_at
       FROM users
       WHERE username = ?`
    )
    .get(username) as
    | {
        id: string;
        username: string;
        display_name: string;
        password_hash: string;
        role: 'admin' | 'user';
        created_at: string;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    passwordHash: row.password_hash,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function createUserSession(userId: string): string {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);

  db.prepare(`DELETE FROM sessions WHERE expires_at <= datetime('now')`).run();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES (?, ?, ?)`
  ).run(tokenHash, userId, expiresAt);

  return token;
}

export function getUserBySessionToken(token: string): PublicUser | null {
  if (!token || token.length < 16 || token.length > 256) return null;
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
    )
    .get(tokenHash) as
    | {
        id: string;
        username: string;
        display_name: string;
        role: 'admin' | 'user';
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
  };
}

export function revokeSessionToken(token: string): void {
  if (!token) return;
  const tokenHash = hashSessionToken(token);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

interface RawPlaylistRow {
  id: string;
  name: string;
  description: string;
  owner_id: string;
  owner_name: string;
  is_public_share: number;
  track_count: number;
  sync_source_type: 'none' | 'mp3_url' | 'archive_org';
  sync_source_url: string;
  created_at: string;
  updated_at: string;
}

function mapPlaylistRow(row: RawPlaylistRow): PlaylistRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    isPublicShare: Boolean(row.is_public_share),
    trackCount: Number(row.track_count) || 0,
    syncSourceType: row.sync_source_type,
    syncSourceUrl: row.sync_source_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface RawTrackRow {
  id: string;
  playlist_id: string;
  owner_id: string;
  is_public_share: number;
  title: string;
  artist: string;
  album: string;
  album_art: string | null;
  year: string;
  genre: string;
  codec: string;
  source_type: 'url' | 'archive' | 'demo';
  source_url: string;
  mime_type: string;
  duration: number;
  position: number;
  has_id3: number;
  created_at: string;
  updated_at: string;
}

function mapTrackRow(row: RawTrackRow): TrackRecord {
  return {
    id: row.id,
    playlistId: row.playlist_id,
    ownerId: row.owner_id,
    isPublicShare: Boolean(row.is_public_share),
    title: row.title,
    artist: row.artist,
    album: row.album,
    albumArt: row.album_art || '',
    year: row.year,
    genre: row.genre,
    codec: row.codec,
    sourceType: row.source_type,
    sourceUrl: row.source_url,
    mimeType: row.mime_type,
    duration: Number(row.duration) || 0,
    order: Number(row.position) || 0,
    hasId3: Boolean(row.has_id3),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listOwnerPlaylists(ownerId: string): PlaylistRecord[] {
  const rows = db
    .prepare(
      `SELECT
         p.id,
         p.name,
         p.description,
         p.owner_id,
         u.display_name AS owner_name,
         p.is_public_share,
         COUNT(t.id) AS track_count,
         p.sync_source_type,
         p.sync_source_url,
         p.created_at,
         p.updated_at
       FROM playlists p
       JOIN users u ON u.id = p.owner_id
       LEFT JOIN tracks t ON t.playlist_id = p.id
       WHERE p.owner_id = ?
       GROUP BY p.id
       ORDER BY p.name COLLATE NOCASE ASC, p.created_at ASC`
    )
    .all(ownerId) as unknown as RawPlaylistRow[];

  return rows.map(mapPlaylistRow);
}

export function getOwnerPlaylist(
  playlistId: string,
  ownerId: string
): PlaylistRecord | null {
  const row = db
    .prepare(
      `SELECT
         p.id,
         p.name,
         p.description,
         p.owner_id,
         u.display_name AS owner_name,
         p.is_public_share,
         COUNT(t.id) AS track_count,
         p.sync_source_type,
         p.sync_source_url,
         p.created_at,
         p.updated_at
       FROM playlists p
       JOIN users u ON u.id = p.owner_id
       LEFT JOIN tracks t ON t.playlist_id = p.id
       WHERE p.id = ? AND p.owner_id = ?
       GROUP BY p.id`
    )
    .get(playlistId, ownerId) as RawPlaylistRow | undefined;

  return row ? mapPlaylistRow(row) : null;
}

export function createPlaylist(
  ownerId: string,
  name: string,
  description: string,
  isPublicShare: boolean,
  seedStarterTracks: boolean
): PlaylistRecord {
  const playlistId = makeSafeId('pl');
  const safeName = clampString(name, 120) || 'Nueva Playlist';
  const safeDesc = clampString(description, 400);

  withTransaction(() => {
    db.prepare(
      `INSERT INTO playlists (id, owner_id, name, description, is_public_share)
       VALUES (?, ?, ?, ?, ?)`
    ).run(playlistId, ownerId, safeName, safeDesc, isPublicShare ? 1 : 0);

    if (seedStarterTracks) {
      const insertTrack = db.prepare(
        `INSERT INTO tracks (
           id, playlist_id, artwork_hash, title, artist, album, year, genre,
           codec, source_type, source_url, mime_type, duration, position, has_id3
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      STARTER_TRACKS_SEED.forEach((t, idx) => {
        const artHash = upsertArtwork(t.albumArt);
        insertTrack.run(
          makeSafeId('tr'),
          playlistId,
          artHash,
          t.title,
          t.artist,
          t.album,
          t.year,
          t.genre,
          t.codec,
          t.sourceType,
          t.sourceUrl,
          t.mimeType,
          t.duration,
          idx,
          t.hasId3 ? 1 : 0
        );
      });
    }
  });

  const created = getOwnerPlaylist(playlistId, ownerId);
  if (!created) {
    throw new Error('No se pudo crear la playlist.');
  }
  return created;
}

export function updatePlaylist(
  playlistId: string,
  ownerId: string,
  updates: {
    name?: string;
    description?: string;
    isPublicShare?: boolean;
  }
): PlaylistRecord | null {
  const current = getOwnerPlaylist(playlistId, ownerId);
  if (!current) return null;

  const nextName =
    updates.name !== undefined
      ? clampString(updates.name, 120) || 'Sin nombre'
      : current.name;
  const nextDesc =
    updates.description !== undefined
      ? clampString(updates.description, 400)
      : current.description;
  const nextPublic =
    updates.isPublicShare !== undefined
      ? updates.isPublicShare
      : current.isPublicShare;

  db.prepare(
    `UPDATE playlists
     SET name = ?, description = ?, is_public_share = ?, updated_at = datetime('now')
     WHERE id = ? AND owner_id = ?`
  ).run(nextName, nextDesc, nextPublic ? 1 : 0, playlistId, ownerId);

  return getOwnerPlaylist(playlistId, ownerId);
}

export function deleteOwnerPlaylist(playlistId: string, ownerId: string): boolean {
  return withTransaction(() => {
    const info = db
      .prepare('DELETE FROM playlists WHERE id = ? AND owner_id = ?')
      .run(playlistId, ownerId);
    if (info.changes > 0) {
      cleanupOrphanArtworks();
      return true;
    }
    return false;
  });
}

export function listOwnerPlaylistTracks(
  playlistId: string,
  ownerId: string
): TrackRecord[] | null {
  const pl = getOwnerPlaylist(playlistId, ownerId);
  if (!pl) return null;

  const rows = db
    .prepare(
      `SELECT
         t.id,
         t.playlist_id,
         p.owner_id,
         p.is_public_share,
         t.title,
         t.artist,
         t.album,
         a.data_url AS album_art,
         t.year,
         t.genre,
         t.codec,
         t.source_type,
         t.source_url,
         t.mime_type,
         t.duration,
         t.position,
         t.has_id3,
         t.created_at,
         t.updated_at
       FROM tracks t
       JOIN playlists p ON p.id = t.playlist_id
       LEFT JOIN artworks a ON a.hash = t.artwork_hash
       WHERE t.playlist_id = ? AND p.owner_id = ?
       ORDER BY t.position ASC, t.created_at ASC`
    )
    .all(playlistId, ownerId) as unknown as RawTrackRow[];

  return rows.map(mapTrackRow);
}

export function getPublicSharedPlaylist(playlistId: string): {
  playlist: PlaylistRecord;
  tracks: TrackRecord[];
} | null {
  const plRow = db
    .prepare(
      `SELECT
         p.id,
         p.name,
         p.description,
         '' AS owner_id,
         u.display_name AS owner_name,
         p.is_public_share,
         COUNT(t.id) AS track_count,
         p.sync_source_type,
         p.sync_source_url,
         p.created_at,
         p.updated_at
       FROM playlists p
       JOIN users u ON u.id = p.owner_id
       LEFT JOIN tracks t ON t.playlist_id = p.id
       WHERE p.id = ? AND p.is_public_share = 1
       GROUP BY p.id`
    )
    .get(playlistId) as RawPlaylistRow | undefined;

  if (!plRow) return null;

  const trackRows = db
    .prepare(
      `SELECT
         t.id,
         t.playlist_id,
         '' AS owner_id,
         p.is_public_share,
         t.title,
         t.artist,
         t.album,
         a.data_url AS album_art,
         t.year,
         t.genre,
         t.codec,
         t.source_type,
         t.source_url,
         t.mime_type,
         t.duration,
         t.position,
         t.has_id3,
         t.created_at,
         t.updated_at
       FROM tracks t
       JOIN playlists p ON p.id = t.playlist_id
       LEFT JOIN artworks a ON a.hash = t.artwork_hash
       WHERE t.playlist_id = ? AND p.is_public_share = 1
       ORDER BY t.position ASC, t.created_at ASC`
    )
    .all(playlistId) as unknown as RawTrackRow[];

  return {
    playlist: mapPlaylistRow(plRow),
    tracks: trackRows.map(mapTrackRow),
  };
}

function normalizeTrackInput(input: NewTrackPayload): NewTrackPayload | null {
  const sourceType: 'url' | 'archive' | 'demo' =
    input.sourceType === 'archive'
      ? 'archive'
      : input.sourceType === 'demo'
      ? 'demo'
      : 'url';
  const safeUrl = sanitizeMediaUrl(input.sourceUrl, sourceType === 'demo');
  if (!safeUrl) return null;

  return {
    title: clampString(input.title, 200) || 'Pista sin título',
    artist: clampString(input.artist, 200) || 'Artista desconocido',
    album: clampString(input.album, 200) || 'Sencillo',
    albumArt: sanitizeAlbumArt(input.albumArt),
    year: clampString(input.year, 32),
    genre: clampString(input.genre, 100),
    codec: clampString(input.codec, 100),
    sourceType,
    sourceUrl: safeUrl,
    mimeType: clampString(input.mimeType, 100) || 'audio/mpeg',
    duration: Math.max(0, Math.min(86400, Math.round(Number(input.duration) || 0))),
    hasId3: Boolean(input.hasId3),
  };
}

export function addTrackToOwnerPlaylist(
  playlistId: string,
  ownerId: string,
  rawInput: NewTrackPayload
): TrackRecord | null {
  const input = normalizeTrackInput(rawInput);
  if (!input) {
    throw new Error('INVALID_TRACK_URL');
  }

  return withTransaction(() => {
    const pl = getOwnerPlaylist(playlistId, ownerId);
    if (!pl) return null;
    if (pl.trackCount >= 500) {
      throw new Error('MAX_TRACKS_REACHED');
    }

    const posRow = db
      .prepare(
        `SELECT COALESCE(MAX(position), -1) AS max_pos
         FROM tracks
         WHERE playlist_id = ?`
      )
      .get(playlistId) as { max_pos: number };
    const nextPos = (posRow?.max_pos ?? -1) + 1;

    const trackId = makeSafeId('tr');
    const artHash = upsertArtwork(input.albumArt);

    db.prepare(
      `INSERT INTO tracks (
         id, playlist_id, artwork_hash, title, artist, album, year, genre,
         codec, source_type, source_url, mime_type, duration, position, has_id3
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      trackId,
      playlistId,
      artHash,
      input.title,
      input.artist,
      input.album,
      input.year,
      input.genre,
      input.codec,
      input.sourceType,
      input.sourceUrl,
      input.mimeType,
      input.duration,
      nextPos,
      input.hasId3 ? 1 : 0
    );

    db.prepare(
      `UPDATE playlists SET updated_at = datetime('now') WHERE id = ?`
    ).run(playlistId);

    const row = db
      .prepare(
        `SELECT
           t.id, t.playlist_id, p.owner_id, p.is_public_share,
           t.title, t.artist, t.album, a.data_url AS album_art,
           t.year, t.genre, t.codec, t.source_type, t.source_url,
           t.mime_type, t.duration, t.position, t.has_id3,
           t.created_at, t.updated_at
         FROM tracks t
         JOIN playlists p ON p.id = t.playlist_id
         LEFT JOIN artworks a ON a.hash = t.artwork_hash
         WHERE t.id = ?`
      )
      .get(trackId) as unknown as RawTrackRow;

    return mapTrackRow(row);
  });
}

export function syncOwnerPlaylistTracks(
  playlistId: string,
  ownerId: string,
  rawTracks: NewTrackPayload[],
  syncMeta: {
    syncSourceType: 'none' | 'mp3_url' | 'archive_org';
    syncSourceUrl: string;
    mode: 'replace' | 'append';
  }
): boolean {
  const normalizedTracks = rawTracks
    .map(normalizeTrackInput)
    .filter((t): t is NewTrackPayload => t !== null);

  return withTransaction(() => {
    const pl = getOwnerPlaylist(playlistId, ownerId);
    if (!pl) return false;

    let startPosition = 0;
    if (syncMeta.mode === 'replace') {
      db.prepare('DELETE FROM tracks WHERE playlist_id = ?').run(playlistId);
      startPosition = 0;
    } else {
      const posRow = db
        .prepare(
          `SELECT COALESCE(MAX(position), -1) AS max_pos
           FROM tracks WHERE playlist_id = ?`
        )
        .get(playlistId) as { max_pos: number };
      startPosition = (posRow?.max_pos ?? -1) + 1;
    }

    const currentCount = syncMeta.mode === 'replace' ? 0 : pl.trackCount;
    const capacity = Math.max(0, 500 - currentCount);
    const toInsert = normalizedTracks.slice(0, capacity);

    const insertTrack = db.prepare(
      `INSERT INTO tracks (
         id, playlist_id, artwork_hash, title, artist, album, year, genre,
         codec, source_type, source_url, mime_type, duration, position, has_id3
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    toInsert.forEach((t, idx) => {
      const artHash = upsertArtwork(t.albumArt);
      insertTrack.run(
        makeSafeId('tr'),
        playlistId,
        artHash,
        t.title,
        t.artist,
        t.album,
        t.year,
        t.genre,
        t.codec,
        t.sourceType,
        t.sourceUrl,
        t.mimeType,
        t.duration,
        startPosition + idx,
        t.hasId3 ? 1 : 0
      );
    });

    const safeSyncUrl =
      syncMeta.syncSourceType === 'none'
        ? ''
        : sanitizeMediaUrl(syncMeta.syncSourceUrl, false) || '';

    db.prepare(
      `UPDATE playlists
       SET sync_source_type = ?, sync_source_url = ?, updated_at = datetime('now')
       WHERE id = ? AND owner_id = ?`
    ).run(syncMeta.syncSourceType, safeSyncUrl, playlistId, ownerId);

    cleanupOrphanArtworks();
    return true;
  });
}

export function updateOwnerTrackMetadata(
  playlistId: string,
  trackId: string,
  ownerId: string,
  updates: {
    title: string;
    artist: string;
    album: string;
    year: string;
    genre: string;
  }
): boolean {
  const pl = getOwnerPlaylist(playlistId, ownerId);
  if (!pl) return false;

  const info = db
    .prepare(
      `UPDATE tracks
       SET title = ?, artist = ?, album = ?, year = ?, genre = ?, updated_at = datetime('now')
       WHERE id = ? AND playlist_id = ?`
    )
    .run(
      clampString(updates.title, 200) || 'Pista sin título',
      clampString(updates.artist, 200) || 'Artista desconocido',
      clampString(updates.album, 200) || 'Sencillo',
      clampString(updates.year, 32),
      clampString(updates.genre, 100),
      trackId,
      playlistId
    );

  if (info.changes > 0) {
    db.prepare(
      `UPDATE playlists SET updated_at = datetime('now') WHERE id = ?`
    ).run(playlistId);
    return true;
  }
  return false;
}

export function reorderOwnerPlaylistTracks(
  playlistId: string,
  ownerId: string,
  orderedTrackIds: string[]
): boolean {
  return withTransaction(() => {
    const pl = getOwnerPlaylist(playlistId, ownerId);
    if (!pl) return false;

    const existingRows = db
      .prepare('SELECT id FROM tracks WHERE playlist_id = ? ORDER BY position ASC')
      .all(playlistId) as Array<{ id: string }>;
    const existingSet = new Set(existingRows.map((r) => r.id));

    if (
      orderedTrackIds.length !== existingRows.length ||
      orderedTrackIds.some((id) => !existingSet.has(id))
    ) {
      throw new Error('INVALID_TRACK_ORDER');
    }

    const updateStmt = db.prepare(
      `UPDATE tracks
       SET position = ?, updated_at = datetime('now')
       WHERE id = ? AND playlist_id = ?`
    );

    orderedTrackIds.forEach((id, idx) => {
      updateStmt.run(idx, id, playlistId);
    });

    db.prepare(
      `UPDATE playlists SET updated_at = datetime('now') WHERE id = ?`
    ).run(playlistId);

    return true;
  });
}

export function deleteOwnerTrack(
  playlistId: string,
  trackId: string,
  ownerId: string
): boolean {
  return withTransaction(() => {
    const pl = getOwnerPlaylist(playlistId, ownerId);
    if (!pl) return false;

    const info = db
      .prepare('DELETE FROM tracks WHERE id = ? AND playlist_id = ?')
      .run(trackId, playlistId);

    if (info.changes === 0) return false;

    const remaining = db
      .prepare('SELECT id FROM tracks WHERE playlist_id = ? ORDER BY position ASC')
      .all(playlistId) as Array<{ id: string }>;

    const updatePos = db.prepare(
      'UPDATE tracks SET position = ? WHERE id = ? AND playlist_id = ?'
    );
    remaining.forEach((row, idx) => {
      updatePos.run(idx, row.id, playlistId);
    });

    db.prepare(
      `UPDATE playlists SET updated_at = datetime('now') WHERE id = ?`
    ).run(playlistId);

    cleanupOrphanArtworks();
    return true;
  });
}
