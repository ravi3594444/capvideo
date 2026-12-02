import {
  CAPTION_FONT_OPTIONS,
  CAPTION_STYLE_CATALOG,
  clampTextHeight,
  clampVerticalPosition,
  clampWordSpacing,
  DEFAULT_STYLE_CONFIG,
  ENTRANCE_EFFECT_OPTIONS,
  REVEAL_MODE_OPTIONS,
  TEXT_HEIGHT,
  type AspectRatio,
  type CaptionBlendMode,
  type CaptionCue,
  type CaptionFont,
  type CaptionPosition,
  type CaptionStyle,
  type EntranceEffect,
  type PageLayoutMode,
  type RevealMode,
  type StyleConfig,
  type WordsPerPage,
} from './captions';
import { readHeadlineSettings } from './headlineStack';

const RECENT_DRAFTS_KEY = 'caption-lite:recent-drafts:v1';
const LEGACY_DRAFT_ID = 'legacy-studio-draft';

export const DRAFT_STORAGE_KEY = 'caption-lite:studio-draft:v1';

export interface StudioDraft {
  id?: string;
  projectTitle: string;
  aspect: AspectRatio;
  language: string;
  loopClip: boolean;
  styleConfig: StyleConfig;
  captions: CaptionCue[];
  updatedAt: number;
}

const VALID_ASPECTS = new Set<AspectRatio>(['r916', 'r11', 'r169']);
const VALID_STYLES = new Set<CaptionStyle>(CAPTION_STYLE_CATALOG.map((s) => s.id));
const VALID_FONTS = new Set<CaptionFont>(CAPTION_FONT_OPTIONS.map((f) => f.id));
const VALID_POSITIONS = new Set<CaptionPosition>(['pos-bottom', 'pos-third', 'pos-centre']);
const VALID_REVEALS = new Set<RevealMode>(REVEAL_MODE_OPTIONS.map((r) => r.id));
const VALID_EFFECTS = new Set<EntranceEffect>(ENTRANCE_EFFECT_OPTIONS.map((e) => e.id));
const VALID_WORDS_PER_PAGE = new Set<WordsPerPage>(['auto', '2', '3', '4']);
const VALID_PAGE_LAYOUTS = new Set<PageLayoutMode>(['replace', 'stack']);
const VALID_BLEND_MODES = new Set<CaptionBlendMode>(['normal', 'difference']);
const DEFAULT_STYLE_KEYS = Object.keys(DEFAULT_STYLE_CONFIG) as (keyof StyleConfig)[];

export function hasStudioDraftContent(draft: StudioDraft): boolean {
  return draft.captions.length > 0
    || draft.projectTitle !== 'Untitled Reel'
    || draft.aspect !== 'r916'
    || draft.language !== 'en-US'
    || draft.loopClip
    || clampTextHeight(draft.styleConfig.textHeight) !== TEXT_HEIGHT.normal
    || clampVerticalPosition(draft.styleConfig.verticalPosition) !== undefined
    || DEFAULT_STYLE_KEYS.some(key => draft.styleConfig[key] !== DEFAULT_STYLE_CONFIG[key]);
}

export function serializeStudioDraft(draft: StudioDraft): string {
  return JSON.stringify(draft);
}

