import {
  CAPTION_STYLE_LIBRARY,
  getCaptionPresetStyle,
  type PresetIntent,
  type StyleConfig,
} from '../utils/captions.ts';
export { SAMPLE_CLIP_CAPTIONS as galleryPreviewCues } from '../utils/sampleClip.ts';

export interface GalleryTemplate {
  id: string;
  title: string;
  description: string;
  category: PresetIntent;
  style: StyleConfig;
  sampleText: string;
}

export const galleryTemplates: GalleryTemplate[] = CAPTION_STYLE_LIBRARY.map(pack => ({
  id: pack.id,
  title: pack.label,
  category: pack.intent,
  description: pack.subtitle,
  style: getCaptionPresetStyle(pack),
  sampleText: pack.sampleText,
}));
