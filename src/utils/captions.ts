import { getCaptionWords, validateEmphasis, type CaptionEmphasis, type EmphasisRole } from '../../shared/captionEmphasis.ts';
import { CONTEXT_PRESET_PACKS, getContextWordSpec, usesContextEmphasis } from './contextLooks.ts';
import { getCaptionContrastInk, isLightColor } from './captionPaint.ts';
import { DEFAULT_HEADLINE_SETTINGS, HEADLINE_PAUSE_SECONDS, HEADLINE_PHRASE_WORDS, HEADLINE_WORD_PADDING, type HeadlineSettings } from './headlineStack.ts';

export type AspectRatio = 'r916' | 'r11' | 'r169';
export type CaptionStyle =
  | 'st-minimal'
  | 'st-editorial'
  | 'st-cinema'
  | 'st-classic'
  | 'st-font-switch'
  | 'st-font-snap'
  | 'st-kinetic-mix'
  | 'st-typewriter'
  | 'st-hormozi'
  | 'st-highlight'
  | 'st-pop'
  | 'st-cycle'
  | 'st-karaoke'
  | 'st-bounce'
  | 'st-neon'
  | 'st-behind-subject'
  | 'st-hero-moment'
  | 'st-headline-stack';

export type CaptionFont = 'manrope' | 'system' | 'editorial' | 'impact' | 'mono';
export type CaptionPosition = 'pos-bottom' | 'pos-third' | 'pos-centre';

export type RevealMode = 'karaoke' | 'build' | 'flash' | 'pop' | 'spotlight';
export type EntranceEffect =
  | 'none'
  | 'fadeIn'
  | 'scaleUp'
  | 'bounce'
  | 'glitch'
  | 'typewriter'
  | 'scramble'
  | 'flipUp'
  | 'wave'
  | 'neonPulse'
  | 'maskSlide';
export type WordsPerPage = 'auto' | '2' | '3' | '4';
export type PageLayoutMode = 'replace' | 'stack';
export type CaptionBlendMode = 'normal' | 'difference';

export interface CaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  keyWords?: string[];
  // Offsets within the cue, as fractions of its duration, so retiming moves the words with it.
  wordTiming?: WordTokenTimed[];
}

export interface CaptionRenderCue extends CaptionCue {
  sourceByWord?: CaptionCue[];
}

export const STYLE_PREVIEW_SAMPLE: CaptionCue = {
  id: 'preview_demo',
  start: 0,
  end: 2,
  text: 'Make every word count',
};

export interface StyleConfig {
  style: CaptionStyle;
  fontFamily: CaptionFont;
  position: CaptionPosition;
  accentColor: string;
  fontSize: number;
  textHeight?: number;
  verticalPosition?: number;
  wordSpacing?: number;
  revealMode?: RevealMode;
  effect?: EntranceEffect;
  wordsPerPage?: WordsPerPage;
  pageLayout?: PageLayoutMode;
  spotlightAuto?: boolean;
  blendMode?: CaptionBlendMode;
  headline?: HeadlineSettings;
}

export const TEXT_HEIGHT = { min: 60, max: 180, normal: 100 };

export function clampTextHeight(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(TEXT_HEIGHT.max, Math.max(TEXT_HEIGHT.min, value)))
    : TEXT_HEIGHT.normal;
}

export function clampVerticalPosition(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(100, Math.max(0, value)))
    : undefined;
}

export function getCaptionPlacement(config: Pick<StyleConfig, 'position' | 'verticalPosition'> & Partial<Pick<StyleConfig, 'style'>>) {
  const verticalPosition = clampVerticalPosition(config.verticalPosition);
  if (verticalPosition !== undefined) {
    const origin = verticalPosition / 100;
    return { anchor: 0.06 + 0.88 * origin, origin, safeHeight: 0.88 };
  }
  if (config.position === 'pos-centre') {
    return config.style === 'st-behind-subject'
      ? { anchor: 0.32, origin: 0.5, safeHeight: 0.52, followSubject: true }
      : { anchor: 0.5, origin: 0.5, safeHeight: 0.92 };
  }
  if (config.position === 'pos-third') return { anchor: config.style === 'st-headline-stack' ? 0.66 : 0.74, origin: 1, safeHeight: 0.72 };
  return { anchor: 0.94, origin: 1, safeHeight: 0.92 };
}

export function getCaptionFit(
  contentWidth: number, contentHeight: number, safeWidth: number, safeHeight: number, heightScale: number,
) {
  const heightFit = safeHeight / Math.max(1, contentHeight);
  const x = Math.min(1, safeWidth / Math.max(1, contentWidth), heightFit);
  return { x, y: Math.min(x * heightScale, heightFit) };
}

export function clampWordSpacing(val: unknown): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return 0.26;
  return Math.round(Math.max(0.06, Math.min(0.9, num)) * 100) / 100;
}

export interface TimedWord {
  word?: string;
  punctuated_word?: string;
  text?: string;
  start: number;
  end: number;
}

export interface TimedSegment {
  text?: string;
  start: number;
  end: number;
}

export const CAP_PALETTE = [
  '#ffd60a',
  '#ff5d8f',
  '#22d3ee',
  '#a3e635',
  '#fb923c',
  '#c084fc',
];

export const DEFAULT_STYLE_CONFIG: StyleConfig = {
  style: 'st-highlight',
  fontFamily: 'manrope',
  position: 'pos-bottom',
  accentColor: '#ffd60a',
  fontSize: 22,
  wordSpacing: 0.26,
  revealMode: 'karaoke',
  effect: 'scaleUp',
  wordsPerPage: 'auto',
  pageLayout: 'replace',
  spotlightAuto: true,
  blendMode: 'normal',
};

export interface CaptionFontOption {
  id: CaptionFont;
  label: string;
  desc: string;
  cssFamily: string;
}

export const CAPTION_FONT_OPTIONS: CaptionFontOption[] = [
  {
    id: 'manrope',
    label: 'Manrope Sans',
    desc: 'Clean modern sans',
    cssFamily: '"Manrope", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'system',
    label: 'Simple Normal',
    desc: 'Standard system UI font',
    cssFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: 'editorial',
    label: 'Editorial Serif',
    desc: 'Playfair Display serif',
    cssFamily: '"Playfair Display", Georgia, serif',
  },
  {
    id: 'impact',
    label: 'Condensed Impact',
    desc: 'Oswald bold display',
    cssFamily: '"Oswald", Impact, sans-serif',
  },
  {
    id: 'mono',
    label: 'Technical Mono',
    desc: 'JetBrains Mono',
    cssFamily: '"JetBrains Mono", ui-monospace, monospace',
  },
];

export function getCaptionFontStack(font: CaptionFont | undefined): string {
  const match = CAPTION_FONT_OPTIONS.find((f) => f.id === font);
  return match ? match.cssFamily : CAPTION_FONT_OPTIONS[0].cssFamily;
}

export type CaptionStyleCategory = 'simple' | 'font-switch' | 'creator';

export interface CaptionStyleMeta {
  id: CaptionStyle;
  category: CaptionStyleCategory;
  label: string;
  desc: string;
  noBackground?: boolean;
  defaultReveal: RevealMode;
  defaultEffect: EntranceEffect;
  defaultFont?: CaptionFont;
}

export const CAPTION_STYLE_CATALOG: CaptionStyleMeta[] = [
  {
    id: 'st-behind-subject',
    category: 'creator',
    label: 'Behind Subject',
    desc: 'Oversized text drifts behind the person in the video',
    noBackground: true,
    defaultReveal: 'flash',
    defaultEffect: 'none',
    defaultFont: 'impact',
  },
  {
    id: 'st-hero-moment',
    category: 'creator',
    label: 'Hero Moment',
    desc: 'The whole phrase grows together on an emphasized word',
    noBackground: true,
    defaultReveal: 'flash',
    defaultEffect: 'none',
    defaultFont: 'manrope',
  },
  {
    id: 'st-headline-stack',
    category: 'creator',
    label: 'Headline Stack',
    desc: 'Spoken phrases build around a glowing keyword',
    noBackground: true,
    defaultReveal: 'spotlight',
    defaultEffect: 'maskSlide',
    defaultFont: 'manrope',
  },
  {
    id: 'st-minimal',
    category: 'simple',
    label: 'Clean Normal',
    desc: 'Simple font, zero background color',
    noBackground: true,
    defaultReveal: 'flash',
    defaultEffect: 'fadeIn',
  },
  {
    id: 'st-editorial',
    category: 'simple',
    label: 'Editorial Serif',
    desc: 'Graceful serif, subtle italic pulse',
    noBackground: true,
    defaultReveal: 'spotlight',
    defaultEffect: 'fadeIn',
    defaultFont: 'editorial',
  },
  {
    id: 'st-cinema',
    category: 'simple',
    label: 'Cinema Matte',
    desc: 'Readable full-line translucent subtitle bar',
    defaultReveal: 'flash',
    defaultEffect: 'fadeIn',
  },
  {
    id: 'st-classic',
    category: 'simple',
    label: 'Classic Outline',
    desc: 'Crisp white outline with yellow spoken cue',
    defaultReveal: 'karaoke',
    defaultEffect: 'none',
  },
  {
    id: 'st-font-switch',
    category: 'font-switch',
    label: 'Serif Switch',
    desc: 'Key words stand out in italic serif',
    noBackground: true,
    defaultReveal: 'spotlight',
    defaultEffect: 'scaleUp',
  },
  {
    id: 'st-font-snap',
    category: 'font-switch',
    label: 'Impact Switch',
    desc: 'Key words stand out in condensed uppercase',
    noBackground: true,
    defaultReveal: 'spotlight',
    defaultEffect: 'scaleUp',
  },
  {
    id: 'st-kinetic-mix',
    category: 'font-switch',
    label: 'Kinetic Trio',
    desc: 'Words alternate serif italic & mono at each beat',
    noBackground: true,
    defaultReveal: 'build',
    defaultEffect: 'bounce',
  },
  {
    id: 'st-typewriter',
    category: 'font-switch',
    label: 'Typewriter Reveal',
    desc: 'Monospace progressive reveal as words play',
    defaultReveal: 'build',
    defaultEffect: 'typewriter',
    defaultFont: 'mono',
  },
  {
    id: 'st-hormozi',
    category: 'creator',
    label: 'Condensed Punch',
    desc: 'Heavy uppercase condensed display + scale punch',
    noBackground: true,
    defaultReveal: 'flash',
    defaultEffect: 'scaleUp',
    defaultFont: 'impact',
  },
  {
    id: 'st-highlight',
    category: 'creator',
    label: 'Word Highlight',
    desc: 'Spoken word pops inside a bright yellow box',
    defaultReveal: 'karaoke',
    defaultEffect: 'scaleUp',
  },
  {
    id: 'st-pop',
    category: 'creator',
    label: 'One-Word Pop',
    desc: 'Punches one spoken word center-beat at a time',
    noBackground: true,
    defaultReveal: 'pop',
    defaultEffect: 'scaleUp',
  },
  {
    id: 'st-cycle',
    category: 'creator',
    label: 'Colour Cycle',
    desc: 'Each word cycles through bright palette colors',
    defaultReveal: 'build',
    defaultEffect: 'bounce',
  },
  {
    id: 'st-karaoke',
    category: 'creator',
    label: 'Karaoke Fill',
    desc: 'Sing-along progress fill as words play',
    defaultReveal: 'karaoke',
    defaultEffect: 'fadeIn',
  },
  {
    id: 'st-bounce',
    category: 'creator',
    label: 'Elastic Bounce',
    desc: 'Dynamic upward bounce & tilt on spoken word',
    noBackground: true,
    defaultReveal: 'karaoke',
    defaultEffect: 'bounce',
  },
  {
    id: 'st-neon',
    category: 'creator',
    label: 'Neon Pulse',
    desc: 'Luminous accent with a gentle pulse on the spoken beat',
    noBackground: true,
    defaultReveal: 'spotlight',
    defaultEffect: 'neonPulse',
  },
];

export type PresetIntent = 'clean' | 'social' | 'expressive' | 'context';

export interface CuratedPresetPack {
  id: string;
  label: string;
  subtitle: string;
  intent: PresetIntent;
  sampleText: string;
  featured?: boolean;
  apply: Partial<StyleConfig>;
}

