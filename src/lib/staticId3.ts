import type {
  ArchiveExtractedTrack,
  ArchiveInspectResponse,
  ArchiveSearchItem,
  Id3InspectResult,
} from '../types';

const MAX_ARCHIVE_TRACKS = 500;

function isSafeBrowserPublicUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function cleanFileNameToTitle(name: string): string {
  return decodeURIComponent(name)
    .replace(/\.[a-zA-Z0-9]{2,5}$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function normalizeString(val: unknown): string {
  if (Array.isArray(val)) {
    return val.map((v) => String(v || '').trim()).filter(Boolean).join(', ');
  }
  return typeof val === 'string' ? val.trim() : val ? String(val).trim() : '';
}

function parseDurationString(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (typeof val !== 'string') return 0;
  const trimmed = val.trim();
  if (!trimmed) return 0;
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(parseFloat(trimmed));
  const parts = trimmed.split(':').map(Number);
  if (parts.every(Number.isFinite)) {
    if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
    if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  return 0;
}

function decodeId3TextFrame(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const enc = bytes[0];
  const body = bytes.subarray(1);
  try {
    if (enc === 0) {
      return new TextDecoder('latin1').decode(body).replace(/\0+$/g, '').trim();
    }
    if (enc === 1) {
      return new TextDecoder('utf-16').decode(body).replace(/\0+$/g, '').trim();
    }
    if (enc === 2) {
      return new TextDecoder('utf-16be').decode(body).replace(/\0+$/g, '').trim();
    }
    return new TextDecoder('utf-8').decode(body).replace(/\0+$/g, '').trim();
  } catch {
    return new TextDecoder('utf-8').decode(body).replace(/\0+$/g, '').trim();
  }
}

function parseBrowserId3v2(buf: Uint8Array): {
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  pictureDataUrl: string;
  hasId3: boolean;
} {
  const empty = {
    title: '',
    artist: '',
    album: '',
    year: '',
    genre: '',
    pictureDataUrl: '',
    hasId3: false,
  };
  if (buf.length < 10 || buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) {
    return empty;
  }

  const versionMajor = buf[3];
  const tagSize =
    ((buf[6] & 0x7f) << 21) |
    ((buf[7] & 0x7f) << 14) |
    ((buf[8] & 0x7f) << 7) |
    (buf[9] & 0x7f);
  const limit = Math.min(buf.length, 10 + tagSize);

  let offset = 10;
  let title = '';
  let artist = '';
  let album = '';
  let year = '';
  let genre = '';
  let pictureDataUrl = '';
  let hasId3 = false;

  if (versionMajor === 3 || versionMajor === 4) {
    while (offset + 10 <= limit) {
      const id = String.fromCharCode(
        buf[offset],
        buf[offset + 1],
        buf[offset + 2],
        buf[offset + 3]
      );
      if (!/^[A-Z0-9]{4}$/.test(id)) break;

      const size =
        versionMajor === 4
          ? ((buf[offset + 4] & 0x7f) << 21) |
            ((buf[offset + 5] & 0x7f) << 14) |
            ((buf[offset + 6] & 0x7f) << 7) |
            (buf[offset + 7] & 0x7f)
          : (buf[offset + 4] << 24) |
            (buf[offset + 5] << 16) |
            (buf[offset + 6] << 8) |
            buf[offset + 7];

      offset += 10;
      if (size <= 0 || offset + size > limit) break;
      const frame = buf.subarray(offset, offset + size);
      offset += size;
      hasId3 = true;

      if (id === 'TIT2' && !title) title = decodeId3TextFrame(frame);
      else if ((id === 'TPE1' || id === 'TPE2') && !artist)
        artist = decodeId3TextFrame(frame);
      else if (id === 'TALB' && !album) album = decodeId3TextFrame(frame);
      else if ((id === 'TYER' || id === 'TDRC') && !year)
        year = decodeId3TextFrame(frame).slice(0, 4);
      else if (id === 'TCON' && !genre) genre = decodeId3TextFrame(frame);
      else if (id === 'APIC' && !pictureDataUrl && frame.length > 10) {
        const enc = frame[0];
        let cursor = 1;
        let mimeEnd = cursor;
        while (mimeEnd < frame.length && frame[mimeEnd] !== 0) mimeEnd++;
        const mime =
          new TextDecoder('latin1').decode(frame.subarray(cursor, mimeEnd)) ||
          'image/jpeg';
        cursor = mimeEnd + 2; // skip null + picture type
        if (enc === 1 || enc === 2) {
          while (
            cursor + 1 < frame.length &&
            !(frame[cursor] === 0 && frame[cursor + 1] === 0)
          ) {
            cursor += 2;
          }
          cursor += 2;
        } else {
          while (cursor < frame.length && frame[cursor] !== 0) cursor++;
          cursor += 1;
        }
        if (cursor < frame.length && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(mime)) {
          const imgBytes = frame.subarray(cursor);
          if (imgBytes.length > 0 && imgBytes.length <= 180000) {
            let bin = '';
            for (let i = 0; i < imgBytes.length; i++) {
              bin += String.fromCharCode(imgBytes[i]);
            }
            pictureDataUrl = `data:${mime};base64,${btoa(bin)}`;
          }
        }
      }
    }
  }

  return { title, artist, album, year, genre, pictureDataUrl, hasId3 };
}

function probeAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const timer = setTimeout(() => {
      audio.src = '';
      resolve(0);
    }, 5000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      audio.src = '';
      resolve(dur);
    };
    audio.onerror = () => {
      clearTimeout(timer);
      audio.src = '';
      resolve(0);
    };
    audio.src = url;
  });
}

