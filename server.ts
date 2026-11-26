import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseBuffer } from 'music-metadata';
import dotenv from 'dotenv';
import {
  addTrackToOwnerPlaylist,
  createPlaylist,
  createUserAccount,
  createUserSession,
  deleteOwnerPlaylist,
  deleteOwnerTrack,
  findUserByUsername,
  getPublicSharedPlaylist,
  getUserBySessionToken,
  listOwnerPlaylists,
  listOwnerPlaylistTracks,
  reorderOwnerPlaylistTracks,
  revokeSessionToken,
  syncOwnerPlaylistTracks,
  updateOwnerTrackMetadata,
  updatePlaylist,
  type NewTrackPayload,
  type PublicUser,
} from './server/db.ts';
import {
  assertSafePublicUrl,
  createRateLimiter,
  dummyVerifyPassword,
  hashPassword,
  normalizeUsername,
  safeFetchWithRedirects,
  sanitizeLuceneTerm,
  validateDisplayName,
  validatePassword,
  validateSafeId,
  verifyPassword,
} from './server/security.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
  authToken?: string;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([A-Za-z0-9_-]{16,256})$/);
  return match ? match[1] : null;
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sesión requerida. Inicia sesión para continuar.' });
    return;
  }
  const user = getUserBySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Tu sesión expiró o no es válida.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

interface DemoPreset {
  slug: string;
  bpm: number;
  notes: number[];
  bass: number[];
  durationSec: number;
}

const DEMO_PRESETS: Record<string, DemoPreset> = {
  'neon-horizon': {
    slug: 'neon-horizon',
    bpm: 108,
    notes: [261.63, 329.63, 392.0, 493.88, 440.0, 392.0, 329.63, 293.66],
    bass: [130.81, 130.81, 110.0, 110.0, 87.31, 87.31, 98.0, 98.0],
    durationSec: 32,
  },
  'midnight-fm': {
    slug: 'midnight-fm',
    bpm: 92,
    notes: [220.0, 261.63, 329.63, 392.0, 349.23, 329.63, 293.66, 261.63],
    bass: [110.0, 110.0, 87.31, 87.31, 98.0, 98.0, 82.41, 82.41],
    durationSec: 36,
  },
  'solar-echo': {
    slug: 'solar-echo',
    bpm: 116,
    notes: [293.66, 369.99, 440.0, 554.37, 493.88, 440.0, 369.99, 329.63],
    bass: [146.83, 146.83, 123.47, 123.47, 98.0, 98.0, 110.0, 110.0],
    durationSec: 30,
  },
  'velvet-static': {
    slug: 'velvet-static',
    bpm: 98,
    notes: [196.0, 246.94, 293.66, 369.99, 329.63, 293.66, 246.94, 220.0],
    bass: [98.0, 98.0, 82.41, 82.41, 65.41, 65.41, 73.42, 73.42],
    durationSec: 34,
  },
};

const wavCache = new Map<string, Buffer>();

function synthesizeDemoWav(preset: DemoPreset): Buffer {
  const cached = wavCache.get(preset.slug);
  if (cached) return cached;

  const sampleRate = 22050;
  const numChannels = 2;
  const bitsPerSample = 16;
  const totalSamples = Math.floor(sampleRate * preset.durationSec);
  const dataSize = totalSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  const stepSec = 60 / preset.bpm / 2;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const stepIndex = Math.floor(t / stepSec);
    const stepTime = t - stepIndex * stepSec;
    const env = Math.exp(-stepTime * 4.5) * Math.min(1, stepTime / 0.015);

    const leadFreq = preset.notes[stepIndex % preset.notes.length];
    const chordThird = leadFreq * 1.25;
    const bassFreq = preset.bass[Math.floor(stepIndex / 2) % preset.bass.length];

    const lead =
      Math.sin(2 * Math.PI * leadFreq * t) * 0.24 +
      Math.sin(2 * Math.PI * leadFreq * 2 * t) * 0.07 * Math.exp(-stepTime * 8);
    const pad = Math.sin(2 * Math.PI * chordThird * t) * 0.11;
    const sub =
      Math.sin(2 * Math.PI * bassFreq * t) *
      0.28 *
      Math.exp(-(t % (stepSec * 2)) * 2.2);

    const beatTime = t % (stepSec * 2);
    const kick =
      beatTime < 0.09
        ? Math.sin(2 * Math.PI * (110 - beatTime * 750) * beatTime) *
          Math.exp(-beatTime * 32) *
          0.22
        : 0;

    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, (preset.durationSec - t) / 1.5);
    const masterEnv = fadeIn * fadeOut;

    const stereoPan = Math.sin(t * 0.6) * 0.12;
    const leftVal = (lead * (1 - stereoPan) * env + pad * 0.8 + sub + kick) * masterEnv;
    const rightVal = (lead * (1 + stereoPan) * env + pad * 1.1 + sub + kick) * masterEnv;

    const lSample = Math.max(-1, Math.min(1, leftVal)) * 32767;
    const rSample = Math.max(-1, Math.min(1, rightVal)) * 32767;

    const offset = 44 + i * 4;
    buffer.writeInt16LE(Math.round(lSample), offset);
    buffer.writeInt16LE(Math.round(rSample), offset + 2);
  }

  wavCache.set(preset.slug, buffer);
  return buffer;
}

// SSRF checks are handled by assertSafePublicUrl & safeFetchWithRedirects from ./server/security.ts

function cleanFileNameToTitle(name: string): string {
  return decodeURIComponent(name)
    .replace(/\.[a-zA-Z0-9]{2,5}$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function parseArchiveIdentifier(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z0-9._-]+$/.test(trimmed) && !trimmed.includes('http')) {
    return trimmed;
  }

  try {
    const u = new URL(trimmed);
    if (!u.hostname.toLowerCase().includes('archive.org')) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && ['details', 'metadata', 'download', 'stream'].includes(parts[0])) {
      return decodeURIComponent(parts[1]);
    }
    if (parts.length === 1 && parts[0]) {
      return decodeURIComponent(parts[0]);
    }
  } catch {
    return null;
  }
  return null;
}

function parseDurationString(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (typeof val !== 'string') return 0;
  const trimmed = val.trim();
  if (!trimmed) return 0;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Math.round(parseFloat(trimmed));
  }
  const colonParts = trimmed.split(':').map((p) => Number(p));
  if (colonParts.every((n) => Number.isFinite(n))) {
    if (colonParts.length === 2) return Math.round(colonParts[0] * 60 + colonParts[1]);
    if (colonParts.length === 3) {
      return Math.round(colonParts[0] * 3600 + colonParts[1] * 60 + colonParts[2]);
    }
  }
  return 0;
}

function normalizeMetadataString(val: unknown): string {
  if (Array.isArray(val)) {
    return val.map((v) => String(v || '').trim()).filter(Boolean).join(', ');
  }
  return typeof val === 'string' ? val.trim() : val ? String(val).trim() : '';
}

function parseTotalSizeFromContentRange(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const match = headerVal.match(/\/(\d+)$/);
  if (match) {
    const total = parseInt(match[1], 10);
    return Number.isFinite(total) ? total : undefined;
  }
  return undefined;
}

const MAX_ARCHIVE_TRACKS = 500;

