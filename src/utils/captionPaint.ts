import type { WordVisualSpec } from './captions.ts';

interface CaptionShadow {
  color: string;
  blurEm: number;
  offsetXEm?: number;
  offsetYEm?: number;
}

interface CaptionStroke {
  color: string;
  widthEm: number;
}

interface CaptionWordPaint {
  stroke?: CaptionStroke;
  shadows: readonly CaptionShadow[];
  underline?: WordVisualSpec['underline'];
}

export const CAPTION_DEPTH_OUTLINE = {
  stroke: { color: '#ffffffe6', widthEm: 0.042 },
  shadows: [{ color: '#000c', offsetYEm: 0.035, blurEm: 0.05 }],
};

export const CAPTION_DIFFERENCE_OUTLINE = {
  stroke: { color: '#09090b', widthEm: 0.085 },
  shadows: [{ color: '#ffffff70', offsetYEm: 0.015, blurEm: 0.035 }],
};

export const CAPTION_UNDERLINE = { offsetEm: 0.49, heightEm: 0.075, shadow: '#161116b3' };

const SOFT_SHADOW = [{ color: '#000d', blurEm: 0.22, offsetYEm: 0.07 }];
const OUTLINE = { color: '#000000', widthEm: 0.086 };
const HEAVY_OUTLINE = { ...OUTLINE, widthEm: 0.12 };
const HEX_COLOR = /^#[\da-f]{6}$/i;

export function isLightColor(hex: string): boolean {
  if (!HEX_COLOR.test(hex)) return false;
  const linear = (channel: number) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  const [red, green, blue] = [1, 3, 5].map(index => linear(parseInt(hex.slice(index, index + 2), 16) / 255));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179;
}

export function getCaptionContrastInk(backgroundColor: string): string {
  return isLightColor(backgroundColor) ? '#111111' : '#ffffff';
}

export function getCaptionGlow(color: string): CaptionShadow[] {
  const hex = HEX_COLOR.test(color);
  return [
    { color: '#000b', blurEm: 0.10, offsetYEm: 0.04 },
    { color: hex ? `${color}66` : color, blurEm: 0.42 },
    { color: hex ? `${color}d9` : color, blurEm: 0.15 },
  ];
}

export function getCaptionWordPaint(spec: WordVisualSpec, ink: string = spec.color): CaptionWordPaint {
  const stroke = spec.outlineColor ? { color: spec.outlineColor, widthEm: spec.outlineWidthEm ?? 0.1 }
    : spec.shadowMode === 'heavy-outline' ? HEAVY_OUTLINE
      : spec.shadowMode === 'outline' || spec.shadowMode === 'neon' ? OUTLINE : undefined;
  let shadows: readonly CaptionShadow[] = [];
  if (ink === 'transparent' && stroke) {
    shadows = CAPTION_DEPTH_OUTLINE.shadows;
  } else if (spec.shadowMode === 'soft' || spec.shadowMode === 'heavy-outline') {
    shadows = SOFT_SHADOW;
  } else if (spec.shadowMode === 'glow' || spec.shadowMode === 'neon') {
    shadows = getCaptionGlow(ink);
  }
  if (spec.glow && HEX_COLOR.test(ink)) {
    const { strength, spread } = spec.glow;
    const tint = (opacity: number) => `${ink}${Math.round(255 * strength * opacity).toString(16).padStart(2, '0')}`;
    shadows = [
      ...shadows,
      { color: tint(0.52), blurEm: spread * 1.25 },
      { color: tint(0.92), blurEm: spread * 0.38 },
    ];
  }
  return { stroke, shadows, underline: ink === 'transparent' ? undefined : spec.underline };
}

export function captionShadowCss(shadow: CaptionShadow): string {
  return `${shadow.offsetXEm ?? 0}em ${shadow.offsetYEm ?? 0}em ${shadow.blurEm}em ${shadow.color}`;
}

function getInkFillStops(progress: number) {
  const feather = 0.07;
  const edge = progress * (1 + feather) - feather;
  return { solid: edge, edge: edge + feather };
}

export function captionInkFillCss(baseInk: string, fill: NonNullable<WordVisualSpec['inkFill']>): string {
  const { solid, edge } = getInkFillStops(fill.progress);
  return `linear-gradient(to right, ${fill.color} ${solid * 100}%, ${baseInk} ${edge * 100}%)`;
}

const WIPE_FEATHER = 0.20;

function getWipeStops(progress: number) {
  // Let the feather travel past the last letter so it reaches full opacity before the mask lifts.
  const edge = 0.14 + (1 + WIPE_FEATHER - 0.14) * progress;
  return { solid: edge - WIPE_FEATHER, edge };
}

function getWipeDriftEm(progress: number, bleedEm: number) {
  // Let the solid paint travel through the right-hand halo before the mask lifts.
  return bleedEm * 0.5 * progress ** 2;
}

