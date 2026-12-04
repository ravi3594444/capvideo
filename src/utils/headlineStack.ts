export interface HeadlineSettings {
  supportColor: string;
  size: number;
  glow: number;
  spread: number;
  stroke: boolean;
  shadow: boolean;
}

export const HEADLINE_LIMITS = {
  size: { min: 140, max: 280 },
  glow: { min: 0, max: 100 },
  spread: { min: 15, max: 75 },
};

export const DEFAULT_HEADLINE_SETTINGS: HeadlineSettings = {
  supportColor: '#ffffff', size: 220, glow: 60, spread: 34, stroke: true, shadow: true,
};

export const HEADLINE_ACCENT_COLOR = '#aff585';
export const HEADLINE_PHRASE_WORDS = 10;
export const HEADLINE_PAUSE_SECONDS = 0.42;
export const HEADLINE_WORD_PADDING = 0.04;
export const HEADLINE_FRAME_FILL = 0.93;
export const HEADLINE_SUPPORT_SCALE = 0.74;
export const HEADLINE_MIN_SUPPORT_SCALE = 0.60;
export const HEADLINE_PAUSE_HOLD = 0.32;
export const HEADLINE_WIPE_BLEED_EM = 1.7;
export const HEADLINE_SAMPLE_TEXT = 'Make a little progress every day.';

export function createHeadlineBackdropSampler() {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 8;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let lastVideo: HTMLVideoElement | undefined;
  let lastSample = '';
  let light = 0;

  return (video: HTMLVideoElement, width: number, height: number, anchor: number, origin: number) => {
    if (!ctx || video.readyState < 2 || video.seeking || !width || !height || !video.videoWidth || !video.videoHeight) return light;
    const key = `${video.currentSrc}|${Math.floor(video.currentTime * 8)}|${width / height}|${anchor}|${origin}`;
    if (video === lastVideo && key === lastSample) return light;
    lastVideo = video;
    lastSample = key;

    // Sample the caption area inside the same cover crop used by preview and export.
    const zoom = Math.max(width / video.videoWidth, height / video.videoHeight);
    const croppedWidth = width / zoom;
    const croppedHeight = height / zoom;
    const top = Math.min(0.76, Math.max(0, anchor - (0.04 + 0.2 * origin)));
    try {
      ctx.drawImage(video, (video.videoWidth - croppedWidth) / 2 + croppedWidth * 0.17,
        (video.videoHeight - croppedHeight) / 2 + croppedHeight * top,
        croppedWidth * 0.66, croppedHeight * 0.24, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let total = 0;
      let bright = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const luma = (pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722) / 255;
        total += luma;
        if (luma > 0.65) bright++;
      }
      const count = pixels.length / 4;
      light = Math.min(1, Math.max(0, (total / count - 0.24) / 0.56 + (bright / count) * 0.24));
    } catch {
      // Local imports are readable. Keep the normal paint if a source forbids pixel access.
      light = 0;
    }
    return light;
  };
}

export function readHeadlineSettings(value: unknown): HeadlineSettings | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { supportColor, size, glow, spread, stroke, shadow } = value as Partial<HeadlineSettings>;
  const inRange = (number: unknown, { min, max }: { min: number; max: number }): number is number =>
    typeof number === 'number' && Number.isInteger(number) && number >= min && number <= max;
  if (
    Object.keys(value).length !== 6 || typeof supportColor !== 'string' || !/^#[\da-f]{6}$/i.test(supportColor)
    || !inRange(size, HEADLINE_LIMITS.size) || !inRange(glow, HEADLINE_LIMITS.glow) || !inRange(spread, HEADLINE_LIMITS.spread)
    || typeof stroke !== 'boolean' || typeof shadow !== 'boolean'
  ) return undefined;
  return { supportColor, size, glow, spread, stroke, shadow };
}
