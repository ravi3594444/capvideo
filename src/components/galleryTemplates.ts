import {
  CAPTION_STYLE_CATALOG,
  CURATED_PRESET_PACKS,
  DEFAULT_STYLE_CONFIG,
  getCaptionPresetStyle,
  type CaptionStyleCategory,
  type StyleConfig,
} from '../utils/captions.ts';
export { SAMPLE_CLIP_CAPTIONS as galleryPreviewCues } from '../utils/sampleClip.ts';

export interface GalleryTemplate {
  id: string;
  title: string;
  description: string;
  category: CaptionStyleCategory | 'preset' | 'context';
  style: StyleConfig;
  sampleText?: string;
}

const preferredLooks = [
  'pack-focus-cut', 'pack-headline-stack', 'pack-spotlight', 'pack-editorial-accent',
  'pack-broadcast', 'pack-signal-highlight', 'pack-marker-mix', 'pack-depth-headline',
  'pack-studio-lower-third', 'pack-press-card', 'pack-heavy-outline',
  'pack-conversation', 'pack-field-notes', 'pack-type-remix',
  'pack-neon-club', 'pack-behind-subject', 'pack-hero-moment',
];

function lookPriority(id: string) {
  const position = preferredLooks.indexOf(id);
  return position < 0 ? preferredLooks.length : position;
}

export const galleryTemplates: GalleryTemplate[] = [
  ...CAPTION_STYLE_CATALOG.filter(({ id }) => id !== 'st-behind-subject' && id !== 'st-hero-moment' && id !== 'st-headline-stack').map((entry): GalleryTemplate => ({
    id: entry.id,
    title: entry.label,
    category: entry.category,
    description: entry.desc,
    style: {
      ...DEFAULT_STYLE_CONFIG,
      style: entry.id,
      fontFamily: entry.defaultFont ?? DEFAULT_STYLE_CONFIG.fontFamily,
      revealMode: entry.defaultReveal,
      effect: entry.defaultEffect,
    },
  })),
  ...CURATED_PRESET_PACKS.map((pack): GalleryTemplate => ({
    id: pack.id,
    title: pack.label,
    category: pack.intent === 'context' ? 'context' : 'preset',
    description: pack.subtitle,
    style: getCaptionPresetStyle(pack),
    sampleText: pack.sampleText,
  })),
].sort((first, second) => lookPriority(first.id) - lookPriority(second.id));