export const CURATED_PRESET_PACKS: CuratedPresetPack[] = [
  ...CONTEXT_PRESET_PACKS,
  {
    id: 'pack-broadcast',
    label: 'Broadcast',
    subtitle: 'Steady white subtitles on a charcoal matte',
    intent: 'clean',
    sampleText: 'Here’s the story.',
    featured: true,
    apply: { style: 'st-cinema', fontFamily: 'manrope', position: 'pos-bottom', revealMode: 'flash', effect: 'fadeIn', wordsPerPage: '4', pageLayout: 'replace', fontSize: 22, accentColor: '#161a22', wordSpacing: 0.19, spotlightAuto: false },
  },
  {
    id: 'pack-field-notes',
    label: 'Field Notes',
    subtitle: 'Monospace text types onto a rust-coloured matte',
    intent: 'clean',
    sampleText: 'Field log.',
    featured: true,
    apply: {
      style: 'st-cinema',
      fontFamily: 'mono',
      position: 'pos-bottom',
      revealMode: 'build',
      effect: 'typewriter',
      wordsPerPage: '4',
      fontSize: 21,
      accentColor: '#4a261b',
      wordSpacing: 0.22,
      spotlightAuto: false,
    },
  },
  {
    id: 'pack-candy-wave',
    label: 'Candy Wave',
    subtitle: 'Rainbow words sway as a dark highlight follows the speaker',
    intent: 'social',
    sampleText: 'Keep it fun.',
    featured: true,
    apply: {
      style: 'st-cycle',
      fontFamily: 'manrope',
      position: 'pos-third',
      revealMode: 'karaoke',
      effect: 'wave',
      wordsPerPage: '3',
      fontSize: 25,
      wordSpacing: 0.22,
      spotlightAuto: false,
    },
  },
  {
    id: 'pack-type-remix',
    label: 'Type Remix',
    subtitle: 'Spoken words bounce between italic serif and mono capitals',
    intent: 'expressive',
    sampleText: 'Mix it up.',
    featured: true,
    apply: {
      style: 'st-kinetic-mix',
      fontFamily: 'system',
      position: 'pos-third',
      revealMode: 'flash',
      effect: 'bounce',
      wordsPerPage: '3',
      fontSize: 24,
      accentColor: '#ffc6a9',
      wordSpacing: 0.22,
      spotlightAuto: false,
    },
  },
  {
    id: 'pack-signal-highlight',
    label: 'Signal Highlight',
    subtitle: 'A warm pill tracks the word being spoken',
    intent: 'social',
    sampleText: 'Make words count.',
    apply: { style: 'st-highlight', fontFamily: 'manrope', position: 'pos-third', revealMode: 'karaoke', effect: 'scaleUp', wordsPerPage: '3', pageLayout: 'replace', fontSize: 26, accentColor: '#ffdc75', wordSpacing: 0.2 },
  },
  {
    id: 'pack-press-card',
    label: 'Press Card',
    subtitle: 'Dark serif lettering on an ivory title strip',
    intent: 'expressive',
    sampleText: 'A closer look.',
    apply: { style: 'st-editorial', fontFamily: 'editorial', position: 'pos-third', revealMode: 'flash', effect: 'maskSlide', wordsPerPage: '4', pageLayout: 'replace', fontSize: 25, accentColor: '#f5e9d4', wordSpacing: 0.2, spotlightAuto: false },
  },
  {
    id: 'pack-heavy-outline',
    label: 'Heavy Outline',
    subtitle: 'Condensed uppercase with a thick black edge',
    intent: 'social',
    sampleText: 'START RIGHT HERE',
    apply: { style: 'st-hormozi', fontFamily: 'impact', position: 'pos-third', revealMode: 'flash', effect: 'none', wordsPerPage: '3', pageLayout: 'replace', fontSize: 28, accentColor: '#ffffff', wordSpacing: 0.18, spotlightAuto: false },
  },
  {
    id: 'pack-conversation',
    label: 'Conversation',
    subtitle: 'Soft teal behind calm, sentence-case dialogue',
    intent: 'clean',
    sampleText: 'Tell me more.',
    apply: { style: 'st-cinema', fontFamily: 'system', position: 'pos-bottom', revealMode: 'flash', effect: 'none', wordsPerPage: '4', pageLayout: 'replace', fontSize: 21, accentColor: '#104a44', wordSpacing: 0.17, spotlightAuto: false },
  },
  {
    id: 'pack-neon-club',
    label: 'Neon Club',
    subtitle: 'Pulsing neon colour in a crisp mono face',
    intent: 'expressive',
    sampleText: 'Meet after dark.',
    apply: { style: 'st-neon', fontFamily: 'mono', position: 'pos-third', revealMode: 'spotlight', effect: 'neonPulse', wordsPerPage: '3', pageLayout: 'replace', fontSize: 25, accentColor: '#90fbe1', wordSpacing: 0.22 },
  },
  {
    id: 'pack-behind-subject',
    label: 'Behind Subject',
    subtitle: 'Oversized captions drift behind the person',
    intent: 'expressive',
    sampleText: 'Step into focus.',
    apply: { style: 'st-behind-subject', fontFamily: 'impact', position: 'pos-centre', fontSize: 34, revealMode: 'flash', effect: 'none', pageLayout: 'replace', blendMode: 'normal', accentColor: '#e7fa69' },
  },
  {
    id: 'pack-hero-moment',
    label: 'Hero Moment',
    subtitle: 'Punch in on the whole phrase at a key word',
    intent: 'expressive',
    sampleText: 'This changes everything.',
    apply: { style: 'st-hero-moment', fontFamily: 'manrope', position: 'pos-centre', fontSize: 28, revealMode: 'flash', effect: 'none', pageLayout: 'replace', blendMode: 'normal', accentColor: '#fff279' },
  },
  {
    id: 'pack-mrbeast',
    label: 'Punch Cut',
    subtitle: 'Short phrases, with one bright word on the beat',
    intent: 'social',
    sampleText: 'MAKE IT BIG',
    apply: {
      style: 'st-hormozi',
      fontFamily: 'impact',
      revealMode: 'flash',
      effect: 'scaleUp',
      wordsPerPage: '3',
      spotlightAuto: true,
      blendMode: 'normal',
      accentColor: '#ffd60a',
      fontSize: 25,
      wordSpacing: 0.18,
    },
  },
  {
    id: 'pack-spotlight',
    label: 'Spotlight Serif',
    subtitle: 'A warm serif accent with a hand-drawn underline on the spoken beat',
    intent: 'expressive',
    sampleText: 'Find the detail.',
    apply: {
      style: 'st-font-switch',
      fontFamily: 'manrope',
      revealMode: 'spotlight',
      effect: 'fadeIn',
      wordsPerPage: '4',
      spotlightAuto: true,
      blendMode: 'normal',
      accentColor: '#ffc592',
      fontSize: 24,
    },
  },
  {
    id: 'pack-pop-word',
    label: 'One-Word Bounce',
    subtitle: 'Rapid centered single-word kinetic hook',
    intent: 'social',
    sampleText: 'Say it louder.',
    apply: {
      style: 'st-pop',
      fontFamily: 'impact',
      revealMode: 'pop',
      effect: 'bounce',
      wordsPerPage: '3',
      spotlightAuto: true,
      blendMode: 'normal',
      accentColor: '#a3e635',
      fontSize: 30,
    },
  },
  {
    id: 'pack-editorial',
    label: 'Editorial Clean',
    subtitle: 'Clean text with the previous phrase above it',
    intent: 'clean',
    sampleText: 'Let me explain.',
    apply: {
      style: 'st-minimal',
      fontFamily: 'manrope',
      revealMode: 'flash',
      effect: 'maskSlide',
      wordsPerPage: '4',
      pageLayout: 'stack',
      spotlightAuto: false,
      blendMode: 'normal',
      fontSize: 21,
    },
  },
  {
    id: 'pack-difference',
    label: 'Difference Invert',
    subtitle: 'Inverts colors over bright footage automatically',
    intent: 'expressive',
    sampleText: 'Turn it around.',
    apply: {
      style: 'st-hormozi',
      fontFamily: 'impact',
      revealMode: 'flash',
      effect: 'scaleUp',
      wordsPerPage: '3',
      spotlightAuto: true,
      blendMode: 'difference',
      accentColor: '#ffffff',
      fontSize: 26,
    },
  },
  {
    id: 'pack-cyber',
    label: 'Glitch Decode',
    subtitle: 'RGB split reveal in crisp monospace',
    intent: 'expressive',
    sampleText: 'Trace the signal.',
    apply: {
      style: 'st-typewriter',
      fontFamily: 'mono',
      revealMode: 'build',
      effect: 'glitch',
      wordsPerPage: '4',
      spotlightAuto: true,
      blendMode: 'normal',
      accentColor: '#22d3ee',
      fontSize: 22,
    },
  },
  {
    id: 'pack-color-spotlight',
    label: 'Color Spotlight',
    subtitle: 'One accent draws the eye while the words stay the same size',
    intent: 'social',
    sampleText: 'Focus on progress.',
    apply: { position: 'pos-third', style: 'st-minimal', fontFamily: 'manrope', revealMode: 'spotlight', effect: 'none', fontSize: 23, accentColor: '#bcf57a', wordSpacing: 0.2 },
  },
  {
    id: 'pack-quiet-reveal',
    label: 'Quiet Reveal',
    subtitle: 'White text builds one spoken word at a time',
    intent: 'clean',
    sampleText: 'Give it time.',
    apply: { position: 'pos-third', style: 'st-minimal', fontFamily: 'manrope', revealMode: 'build', effect: 'fadeIn', fontSize: 21, wordSpacing: 0.21 },
  },
  {
    id: 'pack-headline-beat',
    label: 'Headline Beat',
    subtitle: 'A larger keyword anchors a short phrase',
    intent: 'social',
    sampleText: 'Start with clarity.',
    apply: { position: 'pos-third', style: 'st-minimal', fontFamily: 'manrope', revealMode: 'flash', effect: 'scaleUp', fontSize: 23, accentColor: '#ffffff' },
  },
  {
    id: 'pack-comic-beat',
    label: 'Comic Pop',
    subtitle: 'Violet letters with a white outline',
    intent: 'social',
    sampleText: 'One more time.',
    apply: { style: 'st-pop', fontFamily: 'impact', revealMode: 'pop', effect: 'flipUp', fontSize: 28, accentColor: '#ad92ff', position: 'pos-third' },
  },
  {
    id: 'pack-amber-stack',
    label: 'Amber Stack',
    subtitle: 'A condensed, amber headline',
    intent: 'social',
    sampleText: 'Take the leap.',
    apply: { position: 'pos-third', style: 'st-hormozi', fontFamily: 'impact', revealMode: 'flash', effect: 'maskSlide', fontSize: 22, accentColor: '#ffbc61' },
  },
  {
    id: 'pack-electric-blue',
    label: 'Electric Blue',
    subtitle: 'Cool-blue emphasis with a slight wave',
    intent: 'expressive',
    sampleText: 'Catch the current.',
    apply: { position: 'pos-third', style: 'st-font-snap', fontFamily: 'impact', revealMode: 'flash', effect: 'wave', fontSize: 22, accentColor: '#74c8ff' },
  },
  {
    id: 'pack-lavender-note',
    label: 'Lavender Note',
    subtitle: 'A soft pill on the key word as it is spoken',
    intent: 'social',
    sampleText: 'Remember this part.',
    apply: { position: 'pos-third', style: 'st-highlight', fontFamily: 'manrope', revealMode: 'karaoke', effect: 'fadeIn', fontSize: 21, accentColor: '#d3c1fd', wordSpacing: 0.2 },
  },
  {
    id: 'pack-white-label',
    label: 'White Label',
    subtitle: 'Dark text on a clean white strip',
    intent: 'clean',
    sampleText: 'A brief note.',
    apply: { position: 'pos-third', style: 'st-minimal', fontFamily: 'mono', revealMode: 'flash', effect: 'flipUp', fontSize: 19, accentColor: '#222222' },
  },
  {
    id: 'pack-red-stamp',
    label: 'Red Stamp',
    subtitle: 'A red tag that lands on each beat',
    intent: 'social',
    sampleText: 'Ready set go.',
    apply: { position: 'pos-third', style: 'st-typewriter', fontFamily: 'mono', revealMode: 'pop', effect: 'flipUp', fontSize: 24, accentColor: '#e23652' },
  },
  {
    id: 'pack-marker-mix',
    label: 'Marker Notes',
    subtitle: 'Clean spoken words build into a handwritten accent',
    intent: 'expressive',
    sampleText: 'Small wins add up.',
    apply: { position: 'pos-third', style: 'st-kinetic-mix', fontFamily: 'manrope', revealMode: 'build', effect: 'wave', fontSize: 26, wordSpacing: 0.19, accentColor: '#cfeb8d' },
  },
  {
    id: 'pack-dispatch',
    label: 'Dispatch',
    subtitle: 'An orange tag appears on the key word',
    intent: 'social',
    sampleText: 'Direct from here.',
    apply: { position: 'pos-third', style: 'st-highlight', fontFamily: 'mono', revealMode: 'karaoke', effect: 'maskSlide', fontSize: 20, accentColor: '#ffbf97' },
  },
  {
    id: 'pack-editorial-strip',
    label: 'Editorial Strip',
    subtitle: 'Cream serif lettering on a red masthead',
    intent: 'expressive',
    sampleText: 'The opening scene.',
    apply: { position: 'pos-third', style: 'st-editorial', fontFamily: 'editorial', revealMode: 'flash', effect: 'maskSlide', fontSize: 24, accentColor: '#9d2438' },
  },
];

export function getCaptionPresetStyle(preset: CuratedPresetPack, textHeight?: number): StyleConfig {
  return { ...DEFAULT_STYLE_CONFIG, textHeight, ...preset.apply };
}

export const REVEAL_MODE_OPTIONS: { id: RevealMode; label: string; desc: string }[] = [
  { id: 'karaoke', label: 'Karaoke', desc: 'Full line visible with the spoken word emphasized' },
  { id: 'spotlight', label: 'Spotlight', desc: 'Accent on key words; motion depends on the entrance effect' },
  { id: 'build', label: 'Build', desc: 'Words reveal progressively left-to-right' },
  { id: 'flash', label: 'Flash', desc: 'Whole short phrase hits cleanly at once' },
  { id: 'pop', label: 'One-Word', desc: 'Single spoken word centered on the beat' },
];

export const ENTRANCE_EFFECT_OPTIONS: { id: EntranceEffect; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'fadeIn', label: 'Fade in' },
  { id: 'scaleUp', label: 'Scale punch' },
  { id: 'bounce', label: 'Elastic bounce' },
  { id: 'maskSlide', label: 'Mask slide' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'scramble', label: 'Scramble decode' },
  { id: 'glitch', label: 'Glitch RGB' },
  { id: 'flipUp', label: 'Flip up' },
  { id: 'wave', label: 'Sine wave' },
  { id: 'neonPulse', label: 'Neon pulse' },
];

const DEPTH_DRIFT = 0.05;
const HERO_PUNCH = 0.48;

function captionBeat(elapsed: number, duration: number) {
  const progress = Math.max(0, Math.min(1, elapsed / Math.max(0.001, duration)));
  return Math.sin(Math.PI * progress) ** 2;
}

export function getCaptionBlockMotion(
  style: CaptionStyle, cue: CaptionCue, time: number, spotlightAuto = true,
) {
  if (style !== 'st-behind-subject' && style !== 'st-hero-moment') {
    return { fontScale: 1, blockScale: 1, shift: 0 };
  }

  const cueProgress = Math.max(0, Math.min(1, (time - cue.start) / Math.max(0.1, cue.end - cue.start)));
  if (style === 'st-behind-subject') {
    return { fontScale: 1.95, blockScale: 1, shift: DEPTH_DRIFT * (1 - 2 * cueProgress) };
  }

  const words = getCaptionWords(cue.text);
  const clock = getCaptionWordClock(cue, time, words);
  const punch = getCaptionEmphasis(cue, spotlightAuto).some(pick => pick.index === clock.index)
    ? captionBeat(clock.elapsed, Math.min(0.36, clock.interval)) : 0;
  return { fontScale: 1.2, blockScale: 1 + HERO_PUNCH * punch, shift: 0 };
}

export function resolveEffectiveReveal(config: StyleConfig): RevealMode {
  if (config.style === 'st-headline-stack') return 'spotlight';
  if (config.revealMode) return config.revealMode;
  return CAPTION_STYLE_CATALOG.find((s) => s.id === config.style)?.defaultReveal ?? 'karaoke';
}

export function resolveEffectiveEffect(config: StyleConfig): EntranceEffect {
  if (config.style === 'st-headline-stack') {
    return config.effect === 'none' || config.effect === 'fadeIn' ? config.effect : 'maskSlide';
  }
  if (config.effect) return config.effect;
  return CAPTION_STYLE_CATALOG.find((s) => s.id === config.style)?.defaultEffect ?? 'scaleUp';
}

