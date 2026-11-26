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

const blobUrlCache = new Map<string, string>();

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function extractDemoSlug(sourceUrl: string): string | null {
  const match = sourceUrl.match(/\/api\/demo-track\/([a-z0-9-]+)/i);
  return match ? match[1] : null;
}

export function synthesizeDemoWavBlobUrl(slugOrUrl: string): string {
  const slug = extractDemoSlug(slugOrUrl) || slugOrUrl.replace(/\.wav$/, '');
  const cached = blobUrlCache.get(slug);
  if (cached) return cached;

  const preset = DEMO_PRESETS[slug];
  if (!preset) return '';

  const sampleRate = 22050;
  const numChannels = 2;
  const bitsPerSample = 16;
  const totalSamples = Math.floor(sampleRate * preset.durationSec);
  const dataSize = totalSamples * numChannels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true);
  view.setUint16(32, numChannels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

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

    const lSample = Math.round(Math.max(-1, Math.min(1, leftVal)) * 32767);
    const rSample = Math.round(Math.max(-1, Math.min(1, rightVal)) * 32767);

    const offset = 44 + i * 4;
    view.setInt16(offset, lSample, true);
    view.setInt16(offset + 2, rSample, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  blobUrlCache.set(slug, url);
  return url;
}
