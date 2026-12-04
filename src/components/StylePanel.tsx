import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Bookmark, BookmarkPlus, Check, ChevronDown, Columns2, Pause, Play, RotateCcw, SlidersHorizontal, Sparkles, Trash2, Waves, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  CAPTION_FONT_OPTIONS,
  CAPTION_STYLE_CATALOG,
  clampTextHeight,
  clampVerticalPosition,
  clampWordSpacing,
  CURATED_PRESET_PACKS,
  ENTRANCE_EFFECT_OPTIONS,
  getCaptionPlacement,
  getCaptionPresetStyle,
  getCaptionLookPreviewTime,
  REVEAL_MODE_OPTIONS,
  STYLE_PREVIEW_SAMPLE,
  TEXT_HEIGHT,
  resolveEffectiveEffect,
  resolveEffectiveReveal,
  type CaptionBlendMode,
  type CaptionCue,
  type CaptionFont,
  type CaptionPosition,
  type CuratedPresetPack,
  type CaptionMotion,
  type StyleConfig,
} from '../utils/captions';
import { usesContextEmphasis } from '../utils/contextLooks';
import { DEFAULT_HEADLINE_SETTINGS, HEADLINE_ACCENT_COLOR, HEADLINE_LIMITS, type HeadlineSettings } from '../utils/headlineStack';
import type { CloudStylePreset } from '../lib/firestoreService';
import { CaptionOverlay } from './CaptionOverlay';
import './caption-looks.css';

interface StylePanelProps {
  styleConfig: StyleConfig;
  previewConfig: StyleConfig | null;
  previewLabel: string | null;
  showAppliedPreview: boolean;
  sampleCue: CaptionCue | null;
  videoInView: boolean;
  presets: CloudStylePreset[];
  signedIn: boolean;
  analyzingEmphasis: boolean;
  emphasisStatus: string;
  canAnalyzeEmphasis: boolean;
  aiEmphasisAvailable: boolean;
  onAnalyzeEmphasis: () => void;
  onChange: (next: StyleConfig) => void;
  onPreviewChange: (next: StyleConfig | null, label?: string) => void;
  onComparePreview: () => void;
  onReplayOnVideo?: () => void;
  onViewOnVideo?: () => void;
  onSavePreset: (name: string) => Promise<void>;
  onDeletePreset: (presetId: string) => Promise<void>;
  onSignInPrompt: () => void;
}

type LookFilter = 'featured' | CuratedPresetPack['intent'];

const LOOK_FILTERS: { id: LookFilter; label: string }[] = [
  { id: 'featured', label: 'Featured' },
  { id: 'context', label: 'Context' },
  { id: 'clean', label: 'Clean' },
  { id: 'social', label: 'Social' },
  { id: 'expressive', label: 'Expressive' },
];

const LOOK_SPECIMENS = CURATED_PRESET_PACKS.map((look) => ({
  look,
  cue: { ...STYLE_PREVIEW_SAMPLE, id: `look_${look.id}`, text: look.sampleText },
  config: {
    ...getCaptionPresetStyle(look),
    position: 'pos-centre',
    verticalPosition: undefined,
  } satisfies StyleConfig,
}));

function findMatchingLook(config: StyleConfig) {
  if (config.verticalPosition !== undefined) return undefined;
  return CURATED_PRESET_PACKS.find((look) => Object.entries(getCaptionPresetStyle(look, config.textHeight))
    .every(([key, value]) => config[key as keyof StyleConfig] === value));
}

const POSITION_OPTIONS: { value: CaptionPosition; label: string }[] = [
  { value: 'pos-bottom', label: 'Bottom' },
  { value: 'pos-third', label: 'Lower third' },
  { value: 'pos-centre', label: 'Centre' },
];

const EFFECT_DESCRIPTIONS: Record<CaptionMotion, string> = {
  none: 'Keeps the selected caption style without an added motion effect.',
  fadeIn: 'Brings in each phrase with a short fade.',
  scaleUp: 'Adds a small scale change on the key word.',
  maskSlide: 'Slides the phrase up as it fades in.',
  typewriter: 'Writes each word on its spoken beat and dims upcoming words.',
  flipUp: 'Tilts the phrase into place as it slides up.',
  wave: 'Lifts the key word slightly as it’s spoken.',
  neonPulse: 'Keeps the glow steady with a gentle pulse on spoken words.',
};

