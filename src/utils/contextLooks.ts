import type { EmphasisRole } from '../../shared/captionEmphasis.ts';
import type { CaptionFont, CaptionStyle, CuratedPresetPack, RevealMode, WordVisualSpec } from './captions.ts';
import { getCaptionContrastInk } from './captionPaint.ts';
import { HEADLINE_ACCENT_COLOR, HEADLINE_SAMPLE_TEXT } from './headlineStack.ts';

export const CONTEXT_PRESET_PACKS: CuratedPresetPack[] = [
  {
    id: 'pack-headline-stack', label: 'Headline Stack', intent: 'context', featured: true,
    subtitle: 'Small spoken lines frame a glowing keyword', sampleText: HEADLINE_SAMPLE_TEXT,
    apply: { style: 'st-headline-stack', fontFamily: 'manrope', position: 'pos-third', accentColor: HEADLINE_ACCENT_COLOR, fontSize: 27, revealMode: 'spotlight', effect: 'maskSlide', wordsPerPage: 'auto', wordSpacing: 0.15 },
  },
  {
    id: 'pack-focus-cut', label: 'Focus Cut', intent: 'context',
    subtitle: 'Steady white glow with key words colored from the first frame', sampleText: 'Find real value.',
    apply: { style: 'st-hormozi', fontFamily: 'manrope', position: 'pos-third', accentColor: '#ffe166', fontSize: 25, revealMode: 'spotlight', effect: 'none', wordsPerPage: '3', wordSpacing: 0.16 },
  },
  {
    id: 'pack-marker-line', label: 'Marker Line', intent: 'context',
    subtitle: 'Mint marker tags highlight the words that carry the line', sampleText: 'Small wins add up.',
    apply: { style: 'st-highlight', fontFamily: 'manrope', position: 'pos-third', accentColor: '#9af1c8', fontSize: 23, revealMode: 'spotlight', effect: 'fadeIn', wordsPerPage: '4', wordSpacing: 0.16 },
  },
  {
    id: 'pack-editorial-accent', label: 'Editorial Accent', intent: 'context',
    subtitle: 'Ivory serif text with warm italic emphasis', sampleText: 'Find your voice.',
    apply: { style: 'st-editorial', fontFamily: 'editorial', position: 'pos-third', accentColor: '#ffc8ad', fontSize: 28, revealMode: 'spotlight', effect: 'fadeIn', wordsPerPage: '4', wordSpacing: 0.17 },
  },
  {
    id: 'pack-contrast-cut', label: 'Contrast Cut', intent: 'context',
    subtitle: 'Strong condensed type singles out the turning point', sampleText: 'Comfort versus growth.',
    apply: { style: 'st-classic', fontFamily: 'manrope', position: 'pos-third', accentColor: '#d4c4ff', fontSize: 25, revealMode: 'spotlight', effect: 'maskSlide', wordsPerPage: '3', wordSpacing: 0.16 },
  },
  {
    id: 'pack-studio-lower-third', label: 'Studio Lower Third', intent: 'context',
    subtitle: 'Steady dialogue on charcoal with an ice-blue accent', sampleText: 'Here is the story.',
    apply: { style: 'st-cinema', fontFamily: 'manrope', position: 'pos-bottom', accentColor: '#93ddff', fontSize: 22, revealMode: 'spotlight', effect: 'none', wordsPerPage: '4', wordSpacing: 0.16 },
  },
  {
    id: 'pack-data-stamp', label: 'Data Stamp', intent: 'context',
    subtitle: 'Monospaced captions with a clear badge around the figure', sampleText: 'Revenue rose 42%.',
    apply: { style: 'st-typewriter', fontFamily: 'mono', position: 'pos-third', accentColor: '#a9e9ff', fontSize: 22, revealMode: 'spotlight', effect: 'fadeIn', wordsPerPage: '3', wordSpacing: 0.16 },
  },
  {
    id: 'pack-hero-line', label: 'Hero Line', intent: 'context',
    subtitle: 'The phrase punches in as its strongest word lands', sampleText: 'This changes everything.',
    apply: { style: 'st-hero-moment', fontFamily: 'manrope', position: 'pos-third', accentColor: '#ffb99a', fontSize: 26, revealMode: 'spotlight', effect: 'none', wordsPerPage: '3', wordSpacing: 0.18 },
  },
  {
    id: 'pack-depth-headline', label: 'Depth Headline', intent: 'context',
    subtitle: 'Solid titles behind the subject with a readable outline across them', sampleText: 'Big ideas.',
    apply: { style: 'st-behind-subject', fontFamily: 'impact', position: 'pos-centre', accentColor: '#ffe582', fontSize: 38, revealMode: 'spotlight', effect: 'none', wordsPerPage: '2', wordSpacing: 0.14 },
  },
  {
    id: 'pack-depth-outline', label: 'Depth Outline', intent: 'context',
    subtitle: 'Hollow lettering slides behind the subject’s outline', sampleText: 'Past the noise.',
    apply: { style: 'st-behind-subject', fontFamily: 'system', position: 'pos-centre', accentColor: '#9ddfff', fontSize: 35, revealMode: 'spotlight', effect: 'maskSlide', wordsPerPage: '3', wordSpacing: 0.12 },
  },
  {
    id: 'pack-depth-editorial', label: 'Depth Editorial', intent: 'context',
    subtitle: 'Wide serif titles sit behind the speaker with soft color accents', sampleText: 'Quiet confidence.',
    apply: { style: 'st-behind-subject', fontFamily: 'editorial', position: 'pos-centre', accentColor: '#ffd0b4', fontSize: 36, revealMode: 'spotlight', effect: 'fadeIn', wordsPerPage: '2', wordSpacing: 0.12 },
  },
];