function getEditorialTreatment(style: CaptionStyle, effect: EntranceEffect, reveal: RevealMode) {
  if (style === 'st-font-switch' && effect === 'fadeIn' && reveal === 'spotlight') return 'underline';
  if (style === 'st-kinetic-mix' && effect === 'wave') return 'marker';
  return null;
}

export interface CaptionContainerSpec {
  hasFullLineBackdrop: boolean;
  backdropColor: string | null;
  backdropRadiusEm: number;
}

export function getCaptionContainerSpec(style: CaptionStyle, effect?: EntranceEffect, accentColor?: string): CaptionContainerSpec {
  const hasDarkTint = style === 'st-cinema' && accentColor && /^#[\da-f]{6}$/i.test(accentColor) && !isLightColor(accentColor);
  const isEditorialStrip = style === 'st-editorial' && effect === 'maskSlide';
  const isWhiteLabel = style === 'st-minimal' && effect === 'flipUp';
  const backdropColor = style === 'st-cinema' ? (hasDarkTint ? `${accentColor}e6` : 'rgba(10, 10, 14, 0.78)')
    : isWhiteLabel ? '#f9f8f6'
    : isEditorialStrip ? accentColor ?? '#9d2438'
    : null;
  const backdropRadiusEm = isEditorialStrip || isWhiteLabel || effect === 'typewriter' ? 0.12
    : style === 'st-cinema' && effect === 'fadeIn' ? 0.20 : 0.32;
  return {
    hasFullLineBackdrop: Boolean(backdropColor),
    backdropColor,
    backdropRadiusEm,
  };
}

function usesHeadlineLayout(style: CaptionStyle, effect: EntranceEffect): boolean {
  return (style === 'st-minimal' && effect === 'scaleUp')
    || (style === 'st-hormozi' && effect === 'maskSlide')
    || (style === 'st-font-snap' && effect === 'wave');
}

export function getCaptionHeadlineIndex(
  cue: CaptionCue, words: string[], style: CaptionStyle, effect: EntranceEffect, spotlightAuto = true
): number {
  if (!usesHeadlineLayout(style, effect)) return -1;
  return getCaptionEmphasis(cue, spotlightAuto, words)[0]?.index ?? -1;
}

export function getDepthRowAppearance(config: StyleConfig, row: number) {
  if (config.style !== 'st-behind-subject') return { scale: 1, color: undefined };
  const scale = row === 0 ? 1 : 0.78;
  const color = config.revealMode === 'spotlight' ? undefined : row === 0 ? '#ffffff' : config.accentColor;
  return { scale, color };
}

// =====================================================================
// VideoCaptions.ai-inspired Spotlight Key Word & Negative Word Detector
// =====================================================================

const WEAK_STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'so', 'as', 'at', 'by', 'for', 'from',
  'in', 'into', 'of', 'on', 'onto', 'out', 'over', 'to', 'up', 'with', 'without',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'he', 'him', 'his', 'she', 'her', 'it', 'its',
  'they', 'them', 'their', 'this', 'that', 'these', 'those',
  'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
  'not', 'no', 'yes', 'just', 'very', 'really', 'quite', 'so', 'too', 'also', 'well', 'now', 'here', 'there', 'when', 'where', 'how', 'why', 'what', 'who', 'which',
  'um', 'uh', 'er', 'ah', 'hmm', 'like', 'basically', 'literally', 'actually',
]);

const SPOKEN_FILLER = /^(?:u+h+|u+m+|e{2,}|e+h+|h+m+|a+h+)$/i;
const COMPARISON_WORDS = new Set(['vs', 'or', 'versus']);

const NEGATIVE_WORDS = new Set([
  "can't", 'cant', 'never', "don't", 'dont', "won't", 'wont', 'stop', 'quit', 'fail', 'failed',
  'mistake', 'mistakes', 'wrong', 'broken', 'lost', 'worst', 'avoid', 'zero', 'nothing', 'bad',
]);

export function normalizeToken(raw: string): string {
  return raw.toLowerCase().normalize('NFKC').replace(/’/g, "'")
    .replace(/^[^\p{L}\p{M}\p{N}\p{Sc}%]+|[^\p{L}\p{M}\p{N}\p{Sc}%]+$/gu, '');
}

export function isNegativeEmphasisWord(raw: string): boolean {
  const norm = normalizeToken(raw);
  return NEGATIVE_WORDS.has(norm);
}

export function extractAutoKeyWords(text: string): string[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const normalized = tokens.map(normalizeToken);
  const scores = new Map<string, number>();
  let comparison = false;

  tokens.forEach((raw, index) => {
    const word = normalized[index];
    if (!word || (WEAK_STOP_WORDS.has(word) && !NEGATIVE_WORDS.has(word)) || SPOKEN_FILLER.test(word) || COMPARISON_WORDS.has(word)) return;
    const paired = COMPARISON_WORDS.has(normalized[index - 1]) || COMPARISON_WORDS.has(normalized[index + 1])
      || tokens[index - 1] === '&' || tokens[index + 1] === '&';
    const numeric = /[\p{N}\p{Sc}%]/u.test(word);
    const entity = index > 0 && /^[A-Z][a-z]{2,}/.test(raw.replace(/^[^\p{L}]+/u, ''));
    const negative = NEGATIVE_WORDS.has(word);
    if (word.length < 3 && !numeric && !negative) return;
    comparison ||= paired;

    const score = Math.min(word.length, 9) / 4 + (index === tokens.length - 1 ? 0.8 : 0)
      + (numeric ? 18 : 0) + (paired ? 12 : 0)
      + (entity ? 7 : 0) + (negative ? 6 : 0) + (word === 'never' ? 2 : 0)
      + (/^[A-Z]{3,}$/.test(raw.replace(/[^a-z]/gi, '')) ? 4 : 0);
    scores.set(word, Math.max(score, scores.get(word) ?? 0));
  });

  const limit = tokens.length > 5 ? 3 : tokens.length === 5 || comparison ? 2 : 1;
  return [...scores].sort((first, second) => second[1] - first[1]).slice(0, limit).map(([word]) => word);
}

const POSITIVE_WORDS = new Set([
  'win', 'wins', 'won', 'gain', 'gains', 'grew', 'growth', 'improved', 'saved', 'earned', 'success', 'succeeded',
  'love', 'great', 'better', 'best', 'proud', 'joy', 'thanks', 'freedom', 'confidence', 'jeet', 'khushi', 'जीत', 'खुशी',
]);
const CAUTION_WORDS = new Set([
  ...NEGATIVE_WORDS, 'careful', 'warning', 'risk', 'danger', 'loss', 'missed', 'late', 'beware', 'galti', 'khatra', 'गलती', 'खतरा',
]);
const NEGATION_WORDS = new Set(['no', 'not', 'without', 'nahi', 'nahin', 'नहीं']);

function localEmphasisRole(word: string, previousWord?: string): EmphasisRole {
  if (isNumericToken(word) || /^[\p{Sc}]?\p{N}[\p{N}.,]*(?:%|\p{Sc})?$/u.test(word)) return 'number';
  if (CAUTION_WORDS.has(word)) return previousWord && NEGATION_WORDS.has(previousWord) ? 'positive' : 'caution';
  if (POSITIVE_WORDS.has(word)) return previousWord && NEGATION_WORDS.has(previousWord) ? 'caution' : 'positive';
  return 'key';
}

export function suggestCaptionEmphasis(text: string, words = getCaptionWords(text)): CaptionEmphasis[] {
  const normalized = words.map(normalizeToken);
  const preferred = extractAutoKeyWords(text);
  const candidates = normalized.map((word, index) => ({ index, role: localEmphasisRole(word, normalized[index - 1]), word }));
  const semantic = candidates.filter(({ role }) => role !== 'key')
    .sort((a, b) => Number(b.role === 'number') - Number(a.role === 'number'));
  const selections = semantic.length ? semantic : preferred.flatMap(word => {
    const match = candidates.find(candidate => candidate.word === word);
    return match ? [match] : [];
  });
  const limit = words.length > 4 || (semantic.some(pick => pick.role === 'number') && semantic.some(pick => pick.role !== 'number'))
    || normalized.some(word => COMPARISON_WORDS.has(word)) ? 2 : 1;
  return selections.slice(0, limit).sort((a, b) => a.index - b.index).map(({ index, role }) => ({ index, role }));
}

// Keep indexed emphasis in the existing saved keyword list. Older drafts and Firestore
// documents still accept plain keywords. The transcript fingerprint invalidates indices on text edits.
const EMPHASIS_STORAGE_PREFIX = '@emphasis-v1:';
const STORED_EMPHASIS_LIMIT = 39;

function emphasisFingerprint(words: string[]) {
  let hash = 2166136261;
  for (const character of words.map(normalizeToken).join('\u0000')) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function storeCaptionEmphasis(text: string, picks: CaptionEmphasis[]): string[] {
  const words = getCaptionWords(text);
  return [EMPHASIS_STORAGE_PREFIX + emphasisFingerprint(words), ...validateEmphasis(picks, words, false, STORED_EMPHASIS_LIMIT)
    .map(({ index, role }) => `${index}:${role}`)];
}

function readCaptionEmphasis(keys: string[] | undefined, words: string[]): CaptionEmphasis[] | undefined {
  if (keys?.[0] !== EMPHASIS_STORAGE_PREFIX + emphasisFingerprint(words)) return undefined;
  return validateEmphasis(keys.slice(1).map(key => {
    const [index, role] = key.split(':');
    return { index: Number(index), role };
  }), words, false, STORED_EMPHASIS_LIMIT);
}

function getExplicitCaptionEmphasis(cue: Pick<CaptionCue, 'keyWords'>, words: string[]): CaptionEmphasis[] | undefined {
  if (Array.isArray(cue.keyWords) && !cue.keyWords[0]?.startsWith(EMPHASIS_STORAGE_PREFIX)) {
    const keys = new Set(cue.keyWords.map(normalizeToken).filter(Boolean));
    return words.flatMap((word, index) => keys.has(normalizeToken(word))
      ? [{ index, role: localEmphasisRole(normalizeToken(word), normalizeToken(words[index - 1] ?? '')) }]
      : []);
  }
  return readCaptionEmphasis(cue.keyWords, words);
}

export function getCaptionEmphasis(cue: Pick<CaptionCue, 'text' | 'keyWords'>, spotlightAuto = true, words = getCaptionWords(cue.text)): CaptionEmphasis[] {
  return getExplicitCaptionEmphasis(cue, words) ?? (spotlightAuto ? suggestCaptionEmphasis(cue.text, words) : []);
}

function strongestEditorialEmphasis(picks: CaptionEmphasis[]) {
  const priority: Record<EmphasisRole, number> = { number: 4, caution: 3, positive: 2, key: 1 };
  return picks.reduce<CaptionEmphasis | undefined>((best, pick) =>
    !best || priority[pick.role] > priority[best.role] ? pick : best, undefined);
}

export function getCaptionSpotlightWords(cue: Pick<CaptionCue, 'text' | 'keyWords'>, spotlightAuto = true): string[] {
  const words = getCaptionWords(cue.text);
  return [...new Set(getCaptionEmphasis(cue, spotlightAuto, words).map(({ index }) => normalizeToken(words[index])))];
}

export function isWordSpotlightKey(
  rawWord: string,
  cue: Pick<CaptionCue, 'text' | 'keyWords'>,
  spotlightAuto = true,
  wordIndex?: number,
): boolean {
  if (wordIndex !== undefined) return getCaptionEmphasis(cue, spotlightAuto).some(pick => pick.index === wordIndex);
  const word = normalizeToken(rawWord);
  return Boolean(word && getCaptionSpotlightWords(cue, spotlightAuto).includes(word));
}

export function toggleCueKeyWord(cue: CaptionCue, rawWord: string, spotlightAuto = true, wordIndex?: number): CaptionCue {
  const norm = normalizeToken(rawWord);
  if (!norm) return cue;
  if (wordIndex === undefined) {
    const base = getCaptionSpotlightWords(cue, spotlightAuto);
    return { ...cue, keyWords: base.includes(norm) ? base.filter(word => word !== norm) : [...base, norm] };
  }
  const words = getCaptionWords(cue.text);
  const picks = getCaptionEmphasis(cue, spotlightAuto, words);
  const next = picks.some(pick => pick.index === wordIndex) ? picks.filter(pick => pick.index !== wordIndex)
    : [...picks, { index: wordIndex, role: localEmphasisRole(norm, normalizeToken(words[wordIndex - 1] ?? '')) }];
  return { ...cue, keyWords: storeCaptionEmphasis(cue.text, next) };
}

export function getCaptionSpecimenTime(cue: CaptionCue, style?: CaptionStyle): number {
  if (style === 'st-headline-stack') return cue.end - Math.min(0.06, (cue.end - cue.start) * 0.04);
  const words = getCaptionWords(cue.text);
  const pick = getCaptionEmphasis(cue, true, words).at(-1);
  if (pick) {
    const timed = getTimedCaptionWords(cue, words)?.[pick.index];
    if (timed) return timed.start + (timed.end - timed.start) * 0.35;
    return cue.start + (pick.index + 0.35) / words.length * (cue.end - cue.start);
  }
  return cue.start + (cue.end - cue.start) * 0.55;
}

export function getCaptionLookPreviewTime(cue: CaptionCue, config: StyleConfig): number {
  if (usesContextEmphasis(config.style, resolveEffectiveReveal(config))) return getCaptionSpecimenTime(cue, config.style);
  const words = getCaptionWords(cue.text);
  if (!words.length) return cue.start;
  const reveal = resolveEffectiveReveal(config);
  const picks = getCaptionEmphasis(cue, config.spotlightAuto ?? true, words);
  const editorial = getEditorialTreatment(config.style, resolveEffectiveEffect(config), reveal);
  const key = (editorial ? strongestEditorialEmphasis(picks) : picks[0])?.index;
  const index = editorial && key !== undefined ? key : reveal === 'build'
    ? Math.min(words.length, Number(config.wordsPerPage) || 4) - 1
    : key ?? Math.min(words.length - 1, 1);
  const times = cueToTimedTokens(cue, words);
  const start = times[index].start;
  const until = times[index + 1]?.start ?? cue.end;
  const visibleEnd = editorial ? Math.min(until, times[index].end + 0.20) : until;
  return Math.max(cue.start, Math.min(cue.end - 0.001, start + (visibleEnd - start) * 0.76));
}

// =====================================================================
// Smart Filler Removal & Smart Line Breaking (VideoCaptions.ai rules)
// =====================================================================

const FILLER_REGEX = /\b(uh+|um+|er+|ah+|hmm+|you know|i mean)\b[,.\s]*/gi;

export function removeFillerWordsFromCues(cues: CaptionCue[]): CaptionCue[] {
  return cues
    .map((c) => {
      const cleaned = c.text
        .replace(FILLER_REGEX, ' ')
        .replace(/\s{2,}/g, ' ')
        .replace(/\s+([,.!?])/g, '$1')
        .trim();
      return {
        ...c,
        text: cleaned,
      };
    })
    .filter((c) => c.text.length > 0);
}

const TITLE_ABBREVIATIONS = new Set(['dr.', 'mr.', 'mrs.', 'ms.', 'prof.', 'sr.', 'jr.', 'st.']);
const NUMBER_WORDS = new Set([
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'twenty', 'thirty', 'forty', 'fifty', 'hundred', 'thousand', 'million',
]);
const WEAK_TRAILING_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'so', 'to', 'of', 'in', 'on', 'at', 'for', 'with',
  'will', 'has', 'have', 'had', 'is', 'are', 'was', 'were', 'can', 'could', 'would', 'should', 'my', 'your', 'our', 'their',
]);

