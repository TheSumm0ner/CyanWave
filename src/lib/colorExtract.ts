export interface AdaptiveTheme {
  isFallbackCyan: boolean;
  accent: string;
  accentHover: string;
  accentText: string;
  accentSecondary: string;
  onAccent: string;
  accentSoftBg: string;
  accentBorder: string;
  canvasBg: string;
  surfaceBg: string;
  recessedBg: string;
}

export const DEFAULT_CYAN_THEME: AdaptiveTheme = {
  isFallbackCyan: true,
  accent: '#22D3EE',
  accentHover: '#45E0F7',
  accentText: '#22D3EE',
  accentSecondary: '#0EA5E9',
  onAccent: '#06080B',
  accentSoftBg: 'rgba(34, 211, 238, 0.10)',
  accentBorder: 'rgba(34, 211, 238, 0.40)',
  canvasBg: '#06080B',
  surfaceBg: '#0B0E14',
  recessedBg: '#07090D',
};

const themeCache = new Map<string, AdaptiveTheme>();

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) {
    r1 = c;
    g1 = x;
  } else if (hn < 120) {
    r1 = x;
    g1 = c;
  } else if (hn < 180) {
    g1 = c;
    b1 = x;
  } else if (hn < 240) {
    g1 = x;
    b1 = c;
  } else if (hn < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('')}`;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(
  rgb1: [number, number, number],
  rgb2: [number, number, number]
): number {
  const l1 = relativeLuminance(rgb1[0], rgb1[1], rgb1[2]);
  const l2 = relativeLuminance(rgb2[0], rgb2[1], rgb2[2]);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Ensures extracted accent color achieves >= 4.8:1 contrast against our dark neutral surface (#0C0E13)
 * while keeping backgrounds strictly dark neutral so controls never bleed into the background.
 */
function buildAccessibleThemeFromHsl(
  hue: number,
  saturation: number,
  lightness: number,
  secondaryHue: number,
  secondarySat: number
): AdaptiveTheme {
  const surfaceRgb: [number, number, number] = [12, 14, 19]; // #0C0E13
  const darkInk: [number, number, number] = [8, 10, 14];
  const whiteInk: [number, number, number] = [250, 251, 253];

  const isMonochrome = saturation < 0.14;
  let targetS = isMonochrome ? 0.06 : Math.max(0.52, Math.min(0.92, saturation));
  let targetL = isMonochrome ? 0.86 : Math.max(0.52, Math.min(0.74, lightness));

  let accentRgb = hslToRgb(hue, targetS, targetL);
  let guard = 0;
  while (contrastRatio(accentRgb, surfaceRgb) < 5.0 && guard < 18) {
    targetL = Math.min(0.88, targetL + 0.03);
    accentRgb = hslToRgb(hue, targetS, targetL);
    guard += 1;
  }

  // Ensure clear contrast for button text/icon inside filled accent buttons
  const darkContrast = contrastRatio(accentRgb, darkInk);
  const whiteContrast = contrastRatio(accentRgb, whiteInk);
  const onAccent = darkContrast >= whiteContrast ? '#080A0E' : '#FAFBFD';

  const hoverRgb = hslToRgb(hue, targetS, Math.min(0.9, targetL + 0.07));
  const secRgb = hslToRgb(
    secondaryHue,
    isMonochrome ? 0.08 : Math.max(0.45, Math.min(0.85, secondarySat)),
    Math.max(0.56, Math.min(0.74, targetL))
  );

  const [ar, ag, ab] = accentRgb;

  return {
    isFallbackCyan: false,
    accent: rgbToHex(ar, ag, ab),
    accentHover: rgbToHex(hoverRgb[0], hoverRgb[1], hoverRgb[2]),
    accentText: rgbToHex(ar, ag, ab),
    accentSecondary: rgbToHex(secRgb[0], secRgb[1], secRgb[2]),
    onAccent,
    accentSoftBg: `rgba(${ar}, ${ag}, ${ab}, 0.11)`,
    accentBorder: `rgba(${ar}, ${ag}, ${ab}, 0.42)`,
    // Strictly neutral dark surfaces so background never mixes with control colors
    canvasBg: '#07080B',
    surfaceBg: '#0C0E13',
    recessedBg: '#080A0E',
  };
}

interface HueBucket {
  count: number;
  weightSum: number;
  hueX: number;
  hueY: number;
  satSum: number;
  litSum: number;
}

export async function extractThemeFromAlbumArt(
  imageSrc: string | undefined | null,
  defaultArtUrl: string
): Promise<AdaptiveTheme> {
  const cleanSrc = (imageSrc || '').trim();
  if (!cleanSrc || cleanSrc === defaultArtUrl) {
    return DEFAULT_CYAN_THEME;
  }

  const cached = themeCache.get(cleanSrc);
  if (cached) return cached;

  const computed = await new Promise<AdaptiveTheme>((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(cleanSrc)) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(DEFAULT_CYAN_THEME);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const NUM_BINS = 24;
        const buckets: HueBucket[] = Array.from({ length: NUM_BINS }, () => ({
          count: 0,
          weightSum: 0,
          hueX: 0,
          hueY: 0,
          satSum: 0,
          litSum: 0,
        }));

        let totalPixels = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [h, s, l] = rgbToHsl(r, g, b);
          totalPixels += 1;

          // Ignore near-black shadows, pure white highlights, and muddy grays
          if (l < 0.12 || l > 0.91 || s < 0.15) continue;

          const bin = Math.floor(h / (360 / NUM_BINS)) % NUM_BINS;
          // Favor prominent saturated midtones over washed-out tones
          const midFactor = 1 - Math.abs(l - 0.54) * 0.85;
          const weight = (0.3 + s * 1.9) * Math.max(0.25, midFactor);
          const rad = (h * Math.PI) / 180;

          const bucket = buckets[bin];
          bucket.count += 1;
          bucket.weightSum += weight;
          bucket.hueX += Math.cos(rad) * weight;
          bucket.hueY += Math.sin(rad) * weight;
          bucket.satSum += s * weight;
          bucket.litSum += l * weight;
        }

        const ranked = buckets
          .map((b, index) => ({ ...b, index }))
          .filter((b) => b.count >= Math.max(4, totalPixels * 0.008))
          .sort((a, b) => b.weightSum - a.weightSum);

        if (ranked.length === 0) {
          // Monochrome / neutral cover art -> crisp platinum/silver control accent on black
          const monoTheme = buildAccessibleThemeFromHsl(215, 0.06, 0.86, 215, 0.06);
          resolve(monoTheme);
          return;
        }

        const primary = ranked[0];
        const primaryHue =
          ((Math.atan2(primary.hueY, primary.hueX) * 180) / Math.PI + 360) % 360;
        const primarySat = primary.satSum / primary.weightSum;
        const primaryLit = primary.litSum / primary.weightSum;

        // Find a distinct secondary hue if present
        let secondaryHue = (primaryHue + 28) % 360;
        let secondarySat = primarySat;
        for (let i = 1; i < ranked.length; i += 1) {
          const cand = ranked[i];
          const candHue =
            ((Math.atan2(cand.hueY, cand.hueX) * 180) / Math.PI + 360) % 360;
          const delta = Math.abs(((candHue - primaryHue + 540) % 360) - 180);
          if (delta >= 32 && cand.weightSum >= primary.weightSum * 0.22) {
            secondaryHue = candHue;
            secondarySat = cand.satSum / cand.weightSum;
            break;
          }
        }

        const theme = buildAccessibleThemeFromHsl(
          primaryHue,
          primarySat,
          primaryLit,
          secondaryHue,
          secondarySat
        );
        resolve(theme);
      } catch {
        resolve(DEFAULT_CYAN_THEME);
      }
    };

    img.onerror = () => resolve(DEFAULT_CYAN_THEME);
    img.src = cleanSrc;
  });

  themeCache.set(cleanSrc, computed);
  return computed;
}