function CaptionMotionPreview({ cue, previousCue, config, playing, onScrub }: {
  cue: CaptionCue;
  previousCue?: CaptionCue;
  config: StyleConfig;
  playing: boolean;
  onScrub?: () => void;
}) {
  const duration = Math.max(0.001, cue.end - cue.start);
  const [elapsed, setElapsed] = useState(() => playing ? Math.min(0.02, duration / 2) : getCaptionLookPreviewTime(cue, config) - cue.start);

  useEffect(() => {
    if (!playing) return;
    let lastTick = performance.now();
    let frame: number;
    const animate = (now: number) => {
      if (now - lastTick >= 28) {
        const step = (now - lastTick) / 1000;
        lastTick = now;
        setElapsed((previous) => (previous + step) % duration);
      }
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [duration, playing]);

  const playhead = Math.max(0, Math.min(elapsed, duration - 0.001));
  return (
    <>
      <div data-testid="live-style-preview" className="caption-look-live" aria-hidden="true">
        <CaptionOverlay cue={cue} previousCue={previousCue} currentTime={cue.start + playhead} config={config} />
        {!onScrub && <div className="caption-look-progress"><span style={{ transform: `scaleX(${playhead / duration})` }} /></div>}
      </div>
      {onScrub && (
        <div className="caption-headline-timeline">
          <label htmlFor="caption-headline-playhead">Reveal timing</label>
          <output htmlFor="caption-headline-playhead" aria-hidden="true">{playhead.toFixed(2)} / {duration.toFixed(2)}s</output>
          <input id="caption-headline-playhead" type="range" min={0} max={duration} step={0.01} value={playhead}
            aria-valuetext={`${playhead.toFixed(2)} seconds into the caption`} onChange={(event) => {
              onScrub();
              setElapsed(event.currentTarget.valueAsNumber);
            }} />
        </div>
      )}
    </>
  );
}

function StyleOptions({ label, value, icon, children }: { label: string; value?: string; icon: ReactNode; children: ReactNode }) {
  return (
    <details className="caption-look-options" name="caption-style-options">
      <summary>
        {icon}
        <span>{label}</span>
        {value && <span className="caption-look-options-value">{value}</span>}
        <ChevronDown size={14} className="caption-look-chevron" aria-hidden="true" />
      </summary>
      <div className="caption-look-options-body">{children}</div>
    </details>
  );
}

function CaptionColorField({ id, label, color, onChange }: { id: string; label: string; color: string; onChange: (color: string) => void }) {
  return (
    <div className="caption-look-color">
      <Label htmlFor={id}>{label}</Label>
      <div>
        <input id={id} type="color" value={color} onChange={(event) => onChange(event.target.value)} />
        <span>{color}</span>
      </div>
    </div>
  );
}

const HEADLINE_REVEALS = [
  { id: 'maskSlide', label: 'Soft paint' },
  { id: 'fadeIn', label: 'Fade' },
  { id: 'none', label: 'Instant' },
] as const;

function HeadlineSlider({ setting, label, value, disabled, onChange }: {
  setting: 'size' | 'glow' | 'spread';
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const id = `headline-${setting}`;
  return (
    <div>
      <div className="caption-headline-setting">
        <Label htmlFor={id}>{label}</Label>
        <output htmlFor={id}>{value}%</output>
      </div>
      <Slider id={id} aria-label={label} getAriaValueText={(_, number) => `${number}%`}
        {...HEADLINE_LIMITS[setting]} step={1} value={[value]} disabled={disabled}
        onValueChange={(next) => onChange(typeof next === 'number' ? next : next[0])} />
    </div>
  );
}

function HeadlineControls({ config, onChange }: { config: StyleConfig; onChange: (config: StyleConfig) => void }) {
  const headline = config.headline ?? DEFAULT_HEADLINE_SETTINGS;
  const effect = resolveEffectiveEffect(config);
  const isDefault = config.accentColor.toLowerCase() === HEADLINE_ACCENT_COLOR && effect === 'maskSlide'
    && Object.entries(DEFAULT_HEADLINE_SETTINGS).every(([key, value]) => headline[key as keyof HeadlineSettings] === value);
  const updateHeadline = (patch: Partial<HeadlineSettings>) => onChange({ ...config, headline: { ...headline, ...patch } });

  return (
    <section className="caption-headline-controls" aria-labelledby="caption-headline-title">
      <div className="caption-headline-setting">
        <h3 id="caption-headline-title">Headline Stack</h3>
        <button type="button" className="caption-look-preview-toggle" disabled={isDefault} onClick={() => onChange({
          ...config, accentColor: HEADLINE_ACCENT_COLOR, headline: undefined, effect: 'maskSlide',
        })}>
          <RotateCcw size={13} aria-hidden="true" /> Reset look
        </button>
      </div>
      <div className="caption-headline-colors">
        <CaptionColorField id="headline-accent-color" label="Keyword colour" color={config.accentColor} onChange={(accentColor) => onChange({ ...config, accentColor })} />
        <CaptionColorField id="headline-support-color" label="Supporting text colour" color={headline.supportColor} onChange={(supportColor) => updateHeadline({ supportColor })} />
      </div>
      <div className="caption-headline-sliders">
        <HeadlineSlider setting="size" label="Keyword size" value={headline.size} onChange={(size) => updateHeadline({ size })} />
      </div>
      <div className="caption-headline-entrance" role="group" aria-labelledby="headline-entrance-label">
        <span id="headline-entrance-label">Keyword reveal</span>
        <div>
          {HEADLINE_REVEALS.map(({ id, label }) => (
            <button key={id} className="caption-look-choice" type="button" aria-pressed={effect === id}
              onClick={() => onChange({ ...config, effect: id })}>{label}</button>
          ))}
        </div>
      </div>
      <div className="caption-headline-finish">
        <h4>Glow &amp; contrast</h4>
        <div className="caption-headline-sliders caption-headline-glow">
          <HeadlineSlider setting="glow" label="Glow strength" value={headline.glow} onChange={(glow) => updateHeadline({ glow })} />
          <HeadlineSlider setting="spread" label="Glow spread" value={headline.spread} disabled={headline.glow === 0}
            onChange={(spread) => updateHeadline({ spread })} />
        </div>
        <div className="caption-headline-toggles">
          <div className="caption-headline-setting">
            <Label htmlFor="headline-stroke">Outline</Label>
            <Switch id="headline-stroke" size="sm" checked={headline.stroke} onCheckedChange={(stroke) => updateHeadline({ stroke })} />
          </div>
          <div className="caption-headline-setting">
            <Label htmlFor="headline-shadow">Shadow</Label>
            <Switch id="headline-shadow" size="sm" checked={headline.shadow} onCheckedChange={(shadow) => updateHeadline({ shadow })} />
          </div>
        </div>
      </div>
      <div className="caption-headline-keyword">
        <div className="caption-headline-setting">
          <Label htmlFor="headline-auto-keyword">Pick keyword automatically</Label>
          <Switch id="headline-auto-keyword" size="sm" checked={config.spotlightAuto ?? true}
            onCheckedChange={(spotlightAuto) => onChange({ ...config, spotlightAuto })} />
        </div>
        <p className="caption-headline-help">To pick the headline word, tap a word on your video and mark it under Emphasize words.</p>
      </div>
    </section>
  );
}

export function StylePanel({
  styleConfig,
  previewConfig,
  previewLabel,
  showAppliedPreview,
  sampleCue,
  videoInView,
  presets,
  signedIn,
  analyzingEmphasis,
  emphasisStatus,
  canAnalyzeEmphasis,
  aiEmphasisAvailable,
  onAnalyzeEmphasis,
  onChange,
  onPreviewChange,
  onComparePreview,
  onReplayOnVideo,
  onViewOnVideo,
  onSavePreset,
  onDeletePreset,
  onSignInPrompt,
}: StylePanelProps) {
  const [presetName, setPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetMsg, setPresetMsg] = useState('');
  const [animating, setAnimating] = useState(() => !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [replayKey, setReplayKey] = useState(0);
  const [filter, setFilter] = useState<LookFilter>(() => findMatchingLook(styleConfig)?.intent === 'context' ? 'context' : 'featured');
  const [styleView, setStyleView] = useState<'looks' | 'customize'>('looks');
  const [showPreview, setShowPreview] = useState(false);
  const previewToggleRef = useRef<HTMLButtonElement>(null);

  const displayedConfig = previewConfig ?? styleConfig;
  const textHeight = clampTextHeight(displayedConfig.textHeight);
  const customPosition = clampVerticalPosition(displayedConfig.verticalPosition);
  const depthStyle = displayedConfig.style === 'st-behind-subject';
  const headlineStyle = displayedConfig.style === 'st-headline-stack';
  const presetPlacement = getCaptionPlacement({ ...displayedConfig, verticalPosition: undefined });
  const presetPosition = Math.round((presetPlacement.anchor - 0.06) / 0.88 * 100);
  const effectiveReveal = REVEAL_MODE_OPTIONS.find((option) => option.id === resolveEffectiveReveal(displayedConfig)) ?? REVEAL_MODE_OPTIONS[0];
  const effectiveEffect = ENTRANCE_EFFECT_OPTIONS.find((option) => option.id === resolveEffectiveEffect(displayedConfig)) ?? ENTRANCE_EFFECT_OPTIONS[0];
  const showEmphasis = filter === 'context' || usesContextEmphasis(displayedConfig.style, effectiveReveal.id);
  const appliedStyle = CAPTION_STYLE_CATALOG.find((option) => option.id === styleConfig.style) ?? CAPTION_STYLE_CATALOG[0];
  const appliedLook = findMatchingLook(styleConfig);
  const selectedLook = previewConfig ? findMatchingLook(previewConfig) : appliedLook;
  const hasOwnCaption = sampleCue !== STYLE_PREVIEW_SAMPLE && Boolean(sampleCue?.text.trim());
  const previewCue = hasOwnCaption && sampleCue ? sampleCue
    : LOOK_SPECIMENS.find(({ look }) => look.id === selectedLook?.id)?.cue ?? STYLE_PREVIEW_SAMPLE;
  const motionConfig = showAppliedPreview ? styleConfig : displayedConfig;
  const visibleLooks = LOOK_SPECIMENS.filter(({ look }) => filter === 'featured' ? look.featured : look.intent === filter);
  const previewOpen = showPreview || (Boolean(previewConfig) && (!videoInView || headlineStyle));

  const replay = () => {
    if (previewConfig && onReplayOnVideo && videoInView && !showAppliedPreview) {
      onReplayOnVideo();
      return;
    }
    setShowPreview(true);
    setReplayKey((key) => key + 1);
  };

  const preview = (candidate: StyleConfig, label: string) => {
    setReplayKey((key) => key + 1);
    onPreviewChange(candidate, label);
  };

  const finishPreview = (config: StyleConfig | null, restoreFocus: boolean) => {
    if (config) onChange(config);
    else onPreviewChange(null);
    if (restoreFocus) requestAnimationFrame(() => previewToggleRef.current?.focus());
  };

  const updateStyle = (candidate: StyleConfig) => {
    if (previewConfig) onPreviewChange(candidate, previewLabel ?? undefined);
    else onChange(candidate);
  };

  const handleSave = async () => {
    if (!signedIn) {
      onSignInPrompt();
      return;
    }
    const clean = presetName.trim() || appliedLook?.label || appliedStyle.label;
    setSavingPreset(true);
    setPresetMsg('');
    try {
      await onSavePreset(clean);
      setPresetName('');
      setPresetMsg(`Saved “${clean}”.`);
    } catch (err) {
      setPresetMsg(err instanceof Error ? err.message : 'Failed to save preset.');
    } finally {
      setSavingPreset(false);
    }
  };

  return (
    <div className="caption-looks @container/style">
      <div className="caption-look-preview" data-open={previewOpen} data-pending={Boolean(previewConfig)}>
        <div className="caption-look-preview-top">
          <div role="status" className="caption-look-status">
            <span>
              {previewConfig
                ? `Previewing ${previewLabel ?? selectedLook?.label ?? effectiveEffect.label}`
                : `Applied ${appliedLook?.label ?? appliedStyle.label}`}
            </span>
            {showAppliedPreview
              ? <span>Showing {appliedLook?.label ?? appliedStyle.label}</span>
              : headlineStyle ? <span>Keyword follows speech</span> : <span>{effectiveReveal.label} · {effectiveEffect.label}</span>}
          </div>
          {previewConfig ? (
            <div className="caption-look-actions">
              <button type="button" className="caption-look-icon" aria-label="Cancel preview" title="Cancel preview" onClick={(event) => finishPreview(null, event.detail === 0)}>
                <X size={15} aria-hidden="true" />
              </button>
              <button type="button" className="caption-look-apply" onClick={(event) => finishPreview(previewConfig, event.detail === 0)}>
                <Check size={14} aria-hidden="true" /> Apply
              </button>
            </div>
          ) : (
            <button ref={previewToggleRef} type="button" className="caption-look-preview-toggle" aria-expanded={previewOpen} onClick={() => setShowPreview((open) => !open)}>
              {previewOpen ? <X size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
              {previewOpen ? 'Hide' : 'Preview'}
            </button>
          )}
        </div>
        {previewConfig && (
          <div className="caption-look-review">
            <button type="button" className="caption-look-preview-toggle" aria-label="Compare with applied style"
              aria-pressed={showAppliedPreview} onClick={onComparePreview}>
              <Columns2 size={14} aria-hidden="true" /> {showAppliedPreview ? 'Show preview' : 'Compare'}
            </button>
            {videoInView && onReplayOnVideo && (
              <button type="button" className="caption-look-preview-toggle" disabled={showAppliedPreview} onClick={onReplayOnVideo}>
                <RotateCcw size={13} aria-hidden="true" /> Replay on video
              </button>
            )}
            {onViewOnVideo && (
              <button type="button" className="caption-look-preview-toggle" onClick={onViewOnVideo}>
                Preview on video <ArrowUpRight size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        <div className="caption-look-mode" role="group" aria-label="Style workspace">
          {([{ id: 'looks', label: 'Looks' }, { id: 'customize', label: 'Customize' }] as const).map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={styleView === id} onClick={(event) => {
              setStyleView(id);
              if (id === 'customize' && headlineStyle) setShowPreview(true);
              event.currentTarget.closest('.workspace-panel')?.scrollTo({ top: 0 });
            }}>{label}</button>
          ))}
        </div>
      </div>

      {previewOpen && (
        <div className="caption-look-player" data-headline={motionConfig.style === 'st-headline-stack'}>
          <CaptionMotionPreview key={`${previewCue.id}_${replayKey}`} cue={previewCue}
            previousCue={!hasOwnCaption && motionConfig.pageLayout === 'stack' ? STYLE_PREVIEW_SAMPLE : undefined}
            config={motionConfig} playing={animating}
            onScrub={motionConfig.style === 'st-headline-stack' ? () => setAnimating(false) : undefined} />
          <div className="caption-look-transport">
            <span>{hasOwnCaption ? 'Your caption' : 'Sample caption'}</span>
            <div className="caption-look-actions">
              <button type="button" className="caption-look-icon" aria-label="Replay motion preview" title="Replay motion preview"
                onClick={() => {
                  setAnimating(true);
                  setReplayKey((key) => key + 1);
                }}>
                <RotateCcw size={13} aria-hidden="true" />
              </button>
              <button type="button" className="caption-look-icon" onClick={() => setAnimating((active) => !active)}
                aria-label={animating ? 'Pause motion preview' : 'Play motion preview'}
                title={animating ? 'Pause motion preview' : 'Play motion preview'}>
                {animating ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>
      )}

      <div role="group" aria-label="Caption style categories" className="caption-look-filters" hidden={styleView !== 'looks'}>
        {LOOK_FILTERS.map((item) => (
          <button key={item.id} type="button" aria-pressed={item.id === filter} onClick={() => setFilter(item.id)}>
            {item.label}
          </button>
        ))}
      </div>

      {showEmphasis && styleView === 'looks' && (
        <div className="caption-look-emphasis">
          <button type="button" className="caption-look-preview-toggle" disabled={!canAnalyzeEmphasis || analyzingEmphasis} onClick={onAnalyzeEmphasis}>
            <Sparkles size={14} aria-hidden="true" /> {analyzingEmphasis ? 'Analyzing…' : 'Analyze emphasis'}
          </button>
          <p role="status">{emphasisStatus || (!canAnalyzeEmphasis ? 'Add captions to find key words.'
            : aiEmphasisAvailable ? 'Uses surrounding lines to find key moments.'
              : signedIn ? 'Local word selection is available.' : 'Local word selection. Sign in for AI context.')}</p>
        </div>
      )}

      <div className="caption-look-grid" role="group" aria-label="Caption looks" hidden={styleView !== 'looks'}>
        {styleView === 'looks' && visibleLooks.map(({ look, cue, config }) => {
          const selected = selectedLook?.id === look.id;
          const isApplied = appliedLook?.id === look.id;
          return (
            <button
              key={look.id}
              type="button"
              className="caption-look-card"
              data-intent={look.intent}
              aria-pressed={selected}
              onClick={() => {
                if (selected) replay();
                else preview(getCaptionPresetStyle(look, styleConfig.textHeight), look.label);
              }}
            >
              <span className="caption-look-specimen" aria-hidden="true">
                <CaptionOverlay cue={cue} previousCue={config.pageLayout === 'stack' ? STYLE_PREVIEW_SAMPLE : undefined}
                  currentTime={getCaptionLookPreviewTime(cue, config)} config={config} />
                {(selected || isApplied) && <span className="caption-look-indicator">
                  {isApplied ? <Check size={12} /> : <Play size={10} />}
                </span>}
              </span>
              <span className="caption-look-card-copy">
                <strong>{look.label}</strong>
                <span>{look.subtitle}</span>
              </span>
            </button>
          );
        })}
      </div>

      {headlineStyle && styleView === 'customize' && <HeadlineControls config={displayedConfig} onChange={updateStyle} />}
      <div className="caption-look-settings" hidden={styleView !== 'customize'}>
        {!headlineStyle && <StyleOptions label="Animation" value={effectiveEffect.label} icon={<Waves size={16} aria-hidden="true" />}>
          <div className="space-y-1.5">
            <h4 id="caption-word-reveal" className="text-xs font-semibold">Word reveal</h4>
            <div role="group" aria-labelledby="caption-word-reveal" aria-describedby="caption-word-reveal-help" className="flex flex-wrap gap-1.5">
              {REVEAL_MODE_OPTIONS.map((opt) => {
                const active = effectiveReveal.id === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (active) replay();
                      else preview({ ...displayedConfig, revealMode: opt.id }, opt.label);
                    }}
                    className="caption-look-choice"
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p id="caption-word-reveal-help" className="text-xs text-muted-foreground">{effectiveReveal.desc}</p>
          </div>

          <div className="space-y-1.5">
            <h4 id="caption-entrance-effect" className="text-xs font-semibold">Entrance effect</h4>
            <div role="group" aria-labelledby="caption-entrance-effect" aria-describedby="caption-entrance-effect-help" className="flex flex-wrap gap-1.5">
              {ENTRANCE_EFFECT_OPTIONS.map((opt) => {
                const active = effectiveEffect.id === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (active) replay();
                      else preview({ ...displayedConfig, effect: opt.id }, opt.label);
                    }}
                    className="caption-look-choice"
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p id="caption-entrance-effect-help" className="text-xs text-muted-foreground">{EFFECT_DESCRIPTIONS[effectiveEffect.id]}</p>
          </div>
        </StyleOptions>}

        <StyleOptions label="Text & position" icon={<SlidersHorizontal size={16} aria-hidden="true" />}>
          <div className="caption-look-tuning-grid">
            <div className="space-y-1.5">
              <Label htmlFor="caption-base-style" className="text-xs font-semibold">Base style</Label>
              <Select
                value={displayedConfig.style}
                onValueChange={(value) => {
                  const chosen = CAPTION_STYLE_CATALOG.find((item) => item.id === value);
                  if (!chosen) return;
                  preview({
                    ...displayedConfig,
                    style: chosen.id,
                    fontFamily: chosen.defaultFont ?? displayedConfig.fontFamily,
                    headline: chosen.id === 'st-headline-stack' ? displayedConfig.headline : undefined,
                    revealMode: chosen.defaultReveal,
                    effect: chosen.defaultEffect,
                  }, chosen.label);
                }}
              >
                <SelectTrigger id="caption-base-style" className="w-full min-w-0 h-8 bg-background text-xs">
                  <SelectValue>{CAPTION_STYLE_CATALOG.find((item) => item.id === displayedConfig.style)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {CAPTION_STYLE_CATALOG.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="caption-font-trigger" className="text-xs font-semibold">
                {headlineStyle ? 'Headline font' : 'Base font'}
              </Label>
              <Select
                value={displayedConfig.fontFamily}
                onValueChange={(val) => {
                  if (val) updateStyle({ ...displayedConfig, fontFamily: val as CaptionFont });
                }}
              >
                <SelectTrigger id="caption-font-trigger" className="w-full min-w-0 h-8 bg-background text-xs">
                  <SelectValue>{CAPTION_FONT_OPTIONS.find((font) => font.id === displayedConfig.fontFamily)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {CAPTION_FONT_OPTIONS.map((font) => (
                    <SelectItem key={font.id} value={font.id}>
                      {font.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-foreground">Position</span>
              <div
                role="group"
                aria-label="Position presets"
                className="grid grid-cols-3 rounded-lg bg-muted/70 p-0.5 border border-border"
              >
                {POSITION_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={customPosition === undefined && displayedConfig.position === opt.value}
                    onClick={() => updateStyle({ ...displayedConfig, position: opt.value, verticalPosition: undefined })}
                    className={`cap-word-chip py-1.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      customPosition === undefined && displayedConfig.position === opt.value
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {depthStyle && opt.value === 'pos-centre' ? 'Follow subject' : opt.label === 'Lower third' ? 'Lower' : opt.label}
                  </button>
                ))}
              </div>
            </div>

            {!headlineStyle && <CaptionColorField id="caption-accent-color" label="Accent colour" color={displayedConfig.accentColor}
              onChange={(accentColor) => updateStyle({ ...displayedConfig, accentColor })} />}
          </div>
          <div className="caption-look-tuning-grid caption-look-slider-grid">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                <Label htmlFor="caption-font-size">Text size</Label>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {displayedConfig.fontSize}px
                </span>
              </div>
              <Slider
                id="caption-font-size"
                aria-label="Text size"
                min={14}
                max={38}
                step={1}
                value={[displayedConfig.fontSize]}
                onValueChange={(val) => {
                  const next = Array.isArray(val) ? val[0] : val;
                  if (typeof next === 'number') {
                    updateStyle({ ...displayedConfig, fontSize: next });
                  }
                }}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                <Label htmlFor="caption-text-height">Text height</Label>
                <span className="font-mono text-muted-foreground tabular-nums">{textHeight}%</span>
              </div>
              <Slider
                id="caption-text-height"
                aria-label="Text height"
                getAriaValueText={(_, value) => `${value}% tall`}
                min={TEXT_HEIGHT.min}
                max={TEXT_HEIGHT.max}
                step={5}
                value={[textHeight]}
                onValueChange={(value) => updateStyle({
                  ...displayedConfig, textHeight: clampTextHeight(typeof value === 'number' ? value : value[0]),
                })}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                <Label htmlFor="caption-word-spacing">Word spacing</Label>
                <div className="flex shrink-0 items-center gap-1">
                  {clampWordSpacing(displayedConfig.wordSpacing) !== 0.26 && (
                    <button
                      type="button"
                      onClick={() => updateStyle({ ...displayedConfig, wordSpacing: 0.26 })}
                      className="caption-look-spacing-action text-muted-foreground hover:text-foreground cursor-pointer"
                      aria-label="Reset word spacing"
                      title="Reset word spacing"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {clampWordSpacing(displayedConfig.wordSpacing).toFixed(2)}em
                  </span>
                </div>
              </div>
              <Slider
                id="caption-word-spacing"
                aria-label="Word spacing"
                min={0.06}
                max={0.9}
                step={0.02}
                value={[clampWordSpacing(displayedConfig.wordSpacing)]}
                onValueChange={(val) => {
                  const next = Array.isArray(val) ? val[0] : val;
                  if (typeof next === 'number') {
                    updateStyle({ ...displayedConfig, wordSpacing: clampWordSpacing(next) });
                  }
                }}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                <Label htmlFor="caption-vertical-position">Vertical position</Label>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {presetPlacement.followSubject && customPosition === undefined ? 'Auto' : `${customPosition ?? presetPosition}%`}
                </span>
              </div>
              <Slider
                id="caption-vertical-position"
                aria-label="Vertical position"
                getAriaValueText={(_, value) => `${value}% down the frame`}
                min={0}
                max={100}
                step={1}
                value={[customPosition ?? presetPosition]}
                onValueChange={(value) => updateStyle({
                  ...displayedConfig, verticalPosition: clampVerticalPosition(typeof value === 'number' ? value : value[0]),
                })}
              />
            </div>
          </div>
          <div className="caption-look-advanced">
            {!headlineStyle && <div className="caption-look-advanced-row">
              <Label htmlFor="spotlight-auto-switch" className="text-xs font-medium cursor-pointer">
                Auto Spotlight
              </Label>
              <Switch
                id="spotlight-auto-switch"
                size="sm"
                checked={displayedConfig.spotlightAuto ?? true}
                onCheckedChange={(checked) =>
                  updateStyle({ ...displayedConfig, spotlightAuto: Boolean(checked) })
                }
              />
            </div>}

            {!headlineStyle && <div className="caption-look-advanced-row">
              <div>
                <Label htmlFor="previous-caption-switch" className="text-xs font-medium cursor-pointer">
                  Show previous phrase
                </Label>
                <p id="previous-caption-help" className="text-[11px] text-muted-foreground">
                  {effectiveReveal.id === 'pop' ? 'Available with multiword reveals.' : 'Adds one faded line above the current phrase.'}
                </p>
              </div>
              <Switch
                id="previous-caption-switch"
                size="sm"
                aria-describedby="previous-caption-help"
                checked={effectiveReveal.id !== 'pop' && displayedConfig.pageLayout === 'stack'}
                disabled={effectiveReveal.id === 'pop'}
                onCheckedChange={(checked) => updateStyle({ ...displayedConfig, pageLayout: checked ? 'stack' : 'replace' })}
              />
            </div>}

            <div className="caption-look-advanced-row">
              <span className="text-xs font-medium text-foreground">Blend</span>
              <div className="inline-flex items-center gap-0.5 rounded bg-muted p-0.5">
                {(['normal', 'difference'] as const).map((bm) => (
                  <button
                    key={bm}
                    type="button"
                    aria-pressed={(displayedConfig.blendMode ?? 'normal') === bm}
                    onClick={() => updateStyle({ ...displayedConfig, blendMode: bm })}
                    className={`cap-word-chip px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer capitalize whitespace-nowrap ${
                      (displayedConfig.blendMode ?? 'normal') === bm
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {bm === 'normal' ? 'Std' : 'Invert'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </StyleOptions>

        <StyleOptions label="Saved looks" icon={<Bookmark size={16} aria-hidden="true" />}>
          <div className="flex items-center gap-2">
            <Label htmlFor="preset-name-input" className="sr-only">
              Preset name
            </Label>
            <Input
              id="preset-name-input"
              type="text"
              maxLength={64}
              placeholder="Look name"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              className="flex-1 h-9 bg-background/60 text-xs"
            />
            <Button
              type="button"
              variant="secondary"
              size="default"
              disabled={savingPreset || Boolean(signedIn && previewConfig)}
              onClick={handleSave}
              className="h-9 whitespace-nowrap shrink-0 font-semibold cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{signedIn ? 'Save' : 'Sign in'}</span>
            </Button>
          </div>

          {signedIn && previewConfig && <p className="text-xs text-muted-foreground">Apply the preview before saving it.</p>}

          {presetMsg && (
            <Alert>
              <AlertDescription className="text-xs">{presetMsg}</AlertDescription>
            </Alert>
          )}

          {presets.length > 0 && (
            <div className="divide-y divide-border/70 rounded-lg border border-border/80 bg-background/35">
              {presets.map((p) => {
                const candidate: StyleConfig = {
                  style: p.style,
                  fontFamily: p.fontFamily || 'manrope',
                  position: p.position,
                  accentColor: p.accentColor,
                  fontSize: p.fontSize,
                  wordSpacing: clampWordSpacing(p.wordSpacing ?? styleConfig.wordSpacing),
                  revealMode: p.revealMode || styleConfig.revealMode,
                  effect: p.effect || styleConfig.effect,
                  wordsPerPage: p.wordsPerPage || styleConfig.wordsPerPage,
                  pageLayout: p.pageLayout || styleConfig.pageLayout,
                  spotlightAuto: p.spotlightAuto ?? true,
                  blendMode: p.blendMode || 'normal',
                  headline: p.headline,
                };
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => preview(candidate, p.name)}
                      className="flex items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-sm border border-border shrink-0"
                        style={{ backgroundColor: p.accentColor }}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold text-foreground truncate">
                        {p.name}
                      </span>
                      <span className="text-[11px] text-muted-foreground shrink-0">
                        {p.style.replace('st-', '')} · {p.fontSize}px
                      </span>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Delete preset ${p.name}`}
                      onClick={() => void onDeletePreset(p.id)}
                      className="text-muted-foreground hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </StyleOptions>
      </div>
    </div>
  );
}