const ID3V1_GENRES = [
  'Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop',
  'Jazz', 'Metal', 'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock',
  'Techno', 'Industrial', 'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack',
  'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk', 'Fusion', 'Trance',
  'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise',
  'AlternRock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative', 'Instrumental Pop',
  'Instrumental Rock', 'Ethnic', 'Gothic', 'Darkwave', 'Techno-Industrial', 'Electronic',
  'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta',
  'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret',
  'New Wave', 'Psychadelic', 'Rave', 'Showtunes', 'Trailer', 'Lo-Fi', 'Tribal',
  'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock',
  'Folk', 'Folk-Rock', 'National Folk', 'Swing', 'Fast Fusion', 'Bebop', 'Latin',
  'Revival', 'Celtic', 'Bluegrass', 'Avantgarde', 'Gothic Rock', 'Progressive Rock',
  'Psychedelic Rock', 'Symphonic Rock', 'Slow Rock', 'Big Band', 'Chorus', 'Easy Listening',
  'Acoustic', 'Humour', 'Speech', 'Chanson', 'Opera', 'Chamber Music', 'Sonata',
  'Symphony', 'Booty Bass', 'Primus', 'Porn Groove', 'Satire', 'Slow Jam', 'Club',
  'Tango', 'Samba', 'Folklore', 'Ballad', 'Power Ballad', 'Rhythmic Soul', 'Freestyle',
  'Duet', 'Punk Rock', 'Drum Solo', 'A capella', 'Euro-House', 'Dance Hall', 'Goa',
  'Drum & Bass', 'Club-House', 'Hardcore', 'Terror', 'Indie', 'BritPop', 'Negerpunk',
  'Polsk Punk', 'Beat', 'Christian Gangsta Rap', 'Heavy Metal', 'Black Metal',
  'Crossover', 'Contemporary Christian', 'Christian Rock', 'Merengue', 'Salsa',
  'Thrash Metal', 'Anime', 'JPop', 'Synthpop', 'Abstract', 'Art Rock', 'Baroque',
  'Bhangra', 'Big Beat', 'Breakbeat', 'Chillout', 'Downtempo', 'Dub', 'EBM', 'Eclectic',
  'Electro', 'Electroclash', 'Emo', 'Experimental', 'Garage', 'Global', 'IDM',
  'Illbient', 'Industro-Goth', 'Jam Band', 'Krautrock', 'Leftfield', 'Lounge',
  'Math Rock', 'New Romantic', 'Nu-Breakz', 'Post-Punk', 'Post-Rock', 'Psytrance',
  'Shoegaze', 'Space Rock', 'Trop Rock', 'World Music', 'Neoclassical', 'Audiobook',
  'Audio Theatre', 'Neue Deutsche Welle', 'Podcast', 'Indie-Rock', 'G-Funk', 'Dubstep',
  'Garage Rock', 'Psybient',
];

function decodeId3v1Text(slice: Buffer): string {
  const nullIdx = slice.indexOf(0x00);
  const clean = nullIdx >= 0 ? slice.subarray(0, nullIdx) : slice;
  if (clean.length === 0) return '';
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(clean);
    return utf8.replace(/\0/g, '').trim();
  } catch {
    return clean.toString('latin1').replace(/\0/g, '').trim();
  }
}

interface ParsedId3v1 {
  found: boolean;
  version: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  trackNumber?: number;
}

function parseId3v1Tail(tail: Buffer): ParsedId3v1 {
  const empty: ParsedId3v1 = {
    found: false,
    version: '',
    title: '',
    artist: '',
    album: '',
    year: '',
    genre: '',
  };
  if (tail.length < 128) return empty;

  const tagStart = tail.length - 128;
  if (
    tail[tagStart] !== 0x54 || // 'T'
    tail[tagStart + 1] !== 0x41 || // 'A'
    tail[tagStart + 2] !== 0x47 // 'G'
  ) {
    return empty;
  }

  let title = decodeId3v1Text(tail.subarray(tagStart + 3, tagStart + 33));
  let artist = decodeId3v1Text(tail.subarray(tagStart + 33, tagStart + 63));
  let album = decodeId3v1Text(tail.subarray(tagStart + 63, tagStart + 93));
  const yearRaw = decodeId3v1Text(tail.subarray(tagStart + 93, tagStart + 97));
  const year = /^\d{4}$/.test(yearRaw) ? yearRaw : '';
  const isV11 = tail[tagStart + 125] === 0 && tail[tagStart + 126] !== 0;
  const trackNumber = isV11 ? tail[tagStart + 126] : undefined;
  const genreByte = tail[tagStart + 127];
  let genre = genreByte < ID3V1_GENRES.length ? ID3V1_GENRES[genreByte] : '';
  let version = isV11 ? 'ID3v1.1' : 'ID3v1';

  // Optional ID3v1 Extended TAG+ (227 bytes immediately preceding TAG)
  if (tagStart >= 227) {
    const extStart = tagStart - 227;
    if (
      tail[extStart] === 0x54 && // 'T'
      tail[extStart + 1] === 0x41 && // 'A'
      tail[extStart + 2] === 0x47 && // 'G'
      tail[extStart + 3] === 0x2b // '+'
    ) {
      version = 'ID3v1+';
      const extTitle = decodeId3v1Text(tail.subarray(extStart + 4, extStart + 64));
      const extArtist = decodeId3v1Text(tail.subarray(extStart + 64, extStart + 124));
      const extAlbum = decodeId3v1Text(tail.subarray(extStart + 124, extStart + 184));
      const extGenre = decodeId3v1Text(tail.subarray(extStart + 185, extStart + 215));
      if (extTitle) title = `${title}${extTitle}`.trim();
      if (extArtist) artist = `${artist}${extArtist}`.trim();
      if (extAlbum) album = `${album}${extAlbum}`.trim();
      if (extGenre && (!genre || genre === 'Other')) genre = extGenre;
    }
  }

  return {
    found: true,
    version,
    title,
    artist,
    album,
    year,
    genre,
    trackNumber,
  };
}

// MPEG Bitrate tables (kbps), indexed by [bitrateIdx]
const MPEG1_L1_BITRATES = [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 0];
const MPEG1_L2_BITRATES = [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 0];
const MPEG1_L3_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG2_L1_BITRATES = [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256, 0];
const MPEG2_L23_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];

const MPEG1_SAMPLE_RATES = [44100, 48000, 32000];
const MPEG2_SAMPLE_RATES = [22050, 24000, 16000];
const MPEG25_SAMPLE_RATES = [11025, 12000, 8000];

interface MpegFrameHeaderInfo {
  version: 1 | 2 | 2.5;
  layer: 1 | 2 | 3;
  hasCrc: boolean;
  bitrateKbps: number;
  sampleRate: number;
  padding: number;
  channels: 1 | 2;
  samplesPerFrame: number;
  frameSize: number;
  sideInfoSize: number;
}