export async function staticInspectAudioUrl(url: string): Promise<Id3InspectResult> {
  if (!isSafeBrowserPublicUrl(url)) {
    throw new Error('URL de audio inválida o no permitida.');
  }

  let title = '';
  let artist = '';
  let album = '';
  let year = '';
  let genre = '';
  let pictureDataUrl = '';
  let hasId3 = false;
  let mimeType = 'audio/mpeg';

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      headers: { Range: 'bytes=0-131071' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok || res.status === 206) {
      const ct = res.headers.get('content-type');
      if (ct && !ct.includes('text/html')) {
        mimeType = ct.split(';')[0].trim();
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      const parsed = parseBrowserId3v2(bytes);
      title = parsed.title;
      artist = parsed.artist;
      album = parsed.album;
      year = parsed.year;
      genre = parsed.genre;
      pictureDataUrl = parsed.pictureDataUrl;
      hasId3 = parsed.hasId3;
    }
  } catch {
    // CORS prevented header/Range inspection; fall back cleanly to <audio> metadata + filename
  }

  const duration = await probeAudioDuration(url);

  if (!title) {
    try {
      const u = new URL(url);
      const last = u.pathname.split('/').filter(Boolean).pop() || 'Pista MP3';
      title = cleanFileNameToTitle(last) || 'Pista sin título';
    } catch {
      title = 'Pista sin título';
    }
  }

  return {
    title: title || 'Pista sin título',
    artist: artist || 'Artista desconocido',
    album: album || 'Álbum desconocido',
    year,
    genre,
    codec: mimeType.replace('audio/', '').toUpperCase() || 'MP3',
    duration,
    mimeType,
    pictureDataUrl,
    hasId3,
  };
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
    if (parts.length === 1 && parts[0]) return decodeURIComponent(parts[0]);
  } catch {
    return null;
  }
  return null;
}