function isNumericToken(raw: string): boolean {
  const clean = normalizeToken(raw);
  return /^\d+([.,]\d+)?$/.test(clean) || NUMBER_WORDS.has(clean);
}

export interface WordTokenTimed {
  text: string;
  start: number;
  end: number;
}

function matchCaptionWords(source: string[], words: string[]): [number, number][] {
  const matches: [number, number][] = [];
  let prefix = 0;
  while (prefix < Math.min(source.length, words.length) && source[prefix] === words[prefix]) {
    matches.push([prefix, prefix]);
    prefix++;
  }

  let sourceEnd = source.length;
  let wordsEnd = words.length;
  while (sourceEnd > prefix && wordsEnd > prefix && source[sourceEnd - 1] === words[wordsEnd - 1]) {
    sourceEnd--;
    wordsEnd--;
  }

  // Word-by-word edits usually leave only a short gap between matching ends.
  // Keep those anchors even if a long pasted paragraph makes full alignment costly.
  const sourceLength = sourceEnd - prefix;
  const wordLength = wordsEnd - prefix;
  if (sourceLength > 0 && wordLength > 0 && sourceLength * wordLength <= 100_000) {
    const stride = wordLength + 1;
    const counts = new Uint16Array((sourceLength + 1) * stride);
    for (let i = sourceLength - 1; i >= 0; i--) {
      for (let j = wordLength - 1; j >= 0; j--) {
        const cell = i * stride + j;
        counts[cell] = source[prefix + i] === words[prefix + j]
          ? 1 + counts[cell + stride + 1]
          : Math.max(counts[cell + stride], counts[cell + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < sourceLength && j < wordLength) {
      const cell = i * stride + j;
      if (source[prefix + i] === words[prefix + j]) {
        matches.push([prefix + i, prefix + j]);
        i++;
        j++;
      } else if (counts[cell + stride] >= counts[cell + 1]) {
        i++;
      } else {
        j++;
      }
    }
  }

  for (let i = 0; sourceEnd + i < source.length; i++) matches.push([sourceEnd + i, wordsEnd + i]);
  return matches;
}

function alignEditedCaptionTiming(stored: WordTokenTimed[], words: string[]): WordTokenTimed[] {
  const matches = matchCaptionWords(stored.map(({ text }) => normalizeToken(text)), words.map(normalizeToken));
  const result: WordTokenTimed[] = [];
  let previousSource = -1;
  let previousWord = -1;
  for (const [sourceIndex, wordIndex] of [...matches, [stored.length, words.length]]) {
    const replaced = sourceIndex - previousSource - 1;
    const written = wordIndex - previousWord - 1;
    if (written > 0) {
      if (replaced === written) {
        for (let i = 1; i <= written; i++) {
          result.push({ ...stored[previousSource + i], text: words[previousWord + i] });
        }
      } else {
        const previous = stored[previousSource];
        const next = stored[sourceIndex];
        let start = replaced > 0 ? stored[previousSource + 1].start : previous?.end ?? 0;
        const end = next?.start ?? 1;
        // An inserted word between touching source timings can share the preceding word's tail.
        if (start >= end && previous) start = previous.start + Math.max(0, end - previous.start) * 0.75;
        const span = Math.max(0, (replaced > 0 ? Math.min(end, stored[sourceIndex - 1].end) : end) - start);
        for (let i = 0; i < written; i++) {
          result.push({ text: words[previousWord + i + 1], start: start + span * i / written, end: start + span * (i + 1) / written });
        }
      }
    }
    if (sourceIndex < stored.length) result.push({ ...stored[sourceIndex], text: words[wordIndex] });
    previousSource = sourceIndex;
    previousWord = wordIndex;
  }
  return result;
}

const timedWordCache = new WeakMap<CaptionCue, {
  text: string;
  stored: WordTokenTimed[];
  aligned: WordTokenTimed[];
}>();

function getTimedCaptionWords(cue: CaptionCue, words: string[]): WordTokenTimed[] | undefined {
  const stored = cue.wordTiming;
  if (!stored?.length || !words.length) return undefined;

  const text = words.join(' ');
  const cached = timedWordCache.get(cue);
  let aligned: WordTokenTimed[];
  if (cached && cached.text === text && cached.stored === stored) {
    aligned = cached.aligned;
  } else {
    const exact = stored.length === words.length && stored.every((word, i) => normalizeToken(word.text) === normalizeToken(words[i]));
    aligned = exact ? stored : alignEditedCaptionTiming(stored, words);
    timedWordCache.set(cue, { text, stored, aligned });
  }

  const duration = cue.end - cue.start;
  return aligned.map((word, i) => ({
    text: words[i],
    start: cue.start + word.start * duration,
    end: cue.start + word.end * duration,
  }));
}

function attachWordTiming(cue: CaptionCue, tokens: WordTokenTimed[]): CaptionCue {
  const span = Math.max(0.001, cue.end - cue.start);
  const fraction = (time: number) => Math.max(0, Math.min(1, (time - cue.start) / span));
  return { ...cue, wordTiming: tokens.map(token => ({
    text: token.text,
    start: fraction(token.start),
    end: fraction(token.end),
  })) };
}

function cueToTimedTokens(cue: CaptionCue, words = getCaptionWords(cue.text)): WordTokenTimed[] {
  const per = Math.max(0.2, cue.end - cue.start) / Math.max(1, words.length);
  return getTimedCaptionWords(cue, words) ?? words.map((text, i) => ({
    text,
    start: Math.round((cue.start + i * per) * 100) / 100,
    end: Math.round((cue.start + (i + 1) * per) * 100) / 100,
  }));
}

export function cuesToTimedTokens(cues: CaptionCue[]): WordTokenTimed[] {
  return cues.slice().sort((a, b) => a.start - b.start).flatMap(cue => cueToTimedTokens(cue));
}

export function getCaptionWordTimings(cue: CaptionCue): WordTokenTimed[] {
  const words = getCaptionWords(cue.text);
  const step = (cue.end - cue.start) / Math.max(1, words.length);
  return getTimedCaptionWords(cue, words) ?? words.map((text, i) => ({
    text,
    start: cue.start + i * step,
    end: i + 1 === words.length ? cue.end : cue.start + (i + 1) * step,
  }));
}

export function nudgeCaptionWordTiming(
  cue: CaptionCue,
  index: number,
  edge: 'start' | 'end',
  seconds: number,
): WordTokenTimed[] | undefined {
  if (!Number.isFinite(seconds) || cue.end <= cue.start) return undefined;
  const timed = getCaptionWordTimings(cue);
  const word = timed[index];
  if (!word) return undefined;

  const minimumDuration = Math.min(0.02, word.end - word.start);
  // Allow an existing overlap to be reduced while keeping the other words fixed.
  const first = edge === 'start' ? Math.min(word.start, timed[index - 1]?.end ?? cue.start) : word.start + minimumDuration;
  const last = edge === 'end' ? Math.max(word.end, timed[index + 1]?.start ?? cue.end) : word.end - minimumDuration;
  const time = Math.min(cue.end, last, Math.max(cue.start, first, word[edge] + seconds));
  if (Math.abs(time - word[edge]) < 0.000001) return undefined;

  timed[index] = { ...word, [edge]: time };
  return attachWordTiming(cue, timed).wordTiming;
}

function endsHeadlinePhrase(word: string) {
  return /[.!?;…。！？।][\p{Pe}\p{Pf}"']*$/u.test(word) && !TITLE_ABBREVIATIONS.has(word.toLowerCase());
}

function prepareTimedPhrases(captions: CaptionCue[], maxPause: number, maxDuration: number, maxWords: number): CaptionRenderCue[] {
  const phrases: { cues: CaptionCue[]; tokens: WordTokenTimed[]; picks: CaptionEmphasis[]; hasExplicitPicks: boolean }[] = [];
  for (const cue of captions.slice().sort((a, b) => a.start - b.start)) {
    const words = getCaptionWords(cue.text);
    const tokens = cueToTimedTokens(cue, words);
    const picks = getExplicitCaptionEmphasis(cue, words);
    const previous = phrases.at(-1);
    const previousCue = previous?.cues.at(-1);
    const previousWord = previous?.tokens.at(-1);
    const joins = previous && previousCue && previousWord && tokens.length > 0
      && !endsHeadlinePhrase(previousWord.text)
      && cue.start >= previousCue.end
      && tokens[0].start - previousWord.end <= maxPause
      && cue.end - previous.cues[0].start <= maxDuration
      && previous.tokens.length + tokens.length <= maxWords;

    if (!previous || !joins) {
      phrases.push({ cues: [cue], tokens, picks: picks ?? [], hasExplicitPicks: picks !== undefined });
      continue;
    }
    const offset = previous.tokens.length;
    previous.cues.push(cue);
    previous.tokens.push(...tokens);
    if (picks) {
      previous.picks.push(...picks.map(pick => ({ ...pick, index: pick.index + offset })));
      previous.hasExplicitPicks = true;
    }
  }

  return phrases.map(({ cues, tokens, picks, hasExplicitPicks }) => {
    const first = cues[0];
    if (cues.length === 1) return first;
    const text = tokens.map(token => token.text).join(' ');
    return {
      ...attachWordTiming({
        ...first, text, end: cues[cues.length - 1].end,
        keyWords: hasExplicitPicks ? storeCaptionEmphasis(text, picks) : undefined,
      }, tokens),
      sourceByWord: cues.flatMap(cue => getCaptionWords(cue.text).map(() => cue)),
    };
  });
}

export function prepareHeadlineCues(captions: CaptionCue[]): CaptionRenderCue[] {
  return prepareTimedPhrases(captions, HEADLINE_PAUSE_SECONDS, 4.5, HEADLINE_PHRASE_WORDS);
}

export function prepareCaptionRenderCues(captions: CaptionCue[], config: StyleConfig): CaptionRenderCue[] {
  if (config.style === 'st-headline-stack') return prepareHeadlineCues(captions);
  const treatment = getEditorialTreatment(config.style, resolveEffectiveEffect(config), resolveEffectiveReveal(config));
  return treatment ? prepareTimedPhrases(captions, 0.22, 3.6, 6) : captions;
}

type WordWithEmphasis = WordTokenTimed & { emphasis?: EmphasisRole | null };

/**
 * Smart line-breaking & pause-aware hold engine inspired by VideoCaptions.ai:
 * - Target 2, 3, 4 words or Auto (char/clause length)
 * - Never splits across sentence-ending punctuation (. ! ?)
 * - Keeps numbers attached to what they count ("three push-ups")
 * - Keeps titles attached to names ("Dr. Smith")
 * - Avoids ending a caption on weak hanging words ("will", "has", "the", "a")
 * - Never leaves a solitary single orphan word if avoidable
 * - Extends short cue end cleanly up to +0.85s during trailing pauses without overlapping next cue
 */
export function regroupCaptionsSmart(
  cues: CaptionCue[],
  wordsPerPage: WordsPerPage = 'auto',
  pauseHoldSec = 0.8
): CaptionCue[] {
  const tokens: WordWithEmphasis[] = cues.slice().sort((a, b) => a.start - b.start).flatMap(cue => {
    const words = getCaptionWords(cue.text);
    const timed = cueToTimedTokens(cue, words);
    const indexed = readCaptionEmphasis(cue.keyWords, words);
    const legacy = cue.keyWords && !cue.keyWords[0]?.startsWith(EMPHASIS_STORAGE_PREFIX);
    if (!indexed && !legacy) return timed;
    const picks = new Map((indexed ?? getCaptionEmphasis(cue, false, words)).map(({ index, role }) => [index, role]));
    return timed.map((word, index) => ({ ...word, emphasis: picks.get(index) ?? null }));
  });
  if (tokens.length === 0) return [];

  const targetMax =
    wordsPerPage === '2' ? 2 : wordsPerPage === '3' ? 3 : wordsPerPage === '4' ? 4 : 4;
  const preserveTiming = cues.some(cue => cue.wordTiming);
  const groups: WordWithEmphasis[][] = [];
  let buf: WordWithEmphasis[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const prev = buf.length > 0 ? buf[buf.length - 1] : null;

    if (prev && tok.start - prev.end > 0.75) {
      groups.push(buf);
      buf = [tok];
      continue;
    }

    buf.push(tok);

    const lowerLast = tok.text.toLowerCase();
    const isTitleAbbr = TITLE_ABBREVIATIONS.has(lowerLast);
    const endsSentence = /[.!?]$/.test(tok.text) && !isTitleAbbr;
    const currentChars = buf.reduce((sum, item) => sum + item.text.length + 1, 0);
    const cleanLast = normalizeToken(tok.text);
    const nextTok = tokens[i + 1];

    // Hard keep-together pairs: title ("Dr.") + next, numeric ("three") + next noun
    const mustKeepNext =
      nextTok &&
      (isTitleAbbr || isNumericToken(tok.text)) &&
      !endsSentence;

    const avoidWeakTrail =
      nextTok && WEAK_TRAILING_WORDS.has(cleanLast) && buf.length < targetMax + 1 && !endsSentence;

    const hitWordBudget =
      wordsPerPage === 'auto'
        ? buf.length >= 4 || (buf.length >= 3 && currentChars >= 18)
        : buf.length >= targetMax;

    const avoidSingleOrphanLookahead =
      tokens.length - 1 - i === 1 && buf.length <= targetMax && !endsSentence;

    if (endsSentence || (hitWordBudget && !mustKeepNext && !avoidWeakTrail && !avoidSingleOrphanLookahead)) {
      groups.push(buf);
      buf = [];
    }
  }
  if (buf.length > 0) {
    // Prevent solitary 1-word final orphan when previous group was multi-word and doesn't end a sentence
    if (
      buf.length === 1 &&
      groups.length > 0 &&
      !/[.!?]$/.test(groups[groups.length - 1][groups[groups.length - 1].length - 1].text) &&
      groups[groups.length - 1].length <= 4
    ) {
      groups[groups.length - 1].push(buf[0]);
    } else {
      groups.push(buf);
    }
  }

  return groups.map((g, idx) => {
    const start = Math.round(g[0].start * 100) / 100;
    const rawEnd = Math.max(start + 0.3, g[g.length - 1].end);
    const nextStart = idx < groups.length - 1 ? groups[idx + 1][0].start : Number.POSITIVE_INFINITY;
    const maxAllowedEnd = nextStart - 0.04;
    const heldEnd = Math.min(maxAllowedEnd, rawEnd + Math.max(0, pauseHoldSec));
    const end = Math.round(Math.max(start + 0.25, Math.max(rawEnd, heldEnd)) * 100) / 100;
    const cue: CaptionCue = { id: createCueId(idx), start, end, text: g.map(t => t.text).join(' ') };
    if (g.some(word => word.emphasis !== undefined)) {
      const picks = g.flatMap(({ emphasis: role }, index) => role ? [{ index, role }] : []);
      const automatic = suggestCaptionEmphasis(cue.text).filter(({ index }) => g[index].emphasis === undefined);
      cue.keyWords = storeCaptionEmphasis(cue.text, [...picks, ...automatic]);
    }
    return preserveTiming ? attachWordTiming(cue, g) : cue;
  });
}

// =====================================================================
// Unified Word + Frame Animation Evaluator (1:1 DOM Stage & Canvas)
// =====================================================================

export type WordShadowMode = 'none' | 'soft' | 'outline' | 'heavy-outline' | 'glow' | 'neon';

export interface WordVisualSpec {
  displayText: string;
  fontCss: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  color: string;
  backgroundColor: string | null;
  opacity: number;
  scale: number;
  translateYEm: number;
  rotateDeg: number;
  shadowMode: WordShadowMode;
  glitchOffsetEm?: number;
  isSpotlightKey?: boolean;
  isHidden?: boolean;
  outlineColor?: string;
  outlineWidthEm?: number;
  glow?: { strength: number; spread: number };
  inkFill?: { color: string; progress: number };
  underline?: { color: string; progress: number };
  wipe?: number;
  borderRadiusEm?: number;
}

const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#@$%';
const SPOTLIGHT_INKS = { positive: '#b7edc5', caution: '#ff9b9f', number: '#9fdbff' };

function scrambleString(word: string, revealRatio: number, seed: number): string {
  if (revealRatio >= 1) return word;
  const locked = Math.floor(word.length * Math.max(0, revealRatio));
  let out = '';
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (i < locked || /[^a-zA-Z0-9]/.test(ch)) {
      out += ch;
    } else {
      const idx = Math.abs(seed + i * 7) % SCRAMBLE_GLYPHS.length;
      out += SCRAMBLE_GLYPHS[idx];
    }
  }
  return out;
}

export function getWordVisualSpec(opts: {
  style: CaptionStyle;
  headline?: HeadlineSettings;
  fontFamily?: CaptionFont;
  word: string;
  wordIndex: number;
  activeWordIndex: number;
  accentColor: string;
  revealMode?: RevealMode;
  effect?: EntranceEffect;
  cueElapsedSec?: number;
  cueDurationSec?: number;
  wordElapsedSec?: number;
  wordDurationSec?: number;
  wordIntervalSec?: number;
  wordStartSec?: number;
  backdropLight?: number;
  isSpotlightKey?: boolean;
  emphasisRole?: EmphasisRole;
  isHeadlineWord?: boolean;
  isNegative?: boolean;
  currentTimeSec?: number;
}): WordVisualSpec {
  const {
    style,
    fontFamily,
    word,
    wordIndex,
    activeWordIndex,
    accentColor,
    revealMode,
    effect = 'none',
    cueElapsedSec = 0.25,
    cueDurationSec = 1.5,
    wordElapsedSec,
    wordDurationSec = 0.3,
    isSpotlightKey = false,
    emphasisRole,
    isHeadlineWord = false,
    isNegative = false,
    currentTimeSec = 0,
  } = opts;

  const effectiveReveal =
    revealMode ?? CAPTION_STYLE_CATALOG.find((s) => s.id === style)?.defaultReveal ?? 'karaoke';

  const isOn = wordIndex === activeWordIndex;
  const isPast = wordIndex < activeWordIndex;
  const isFuture = wordIndex > activeWordIndex;
  const typeAccent = isSpotlightKey || (effectiveReveal === 'karaoke' && isOn);
  const semanticInk = emphasisRole && emphasisRole !== 'key' ? SPOTLIGHT_INKS[emphasisRole]
    : isNegative ? SPOTLIGHT_INKS.caution : accentColor;
  const wordTime = opts.wordStartSec === undefined ? wordElapsedSec ?? cueElapsedSec : currentTimeSec - opts.wordStartSec;
  const wordInterval = opts.wordIntervalSec ?? wordDurationSec;
  const beat = isOn ? captionBeat(wordTime, Math.min(0.28, wordInterval)) : 0;

  const baseFont = getCaptionFontStack(fontFamily ?? CAPTION_STYLE_CATALOG.find(entry => entry.id === style)?.defaultFont);
  const serifFont = '"Playfair Display", Georgia, serif';
  const impactFont = '"Oswald", Impact, sans-serif';
  const monoFont = '"JetBrains Mono", ui-monospace, monospace';

  if (style === 'st-headline-stack') {
    const { supportColor, glow, spread, stroke, shadow } = opts.headline ?? DEFAULT_HEADLINE_SETTINGS;
    const elapsed = opts.wordStartSec === undefined ? cueElapsedSec : currentTimeSec - opts.wordStartSec;
    const timeLeft = Math.max(0.001, cueDurationSec - cueElapsedSec + elapsed);
    const hold = Math.min(0.14, timeLeft * 0.28);
    const letters = isHeadlineWord ? word.match(/[\p{L}\p{N}]/gu)?.length ?? 1 : 0;
    const revealTime = isHeadlineWord
      ? Math.min(0.76, timeLeft - hold, Math.max(0.26 + 0.036 * letters, wordDurationSec * 0.75))
      : 0.09;
    const progress = Math.max(0, Math.min(1, elapsed / revealTime));
    const contrast = opts.backdropLight ?? 0;
    const glowStrength = (glow / 100) * (isHeadlineWord ? 1 - contrast * 0.22 : 0.36 * (1 - contrast * 0.8));
    return {
      displayText: word,
      fontCss: baseFont,
      fontWeight: isHeadlineWord ? 800 : 650,
      fontStyle: 'normal',
      color: isHeadlineWord ? accentColor : supportColor,
      backgroundColor: null,
      opacity: effect === 'fadeIn' ? 0.54 + 0.46 * progress : effect === 'maskSlide' && !isHeadlineWord ? 0.82 + 0.18 * progress : 1,
      scale: 1,
      translateYEm: 0,
      rotateDeg: 0,
      shadowMode: shadow ? 'soft' : 'none',
      outlineColor: stroke ? '#162018' : undefined,
      outlineWidthEm: isHeadlineWord ? 0.014 + contrast * 0.044 : 0.021 + contrast * 0.075,
      glow: glowStrength > 0 ? { strength: glowStrength, spread: spread / 100 * (isHeadlineWord ? 1 : 0.58) } : undefined,
      wipe: isHeadlineWord && effect === 'maskSlide' && progress < 1 ? progress : undefined,
      isHidden: elapsed < -0.002,
      isSpotlightKey: isHeadlineWord,
    };
  }

  const editorial = getEditorialTreatment(style, effect, effectiveReveal);
  if (editorial) {
    const handwritten = editorial === 'marker';
    const sweepTime = Math.max(0.025, Math.min(0.26, wordDurationSec * 0.75, wordInterval * 0.86));
    const progress = Math.max(0, Math.min(1, wordTime / sweepTime));
    const paint = isPast ? 1 : progress * progress * (3 - 2 * progress);
    const marked = isSpotlightKey && paint > 0;
    const entrance = Math.max(0, Math.min(1, wordTime / 0.105));
    const appearsWithSpeech = effectiveReveal === 'build' || effectiveReveal === 'pop';
    const fullyPainted = marked && paint >= 1;
    return {
      displayText: word,
      fontCss: !isSpotlightKey ? baseFont : handwritten ? '"Caveat", "Playfair Display", Georgia, cursive' : serifFont,
      fontWeight: isSpotlightKey || handwritten ? 700 : 650,
      fontStyle: isSpotlightKey && !handwritten ? 'italic' : 'normal',
      color: fullyPainted ? semanticInk : '#ffffff',
      backgroundColor: null,
      opacity: appearsWithSpeech ? 0.66 + 0.34 * entrance : 1,
      scale: handwritten && isSpotlightKey ? 1.34 : 1,
      translateYEm: appearsWithSpeech ? 0.12 * (1 - entrance) ** 2 : 0,
      rotateDeg: handwritten && isSpotlightKey ? -3 : 0,
      shadowMode: 'soft',
      outlineColor: '#191419',
      outlineWidthEm: handwritten && isSpotlightKey ? 0.032 : 0.045,
      inkFill: marked && !fullyPainted ? { color: semanticInk, progress: paint } : undefined,
      underline: editorial === 'underline' && marked ? { color: semanticInk, progress: paint } : undefined,
      isHidden: effectiveReveal === 'pop' ? !isOn : effectiveReveal === 'build' && wordTime < -0.002,
      isSpotlightKey,
    };
  }

  let spec: WordVisualSpec;

  switch (style) {
    case 'st-behind-subject':
    case 'st-hero-moment':
      spec = {
        displayText: style === 'st-behind-subject' ? word.toUpperCase() : word,
        fontCss: baseFont,
        fontWeight: 800,
        fontStyle: 'normal',
        color: style === 'st-hero-moment' && isSpotlightKey ? accentColor : '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'soft',
      };
      break;
    case 'st-minimal':
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 650,
        fontStyle: 'normal',
        color: '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'soft',
      };
      break;

    case 'st-editorial':
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 700,
        fontStyle: typeAccent ? 'italic' : 'normal',
        color: typeAccent ? accentColor : '#fff4e6',
        backgroundColor: null,
        opacity: 1,
        scale: 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'soft',
      };
      break;

    case 'st-cinema':
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 550,
        fontStyle: 'normal',
        color: effectiveReveal === 'karaoke' && !isOn ? '#e4e4e7' : '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'none',
      };
      break;

    case 'st-font-switch':
      spec = {
        displayText: word,
        fontCss: typeAccent ? serifFont : baseFont,
        fontWeight: typeAccent ? 700 : 600,
        fontStyle: typeAccent ? 'italic' : 'normal',
        color: typeAccent ? accentColor : '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: isOn && typeAccent ? 1.1 : 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'soft',
      };
      break;

    case 'st-font-snap':
      spec = {
        displayText: typeAccent ? word.toUpperCase() : word,
        fontCss: typeAccent ? impactFont : baseFont,
        fontWeight: typeAccent ? 700 : 500,
        fontStyle: 'normal',
        color: typeAccent ? accentColor : 'rgba(255, 255, 255, 0.92)',
        backgroundColor: null,
        opacity: 1,
        scale: isOn && typeAccent ? 1.12 : 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: typeAccent ? 'heavy-outline' : 'soft',
      };
      break;

    case 'st-kinetic-mix': {
      const beatType = wordIndex % 3;
      const useMono = beatType === 1;
      const useSerif = beatType === 2;
      spec = {
        displayText: useMono ? word.toUpperCase() : word,
        fontCss: useMono ? monoFont : useSerif ? serifFont : baseFont,
        fontWeight: 700,
        fontStyle: useSerif ? 'italic' : 'normal',
        color: isPast || isOn ? accentColor : '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: isOn ? 1.18 : 1,
        translateYEm: isOn ? -0.05 : 0,
        rotateDeg: 0,
        shadowMode: 'soft',
      };
      break;
    }

    case 'st-typewriter':
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 700,
        fontStyle: 'normal',
        color: isOn || isSpotlightKey ? accentColor : '#ffffff',
        backgroundColor: null,
        opacity: isFuture ? 0.28 : 1,
        scale: 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'soft',
      };
      break;

    case 'st-hormozi':
      spec = {
        displayText: word.toUpperCase(),
        fontCss: baseFont,
        fontWeight: 700,
        fontStyle: 'normal',
        color: isOn && isSpotlightKey ? accentColor : '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: isOn && isSpotlightKey ? 1.15 : 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'heavy-outline',
      };
      break;

    case 'st-pop':
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 800,
        fontStyle: 'normal',
        color: isOn || isSpotlightKey ? accentColor : '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: isOn ? 1.18 : 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'soft',
      };
      break;

    case 'st-cycle':
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 800,
        fontStyle: 'normal',
        color: CAP_PALETTE[wordIndex % CAP_PALETTE.length],
        backgroundColor: isOn ? '#111111' : null,
        opacity: 1,
        scale: isOn ? 1.22 : 1,
        translateYEm: 0,
        rotateDeg: isOn ? -2 : 0,
        shadowMode: 'outline',
      };
      break;

    case 'st-karaoke': {
      const progress = effectiveReveal === 'karaoke'
        ? isPast ? 1 : isOn ? Math.max(0, Math.min(1, wordTime / Math.max(0.001, wordDurationSec))) : 0
        : 0;
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 750,
        fontStyle: 'normal',
        color: progress === 1 ? accentColor : '#f1f2f6',
        inkFill: progress > 0 && progress < 1 ? { color: accentColor, progress } : undefined,
        backgroundColor: null,
        opacity: 1,
        scale: 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'soft',
        outlineColor: progress > 0 && !isLightColor(accentColor) ? '#ffffffd9' : '#121218',
        outlineWidthEm: 0.068,
      };
      break;
    }

    case 'st-bounce':
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 800,
        fontStyle: 'normal',
        color: isOn || isSpotlightKey ? accentColor : '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: isOn ? 1.34 : 1,
        translateYEm: isOn ? -0.14 : 0,
        rotateDeg: isOn ? -2 : 0,
        shadowMode: 'soft',
      };
      break;

    case 'st-neon': {
      const accentVisible = isSpotlightKey && (isPast || (isOn && wordTime >= 0));
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 750,
        fontStyle: 'normal',
        color: accentVisible ? semanticInk : '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'soft',
        outlineColor: '#17161e',
        outlineWidthEm: 0.048,
        glow: accentVisible
          ? { strength: 0.78 + (effect === 'neonPulse' ? beat * 0.22 : 0), spread: 0.49 }
          : { strength: 0.40, spread: 0.26 },
        isSpotlightKey,
      };
      break;
    }

    case 'st-classic':
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 750,
        fontStyle: 'normal',
        color: effectiveReveal === 'karaoke' && isOn ? accentColor : '#ffffff',
        backgroundColor: null,
        opacity: 1,
        scale: 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: 'outline',
        outlineColor: effectiveReveal === 'karaoke' && isOn && !isLightColor(accentColor) ? '#ffffffd9' : '#09090d',
        outlineWidthEm: 0.10,
      };
      break;

    case 'st-highlight':
    default:
      spec = {
        displayText: word,
        fontCss: baseFont,
        fontWeight: 800,
        fontStyle: 'normal',
        color: isOn && effectiveReveal !== 'flash' ? getCaptionContrastInk(accentColor) : '#ffffff',
        backgroundColor: isOn && effectiveReveal !== 'flash' ? accentColor : null,
        opacity: 1,
        scale: 1,
        translateYEm: 0,
        rotateDeg: 0,
        shadowMode: isOn && effectiveReveal !== 'flash' ? 'none' : 'outline',
      };
      break;
  }

  if (usesHeadlineLayout(style, effect)) {
    spec.fontCss = style === 'st-font-snap' && isHeadlineWord ? impactFont : baseFont;
    spec.fontWeight = isHeadlineWord ? 800 : 600;
    spec.fontStyle = 'normal';
    spec.color = isHeadlineWord ? accentColor : '#ffffff';
    spec.displayText = style !== 'st-minimal' && isHeadlineWord ? word.toUpperCase() : word;
    spec.scale = isHeadlineWord ? 1.32 : 0.86;
    spec.opacity = 1;
  }

  if (style === 'st-pop' && effect === 'flipUp') {
    spec.displayText = word.toUpperCase();
    spec.outlineColor = '#ffffff';
    spec.shadowMode = 'soft';
  } else if (style === 'st-minimal' && effect === 'flipUp') {
    spec.color = '#18181a';
    spec.shadowMode = 'none';
    spec.opacity = 1;
  } else if (style === 'st-editorial' && effect === 'maskSlide') {
    spec.color = isLightColor(accentColor) ? '#171214' : '#fff3e1';
    spec.fontStyle = 'normal';
    spec.shadowMode = 'none';
    spec.scale = 1;
  } else if (style === 'st-typewriter' && effect === 'flipUp') {
    spec.displayText = word.toUpperCase();
    spec.color = isOn ? getCaptionContrastInk(accentColor) : '#ffffff';
    spec.backgroundColor = isOn ? accentColor : null;
    spec.borderRadiusEm = 0.14;
    spec.shadowMode = 'none';
  } else if (style === 'st-highlight' && spec.backgroundColor !== null) {
    const usesKeywordTag = effect === 'fadeIn' || effect === 'maskSlide';
    if (usesKeywordTag && !isSpotlightKey) {
      spec.backgroundColor = null;
      spec.color = '#ffffff';
      spec.shadowMode = 'outline';
    } else {
      spec.backgroundColor = accentColor;
      spec.color = getCaptionContrastInk(accentColor);
      spec.borderRadiusEm = usesKeywordTag ? 0.35 : 0.5;
    }
  }

  const energetic = effect === 'scaleUp' || effect === 'bounce';

  // Axis 1: Reveal Mode behavior
  const contextual = usesContextEmphasis(style, effectiveReveal);
  if (contextual) {
    const spoken = isPast || (isOn && (wordElapsedSec ?? 0) >= 0);
    const showEmphasis = style === 'st-hormozi' || spoken;
    spec = getContextWordSpec(style, fontFamily, baseFont, word, showEmphasis ? emphasisRole : undefined, accentColor);
  } else if (effectiveReveal === 'pop') {
    spec.isHidden = !isOn;
    if (isOn) {
      spec.scale = Math.max(spec.scale, 1.35);
    }
  } else if (effectiveReveal === 'build') {
    if (isFuture) {
      spec.isHidden = true;
    }
  } else if (effectiveReveal === 'spotlight' && style !== 'st-neon') {
    if (isSpotlightKey) {
      spec.isSpotlightKey = true;
      spec.scale = energetic ? Math.max(spec.scale, 1.25) : 1;
      spec.fontWeight = 800;
      if (spec.backgroundColor === null) spec.color = semanticInk;
    } else {
      if (!isOn) spec.opacity = Math.min(spec.opacity, 0.84);
      if (!energetic) spec.scale = 1;
      else if (!isOn) spec.scale = Math.min(spec.scale, 0.96);
    }
  }

  // Axis 2: Deterministic Frame-Time Entrance Effect
  const wordEntrance = effectiveReveal === 'pop' || effectiveReveal === 'build';
  const entranceTime = wordEntrance ? wordTime : cueElapsedSec;
  const entranceSpan = wordEntrance ? wordInterval : cueDurationSec;
  const progress = Math.max(0, Math.min(1, entranceTime / Math.max(0.001, Math.min(0.28, entranceSpan * 0.65))));
  const easeOut = 1 - Math.pow(1 - progress, 3);
  if (wordElapsedSec !== undefined && isOn && !usesHeadlineLayout(style, effect)) {
    const strength = effectiveReveal === 'pop' ? 0.24 + beat * 0.48 : beat;
    spec.scale = 1 + (spec.scale - 1) * strength;
    spec.translateYEm *= strength;
    spec.rotateDeg *= strength;
  }

  if (effect === 'fadeIn') {
    spec.opacity *= 0.65 + 0.35 * easeOut;
  } else if (effect === 'scaleUp') {
    spec.scale *= 0.96 + 0.04 * easeOut;
  } else if (effect === 'bounce') {
    spec.translateYEm -= beat * 0.08;
    spec.scale *= 1 + beat * 0.055;
  } else if (effect === 'maskSlide') {
    spec.translateYEm += (1 - easeOut) * 0.15;
    spec.opacity *= 0.72 + 0.28 * easeOut;
  } else if (effect === 'flipUp') {
    spec.translateYEm += (1 - easeOut) * 0.12;
    spec.rotateDeg += (1 - easeOut) * -3;
    spec.opacity *= 0.75 + 0.25 * easeOut;
  } else if (effect === 'wave') {
    const waveTime = cueElapsedSec - (wordIndex % 3) * 0.035;
    spec.translateYEm -= captionBeat(waveTime, 0.32) * 0.07;
  } else if (effect === 'neonPulse') {
    if (style !== 'st-neon') spec.shadowMode = 'neon';
    spec.scale *= 1 + (style !== 'st-neon' || isSpotlightKey ? beat * 0.035 : 0);
  } else if (effect === 'typewriter' || effect === 'scramble') {
    if (isFuture) spec.opacity = Math.min(spec.opacity, 0.30);
    if (isOn) {
      const writeTime = Math.max(0.001, Math.min(wordInterval * 0.64, 0.09 + 0.025 * Array.from(word).length));
      const writeProgress = Math.max(0, Math.min(1, wordTime / writeTime));
      if (writeProgress < 1) {
        if (effect === 'typewriter') spec.wipe = writeProgress;
        else spec.displayText = scrambleString(spec.displayText, writeProgress, wordIndex * 13);
      }
    }
  } else if (effect === 'glitch') {
    const offset = captionBeat(entranceTime, Math.min(0.17, entranceSpan)) * 0.095;
    if (offset > 0.001) spec.glitchOffsetEm = offset;
  }

  const keyBeat = energetic && isOn && (
    isHeadlineWord || (isSpotlightKey && (
      effectiveReveal === 'spotlight' || effectiveReveal === 'pop'
      || style === 'st-highlight' || style === 'st-hormozi'
    ))
  );
  if (keyBeat && wordElapsedSec != null && wordElapsedSec >= 0) {
    spec.scale *= 1 + 0.14 * beat;
    spec.translateYEm -= 0.04 * beat;
  }

  return spec;
}