function parseMpegHeaderAt(buf: Buffer, offset: number): MpegFrameHeaderInfo | null {
  if (offset < 0 || offset + 4 > buf.length) return null;
  const b0 = buf[offset];
  const b1 = buf[offset + 1];
  const b2 = buf[offset + 2];
  const b3 = buf[offset + 3];

  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null;

  const versionBits = (b1 >> 3) & 0x03;
  if (versionBits === 1) return null;
  const version: 1 | 2 | 2.5 = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 2.5;

  const layerBits = (b1 >> 1) & 0x03;
  if (layerBits === 0) return null;
  const layer: 1 | 2 | 3 = layerBits === 3 ? 1 : layerBits === 2 ? 2 : 3;

  const hasCrc = (b1 & 0x01) === 0;
  const bitrateIdx = (b2 >> 4) & 0x0f;
  const sampleRateIdx = (b2 >> 2) & 0x03;
  const padding = (b2 >> 1) & 0x01;

  if (bitrateIdx === 0 || bitrateIdx === 15 || sampleRateIdx === 3) return null;

  const sampleRate =
    version === 1
      ? MPEG1_SAMPLE_RATES[sampleRateIdx]
      : version === 2
      ? MPEG2_SAMPLE_RATES[sampleRateIdx]
      : MPEG25_SAMPLE_RATES[sampleRateIdx];

  let bitrateKbps = 0;
  if (version === 1) {
    bitrateKbps =
      layer === 1
        ? MPEG1_L1_BITRATES[bitrateIdx]
        : layer === 2
        ? MPEG1_L2_BITRATES[bitrateIdx]
        : MPEG1_L3_BITRATES[bitrateIdx];
  } else {
    bitrateKbps =
      layer === 1 ? MPEG2_L1_BITRATES[bitrateIdx] : MPEG2_L23_BITRATES[bitrateIdx];
  }
  if (!bitrateKbps || !sampleRate) return null;

  const channelMode = (b3 >> 6) & 0x03;
  const channels: 1 | 2 = channelMode === 3 ? 1 : 2;
  const samplesPerFrame = layer === 1 ? 384 : layer === 2 || version === 1 ? 1152 : 576;

  const frameSize =
    layer === 1
      ? Math.floor(((12 * bitrateKbps * 1000) / sampleRate + padding) * 4)
      : Math.floor(((samplesPerFrame / 8) * bitrateKbps * 1000) / sampleRate + padding);

  if (frameSize < 16) return null;

  const sideInfoSize =
    layer === 3 ? (version === 1 ? (channels === 1 ? 17 : 32) : channels === 1 ? 9 : 17) : 0;

  return {
    version,
    layer,
    hasCrc,
    bitrateKbps,
    sampleRate,
    padding,
    channels,
    samplesPerFrame,
    frameSize,
    sideInfoSize,
  };
}

interface Mp3StreamAnalysis {
  isMp3: boolean;
  mode: 'CBR' | 'VBR' | 'ABR';
  qualityLabel?: string;
  bitrateKbps: number;
  sampleRate: number;
  layer: 1 | 2 | 3;
  duration?: number;
}

function analyzeMp3Frames(
  buf: Buffer,
  totalFileSize?: number,
  trailingTagBytes = 0
): Mp3StreamAnalysis | null {
  let startOffset = 0;
  if (buf.length >= 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const id3Body =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    const hasFooter = (buf[5] & 0x10) !== 0;
    startOffset = Math.min(buf.length, 10 + id3Body + (hasFooter ? 10 : 0));
  }

  let frame1Offset = -1;
  let frame1: MpegFrameHeaderInfo | null = null;
  const searchLimit = Math.min(buf.length - 4, startOffset + 32768);

  for (let pos = startOffset; pos <= searchLimit; pos++) {
    const hdr = parseMpegHeaderAt(buf, pos);
    if (!hdr) continue;
    const nextPos = pos + hdr.frameSize;
    if (nextPos + 4 <= buf.length) {
      const nextHdr = parseMpegHeaderAt(buf, nextPos);
      if (nextHdr && nextHdr.version === hdr.version && nextHdr.layer === hdr.layer) {
        frame1Offset = pos;
        frame1 = hdr;
        break;
      }
    } else if (totalFileSize && nextPos >= totalFileSize - trailingTagBytes - 4) {
      frame1Offset = pos;
      frame1 = hdr;
      break;
    }
  }

  if (!frame1 || frame1Offset < 0) return null;

  // Inspect Xing / Info / LAME / VBRI header inside frame 1
  let headerKind: 'Xing' | 'Info' | 'VBRI' | null = null;
  let headerFrames: number | undefined;
  let headerBytes: number | undefined;
  let vbrScale: number | undefined;
  let lameVbrMethod: number | undefined;
  let lameAbrBitrate: number | undefined;

  const xingCandidates = [
    frame1Offset + 4 + frame1.sideInfoSize,
    frame1Offset + 6 + frame1.sideInfoSize,
  ];
  for (const tagOff of xingCandidates) {
    if (tagOff + 8 <= buf.length) {
      const tag = buf.subarray(tagOff, tagOff + 4).toString('ascii');
      if (tag === 'Xing' || tag === 'Info') {
        headerKind = tag;
        const flags = buf.readUInt32BE(tagOff + 4);
        let cursor = tagOff + 8;
        if ((flags & 0x01) !== 0 && cursor + 4 <= buf.length) {
          headerFrames = buf.readUInt32BE(cursor);
          cursor += 4;
        }
        if ((flags & 0x02) !== 0 && cursor + 4 <= buf.length) {
          headerBytes = buf.readUInt32BE(cursor);
          cursor += 4;
        }
        if ((flags & 0x04) !== 0) {
          cursor += 100; // TOC
        }
        if ((flags & 0x08) !== 0 && cursor + 4 <= buf.length) {
          vbrScale = buf.readUInt32BE(cursor);
          cursor += 4;
        }
        if (cursor + 21 <= buf.length) {
          const enc = buf.subarray(cursor, cursor + 4).toString('ascii');
          if (enc === 'LAME' || enc === 'Lavc' || enc === 'Lavf') {
            lameVbrMethod = buf[cursor + 9] & 0x0f;
            const b = buf[cursor + 20];
            if (b > 0 && b < 255) lameAbrBitrate = b;
          }
        }
        break;
      }
    }
  }

  if (!headerKind) {
    const vbriOff = frame1Offset + 4 + 32;
    if (
      vbriOff + 18 <= buf.length &&
      buf.subarray(vbriOff, vbriOff + 4).toString('ascii') === 'VBRI'
    ) {
      headerKind = 'VBRI';
      headerBytes = buf.readUInt32BE(vbriOff + 10);
      headerFrames = buf.readUInt32BE(vbriOff + 14);
    }
  }

  // Scan audio frames (skipping frame 1 if it is a Xing/Info/VBRI header frame)
  let scanPos = headerKind ? frame1Offset + frame1.frameSize : frame1Offset;
  const observedBitrates: number[] = [];
  for (let i = 0; i < 250 && scanPos + 4 <= buf.length; i++) {
    const f = parseMpegHeaderAt(buf, scanPos);
    if (!f || f.version !== frame1.version || f.layer !== frame1.layer) break;
    observedBitrates.push(f.bitrateKbps);
    scanPos += f.frameSize;
  }

  const avgScannedBitrate =
    observedBitrates.length > 0
      ? Math.round(
          observedBitrates.reduce((sum, b) => sum + b, 0) / observedBitrates.length
        )
      : frame1.bitrateKbps;

  const allSameBitrate =
    observedBitrates.length >= 2 &&
    observedBitrates.every((b) => b === observedBitrates[0]);

  let mode: 'CBR' | 'VBR' | 'ABR' = 'CBR';
  let qualityLabel: string | undefined;

  if (lameVbrMethod === 2 || lameVbrMethod === 9) {
    mode = 'ABR';
  } else if (lameVbrMethod === 1 || lameVbrMethod === 8) {
    mode = 'CBR';
  } else if (
    (lameVbrMethod !== undefined && lameVbrMethod >= 3 && lameVbrMethod <= 6) ||
    headerKind === 'Xing' ||
    headerKind === 'VBRI'
  ) {
    mode = 'VBR';
  } else if (headerKind === 'Info') {
    mode = observedBitrates.length >= 2 && !allSameBitrate ? 'ABR' : 'CBR';
  } else if (observedBitrates.length >= 2) {
    mode = allSameBitrate ? 'CBR' : 'VBR';
  }

  if (mode === 'VBR' && vbrScale !== undefined && vbrScale <= 100) {
    const vPreset = Math.min(9, Math.max(0, Math.floor((100 - vbrScale) / 10)));
    qualityLabel = `V${vPreset}`;
  }

  let exactDurationSec: number | undefined;
  if (headerFrames && headerFrames > 0) {
    exactDurationSec = (headerFrames * frame1.samplesPerFrame) / frame1.sampleRate;
  }

  let bitrateKbps = frame1.bitrateKbps;
  if (mode === 'CBR') {
    bitrateKbps = observedBitrates[0] || frame1.bitrateKbps;
  } else if (headerBytes && exactDurationSec && exactDurationSec > 0) {
    bitrateKbps = Math.round((headerBytes * 8) / exactDurationSec / 1000);
  } else {
    bitrateKbps =
      avgScannedBitrate ||
      (mode === 'ABR' && lameAbrBitrate ? lameAbrBitrate : frame1.bitrateKbps);
  }

  if (!exactDurationSec && totalFileSize && totalFileSize > frame1Offset && bitrateKbps > 0) {
    const audioBytes = Math.max(0, totalFileSize - frame1Offset - trailingTagBytes);
    if (audioBytes > 0) {
      exactDurationSec = (audioBytes * 8) / (bitrateKbps * 1000);
    }
  }

  return {
    isMp3: true,
    mode,
    qualityLabel,
    bitrateKbps,
    sampleRate: frame1.sampleRate,
    layer: frame1.layer,
    duration: exactDurationSec ? Math.round(exactDurationSec) : undefined,
  };
}