const contextColors = { positive: '#a5efbf', caution: '#ff9a91', number: '#94e2ff' };
const contextStyles = new Set(CONTEXT_PRESET_PACKS.map(pack => pack.apply.style));

export function usesContextEmphasis(style: CaptionStyle, reveal: RevealMode): boolean {
  return reveal === 'spotlight' && contextStyles.has(style);
}

export function getContextWordSpec(
  style: CaptionStyle, fontFamily: CaptionFont | undefined, fontCss: string,
  word: string, emphasis: EmphasisRole | undefined, accent: string,
  reservedEmphasis = emphasis,
): WordVisualSpec {
  const editorial = style === 'st-editorial';
  const markerLine = style === 'st-highlight';
  const lowerThird = style === 'st-cinema';
  const serif = editorial || (style === 'st-behind-subject' && fontFamily === 'editorial');
  const hollow = style === 'st-behind-subject' && fontFamily === 'system';
  const condensed = style === 'st-classic' && Boolean(emphasis);
  const marker = Boolean(emphasis) && (markerLine || style === 'st-typewriter');
  const color = !editorial && !markerLine && !lowerThird && emphasis && emphasis !== 'key' ? contextColors[emphasis] : accent;
  const ink = emphasis ? color : serif ? '#fff4e6' : '#ffffff';

  return {
    displayText: style === 'st-hormozi' || condensed || (style === 'st-behind-subject' && !serif) ? word.toUpperCase() : word,
    fontCss: condensed ? '"Oswald", Impact, sans-serif' : fontCss,
    fontWeight: lowerThird ? 650 : serif ? 700 : emphasis || style === 'st-hormozi' || style === 'st-behind-subject' ? 800 : 650,
    fontStyle: serif && (editorial ? reservedEmphasis : emphasis) ? 'italic' : 'normal',
    color: hollow ? 'transparent' : marker ? getCaptionContrastInk(color) : ink,
    backgroundColor: marker ? color : null,
    borderRadiusEm: style === 'st-typewriter' ? 0.14 : markerLine ? 0.32 : 0.22,
    outlineColor: hollow ? ink : editorial ? '#241914' : undefined,
    outlineWidthEm: hollow ? 0.055 : editorial ? 0.039 : undefined,
    opacity: 1,
    scale: condensed ? 1.13 : 1,
    translateYEm: 0,
    rotateDeg: 0,
    shadowMode: marker || lowerThird ? 'none' : style === 'st-hormozi' ? 'glow' : 'soft',
    isSpotlightKey: Boolean(emphasis),
  };
}