export function parseStudioDraft(raw: string | null): StudioDraft | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StudioDraft> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.captions)) return null;

    const cleanCaptions: CaptionCue[] = [];
    for (let i = 0; i < parsed.captions.length && cleanCaptions.length < 500; i++) {
      const item = parsed.captions[i] as Partial<CaptionCue> | null;
      if (!item || typeof item !== 'object') continue;
      const start = Number(item.start);
      const end = Number(item.end);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      const cleanKeys = Array.isArray(item.keyWords)
        ? item.keyWords
            .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
            .map((k) => k.trim().slice(0, 64))
            .slice(0, 40)
        : undefined;
      const wordTiming = Array.isArray(item.wordTiming) && item.wordTiming.length <= 150
        && item.wordTiming.every(word => word && typeof word.text === 'string' && word.text.length <= 500
          && Number.isFinite(word.start) && Number.isFinite(word.end)
          && word.start >= 0 && word.end <= 1 && word.end >= word.start)
        ? item.wordTiming.map(({ text, start, end }) => ({ text, start, end }))
        : undefined;
      cleanCaptions.push({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.slice(0, 80) : `draft_${i}`,
        start: Math.max(0, start),
        end: Math.max(Math.max(0, start) + 0.1, end),
        text: typeof item.text === 'string' ? item.text.slice(0, 500) : '',
        ...(cleanKeys ? { keyWords: cleanKeys } : {}),
        ...(wordTiming ? { wordTiming } : {}),
      });
    }

    const rawStyle = parsed.styleConfig as Partial<StyleConfig> | undefined;
    const styleConfig: StyleConfig = {
      style:
        rawStyle && VALID_STYLES.has(rawStyle.style as CaptionStyle)
          ? (rawStyle.style as CaptionStyle)
          : DEFAULT_STYLE_CONFIG.style,
      fontFamily:
        rawStyle && VALID_FONTS.has(rawStyle.fontFamily as CaptionFont)
          ? (rawStyle.fontFamily as CaptionFont)
          : DEFAULT_STYLE_CONFIG.fontFamily,
      position:
        rawStyle && VALID_POSITIONS.has(rawStyle.position as CaptionPosition)
          ? (rawStyle.position as CaptionPosition)
          : DEFAULT_STYLE_CONFIG.position,
      accentColor:
        rawStyle &&
        typeof rawStyle.accentColor === 'string' &&
        /^#[0-9a-f]{6}$/i.test(rawStyle.accentColor)
          ? rawStyle.accentColor
          : DEFAULT_STYLE_CONFIG.accentColor,
      fontSize:
        rawStyle && typeof rawStyle.fontSize === 'number' && Number.isFinite(rawStyle.fontSize)
          ? Math.min(38, Math.max(14, Math.round(rawStyle.fontSize)))
          : DEFAULT_STYLE_CONFIG.fontSize,
      textHeight: clampTextHeight(rawStyle?.textHeight),
      verticalPosition: clampVerticalPosition(rawStyle?.verticalPosition),
      wordSpacing:
        rawStyle && typeof rawStyle.wordSpacing === 'number' && Number.isFinite(rawStyle.wordSpacing)
          ? clampWordSpacing(rawStyle.wordSpacing)
          : DEFAULT_STYLE_CONFIG.wordSpacing,
      revealMode:
        rawStyle && VALID_REVEALS.has(rawStyle.revealMode as RevealMode)
          ? (rawStyle.revealMode as RevealMode)
          : DEFAULT_STYLE_CONFIG.revealMode,
      effect:
        rawStyle && VALID_EFFECTS.has(rawStyle.effect as EntranceEffect)
          ? (rawStyle.effect as EntranceEffect)
          : DEFAULT_STYLE_CONFIG.effect,
      wordsPerPage:
        rawStyle && VALID_WORDS_PER_PAGE.has(rawStyle.wordsPerPage as WordsPerPage)
          ? (rawStyle.wordsPerPage as WordsPerPage)
          : DEFAULT_STYLE_CONFIG.wordsPerPage,
      pageLayout:
        rawStyle && VALID_PAGE_LAYOUTS.has(rawStyle.pageLayout as PageLayoutMode)
          ? (rawStyle.pageLayout as PageLayoutMode)
          : DEFAULT_STYLE_CONFIG.pageLayout,
      spotlightAuto:
        rawStyle && typeof rawStyle.spotlightAuto === 'boolean'
          ? rawStyle.spotlightAuto
          : DEFAULT_STYLE_CONFIG.spotlightAuto,
      blendMode:
        rawStyle && VALID_BLEND_MODES.has(rawStyle.blendMode as CaptionBlendMode)
          ? (rawStyle.blendMode as CaptionBlendMode)
          : DEFAULT_STYLE_CONFIG.blendMode,
      ...(rawStyle?.style === 'st-headline-stack' && { headline: readHeadlineSettings(rawStyle.headline) }),
    };

    return {
      ...(typeof parsed.id === 'string' && parsed.id ? { id: parsed.id.slice(0, 80) } : {}),
      projectTitle:
        typeof parsed.projectTitle === 'string' && parsed.projectTitle.trim()
          ? parsed.projectTitle.slice(0, 120)
          : 'Untitled Reel',
      aspect: VALID_ASPECTS.has(parsed.aspect as AspectRatio)
        ? (parsed.aspect as AspectRatio)
        : 'r916',
      language:
        typeof parsed.language === 'string' && parsed.language.trim()
          ? parsed.language.slice(0, 32)
          : 'en-US',
      loopClip: Boolean(parsed.loopClip),
      styleConfig,
      captions: cleanCaptions,
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : Date.now(),
    };
  } catch {
    return null;
  }
}

export function loadLocalDraft(): StudioDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const draft = parseStudioDraft(window.localStorage.getItem(DRAFT_STORAGE_KEY));
    return draft && { ...draft, id: draft.id ?? LEGACY_DRAFT_ID };
  } catch {
    return null;
  }
}

export function saveLocalDraft(draft: StudioDraft): void {
  if (typeof window === 'undefined') return;
  try {
    const storage = window.localStorage;
    const id = draft.id ?? LEGACY_DRAFT_ID;
    const latest = loadLocalDraft();
    if (latest?.id !== id) {
      const archived = readArchivedDrafts();
      if (!hasStudioDraftContent(draft) && !archived.some(item => item.id === id)) return;
      if (latest) {
        storage.setItem(RECENT_DRAFTS_KEY, JSON.stringify(mergeDrafts(latest, archived)));
      }
    }
    storage.setItem(DRAFT_STORAGE_KEY, serializeStudioDraft({ ...draft, id }));
  } catch {
    // ignore storage quota restrictions
  }
}

export function clearLocalDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function readArchivedDrafts(): StudioDraft[] {
  try {
    const records: unknown = JSON.parse(window.localStorage.getItem(RECENT_DRAFTS_KEY) || '[]');
    if (!Array.isArray(records)) return [];
    return records
      .map((record) => parseStudioDraft(JSON.stringify(record)))
      .filter((draft): draft is StudioDraft => Boolean(draft?.id));
  } catch {
    return [];
  }
}

function mergeDrafts(latest: StudioDraft | null, archived: StudioDraft[]): StudioDraft[] {
  const byId = new Map<string, StudioDraft>();
  for (const draft of latest ? [...archived, latest] : archived) {
    if (!draft.id) continue;
    const previous = byId.get(draft.id);
    if (!previous || draft.updatedAt >= previous.updatedAt) byId.set(draft.id, draft);
  }
  return [...byId.values()].sort((first, second) => second.updatedAt - first.updatedAt);
}

export function loadRecentDrafts(): StudioDraft[] {
  if (typeof window === 'undefined') return [];
  return mergeDrafts(loadLocalDraft(), readArchivedDrafts()).filter(hasStudioDraftContent);
}