interface ExtractedAudioMetadata {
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

/**
 * Downloads the audio file's ID3v2 header (+ embedded APIC cover art), MPEG frames
 * (for CBR / VBR / ABR analysis), and file tail (for ID3v1 / ID3v1.1 / TAG+)
 * via HTTP Range requests, strictly reading metadata from the audio file itself.
 */
async function extractMetadataFromAudioFileUrl(
  fileUrl: string,
  options?: {
    mimeTypeHint?: string;
    fallbackFileName?: string;
    fallbackDuration?: number;
    timeoutMs?: number;
  }
): Promise<ExtractedAudioMetadata> {
  const timeoutMs = options?.timeoutMs ?? 12000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const initialEnd = 65535; // 64 KB initial read for ID3v2 header + MPEG frame scan
    const { response: firstRes, finalUrl: resolvedUrl } = await safeFetchWithRedirects(
      fileUrl,
      {
        headers: {
          'User-Agent': 'CyanWave-AudioInspector/1.0',
          Range: `bytes=0-${initialEnd}`,
        },
        signal: controller.signal,
      }
    );

    if (!firstRes.ok && firstRes.status !== 206) {
      throw new Error(`HTTP ${firstRes.status}`);
    }

    const contentType = (
      firstRes.headers.get('content-type') ||
      options?.mimeTypeHint ||
      'audio/mpeg'
    ).split(';')[0];

    if (contentType.includes('text/html')) {
      throw new Error(
        'El enlace devolvió una página HTML en lugar de un archivo de audio.'
      );
    }

    let headBuffer = Buffer.from(await firstRes.arrayBuffer());
    const totalSize =
      parseTotalSizeFromContentRange(firstRes.headers.get('content-range')) ||
      (firstRes.status === 200
        ? Number(firstRes.headers.get('content-length')) || headBuffer.length
        : undefined);

    const followUpTasks: Array<Promise<void>> = [];

    // 1. If ID3v2 header at byte 0 is larger than initial read (e.g. embedded album art),
    //    fetch up to the full ID3v2 tag + 64KB of MPEG audio frames (capped at 4MB).
    if (
      firstRes.status === 206 &&
      headBuffer.length >= 10 &&
      headBuffer[0] === 0x49 && // 'I'
      headBuffer[1] === 0x44 && // 'D'
      headBuffer[2] === 0x33    // '3'
    ) {
      const id3BodySize =
        ((headBuffer[6] & 0x7f) << 21) |
        ((headBuffer[7] & 0x7f) << 14) |
        ((headBuffer[8] & 0x7f) << 7) |
        (headBuffer[9] & 0x7f);
      const hasFooter = (headBuffer[5] & 0x10) !== 0;
      const neededBytes = Math.min(
        4 * 1024 * 1024,
        10 + id3BodySize + (hasFooter ? 10 : 0) + 65536
      );

      if (neededBytes > headBuffer.length) {
        followUpTasks.push(
          (async () => {
            const { response: contRes } = await safeFetchWithRedirects(resolvedUrl, {
              headers: {
                'User-Agent': 'CyanWave-AudioInspector/1.0',
                Range: `bytes=${headBuffer.length}-${neededBytes - 1}`,
              },
              signal: controller.signal,
            });
            if (contRes.ok || contRes.status === 206) {
              const rest = Buffer.from(await contRes.arrayBuffer());
              headBuffer = Buffer.concat([headBuffer, rest]);
            }
          })()
        );
      }
    }

    // 2. Fetch the last 512 bytes of the file so ID3v1 / ID3v1.1 / TAG+ tags are always read.
    let tailBuffer: Buffer = Buffer.alloc(0);
    if (totalSize !== undefined && totalSize <= headBuffer.length) {
      tailBuffer = headBuffer.subarray(Math.max(0, headBuffer.length - 512));
    } else if (firstRes.status === 206) {
      const tailRange =
        totalSize !== undefined
          ? `bytes=${Math.max(0, totalSize - 512)}-${totalSize - 1}`
          : 'bytes=-512';
      followUpTasks.push(
        (async () => {
          try {
            const { response: tailRes } = await safeFetchWithRedirects(resolvedUrl, {
              headers: {
                'User-Agent': 'CyanWave-AudioInspector/1.0',
                Range: tailRange,
              },
              signal: controller.signal,
            });
            if (tailRes.ok || tailRes.status === 206) {
              tailBuffer = Buffer.from(await tailRes.arrayBuffer());
            }
          } catch {
            // Optional tail range failed; proceed with head metadata
          }
        })()
      );
    }

    if (followUpTasks.length > 0) {
      await Promise.all(followUpTasks);
      if (totalSize !== undefined && totalSize <= headBuffer.length && tailBuffer.length === 0) {
        tailBuffer = headBuffer.subarray(Math.max(0, headBuffer.length - 512));
      }
    }

    const id3v1 = parseId3v1Tail(tailBuffer);
    const trailingTagBytes = id3v1.found ? (id3v1.version === 'ID3v1+' ? 355 : 128) : 0;

    let title = '';
    let artist = '';
    let album = '';
    let year = '';
    let genre = '';
    let codec = '';
    let duration = 0;
    let pictureDataUrl = '';
    let hasId3 = false;
    const tagTypesSet = new Set<string>();
    let mmCodec = '';
    let mmBitrateKbps = 0;
    let mmSampleRate = 0;
    let mmProfile = '';

    try {
      const metadata = await parseBuffer(headBuffer, {
        mimeType: contentType,
        size: totalSize,
      });
      const common = metadata.common;
      const format = metadata.format;

      title = common.title?.trim() || '';
      artist = common.artist?.trim() || common.albumartist?.trim() || '';
      album = common.album?.trim() || '';
      year = common.year ? String(common.year) : '';
      genre = common.genre?.[0]?.trim() || '';
      duration = Math.round(format.duration || 0);

      for (const tt of format.tagTypes || []) {
        if (tt) tagTypesSet.add(tt);
      }

      mmCodec = format.codec || format.container || '';
      mmBitrateKbps = format.bitrate ? Math.round(format.bitrate / 1000) : 0;
      mmSampleRate = format.sampleRate || 0;
      mmProfile = format.codecProfile || '';

      if (common.picture && common.picture.length > 0) {
        const pic = common.picture[0];
        const picBase64 = Buffer.from(pic.data).toString('base64');
        pictureDataUrl = `data:${pic.format || 'image/jpeg'};base64,${picBase64}`;
      }
    } catch {
      // Partial frame or ID3v1-only file; handled gracefully below
    }

    // Merge ID3v1 / ID3v1.1 / TAG+ values wherever ID3v2 omitted a field or wasn't present
    if (id3v1.found) {
      tagTypesSet.add(id3v1.version);
      if (!title && id3v1.title) title = id3v1.title;
      if (!artist && id3v1.artist) artist = id3v1.artist;
      if (!album && id3v1.album) album = id3v1.album;
      if (!year && id3v1.year) year = id3v1.year;
      if (!genre && id3v1.genre) genre = id3v1.genre;
    }

    hasId3 = Boolean(
      title ||
        artist ||
        album ||
        year ||
        genre ||
        pictureDataUrl ||
        id3v1.found ||
        tagTypesSet.size > 0
    );

    // Analyze MP3 frames + Xing / Info / LAME / VBRI headers for CBR / VBR / ABR
    const mp3Analysis =
      contentType.includes('mpeg') ||
      fileUrl.toLowerCase().includes('.mp3') ||
      mmCodec.toLowerCase().includes('mpeg')
        ? analyzeMp3Frames(headBuffer, totalSize, trailingTagBytes)
        : null;

    if (mp3Analysis && mp3Analysis.duration) {
      duration = mp3Analysis.duration;
    } else if (totalSize && totalSize > headBuffer.length && options?.fallbackDuration) {
      duration = options.fallbackDuration;
    }

    const orderedTags = Array.from(tagTypesSet);
    const id3TagSummary =
      orderedTags.length > 0
        ? orderedTags
            .map((t, idx) => (idx > 0 && t.startsWith('ID3') ? t.replace(/^ID3/, '') : t))
            .join('+')
        : '';

    if (mp3Analysis) {
      const layerLabel = mp3Analysis.layer === 3 ? 'MP3' : `MP${mp3Analysis.layer}`;
      const modePart = mp3Analysis.qualityLabel
        ? `${layerLabel} ${mp3Analysis.mode} (${mp3Analysis.qualityLabel})`
        : `${layerLabel} ${mp3Analysis.mode}`;
      const bitratePrefix = mp3Analysis.mode === 'CBR' ? '' : '~';
      const bitratePart = mp3Analysis.bitrateKbps
        ? `${bitratePrefix}${mp3Analysis.bitrateKbps} kbps`
        : '';
      const srPart = mp3Analysis.sampleRate
        ? `${(mp3Analysis.sampleRate / 1000).toFixed(1)} kHz`
        : '';
      codec = [modePart, bitratePart, srPart, id3TagSummary]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 100);
    } else {
      const baseCodec = [mmCodec, mmProfile].filter(Boolean).join(' ');
      const bitratePart = mmBitrateKbps ? `${mmBitrateKbps} kbps` : '';
      const srPart = mmSampleRate ? `${(mmSampleRate / 1000).toFixed(1)} kHz` : '';
      codec = [baseCodec, bitratePart, srPart, id3TagSummary]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 100);
    }

    if (!title) {
      if (options?.fallbackFileName) {
        title = cleanFileNameToTitle(options.fallbackFileName);
      } else {
        try {
          const u = new URL(fileUrl);
          const lastSeg = u.pathname.split('/').filter(Boolean).pop() || 'Pista MP3';
          title = cleanFileNameToTitle(lastSeg) || 'Pista sin título';
        } catch {
          title = 'Pista sin título';
        }
      }
    }

    if (!duration && options?.fallbackDuration) {
      duration = options.fallbackDuration;
    }

    return {
      title: title || 'Pista sin título',
      artist: artist || 'Artista desconocido',
      album: album || 'Álbum desconocido',
      year,
      genre,
      codec: codec || contentType.replace('audio/', '').toUpperCase(),
      duration,
      mimeType: contentType,
      pictureDataUrl,
      hasId3,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  async function runWorker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker()
  );
  await Promise.all(workers);
  return results;
}