export function createCueId(index?: number): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `cap_${Date.now().toString(36)}_${index ?? 0}_${rand}`;
}

export function formatSec(t: number): string {
  const safe = Number.isFinite(t) ? Math.max(0, t) : 0;
  return `${(Math.round(safe * 10) / 10).toFixed(1)}s`;
}

export function formatSrtTime(t: number): string {
  const totalMs = Math.round(Math.max(0, Number.isFinite(t) ? t : 0) * 1000);
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor(totalMs / 60_000) % 60;
  const s = Math.floor(totalMs / 1000) % 60;
  const ms = totalMs % 1000;
  const pad = (n: number, len: number) => String(n).padStart(len, '0');
  return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)},${pad(ms, 3)}`;
}

export function formatVttTime(t: number): string {
  return formatSrtTime(t).replace(',', '.');
}

function subtitleCuesInRange(captions: CaptionCue[], trimStart: number, trimEnd: number) {
  return captions
    .flatMap((cue) => {
      const start = Math.max(0, cue.start - trimStart);
      const end = Math.min(cue.end, trimEnd) - trimStart;
      const text = cue.text.trim();
      return text && Math.round(end * 1000) > Math.round(start * 1000) ? [{ start, end, text }] : [];
    }).sort((a, b) => a.start - b.start);
}

export function buildSrt(captions: CaptionCue[], trimStart = 0, trimEnd = Infinity): string {
  return subtitleCuesInRange(captions, trimStart, trimEnd)
    .map(({ start, end, text }, index) => `${index + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${text}\n`)
    .join('\n');
}

export function buildVtt(captions: CaptionCue[], trimStart = 0, trimEnd = Infinity): string {
  const body = subtitleCuesInRange(captions, trimStart, trimEnd)
    .map(({ start, end, text }) => `${formatVttTime(start)} --> ${formatVttTime(end)}\n${text}`)
    .join('\n\n');
  return body ? `WEBVTT\n\n${body}\n` : 'WEBVTT\n\n';
}

export function buildPlainTranscript(captions: CaptionCue[]): string {
  return captions
    .filter((c) => c.text.trim().length > 0)
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((c) => c.text.trim())
    .join('\n');
}

export function parseSrtTimestamp(raw: string): number {
  const m = raw.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}

export function parseSrt(txt: string, trimStart = 0): CaptionCue[] {
  const blocks = txt.replace(/\r/g, '').split(/\n\s*\n/);
  const parsed: CaptionCue[] = [];
  blocks.forEach((block, i) => {
    const lines = block.split('\n').filter((l) => l.trim().length > 0);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx < 0) return;
    const parts = lines[arrowIdx].split('-->');
    if (parts.length < 2) return;
    const start = Math.round((parseSrtTimestamp(parts[0]) + trimStart) * 100) / 100;
    const end = Math.round(Math.max(start + 0.3, parseSrtTimestamp(parts[1]) + trimStart) * 100) / 100;
    const text = lines.slice(arrowIdx + 1).join(' ').trim();
    if (!text) return;
    parsed.push({
      id: createCueId(i),
      start,
      end,
      text,
    });
  });
  return parsed;
}

export function captionsFromWords(
  words: TimedWord[],
  offset = 0,
  trimStart = 0,
  trimEnd = Number.POSITIVE_INFINITY,
  wordsPerPage: WordsPerPage = 'auto'
): CaptionCue[] {
  const tokens: WordTokenTimed[] = [];
  for (const word of words) {
    const text = (word.punctuated_word || word.word || word.text || '').trim();
    const start = Number(word.start) + offset;
    if (!text || !Number.isFinite(start) || start < trimStart - 0.05 || start > trimEnd + 0.05) continue;
    const rawEnd = Number(word.end) + offset;
    tokens.push({ text, start, end: Number.isFinite(rawEnd) ? Math.max(start + 0.01, rawEnd) : start + 0.25 });
  }

  const cueFromGroup = (group: WordTokenTimed[], index: number) => {
    const start = Math.round(group[0].start * 100) / 100;
    const end = Math.round(Math.max(start + 0.3, ...group.map(word => word.end)) * 100) / 100;
    return attachWordTiming({ id: createCueId(index), start, end, text: group.map(word => word.text).join(' ') }, group);
  };

  if (wordsPerPage !== 'auto') {
    return regroupCaptionsSmart(tokens.map((token, index) => cueFromGroup([token], index)), wordsPerPage, 0.75);
  }

  const groups: WordTokenTimed[][] = [];
  for (const token of tokens) {
    const group = groups[groups.length - 1];
    if (!group || group.length >= 5 || token.start - group[group.length - 1].end > 0.8 || token.end - group[0].start > 3.2) {
      groups.push([token]);
    } else {
      group.push(token);
    }
  }
  return groups.map(cueFromGroup);
}

export function captionsFromSegments(
  segments: TimedSegment[],
  offset = 0,
  trimStart = 0,
  trimEnd = Number.POSITIVE_INFINITY
): CaptionCue[] {
  const out: CaptionCue[] = [];
  for (const seg of segments) {
    const txt = (seg.text || '').trim();
    if (!txt) continue;
    const s = (Number(seg.start) || 0) + offset;
    const e = (Number(seg.end) || s + 1) + offset;
    if (e <= trimStart || s >= trimEnd) continue;

    const words = txt.split(/\s+/).filter(Boolean);
    const chunks = Math.max(1, Math.ceil(words.length / 5));
    const per = Math.max(0.6, (e - s) / chunks);
    for (let i = 0; i < words.length; i += 5) {
      const start = Math.round((s + (i / 5) * per) * 100) / 100;
      const end = Math.round(Math.min(e, s + (i / 5 + 1) * per) * 100) / 100;
      out.push({
        id: createCueId(out.length),
        start,
        end: Math.max(start + 0.3, end),
        text: words.slice(i, i + 5).join(' '),
      });
    }
  }
  return out;
}

export function captionsFromText(text: string, spanStart: number, spanEnd: number): CaptionCue[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const chunks = Math.max(1, Math.ceil(words.length / 5));
  const totalSpan = Math.max(chunks * 0.8, spanEnd - spanStart);
  const per = totalSpan / chunks;
  const out: CaptionCue[] = [];
  for (let i = 0; i < words.length; i += 5) {
    const start = Math.round((spanStart + (i / 5) * per) * 100) / 100;
    const end = Math.round(Math.min(spanStart + totalSpan, spanStart + (i / 5 + 1) * per) * 100) / 100;
    out.push({
      id: createCueId(out.length),
      start,
      end: Math.max(start + 0.3, end),
      text: words.slice(i, i + 5).join(' '),
    });
  }
  return out;
}

export function findActiveCaption<T extends CaptionCue>(captions: T[], currentTime: number): T | null {
  let active: T | null = null;
  for (const cue of captions) {
    if (currentTime >= cue.start && currentTime < cue.end && (!active || cue.start > active.start)) active = cue;
  }
  return active;
}

export function findStylePreviewCaption(captions: CaptionRenderCue[], currentTime: number): CaptionRenderCue {
  let closest: CaptionRenderCue = STYLE_PREVIEW_SAMPLE;
  let closestDistance = Infinity;
  let active: CaptionRenderCue | undefined;
  for (const cue of captions) {
    if (!cue.text.trim()) continue;
    if (currentTime >= cue.start && currentTime < cue.end && (!active || cue.start > active.start)) active = cue;
    const distance = Math.max(cue.start - currentTime, currentTime - cue.end, 0);
    if (distance < closestDistance) {
      closest = cue;
      closestDistance = distance;
    }
  }
  return active ?? closest;
}

export function getCaptionTimelineLayout(sortedCues: CaptionCue[], timelineSpan: number) {
  const laneEnds: number[] = [];
  const clips = sortedCues.map(cue => {
    const left = Math.max(0, Math.min(99, cue.start / timelineSpan * 100));
    const width = Math.min(100 - left, Math.max(2.5, (cue.end - cue.start) / timelineSpan * 100));
    const availableLane = laneEnds.findIndex(end => end <= left + 0.001);
    const lane = availableLane === -1 ? laneEnds.length : availableLane;
    laneEnds[lane] = left + width;
    return { cue, left, width, lane };
  });
  return { clips, laneCount: Math.max(1, laneEnds.length) };
}

export function getWordVerticalPadding(width: number, height: number, scale: number, offsetY: number, rotation: number) {
  const rotatedHeight = Math.abs(Math.sin(rotation * Math.PI / 180)) * width;
  const extension = (Math.max(0, scale - 1) * height + rotatedHeight * scale) / 2;
  return { above: Math.max(0, extension - offsetY), below: Math.max(0, extension + offsetY) };
}

export const CAPTION_LAYOUT = {
  safeWidth: 0.88,
  lineGap: 0.12,
  wordPadding: 0.12,
  backdropPaddingX: 0.45,
  backdropPaddingY: 0.23,
  previousHeight: 1.12,
};

export function getCaptionFrameFit(config: StyleConfig, contentWidth: number, contentHeight: number, frameWidth: number, frameHeight: number) {
  const scale = config.style === 'st-hero-moment' ? 1 + HERO_PUNCH : 1;
  const drift = config.style === 'st-behind-subject' ? 2 * DEPTH_DRIFT : 0;
  const contextDepth = config.style === 'st-behind-subject' && config.revealMode === 'spotlight';
  const safeWidth = frameWidth * ((contextDepth ? 0.94 : CAPTION_LAYOUT.safeWidth) - drift);
  const safeHeight = frameHeight * getCaptionPlacement(config).safeHeight;
  const fit = getCaptionFit(contentWidth * scale, contentHeight * scale, safeWidth, safeHeight, clampTextHeight(config.textHeight) / 100);
  return { ...fit, previousWidth: Math.min(frameWidth * CAPTION_LAYOUT.safeWidth, safeWidth / Math.max(0.001, fit.x * scale)) };
}

interface CaptionLayoutWord {
  word: string;
  index: number;
  width: number;
  height: number;
  start: number;
  duration: number;
}

interface CaptionLayoutRow {
  words: CaptionLayoutWord[];
  width: number;
  height: number;
  scale: number;
  color?: string;
  headline: boolean;
  align?: 'start' | 'end';
}

interface CaptionLayoutPage {
  firstWordIndex: number;
  start: number;
  end: number;
  speechWindow?: { start: number; end: number };
  rows: CaptionLayoutRow[];
}

interface CaptionLayout {
  pages: CaptionLayoutPage[];
  headlineIndex: number;
  emphasis: Map<number, EmphasisRole>;
}

function getCaptionRowWordWidth(words: CaptionLayoutWord[], gap: number) {
  return words.reduce((sum, word) => sum + word.width, 0) + gap * Math.max(0, words.length - 1);
}

const COMPLETE_VERB_PHRASES = new Set(['hold on', 'hang on', 'come on', 'go on', 'log in', 'sign in', 'check in']);

function captionBreakPenalty(words: CaptionLayoutWord[], split: number) {
  const left = words[split - 1];
  const right = words[split];
  if (endsHeadlinePhrase(left.word) || /[,，:：]$/.test(left.word)) return 0;
  const pause = right.start - left.start - left.duration;
  if (pause >= 0.22) return 0;
  const leftWord = normalizeToken(left.word);
  const rightWord = normalizeToken(right.word);
  const lead = words[split - 2];
  if (lead && COMPLETE_VERB_PHRASES.has(`${normalizeToken(lead.word)} ${leftWord}`)) return 0.12;
  if (WEAK_TRAILING_WORDS.has(leftWord) || TITLE_ABBREVIATIONS.has(left.word.toLowerCase())) return 0.9;
  if (isNumericToken(left.word) && /^[\p{L}%]/u.test(right.word)) return 0.6;
  if (COMPARISON_WORDS.has(rightWord)) return 0.1;
  return 0.22;
}

export function getVisibleCaptionRow(row: CaptionLayoutRow, time: number, gap: number): CaptionLayoutRow {
  if (row.align !== 'end') return row;
  const words = row.words.filter(word => word.start <= time + 0.002);
  return { ...row, words, width: getCaptionRowWordWidth(words, gap) * row.scale };
}

// Size the unchanging slots around the full word and its active styling so
// timing, animated scale, and partially revealed letters cannot move a line break.
export function createCaptionLayout(
  cue: CaptionCue,
  config: StyleConfig,
  safeWidthEm: number,
  measureText: (text: string, font: string) => number,
): CaptionLayout {
  const words = getCaptionWords(cue.text);
  const revealMode = resolveEffectiveReveal(config);
  const effect = resolveEffectiveEffect(config);
  const spotlightAuto = config.spotlightAuto ?? true;
  const headlineStack = config.style === 'st-headline-stack';
  const editorial = getEditorialTreatment(config.style, effect, revealMode);
  const explicit = headlineStack ? getExplicitCaptionEmphasis(cue, words) : undefined;
  const picks = headlineStack ? explicit ?? [] : getCaptionEmphasis(cue, spotlightAuto, words);
  const emphasis = new Map<number, EmphasisRole>();
  const featured = editorial ? strongestEditorialEmphasis(picks) : undefined;
  if (featured) emphasis.set(featured.index, featured.role);
  else for (const { index, role } of picks) emphasis.set(index, role);
  const headlineIndex = getCaptionHeadlineIndex(cue, words, config.style, effect, spotlightAuto);
  const timed = getTimedCaptionWords(cue, words);
  const duration = Math.max(0.1, cue.end - cue.start);
  const wordStart = (index: number) => index >= words.length ? cue.end : timed?.[index]?.start ?? cue.start + (index / words.length) * duration;
  const wordPadding = headlineStack ? HEADLINE_WORD_PADDING : CAPTION_LAYOUT.wordPadding;
  const makeSlot = (word: string, index: number, isHeadlineWord: boolean): CaptionLayoutWord => {
    const lineHeight = headlineStack ? isHeadlineWord ? 0.95 : 1.14 : 1.27;
    let width = 0;
    let height = lineHeight;
    for (const activeWordIndex of [index, index - 1, index + 1]) {
      const spec = getWordVisualSpec({
        ...config,
        word,
        wordIndex: index,
        activeWordIndex,
        revealMode,
        effect,
        cueElapsedSec: 1,
        wordElapsedSec: 0.12,
        wordDurationSec: 0.24,
        isSpotlightKey: emphasis.has(index),
        emphasisRole: emphasis.get(index),
        isHeadlineWord,
      });
      const font = `${spec.fontStyle} ${spec.fontWeight} 100px ${spec.fontCss}`;
      let textWidth = measureText(spec.displayText, font);
      if (effect === 'scramble') {
        const paintedWord = spec.displayText === word.toUpperCase() ? word.toUpperCase() : word;
        for (let i = 0; i <= paintedWord.length; i++) {
          textWidth = Math.max(textWidth, measureText(scrambleString(paintedWord, i / paintedWord.length, index * 13), font));
        }
      }
      const baseWidth = textWidth + wordPadding * 2;
      const scale = Math.max(1, spec.scale) * (effect === 'scaleUp' ? 1.14 : effect === 'neonPulse' ? 1.09 : 1);
      const rotation = Math.abs(spec.rotateDeg) + (effect === 'flipUp' ? 5 : 0);
      const slide = headlineStack ? 0 : 0.25;
      const offset = Math.abs(spec.translateYEm) + (effect === 'maskSlide' ? slide : 0);
      const rotationWidth = Math.sin(rotation * Math.PI / 180) * lineHeight;
      const spacing = getWordVerticalPadding(baseWidth, lineHeight, scale, offset, rotation);
      width = Math.max(width, (baseWidth + rotationWidth) * scale);
      height = Math.max(height, lineHeight + 2 * Math.max(spacing.above, spacing.below));
    }
    const start = wordStart(index);
    return { word, index, width, height, start, duration: Math.max(0.01, (timed?.[index]?.end ?? wordStart(index + 1)) - start) };
  };
  const slots = words.map((word, index) => makeSlot(word, index, index === headlineIndex));

  const pageSize = revealMode === 'pop' ? 1 : Number(config.wordsPerPage) || (editorial ? 6 : 4);
  const isDepth = config.style === 'st-behind-subject';
  const singleLineDepth = isDepth && revealMode === 'spotlight';
  const gap = clampWordSpacing(config.wordSpacing);
  const backdrop = getCaptionContainerSpec(config.style, effect, config.accentColor).hasFullLineBackdrop;
  const availableWidth = Math.max(0.1, safeWidthEm - (backdrop ? 2 * CAPTION_LAYOUT.backdropPaddingX : 0));
  const makeRow = (rowWords: CaptionLayoutWord[], rowIndex: number, headline = false, align?: CaptionLayoutRow['align']): CaptionLayoutRow => {
    const width = getCaptionRowWordWidth(rowWords, gap);
    const depth = getDepthRowAppearance(config, rowIndex);
    const headlineScale = headline ? (config.headline ?? DEFAULT_HEADLINE_SETTINGS).size / 100 : align ? 0.64 : 0.78;
    const scale = headlineStack ? Math.min(headlineScale, availableWidth * 0.86 / Math.max(0.01, width)) : depth.scale;
    return {
      words: rowWords,
      width: width * scale,
      height: Math.max(...rowWords.map(word => word.height)) * scale,
      scale,
      color: depth.color,
      headline,
      align,
    };
  };

  const regularPages = new Map<number, { end: number; rows: CaptionLayoutRow[]; cost: number }>();
  if (!headlineStack && !isDepth && pageSize > 1) {
    for (let first = slots.length - 1; first >= 0; first--) {
      const limit = Math.min(slots.length, first + pageSize);
      let best: { end: number; rows: CaptionLayoutRow[]; cost: number } | undefined;
      for (let end = first + 1; end <= limit; end++) {
        const lastWord = slots[end - 1];
        const nextWord = slots[end];
        const phraseEnd = !nextWord || endsHeadlinePhrase(lastWord.word) || nextWord.start - lastWord.start - lastWord.duration > 0.45;
        const row = makeRow(slots.slice(first, end), 0);
        let rows = [row];
        let widest = row.width;
        if (widest > availableWidth && end - first > 1) {
          let bestSplit = Infinity;
          for (let split = first + 1; split < end; split++) {
            const lead = makeRow(slots.slice(first, split), 0);
            const tail = makeRow(slots.slice(split, end), 1);
            const width = Math.max(lead.width, tail.width);
            const overflow = Math.max(0, width - availableWidth);
            const score = overflow * 3 + Math.abs(lead.width - tail.width) * 0.25
              + captionBreakPenalty(slots, split) * availableWidth * 0.28;
            if (score < bestSplit) {
              bestSplit = score;
              rows = [lead, tail];
              widest = width;
            }
          }
        }
        const shrink = Math.max(0, 1 - availableWidth / widest);
        const boundary = phraseEnd ? 0 : captionBreakPenalty(slots, end);
        const lonelyWord = end - first === 1 ? 0.95 : 0;
        const sizePenalty = 4 * shrink + 4 * Math.max(0, shrink - 0.18);
        const cost = 1 + sizePenalty + boundary + lonelyWord + (rows.length - 1) * 0.14 + (regularPages.get(end)?.cost ?? 0);
        if (!best || cost <= best.cost) best = { end, rows, cost };
        if (phraseEnd) break;
      }
      if (best) regularPages.set(first, best);
    }
  }

  const pages: CaptionLayoutPage[] = [];
  const addPage = (first: number, end: number, rows: CaptionLayoutRow[]) => {
    const firstStart = wordStart(first);
    const until = wordStart(end);
    const last = slots[end - 1];
    const speechWindow = editorial && timed ? {
      start: firstStart,
      end: Math.min(until, last.start + last.duration + 0.24),
    } : undefined;
    pages.push({ firstWordIndex: first, start: first === 0 ? cue.start : firstStart, end: until, speechWindow, rows });
  };
  for (let firstWordIndex = 0; firstWordIndex < slots.length;) {
    const planned = regularPages.get(firstWordIndex);
    if (planned) {
      addPage(firstWordIndex, planned.end, planned.rows);
      firstWordIndex = planned.end;
      continue;
    }
    const remaining = slots.length - firstWordIndex;
    let nextWordIndex = Math.min(slots.length, firstWordIndex + (remaining === pageSize + 1 && pageSize > 2 ? pageSize - 1 : pageSize));
    if (headlineStack) {
      nextWordIndex = firstWordIndex + 1;
      const limit = Math.min(slots.length, firstWordIndex + HEADLINE_PHRASE_WORDS);
      while (nextWordIndex < limit) {
        const previous = slots[nextWordIndex - 1];
        if (endsHeadlinePhrase(previous.word) || slots[nextWordIndex].start - previous.start - previous.duration > HEADLINE_PAUSE_SECONDS) break;
        nextWordIndex++;
      }
    } else {
      for (let index = firstWordIndex + 1; index < nextWordIndex; index++) {
        const previous = slots[index - 1];
        if (endsHeadlinePhrase(previous.word) || slots[index].start - previous.start - previous.duration > 0.45) {
          nextWordIndex = index;
          break;
        }
      }
    }
    const pageWords = slots.slice(firstWordIndex, nextWordIndex);
    const fullRow = makeRow(pageWords, 0);
    let rows = [fullRow];
    if (headlineStack) {
      const key = explicit ? pageWords.find(({ index }) => emphasis.has(index)) : spotlightAuto ? pickHeadlineWord(pageWords) : undefined;
      if (key) {
        const index = key.index - firstWordIndex;
        if (!emphasis.has(key.index)) emphasis.set(key.index, 'key');
        const lead = pageWords.slice(0, index);
        const tail = pageWords.slice(index + 1);
        rows = [];
        if (lead.length) rows.push(makeRow(lead, 0, false, 'start'));
        rows.push(makeRow([makeSlot(key.word, key.index, true)], 0, true));
        if (tail.length) rows.push(makeRow(tail, 0, false, 'end'));
      }
    } else if (!singleLineDepth && pageWords.length > 1) {
      if (isDepth && !Number(config.wordsPerPage)) {
        const split = Math.floor(pageWords.length / 2);
        rows = [makeRow(pageWords.slice(0, split), 0), makeRow(pageWords.slice(split), 1)];
      } else if (fullRow.width > availableWidth) {
        let bestWidth = Infinity;
        for (let split = 1; split < pageWords.length; split++) {
          const first = makeRow(pageWords.slice(0, split), 0);
          const second = makeRow(pageWords.slice(split), 1);
          const width = Math.max(first.width, second.width);
          if (width < bestWidth) {
            bestWidth = width;
            rows = [first, second];
          }
        }
      }
    }
    addPage(firstWordIndex, nextWordIndex, rows);
    firstWordIndex = nextWordIndex;
  }
  return { pages, headlineIndex, emphasis };
}

function pickHeadlineWord(words: CaptionLayoutWord[]) {
  const tokens = words.map(({ word }) => /^\d+(?:[.,]\d+)?[x×]$/iu.test(normalizeToken(word)) ? 'the' : word);
  const hasMultiplier = tokens.some((token, index) => token !== words[index].word);
  const picks = suggestCaptionEmphasis(tokens.join(' '), tokens);
  const selected = picks.find(pick => words.length >= 4 || (hasMultiplier && words.length >= 3) || pick.role !== 'key');
  return selected ? words[selected.index] : undefined;
}

export function getActiveCaptionPage(layout: CaptionLayout, activeWordIndex: number, time?: number): CaptionLayoutPage | undefined {
  for (let i = layout.pages.length - 1; i >= 0; i--) {
    const page = layout.pages[i];
    if (page.firstWordIndex > activeWordIndex) continue;
    if (page.speechWindow && time !== undefined && (time < page.speechWindow.start || time >= page.speechWindow.end)) return undefined;
    return page;
  }
  return undefined;
}

export function getPreviousCaptionPage(layout: CaptionLayout, page: CaptionLayoutPage, previousLayout?: CaptionLayout): string {
  if (page.rows.length !== 1) return '';
  const index = layout.pages.indexOf(page);
  const previous = index > 0 ? layout.pages[index - 1] : previousLayout?.pages.at(-1);
  const lastWord = previous?.rows.at(-1)?.words.at(-1);
  if (index > 0 && lastWord && page.start - lastWord.start - lastWord.duration > 0.45) return '';
  return previous?.rows.flatMap(row => row.words.map(({ word }) => word)).join(' ') ?? '';
}

export function findPreviousCaption(captions: CaptionCue[], activeCue: CaptionCue | null): CaptionCue | null {
  if (!activeCue) return null;
  const sorted = captions.slice().sort((a, b) => a.start - b.start);
  const idx = sorted.findIndex((c) => c.id === activeCue.id);
  if (idx <= 0) return null;
  const prev = sorted[idx - 1];
  // A gap or an overlapping edit should not carry unrelated words into a new phrase.
  const gap = activeCue.start - prev.end;
  return gap >= -0.002 && gap <= 0.75 ? prev : null;
}

export function getCaptionWordClock(caption: CaptionCue, currentTime: number, words = caption.text.trim().split(/\s+/).filter(Boolean)) {
  const duration = Math.max(0.1, caption.end - caption.start);
  const wordDuration = duration / Math.max(1, words.length);
  const elapsed = currentTime - caption.start;
  const timed = getTimedCaptionWords(caption, words);
  if (timed?.length) {
    let index = timed.length - 1;
    while (index > 0 && currentTime + 0.005 < timed[index].start) index--;
    const word = timed[index];
    return { index, elapsed: currentTime - word.start, duration: word.end - word.start,
      interval: (timed[index + 1]?.start ?? caption.end) - word.start };
  }
  const index = Math.max(0, Math.min(words.length - 1, Math.floor(elapsed / wordDuration)));
  return { index, elapsed: elapsed - index * wordDuration, duration: wordDuration, interval: wordDuration };
}

export function getActiveWordIndex(caption: CaptionCue, currentTime: number): number {
  return getCaptionWordClock(caption, currentTime).index;
}

export function splitCaption(caption: CaptionCue): [CaptionCue, CaptionCue] | null {
  const words = caption.text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || caption.end <= caption.start) return null;
  const mid = Math.ceil(words.length / 2);
  const timed = getTimedCaptionWords(caption, words);
  const tMid = Math.round((timed?.[mid]?.start ?? ((caption.start + caption.end) / 2)) * 100) / 100;
  const minimumSpan = Math.min(timed ? 0.01 : 0.2, (caption.end - caption.start) / 2);
  const splitTime = Math.max(caption.start + minimumSpan, Math.min(caption.end - minimumSpan, tMid));
  const indexed = readCaptionEmphasis(caption.keyWords, words);
  const firstText = words.slice(0, mid).join(' ');
  const secondText = words.slice(mid).join(' ');
  const first: CaptionCue = {
    id: caption.id,
    start: caption.start,
    end: splitTime,
    text: firstText,
    keyWords: indexed ? storeCaptionEmphasis(firstText, indexed.filter(pick => pick.index < mid)) : caption.keyWords,
  };
  const second: CaptionCue = {
    id: createCueId(mid),
    start: splitTime,
    end: caption.end,
    text: secondText,
    keyWords: indexed ? storeCaptionEmphasis(secondText, indexed.filter(pick => pick.index >= mid)
      .map(pick => ({ ...pick, index: pick.index - mid }))) : caption.keyWords,
  };
  return timed ? [attachWordTiming(first, timed.slice(0, mid)), attachWordTiming(second, timed.slice(mid))] : [first, second];
}

export function shiftCaptions(
  captions: CaptionCue[],
  deltaSeconds: number,
  maxDuration?: number
): CaptionCue[] {
  return captions.map((c) => {
    const span = Math.max(0.2, c.end - c.start);
    let nextStart = Math.round(Math.max(0, c.start + deltaSeconds) * 100) / 100;
    let nextEnd = Math.round((nextStart + span) * 100) / 100;
    if (typeof maxDuration === 'number' && maxDuration > 0.2) {
      if (nextEnd > maxDuration) {
        nextEnd = Math.round(maxDuration * 100) / 100;
        nextStart = Math.round(Math.max(0, nextEnd - span) * 100) / 100;
      }
    }
    return { ...c, start: nextStart, end: Math.max(nextStart + 0.2, nextEnd) };
  });
}

export function mergeCaptionWithNext(captions: CaptionCue[], cueId: string): CaptionCue[] {
  const sorted = captions.slice().sort((a, b) => a.start - b.start);
  const idx = sorted.findIndex((c) => c.id === cueId);
  if (idx < 0 || idx >= sorted.length - 1) return captions;
  const current = sorted[idx];
  const next = sorted[idx + 1];
  const currentWords = getCaptionWords(current.text);
  const text = `${current.text.trim()} ${next.text.trim()}`.trim();
  const hasIndexed = [current, next].some(cue => cue.keyWords?.[0]?.startsWith(EMPHASIS_STORAGE_PREFIX));
  const mergedKeys = hasIndexed ? storeCaptionEmphasis(text, [
    ...getCaptionEmphasis(current),
    ...getCaptionEmphasis(next).map(pick => ({ ...pick, index: pick.index + currentWords.length })),
  ]) : Array.from(new Set([...(current.keyWords || []), ...(next.keyWords || [])]));
  const merged: CaptionCue = {
    id: current.id,
    start: current.start,
    end: Math.max(current.end, next.end),
    text,
    ...(mergedKeys.length > 0 || (current.keyWords && next.keyWords) ? { keyWords: mergedKeys } : {}),
  };
  const cue = current.wordTiming || next.wordTiming ? attachWordTiming(merged, cuesToTimedTokens([current, next])) : merged;
  return [...sorted.slice(0, idx), cue, ...sorted.slice(idx + 2)];
}

export function encodeWav16kMono(samples: Float32Array): Blob {
  const n = samples.length;
  const ab = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(ab);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  dv.setUint32(4, 36 + n * 2, true);
  writeStr(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, 16000, true);
  dv.setUint32(28, 32000, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  writeStr(36, 'data');
  dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    dv.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return new Blob([ab], { type: 'audio/wav' });
}

export function createSampleCaptions(): CaptionCue[] {
  return [
    { id: 'sample_1', start: 0.2, end: 2.2, text: 'Stop scrolling right now', keyWords: ['stop', 'now'] },
    { id: 'sample_2', start: 2.3, end: 4.5, text: 'Watch how 3x faster captions look', keyWords: ['3x', 'captions'] },
    { id: 'sample_3', start: 4.6, end: 6.7, text: 'Tap any word to Spotlight it', keyWords: ['spotlight'] },
    { id: 'sample_4', start: 6.8, end: 8.8, text: 'Export $0 watermark clips fast', keyWords: ['$0', 'export'] },
  ];
}

export interface CaptionHistoryState {
  past: CaptionCue[][];
  present: CaptionCue[];
  future: CaptionCue[][];
}

function cloneCues(cues: CaptionCue[]): CaptionCue[] {
  return cues.map((c) => ({
    ...c,
    ...(Array.isArray(c.keyWords) ? { keyWords: [...c.keyWords] } : {}),
    ...(c.wordTiming ? { wordTiming: c.wordTiming.map(word => ({ ...word })) } : {}),
  }));
}

function areCuesEqual(a: CaptionCue[], b: CaptionCue[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].start !== b[i].start ||
      a[i].end !== b[i].end ||
      a[i].text !== b[i].text ||
      JSON.stringify(a[i].keyWords) !== JSON.stringify(b[i].keyWords)
      || JSON.stringify(a[i].wordTiming) !== JSON.stringify(b[i].wordTiming)
    ) {
      return false;
    }
  }
  return true;
}

export function createCaptionHistory(initial: CaptionCue[]): CaptionHistoryState {
  return {
    past: [],
    present: cloneCues(initial),
    future: [],
  };
}

export function commitCaptionHistory(
  state: CaptionHistoryState,
  next: CaptionCue[],
  maxHistory = 40
): CaptionHistoryState {
  if (areCuesEqual(state.present, next)) return state;
  const nextPast = [...state.past, cloneCues(state.present)];
  const trimmedPast =
    nextPast.length > maxHistory ? nextPast.slice(nextPast.length - maxHistory) : nextPast;
  return {
    past: trimmedPast,
    present: cloneCues(next),
    future: [],
  };
}

export function undoCaptionHistory(state: CaptionHistoryState): CaptionHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: cloneCues(previous),
    future: [cloneCues(state.present), ...state.future],
  };
}

export function redoCaptionHistory(state: CaptionHistoryState): CaptionHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, cloneCues(state.present)],
    present: cloneCues(next),
    future: state.future.slice(1),
  };
}

export type DroppedFileKind = 'video' | 'srt' | 'unsupported';

export function classifyDroppedFile(file: Pick<File, 'name' | 'type'>): DroppedFileKind {
  const lowerName = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();
  if (lowerName.endsWith('.srt')) return 'srt';
  if (
    mime.startsWith('video/') ||
    /\.(mp4|webm|mov|m4v|ogg|ogv)$/i.test(lowerName)
  ) {
    return 'video';
  }
  return 'unsupported';
}

export function createNextCue(
  captions: CaptionCue[],
  currentTime: number,
  trimStart: number,
  duration: number,
  hasVideo: boolean,
  trimEnd = duration,
): CaptionCue | null {
  const clipStart = Math.max(0, trimStart);
  const id = createCueId(captions.length);
  if (!hasVideo) {
    const start = captions.reduce((latest, cue) => Math.max(latest, cue.end), clipStart);
    return { id, start, end: start + 2, text: '' };
  }

  const clipEnd = Math.min(duration, trimEnd);
  const playhead = Math.max(clipStart, Math.min(currentTime, clipEnd));
  const minimumSpan = 0.2;
  const gaps: { start: number; end: number }[] = [];
  let gapStart = clipStart;
  for (const cue of captions.slice().sort((a, b) => a.start - b.start)) {
    if (cue.start >= clipEnd) break;
    if (cue.start - gapStart >= minimumSpan - 1e-9) gaps.push({ start: gapStart, end: cue.start });
    gapStart = Math.max(gapStart, cue.end);
  }
  if (clipEnd - gapStart >= minimumSpan - 1e-9) gaps.push({ start: gapStart, end: clipEnd });

  // Keep a playhead inside the gap when possible. A small adjustment near
  // its end leaves enough on-screen time for the caption to be legible.
  let nearest: CaptionCue | null = null;
  let distance = Infinity;
  for (const gap of gaps) {
    const start = Math.max(gap.start, Math.min(playhead, gap.end - minimumSpan));
    const delta = Math.abs(start - playhead);
    if (delta >= distance) continue;
    distance = delta;
    nearest = { id, start, end: Math.min(start + 2, gap.end), text: '' };
  }
  return nearest;
}

export function snapCueStartToTime(
  cue: CaptionCue,
  playheadTime: number,
  duration?: number
): CaptionCue {
  const span = Math.max(0.4, cue.end - cue.start);
  const clipEnd = typeof duration === 'number' && duration > 0 ? duration : Infinity;
  const nextStart = Math.min(Math.round(Math.max(0, playheadTime) * 10) / 10, Math.max(0, clipEnd - 0.2));
  const nextEnd = Math.min(clipEnd, Math.round((nextStart + span) * 10) / 10);
  return { ...cue, start: nextStart, end: nextEnd };
}