export async function staticSearchArchiveLibraries(
  query: string
): Promise<ArchiveSearchItem[]> {
  const cleanQ = query
    .replace(/[\x00-\x1f\x7f"\\(){}[\]:^~!*?+\-&|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  const queryText = cleanQ
    ? `(${cleanQ}) AND mediatype:(audio)`
    : 'mediatype:(audio) AND format:(MP3)';

  const params = new URLSearchParams({
    q: queryText,
    'fl[]': 'identifier',
    'sort[]': 'downloads desc',
    rows: '10',
    output: 'json',
  });
  const res = await fetch(
    `https://archive.org/advancedsearch.php?${params.toString()}&fl[]=title&fl[]=creator&fl[]=date&fl[]=downloads`
  );
  if (!res.ok) {
    throw new Error('Error buscando en Archive.org.');
  }
  const data = await res.json();
  const docs = Array.isArray(data?.response?.docs) ? data.response.docs : [];
  return docs.map((d: Record<string, unknown>) => {
    const id = String(d.identifier || '');
    return {
      identifier: id,
      title: normalizeString(d.title) || id,
      creator: normalizeString(d.creator) || 'Archive.org',
      year: normalizeString(d.date).slice(0, 4),
      coverUrl: `https://archive.org/services/img/${encodeURIComponent(id)}`,
      detailsUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
    };
  });
}

export async function staticInspectArchiveLibrary(
  input: string
): Promise<ArchiveInspectResponse> {
  const identifier = parseArchiveIdentifier(input);
  if (!identifier || !/^[a-zA-Z0-9._-]+$/.test(identifier)) {
    throw new Error(
      'URL o identificador de Archive.org inválido. Usa un enlace como https://archive.org/details/identificador'
    );
  }

  const res = await fetch(
    `https://archive.org/metadata/${encodeURIComponent(identifier)}`
  );
  if (!res.ok) {
    throw new Error(`Archive.org respondió HTTP ${res.status} para "${identifier}".`);
  }
  const data = await res.json();
  const meta = (data?.metadata || {}) as Record<string, unknown>;
  const libraryTitle = normalizeString(meta.title) || identifier;
  const creator =
    normalizeString(meta.creator) || normalizeString(meta.artist) || 'Archive.org';
  const libraryDescription = normalizeString(meta.description)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 380);
  const coverUrl = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;

  interface RawArchiveFile {
    name: string;
    format?: string;
    length?: string | number;
    title?: string;
    artist?: string;
    album?: string;
  }

  const files: RawArchiveFile[] = Array.isArray(data?.files) ? data.files : [];
  const byStem = new Map<string, RawArchiveFile>();
  for (const f of files) {
    if (!f.name || !/\.(mp3|ogg|flac|m4a|wav)$/i.test(f.name)) continue;
    const stem = f.name.replace(/\.[^.]+$/, '');
    const cur = byStem.get(stem);
    if (!cur || f.name.toLowerCase().endsWith('.mp3')) {
      byStem.set(stem, f);
    }
  }

  const selected = Array.from(byStem.values()).slice(0, MAX_ARCHIVE_TRACKS);
  const tracks: ArchiveExtractedTrack[] = selected.map((f) => {
    const encodedPath = f.name
      .split('/')
      .map((s) => encodeURIComponent(s))
      .join('/');
    const fileUrl = `https://archive.org/download/${encodeURIComponent(
      identifier
    )}/${encodedPath}`;
    const baseName = f.name.split('/').pop() || f.name;
    const lower = f.name.toLowerCase();
    const mimeType = lower.endsWith('.ogg')
      ? 'audio/ogg'
      : lower.endsWith('.flac')
      ? 'audio/flac'
      : lower.endsWith('.m4a')
      ? 'audio/mp4'
      : lower.endsWith('.wav')
      ? 'audio/wav'
      : 'audio/mpeg';

    return {
      title: normalizeString(f.title) || cleanFileNameToTitle(baseName) || 'Pista',
      artist: normalizeString(f.artist) || creator || 'Artista desconocido',
      album: normalizeString(f.album) || libraryTitle || 'Archive.org',
      albumArt: coverUrl,
      year: normalizeString(meta.date).slice(0, 4),
      genre: normalizeString(meta.subject),
      codec: f.format || 'MP3',
      sourceType: 'archive',
      sourceUrl: fileUrl,
      mimeType,
      duration: parseDurationString(f.length),
      hasId3: Boolean(f.title || f.artist || f.album),
    };
  });

  return {
    identifier,
    isCollection: normalizeString(meta.mediatype).toLowerCase() === 'collection',
    libraryTitle,
    libraryDescription,
    creator,
    coverUrl,
    tracks,
  };
}