interface ArchiveFileEntry {
  name: string;
  format?: string;
  length?: string | number;
  track?: string;
}

interface ArchiveExtractedTrack {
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

const AUDIO_FORMAT_PRIORITY: Record<string, number> = {
  'VBR MP3': 1,
  'MP3': 2,
  '128Kbps MP3': 3,
  '64Kbps MP3': 4,
  'MPEG-4 Audio': 5,
  'Ogg Vorbis': 6,
  'FLAC': 7,
  'WAVE': 8,
};

function mimeFromArchiveFile(name: string, format?: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.mp3') || format?.includes('MP3')) return 'audio/mpeg';
  if (lower.endsWith('.ogg') || format?.includes('Ogg')) return 'audio/ogg';
  if (lower.endsWith('.flac') || format === 'FLAC') return 'audio/flac';
  if (lower.endsWith('.m4a') || format?.includes('MPEG-4')) return 'audio/mp4';
  if (lower.endsWith('.wav') || format === 'WAVE') return 'audio/wav';
  return 'audio/mpeg';
}

function isPlayableAudioArchiveFile(file: ArchiveFileEntry): boolean {
  if (!file.name) return false;
  const lower = file.name.toLowerCase();
  if (
    lower.endsWith('_spectrogram.png') ||
    lower.endsWith('.afpk') ||
    lower.endsWith('.peaks.json')
  ) {
    return false;
  }
  const hasAudioExt = /\.(mp3|ogg|flac|m4a|wav)$/i.test(lower);
  const hasAudioFmt = Boolean(
    file.format && AUDIO_FORMAT_PRIORITY[file.format] !== undefined
  );
  return hasAudioExt || hasAudioFmt;
}

async function fetchArchiveItemTracks(
  identifier: string,
  maxTracks = MAX_ARCHIVE_TRACKS
): Promise<{
  isCollection: boolean;
  libraryTitle: string;
  libraryDescription: string;
  creator: string;
  coverUrl: string;
  tracks: ArchiveExtractedTrack[];
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  const { response: metaRes } = await safeFetchWithRedirects(
    `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
    {
      headers: { 'User-Agent': 'CyanWave-MetadataExtractor/1.0' },
      signal: controller.signal,
    }
  );
  clearTimeout(timeout);

  if (!metaRes.ok) {
    throw new Error(
      `Archive.org respondió HTTP ${metaRes.status} para "${identifier}".`
    );
  }

  const data = await metaRes.json();
  if (!data || !data.metadata) {
    throw new Error(
      `No se encontraron archivos en Archive.org para "${identifier}".`
    );
  }

  const meta = data.metadata as Record<string, unknown>;
  const mediatype = normalizeMetadataString(meta.mediatype).toLowerCase();
  const libraryTitle = normalizeMetadataString(meta.title) || identifier;
  const creator =
    normalizeMetadataString(meta.creator) ||
    normalizeMetadataString(meta.artist) ||
    'Archive.org';
  const libraryDescription = normalizeMetadataString(meta.description)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 380);
  const coverUrl = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;

  if (mediatype === 'collection') {
    return {
      isCollection: true,
      libraryTitle,
      libraryDescription,
      creator,
      coverUrl,
      tracks: [],
    };
  }

  const files: ArchiveFileEntry[] = Array.isArray(data.files) ? data.files : [];

  // Deduplicate derivatives by stem, preferring MP3 files so ID3 tags are extracted from the actual .mp3
  const byStem = new Map<string, ArchiveFileEntry>();
  for (const file of files) {
    if (!isPlayableAudioArchiveFile(file)) continue;
    const stem = file.name.replace(/\.[^.]+$/, '');
    const current = byStem.get(stem);
    const pNew =
      (file.name.toLowerCase().endsWith('.mp3') ? 0 : 10) +
      ((file.format && AUDIO_FORMAT_PRIORITY[file.format]) || 99);
    const pCur = current
      ? (current.name.toLowerCase().endsWith('.mp3') ? 0 : 10) +
        ((current.format && AUDIO_FORMAT_PRIORITY[current.format]) || 99)
      : 999;
    if (!current || pNew < pCur) {
      byStem.set(stem, file);
    }
  }

  // Preserve the exact file order from Archive.org metadata.files
  const selectedFiles = Array.from(byStem.values()).slice(0, maxTracks);

  // Extract metadata strictly from each actual .mp3 / audio file's embedded ID3v1/ID3v2 tags & frames
  const tracks = await runPool(selectedFiles, 12, async (f): Promise<ArchiveExtractedTrack> => {
    const encodedPath = f.name
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const fileUrl = `https://archive.org/download/${encodeURIComponent(
      identifier
    )}/${encodedPath}`;
    const mimeHint = mimeFromArchiveFile(f.name, f.format);
    const fileBaseName = f.name.split('/').pop() || f.name;
    const fallbackDuration = parseDurationString(f.length);

    try {
      const id3 = await extractMetadataFromAudioFileUrl(fileUrl, {
        mimeTypeHint: mimeHint,
        fallbackFileName: fileBaseName,
        fallbackDuration,
        timeoutMs: 12000,
      });

      return {
        title: id3.title,
        artist: id3.artist,
        album: id3.album,
        albumArt: id3.pictureDataUrl, // Strictly from the MP3's embedded APIC cover
        year: id3.year,
        genre: id3.genre,
        codec: id3.codec,
        sourceType: 'archive',
        sourceUrl: fileUrl,
        mimeType: id3.mimeType,
        duration: id3.duration || fallbackDuration,
        hasId3: id3.hasId3,
      };
    } catch {
      return {
        title: cleanFileNameToTitle(fileBaseName) || 'Pista sin título',
        artist: 'Artista desconocido',
        album: 'Álbum desconocido',
        albumArt: '',
        year: '',
        genre: '',
        codec: f.format || 'MP3',
        sourceType: 'archive',
        sourceUrl: fileUrl,
        mimeType: mimeHint,
        duration: fallbackDuration,
        hasId3: false,
      };
    }
  });

  return {
    isCollection: false,
    libraryTitle,
    libraryDescription,
    creator,
    coverUrl,
    tracks,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '4mb' }));

  const authRateLimiter = createRateLimiter(15 * 60 * 1000, 20);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, mode: 'server' });
  });

  // --- Auth endpoints (Local SQLite Users & Sessions) ---
  app.post('/api/auth/register', authRateLimiter, async (req: Request, res: Response) => {
    try {
      const username = normalizeUsername(req.body?.username);
      if (!username) {
        res.status(400).json({
          error:
            'El usuario debe tener entre 3 y 32 caracteres (letras, números, ".", "_" o "-").',
        });
        return;
      }

      const password = validatePassword(req.body?.password);
      if (!password) {
        res.status(400).json({
          error: 'La contraseña debe tener entre 8 y 128 caracteres.',
        });
        return;
      }

      const displayName = validateDisplayName(req.body?.displayName, username);
      if (!displayName) {
        res.status(400).json({
          error: 'El nombre para mostrar debe tener entre 1 y 80 caracteres.',
        });
        return;
      }

      const passwordHash = await hashPassword(password);
      const user = createUserAccount(username, displayName, passwordHash);
      const token = createUserSession(user.id);

      res.status(201).json({ token, user });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'USERNAME_TAKEN') {
        res.status(409).json({
          error: 'Ese nombre de usuario ya está registrado. Elige otro o inicia sesión.',
        });
        return;
      }
      res.status(500).json({ error: 'No se pudo crear la cuenta.' });
    }
  });

  app.post('/api/auth/login', authRateLimiter, async (req: Request, res: Response) => {
    try {
      const username = normalizeUsername(req.body?.username);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!username || !password || password.length > 128) {
        await dummyVerifyPassword(password);
        res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        return;
      }

      const userRow = findUserByUsername(username);
      if (!userRow) {
        await dummyVerifyPassword(password);
        res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        return;
      }

      const valid = await verifyPassword(password, userRow.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        return;
      }

      const token = createUserSession(userRow.id);
      res.json({
        token,
        user: {
          id: userRow.id,
          username: userRow.username,
          displayName: userRow.displayName,
          role: userRow.role,
        },
      });
    } catch {
      res.status(500).json({ error: 'No se pudo iniciar sesión.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authToken) {
      revokeSessionToken(req.authToken);
    }
    res.status(204).end();
  });

  // --- Normalized Playlists & Tracks Endpoints ---
  app.get('/api/playlists', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const playlists = listOwnerPlaylists(req.authUser!.id);
    res.json({ playlists });
  });

  app.post('/api/playlists', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'El nombre de la playlist es obligatorio.' });
      return;
    }
    const description =
      typeof req.body?.description === 'string' ? req.body.description : '';
    const isPublicShare = req.body?.isPublicShare !== false;
    const seedStarterTracks = Boolean(req.body?.seedStarterTracks);

    const playlist = createPlaylist(
      req.authUser!.id,
      name,
      description,
      isPublicShare,
      seedStarterTracks
    );
    res.status(201).json({ playlist });
  });

  app.patch(
    '/api/playlists/:playlistId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const playlistId = validateSafeId(req.params.playlistId);
      if (!playlistId) {
        res.status(400).json({ error: 'Identificador de playlist inválido.' });
        return;
      }

      const updates: {
        name?: string;
        description?: string;
        isPublicShare?: boolean;
      } = {};

      if (typeof req.body?.name === 'string') {
        const trimmed = req.body.name.trim();
        if (!trimmed) {
          res.status(400).json({ error: 'El nombre no puede estar vacío.' });
          return;
        }
        updates.name = trimmed;
      }
      if (typeof req.body?.description === 'string') {
        updates.description = req.body.description;
      }
      if (typeof req.body?.isPublicShare === 'boolean') {
        updates.isPublicShare = req.body.isPublicShare;
      }

      const updated = updatePlaylist(playlistId, req.authUser!.id, updates);
      if (!updated) {
        res.status(404).json({ error: 'Playlist no encontrada.' });
        return;
      }
      res.json({ playlist: updated });
    }
  );

  app.delete(
    '/api/playlists/:playlistId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const playlistId = validateSafeId(req.params.playlistId);
      if (!playlistId) {
        res.status(400).json({ error: 'Identificador de playlist inválido.' });
        return;
      }

      const deleted = deleteOwnerPlaylist(playlistId, req.authUser!.id);
      if (!deleted) {
        res.status(404).json({ error: 'Playlist no encontrada.' });
        return;
      }
      res.status(204).end();
    }
  );

  app.get(
    '/api/playlists/:playlistId/tracks',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const playlistId = validateSafeId(req.params.playlistId);
      if (!playlistId) {
        res.status(400).json({ error: 'Identificador de playlist inválido.' });
        return;
      }

      const tracks = listOwnerPlaylistTracks(playlistId, req.authUser!.id);
      if (!tracks) {
        res.status(404).json({ error: 'Playlist no encontrada.' });
        return;
      }
      res.json({ tracks });
    }
  );

  app.post(
    '/api/playlists/:playlistId/tracks',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const playlistId = validateSafeId(req.params.playlistId);
      if (!playlistId) {
        res.status(400).json({ error: 'Identificador de playlist inválido.' });
        return;
      }

      try {
        const track = addTrackToOwnerPlaylist(
          playlistId,
          req.authUser!.id,
          req.body as NewTrackPayload
        );
        if (!track) {
          res.status(404).json({ error: 'Playlist no encontrada.' });
          return;
        }
        res.status(201).json({ track });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'INVALID_TRACK_URL') {
          res.status(400).json({ error: 'URL de pista inválida o no permitida.' });
          return;
        }
        if (msg === 'MAX_TRACKS_REACHED') {
          res.status(400).json({ error: 'La playlist alcanzó el límite de 500 pistas.' });
          return;
        }
        res.status(500).json({ error: 'No se pudo guardar la pista.' });
      }
    }
  );

  app.put(
    '/api/playlists/:playlistId/sync',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const playlistId = validateSafeId(req.params.playlistId);
      if (!playlistId) {
        res.status(400).json({ error: 'Identificador de playlist inválido.' });
        return;
      }

      const incomingTracks = Array.isArray(req.body?.tracks)
        ? (req.body.tracks as NewTrackPayload[])
        : null;
      if (!incomingTracks) {
        res.status(400).json({ error: 'Lista de pistas inválida.' });
        return;
      }

      const syncSourceType =
        req.body?.syncSourceType === 'archive_org'
          ? 'archive_org'
          : req.body?.syncSourceType === 'mp3_url'
          ? 'mp3_url'
          : 'none';
      const syncSourceUrl =
        typeof req.body?.syncSourceUrl === 'string' ? req.body.syncSourceUrl : '';
      const mode = req.body?.mode === 'append' ? 'append' : 'replace';

      const ok = syncOwnerPlaylistTracks(playlistId, req.authUser!.id, incomingTracks, {
        syncSourceType,
        syncSourceUrl,
        mode,
      });
      if (!ok) {
        res.status(404).json({ error: 'Playlist no encontrada.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.put(
    '/api/playlists/:playlistId/tracks/reorder',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const playlistId = validateSafeId(req.params.playlistId);
      if (!playlistId) {
        res.status(400).json({ error: 'Identificador de playlist inválido.' });
        return;
      }

      const rawIds = Array.isArray(req.body?.trackIds) ? req.body.trackIds : null;
      if (!rawIds || rawIds.some((id: unknown) => !validateSafeId(id))) {
        res.status(400).json({ error: 'Orden de pistas inválido.' });
        return;
      }

      try {
        const ok = reorderOwnerPlaylistTracks(
          playlistId,
          req.authUser!.id,
          rawIds as string[]
        );
        if (!ok) {
          res.status(404).json({ error: 'Playlist no encontrada.' });
          return;
        }
        res.json({ ok: true });
      } catch {
        res.status(400).json({ error: 'La lista de pistas no coincide con la playlist.' });
      }
    }
  );

  app.patch(
    '/api/playlists/:playlistId/tracks/:trackId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const playlistId = validateSafeId(req.params.playlistId);
      const trackId = validateSafeId(req.params.trackId);
      if (!playlistId || !trackId) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const ok = updateOwnerTrackMetadata(playlistId, trackId, req.authUser!.id, {
        title: typeof req.body?.title === 'string' ? req.body.title : '',
        artist: typeof req.body?.artist === 'string' ? req.body.artist : '',
        album: typeof req.body?.album === 'string' ? req.body.album : '',
        year: typeof req.body?.year === 'string' ? req.body.year : '',
        genre: typeof req.body?.genre === 'string' ? req.body.genre : '',
      });
      if (!ok) {
        res.status(404).json({ error: 'Pista o playlist no encontrada.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.delete(
    '/api/playlists/:playlistId/tracks/:trackId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const playlistId = validateSafeId(req.params.playlistId);
      const trackId = validateSafeId(req.params.trackId);
      if (!playlistId || !trackId) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const ok = deleteOwnerTrack(playlistId, trackId, req.authUser!.id);
      if (!ok) {
        res.status(404).json({ error: 'Pista o playlist no encontrada.' });
        return;
      }
      res.status(204).end();
    }
  );

  // Public Guest Shared Playlist Endpoint (read-only)
  app.get('/api/shared/:playlistId', (req: Request, res: Response) => {
    const playlistId = validateSafeId(req.params.playlistId);
    if (!playlistId) {
      res.status(400).json({ error: 'Identificador de playlist inválido.' });
      return;
    }

    const shared = getPublicSharedPlaylist(playlistId);
    if (!shared) {
      res.status(404).json({
        error:
          'Esta playlist no existe o el administrador ha desactivado el enlace compartido.',
      });
      return;
    }
    res.json(shared);
  });

  // 1. Starter audio synthesis endpoints
  app.get('/api/demo-track/:slug', (req: Request, res: Response) => {
    const slug = String(req.params.slug || '').replace(/\.wav$/, '');
    const preset = DEMO_PRESETS[slug];
    if (!preset) {
      res.status(404).json({ error: 'Track not found' });
      return;
    }

    const wavBuffer = synthesizeDemoWav(preset);
    const total = wavBuffer.length;
    const range = req.headers.range;

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10) || 0;
      const end = parts[1] ? Math.min(parseInt(parts[1], 10), total - 1) : total - 1;
      if (start >= total || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      const chunk = wavBuffer.subarray(start, end + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', chunk.length);
      res.end(chunk);
      return;
    }

    res.setHeader('Content-Length', total);
    res.status(200).end(wavBuffer);
  });

  // 2. Inspect remote MP3/audio URL & extract ID3 tags strictly from the file (Authenticated)
  app.post('/api/inspect-url', requireAuth, async (req: Request, res: Response) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl) {
        res.status(400).json({ error: 'URL de audio inválida o no permitida.' });
        return;
      }
      await assertSafePublicUrl(rawUrl);

      const extracted = await extractMetadataFromAudioFileUrl(rawUrl, {
        timeoutMs: 16000,
      });
      res.json(extracted);
    } catch (err: unknown) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo leer el archivo MP3 desde la URL.',
      });
    }
  });

  // 3. Archive.org Item / Collection: discovers MP3 files & extracts ID3 tags (Authenticated)
  app.post('/api/archive-inspect', requireAuth, async (req: Request, res: Response) => {
    try {
      const input = typeof req.body?.input === 'string' ? req.body.input.trim() : '';
      const identifier = parseArchiveIdentifier(input);
      if (!identifier || !/^[a-zA-Z0-9._-]+$/.test(identifier)) {
        res.status(400).json({
          error:
            'URL o identificador de Archive.org inválido. Usa un enlace como https://archive.org/details/identificador',
        });
        return;
      }

      const rootItem = await fetchArchiveItemTracks(identifier, MAX_ARCHIVE_TRACKS);

      if (!rootItem.isCollection) {
        res.json({
          identifier,
          isCollection: false,
          libraryTitle: rootItem.libraryTitle,
          libraryDescription: rootItem.libraryDescription,
          creator: rootItem.creator,
          coverUrl: rootItem.coverUrl,
          tracks: rootItem.tracks,
        });
        return;
      }

      const childIds: string[] = [];
      let page = 1;
      const pageSize = 100;
      while (childIds.length < MAX_ARCHIVE_TRACKS) {
        const searchParams = new URLSearchParams({
          q: `collection:(${identifier}) AND mediatype:(audio OR etree)`,
          'fl[]': 'identifier',
          'sort[]': 'downloads desc',
          rows: String(pageSize),
          page: String(page),
          output: 'json',
        });
        const { response: searchRes } = await safeFetchWithRedirects(
          `https://archive.org/advancedsearch.php?${searchParams.toString()}`
        );
        if (!searchRes.ok) {
          throw new Error('No se pudo consultar la colección en Archive.org.');
        }
        const searchJson = await searchRes.json();
        const docs: Array<{ identifier?: string }> =
          searchJson?.response?.docs || [];
        const numFound = Number(searchJson?.response?.numFound || 0);
        for (const d of docs) {
          if (
            d.identifier &&
            /^[a-zA-Z0-9._-]+$/.test(d.identifier) &&
            !childIds.includes(d.identifier)
          ) {
            childIds.push(d.identifier);
          }
        }
        if (docs.length < pageSize || childIds.length >= numFound) break;
        page += 1;
      }

      const combinedTracks: ArchiveExtractedTrack[] = [];
      for (let offset = 0; offset < childIds.length && combinedTracks.length < MAX_ARCHIVE_TRACKS; offset += 8) {
        const batchIds = childIds.slice(offset, offset + 8);
        const remainingBudget = MAX_ARCHIVE_TRACKS - combinedTracks.length;
        const batchResults = await Promise.allSettled(
          batchIds.map((id) => fetchArchiveItemTracks(id, remainingBudget))
        );
        for (const result of batchResults) {
          if (result.status === 'fulfilled' && !result.value.isCollection) {
            for (const t of result.value.tracks) {
              if (combinedTracks.length < MAX_ARCHIVE_TRACKS) {
                combinedTracks.push(t);
              }
            }
          }
        }
      }

      res.json({
        identifier,
        isCollection: true,
        libraryTitle: rootItem.libraryTitle,
        libraryDescription: rootItem.libraryDescription,
        creator: rootItem.creator,
        coverUrl: rootItem.coverUrl,
        tracks: combinedTracks,
      });
    } catch (err: unknown) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo extraer los archivos MP3 de Archive.org.',
      });
    }
  });

  // 4. Search Archive.org Audio Libraries (Authenticated)
  app.get('/api/archive-search', requireAuth, async (req: Request, res: Response) => {
    try {
      const safeQuery = sanitizeLuceneTerm(req.query.q);
      const queryText = safeQuery
        ? `(${safeQuery}) AND mediatype:(audio)`
        : 'mediatype:(audio) AND format:(MP3)';

      const params = new URLSearchParams({
        q: queryText,
        'fl[]': 'identifier',
        'sort[]': 'downloads desc',
        rows: '10',
        output: 'json',
      });
      const searchUrl = `https://archive.org/advancedsearch.php?${params.toString()}&fl[]=title&fl[]=creator&fl[]=date&fl[]=downloads`;

      const { response: upstream } = await safeFetchWithRedirects(searchUrl, {
        headers: { 'User-Agent': 'CyanWave-ArchiveSearch/1.0' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Error buscando en Archive.org' });
        return;
      }

      const data = await upstream.json();
      const docs = Array.isArray(data?.response?.docs) ? data.response.docs : [];
      const results = docs.map((d: Record<string, unknown>) => {
        const id = String(d.identifier || '');
        return {
          identifier: id,
          title: normalizeMetadataString(d.title) || id,
          creator: normalizeMetadataString(d.creator) || 'Archive.org',
          year: normalizeMetadataString(d.date).slice(0, 4),
          coverUrl: `https://archive.org/services/img/${encodeURIComponent(id)}`,
          detailsUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
        };
      });

      res.json({ results });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error consultando Archive.org',
      });
    }
  });

  // 5. Audio streaming proxy with SSRF protection & HTTP Range forwarding
  app.get('/api/proxy-audio', async (req: Request, res: Response) => {
    try {
      const urlParam = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      if (!urlParam) {
        res.status(400).json({ error: 'URL de audio inválida.' });
        return;
      }

      const headers: Record<string, string> = {
        'User-Agent': 'CyanWave-AudioStream/1.0',
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const { response: upstream } = await safeFetchWithRedirects(urlParam, {
        headers,
      });

      if (!upstream.ok && upstream.status !== 206) {
        await upstream.body?.cancel().catch(() => {});
        res.status(upstream.status).json({ error: `Upstream audio error ${upstream.status}` });
        return;
      }

      const contentType = (upstream.headers.get('content-type') || 'audio/mpeg').toLowerCase();
      if (
        contentType.includes('text/html') ||
        contentType.includes('application/javascript') ||
        contentType.includes('image/svg+xml')
      ) {
        await upstream.body?.cancel().catch(() => {});
        res.status(403).json({
          error: 'La URL devolvió un tipo de contenido no permitido para reproducción.',
        });
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      const acceptRanges = upstream.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      res.setHeader('Cache-Control', 'public, max-age=300');

      if (!upstream.body) {
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
    } catch (err: unknown) {
      if (!res.headersSent) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Stream error' });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Vite 8 in middlewareMode injects /@vite/client with a default 24678 WebSocket
    // connection even when hmr/ws are false, which fails behind Cloud Run HTTPS.
    // Serve a WebSocket-free shim preserving Vite's CSS & hot-context module exports.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(
        [
          'import "/@vite/env";',
          'const sheetsMap = new Map();',
          'export function updateStyle(id, content) {',
          '  let style = sheetsMap.get(id);',
          '  if (!style) {',
          '    style = document.createElement("style");',
          '    style.setAttribute("type", "text/css");',
          '    style.setAttribute("data-vite-dev-id", id);',
          '    style.textContent = content;',
          '    document.head.appendChild(style);',
          '  } else if (style.textContent !== content) {',
          '    style.textContent = content;',
          '  }',
          '  sheetsMap.set(id, style);',
          '}',
          'export function removeStyle(id) {',
          '  const style = sheetsMap.get(id);',
          '  if (style) {',
          '    style.remove();',
          '    sheetsMap.delete(id);',
          '  }',
          '}',
          'export function createHotContext() {',
          '  return {',
          '    data: {},',
          '    accept() {},',
          '    acceptExports() {},',
          '    dispose() {},',
          '    prune() {},',
          '    decline() {},',
          '    invalidate() {},',
          '    on() {},',
          '    off() {},',
          '    send() {},',
          '  };',
          '}',
          'export function injectQuery(url, queryToInject) {',
          '  if (url[0] !== "." && url[0] !== "/") return url;',
          '  const pathname = url.replace(/[?#].*$/, "");',
          '  const { search, hash } = new URL(url, "http://vite.dev");',
          '  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");',
          '}',
          'export class ErrorOverlay extends HTMLElement {}',
        ].join('\n')
      );
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CyanWave Music server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
