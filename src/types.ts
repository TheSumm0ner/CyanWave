export type SourceType = 'url' | 'archive' | 'demo';

export type SyncSourceType = 'none' | 'mp3_url' | 'archive_org';

export type RepeatMode = 'off' | 'all' | 'one';

export type LibraryViewTab = 'queue' | 'albums' | 'artists';

export type AppSection = 'player' | 'dashboard';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'user';
}

export interface TrackItem {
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
  sourceType: SourceType;
  sourceUrl: string;
  mimeType: string;
  duration: number;
  order: number;
  hasId3: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlaylistDoc {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  isPublicShare: boolean;
  trackCount: number;
  syncSourceType: SyncSourceType;
  syncSourceUrl: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Id3InspectResult {
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  codec: string;
  duration: number;
  mimeType: string;
  pictureDataUrl: string;
  hasId3: boolean;
}

export interface ArchiveExtractedTrack {
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  year: string;
  genre: string;
  codec: string;
  sourceType: 'archive';
  sourceUrl: string;
  mimeType: string;
  duration: number;
  hasId3: boolean;
}

export interface ArchiveInspectResponse {
  identifier: string;
  isCollection: boolean;
  libraryTitle: string;
  libraryDescription: string;
  creator: string;
  coverUrl: string;
  tracks: ArchiveExtractedTrack[];
}

export interface ArchiveSearchItem {
  identifier: string;
  title: string;
  creator: string;
  year: string;
  coverUrl: string;
  detailsUrl: string;
}