export function captionWipeCss(progress: number, bleedEm = 0): string {
  const { solid, edge } = getWipeStops(progress);
  if (bleedEm) {
    const drift = getWipeDriftEm(progress, bleedEm);
    // mask-size has more room on both sides. Keep the sweep anchored to the word itself.
    const stop = (fraction: number) => `calc(${fraction * 100}% + ${((0.5 - fraction) * bleedEm + drift).toFixed(4)}em)`;
    return `linear-gradient(to right, #000 ${stop(solid)}, transparent ${stop(edge)})`;
  }
  return `linear-gradient(to right, #000 ${solid * 100}%, transparent ${edge * 100}%)`;
}

export function drawWipedCaptionText(
  ctx: CanvasRenderingContext2D, scratch: CanvasRenderingContext2D, text: string, px: number, ink: string,
  paint: ReturnType<typeof getCaptionWordPaint>, progress: number, wordWidth: number,
  inkFill?: WordVisualSpec['inkFill'],
  drawBackground?: (context: CanvasRenderingContext2D) => void,
  bleedEm = 0,
) {
  scratch.clearRect(0, 0, scratch.canvas.width, scratch.canvas.height);
  scratch.save();
  scratch.setTransform(ctx.getTransform());
  scratch.font = ctx.font;
  scratch.textAlign = ctx.textAlign;
  scratch.textBaseline = ctx.textBaseline;
  scratch.globalAlpha = ctx.globalAlpha;
  drawBackground?.(scratch);
  drawCaptionText(scratch, text, px, ink, paint, inkFill);
  scratch.globalAlpha = 1;
  const { solid, edge } = getWipeStops(progress);
  const drift = getWipeDriftEm(progress, bleedEm) * px;
  const mask = scratch.createLinearGradient((solid - 0.5) * wordWidth + drift, 0, (edge - 0.5) * wordWidth + drift, 0);
  mask.addColorStop(0, '#000');
  mask.addColorStop(1, 'transparent');
  scratch.globalCompositeOperation = 'destination-in';
  scratch.fillStyle = mask;
  const padding = px * 2;
  scratch.fillRect(-wordWidth / 2 - padding, -padding, wordWidth + 2 * padding, 2 * padding);
  scratch.restore();

  ctx.save();
  ctx.resetTransform();
  ctx.globalAlpha = 1;
  ctx.drawImage(scratch.canvas, 0, 0);
  ctx.restore();
}

export function drawCaptionText(
  ctx: CanvasRenderingContext2D, text: string, px: number, ink: string,
  { stroke, shadows, underline }: CaptionWordPaint,
  inkFill?: WordVisualSpec['inkFill'],
) {
  const drawStroke = () => {
    if (!stroke) return;
    ctx.lineWidth = px * stroke.widthEm;
    ctx.strokeStyle = stroke.color;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, 0, 0);
  };
  const drawFill = () => {
    ctx.fillStyle = ink;
    ctx.fillText(text, 0, 0);
  };

  if (shadows.length) {
    const { a, b, c, d, e, f } = ctx.getTransform();
    const pixelEmX = px * Math.hypot(a, b);
    const pixelEmY = px * Math.hypot(c, d);
    const offset = ctx.canvas.width * 2;
    ctx.save();
    // The glyph is outside the frame, so each pass adds only its shadow.
    ctx.setTransform(a, b, c, d, e - offset, f);
    for (const shadow of shadows) {
      ctx.shadowColor = shadow.color;
      ctx.shadowBlur = Math.sqrt(pixelEmX * pixelEmY) * shadow.blurEm;
      ctx.shadowOffsetX = offset + pixelEmX * (shadow.offsetXEm ?? 0);
      ctx.shadowOffsetY = pixelEmY * (shadow.offsetYEm ?? 0);
      if (ink === 'transparent') drawStroke();
      else drawFill();
    }
    ctx.restore();
  }
  drawStroke();
  if (ink !== 'transparent') {
    if (inkFill) {
      const width = ctx.measureText(text).width;
      const { solid, edge } = getInkFillStops(inkFill.progress);
      const fill = ctx.createLinearGradient((solid - 0.5) * width, 0, (edge - 0.5) * width, 0);
      fill.addColorStop(0, inkFill.color);
      fill.addColorStop(1, ink);
      ctx.fillStyle = fill;
      ctx.fillText(text, 0, 0);
    } else drawFill();
  }
  if (underline && underline.progress > 0) {
    const width = ctx.measureText(text).width;
    const height = px * CAPTION_UNDERLINE.heightEm;
    ctx.save();
    ctx.fillStyle = underline.color;
    ctx.shadowColor = CAPTION_UNDERLINE.shadow;
    ctx.shadowBlur = px * 0.09;
    ctx.beginPath();
    ctx.roundRect(-width / 2, px * CAPTION_UNDERLINE.offsetEm, width * underline.progress, height, height / 2);
    ctx.fill();
    ctx.restore();
  }
}
