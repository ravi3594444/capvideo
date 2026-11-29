import { useEffect, useState } from 'react';
import { BookmarkPlus, Check, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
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
import { Separator } from '@/components/ui/separator';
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
  REVEAL_MODE_OPTIONS,
  STYLE_PREVIEW_SAMPLE,
  TEXT_HEIGHT,
  resolveEffectiveEffect,
  resolveEffectiveReveal,
  type CaptionBlendMode,
  type CaptionCue,
  type CaptionFont,
  type CaptionPosition,
  type CaptionStyleCategory,
  type EntranceEffect,
  type StyleConfig,
} from '../utils/captions';
import type { CloudStylePreset } from '../lib/firestoreService';
import { CaptionOverlay } from './CaptionOverlay';

interface StylePanelProps {
  styleConfig: StyleConfig;
  previewConfig: StyleConfig | null;
  previewLabel: string | null;
  sampleCue: CaptionCue | null;
  presets: CloudStylePreset[];
  signedIn: boolean;
  onChange: (next: StyleConfig) => void;
  onPreviewChange: (next: StyleConfig | null, label?: string) => void;
  onSavePreset: (name: string) => Promise<void>;
  onDeletePreset: (presetId: string) => Promise<void>;
  onSignInPrompt: () => void;
}

type StyleBrowseTab = 'signature' | CaptionStyleCategory;

const STYLE_BROWSE_TABS: { id: StyleBrowseTab; label: string }[] = [
  { id: 'signature', label: 'Signature' },
  { id: 'simple', label: 'Simple' },
  { id: 'font-switch', label: 'Font switch' },
  { id: 'creator', label: 'Bold creator' },
];

const POSITION_OPTIONS: { value: CaptionPosition; label: string }[] = [
  { value: 'pos-bottom', label: 'Bottom' },
  { value: 'pos-third', label: 'Lower third' },
  { value: 'pos-centre', label: 'Centre' },
];

const EFFECT_DESCRIPTIONS: Record<EntranceEffect, string> = {
  none: 'Keeps the selected caption style without an added motion effect.',
  fadeIn: 'Brings in each phrase with a short fade.',
  scaleUp: 'Pops each phrase into place with a quick burst of scale.',
  bounce: 'Lifts and enlarges the spoken word as the phrase plays.',
  maskSlide: 'Slides the phrase up as it fades in.',
  typewriter: 'Types in the beginning of a phrase and dims upcoming words.',
  scramble: 'Decodes letters as the phrase appears.',
  glitch: 'Adds a brief red and cyan offset around the letters.',
  flipUp: 'Tilts the phrase into place as it slides up.',
  wave: 'Moves words up and down in a rolling wave.',
  neonPulse: 'Adds a glow and gently pulses the words.',
};

function CaptionMotionPreview({ cue, config, playing }: { cue: CaptionCue; config: StyleConfig; playing: boolean }) {
  const duration = Math.max(0.2, cue.end - cue.start);
  const [elapsed, setElapsed] = useState(() => playing ? 0.025 : duration * 0.55);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setElapsed((previous) => previous + 0.04 >= duration ? 0.025 : previous + 0.04);
    }, 40);
    return () => window.clearInterval(timer);
  }, [duration, playing]);

  return <CaptionOverlay cue={cue} currentTime={cue.start + Math.min(elapsed, duration)} config={config} />;
}

function renderStyleSpecimen(styleId: string, accent: string, baseFontCss: string) {
  switch (styleId) {
    case 'st-minimal':
      return (
        <span style={{ fontFamily: baseFontCss, fontWeight: 600 }} className="text-white/95">
          clean <span className="text-white">words</span>
        </span>
      );
    case 'st-editorial':
      return (
        <span style={{ fontFamily: '"Playfair Display", Georgia, serif', fontWeight: 700 }} className="text-white">
          quiet <span className="italic" style={{ color: accent }}>style</span>
        </span>
      );
    case 'st-cinema':
      return (
        <span
          style={{ fontFamily: baseFontCss, fontWeight: 600 }}
          className="inline-block rounded px-1.5 py-0.5 bg-zinc-950/90 text-zinc-200 border border-white/10"
        >
          story <span className="text-white font-bold">line</span>
        </span>
      );
    case 'st-classic':
      return (
        <span style={{ fontFamily: baseFontCss, fontWeight: 800 }} className="text-white">
          say{' '}
          <span className="rounded px-1 text-zinc-950" style={{ backgroundColor: '#fde047' }}>
            this
          </span>
        </span>
      );
    case 'st-font-switch':
      return (
        <span style={{ fontFamily: baseFontCss, fontWeight: 600 }} className="text-white">
          say{' '}
          <span
            style={{
              fontFamily: '"Playfair Display", Georgia, serif',
              fontStyle: 'italic',
              fontWeight: 700,
              color: accent,
            }}
          >
            this
          </span>
        </span>
      );
    case 'st-font-snap':
      return (
        <span style={{ fontFamily: baseFontCss, fontWeight: 500 }} className="text-zinc-200">
          hit{' '}
          <span
            style={{
              fontFamily: '"Oswald", Impact, sans-serif',
              fontWeight: 700,
              color: accent,
            }}
          >
            NOW
          </span>
        </span>
      );
    case 'st-kinetic-mix':
      return (
        <span className="text-white" style={{ fontFamily: baseFontCss, fontWeight: 600 }}>
          <span
            className="italic"
            style={{ fontFamily: '"Playfair Display", Georgia, serif', color: accent }}
          >
            mix
          </span>{' '}
          <span style={{ fontFamily: '"JetBrains Mono", monospace', fontWeight: 700 }}>BEAT</span>
        </span>
      );
    case 'st-typewriter':
      return (
        <span style={{ fontFamily: '"JetBrains Mono", monospace', fontWeight: 600 }} className="text-white">
          type{' '}
          <span className="px-1 rounded bg-white/15" style={{ color: accent }}>
            now
          </span>
        </span>
      );
    case 'st-hormozi':
      return (
        <span style={{ fontFamily: '"Oswald", Impact, sans-serif', fontWeight: 700 }} className="tracking-wide text-white">
          STOP <span style={{ color: accent }}>SCROLL</span>
        </span>
      );
    case 'st-highlight':
      return (
        <span style={{ fontFamily: baseFontCss, fontWeight: 800 }} className="text-white">
          pop{' '}
          <span className="rounded px-1 text-zinc-950" style={{ backgroundColor: '#fde047' }}>
            word
          </span>
        </span>
      );
    case 'st-pop':
      return (
        <span style={{ fontFamily: baseFontCss, fontWeight: 800 }} className="text-white">
          <span className="inline-block scale-110" style={{ color: accent }}>
            ONE
          </span>
        </span>
      );
    case 'st-cycle':
      return (
        <span style={{ fontFamily: baseFontCss, fontWeight: 800 }}>
          <span className="text-[#ffd60a]">hue</span>{' '}
          <span className="text-[#22d3ee]">shift</span>
        </span>
      );
    case 'st-karaoke':
      return (
        <span style={{ fontFamily: baseFontCss, fontWeight: 800 }}>
          <span className="text-[#a3e635]">sing</span>{' '}
          <span className="rounded px-1 text-zinc-950" style={{ backgroundColor: accent }}>
            now
          </span>
        </span>
      );
    case 'st-bounce':
      return (
        <span style={{ fontFamily: baseFontCss, fontWeight: 800 }} className="text-white">
          up{' '}
          <span className="inline-block -rotate-3" style={{ color: accent }}>
            jump
          </span>
        </span>
      );
    case 'st-behind-subject':
    case 'st-hero-moment':
      return <span className="font-extrabold tracking-tight" style={{ color: accent }}>{styleId === 'st-behind-subject' ? 'BEHIND YOU' : 'Hero moment'}</span>;
    case 'st-neon':
    default:
      return (
        <span
          style={{ fontFamily: baseFontCss, fontWeight: 800, textShadow: `0 0 8px ${accent}` }}
          className="text-white"
        >
          glow <span style={{ color: '#22d3ee' }}>mode</span>
        </span>
      );
  }
}

export function StylePanel({
  styleConfig,
  previewConfig,
  previewLabel,
  sampleCue,
  presets,
  signedIn,
  onChange,
  onPreviewChange,
  onSavePreset,
  onDeletePreset,
  onSignInPrompt,
}: StylePanelProps) {
  const [presetName, setPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetMsg, setPresetMsg] = useState('');
  const [animating, setAnimating] = useState(() => !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [replayKey, setReplayKey] = useState(0);
  const [styleTab, setStyleTab] = useState<StyleBrowseTab>('signature');
  const [showAllPresets, setShowAllPresets] = useState(false);

  const displayedConfig = previewConfig ?? styleConfig;
  const textHeight = clampTextHeight(displayedConfig.textHeight);
  const customPosition = clampVerticalPosition(displayedConfig.verticalPosition);
  const presetPosition = displayedConfig.position === 'pos-centre' ? 50 : displayedConfig.position === 'pos-third' ? 75 : 100;
  const activeFontMeta =
    CAPTION_FONT_OPTIONS.find((font) => font.id === displayedConfig.fontFamily) ?? CAPTION_FONT_OPTIONS[0];
  const effectiveReveal = REVEAL_MODE_OPTIONS.find((option) => option.id === resolveEffectiveReveal(displayedConfig)) ?? REVEAL_MODE_OPTIONS[0];
  const effectiveEffect = ENTRANCE_EFFECT_OPTIONS.find((option) => option.id === resolveEffectiveEffect(displayedConfig)) ?? ENTRANCE_EFFECT_OPTIONS[0];
  const appliedStyle = CAPTION_STYLE_CATALOG.find((option) => option.id === styleConfig.style) ?? CAPTION_STYLE_CATALOG[0];
  const appliedEffect = ENTRANCE_EFFECT_OPTIONS.find((option) => option.id === resolveEffectiveEffect(styleConfig)) ?? ENTRANCE_EFFECT_OPTIONS[0];
  const previewCue = sampleCue?.text.trim() ? sampleCue : STYLE_PREVIEW_SAMPLE;
  const curatedPresets = showAllPresets ? CURATED_PRESET_PACKS : CURATED_PRESET_PACKS.slice(0, 6);

  const preview = (candidate: StyleConfig, label: string) => {
    setReplayKey((key) => key + 1);
    onPreviewChange(candidate, label);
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
    const clean = presetName.trim() || 'Creator Look';
    setSavingPreset(true);
    setPresetMsg('');
    try {
      await onSavePreset(clean);
      setPresetName('');
      setPresetMsg(`Saved preset “${clean}” to your Firebase account.`);
    } catch (err) {
      setPresetMsg(err instanceof Error ? err.message : 'Failed to save preset.');
    } finally {
      setSavingPreset(false);
    }
  };

  return (
    <div className="space-y-4 @container/style">
      <div className="sticky top-0 z-10 space-y-2 rounded-lg border border-border bg-zinc-950 p-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
          <div role="status" className="min-w-0 space-y-0.5">
            <div className="font-semibold text-white">
              {previewConfig ? `Previewing ${previewLabel ?? effectiveEffect.label}` : `Applied ${appliedStyle.label}`}
            </div>
            <div className="text-[11px] text-zinc-400">Entrance effect · {effectiveEffect.label}</div>
            {previewConfig && (
              <div className="text-[11px] text-zinc-400">Applied {appliedStyle.label} · {appliedEffect.label}</div>
            )}
          </div>
          {previewConfig && (
            <div className="ml-auto flex items-center gap-1.5">
              <Button type="button" variant="ghost" size="sm" onClick={() => onPreviewChange(null)} className="cursor-pointer">
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={() => onChange(previewConfig)} className="cursor-pointer">
                <Check className="size-3.5" aria-hidden="true" />
                Apply to captions
              </Button>
            </div>
          )}
        </div>
        <div className="overflow-hidden rounded-md border border-white/10 bg-zinc-900/65">
          <div className="flex items-center justify-between gap-2 px-2.5 pt-1 text-[11px] text-zinc-400">
            <span>{previewCue === STYLE_PREVIEW_SAMPLE ? 'Sample caption' : 'Your caption'}</span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setAnimating((active) => !active)}
              aria-label={animating ? 'Pause motion preview' : 'Play motion preview'}
              className="cursor-pointer text-zinc-300 hover:bg-zinc-800 hover:text-white"
            >
              {animating ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              {animating ? 'Pause' : 'Play'}
            </Button>
          </div>
          <div data-testid="live-style-preview" className="style-inspector-preview relative h-[86px] overflow-hidden bg-[radial-gradient(ellipse_at_center,#28282b,#101012)]" aria-hidden="true">
            <CaptionMotionPreview key={`${previewCue.id}_${replayKey}`} cue={previewCue} config={displayedConfig} playing={animating} />
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-xs font-semibold">Animation</h3>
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
                    if (active) setReplayKey((key) => key + 1);
                    else preview({ ...displayedConfig, revealMode: opt.id }, opt.label);
                  }}
                  className={`cap-word-chip px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background/50 text-muted-foreground border-border/80 hover:text-foreground'
                  }`}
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
                    if (active) setReplayKey((key) => key + 1);
                    else preview({ ...displayedConfig, effect: opt.id }, opt.label);
                  }}
                  className={`cap-word-chip px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background/50 text-muted-foreground border-border/80 hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p id="caption-entrance-effect-help" className="text-xs text-muted-foreground">{EFFECT_DESCRIPTIONS[effectiveEffect.id]}</p>
        </div>
      </div>

      <Separator />

      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold">Caption presets</h3>
        <div
          role="group"
          aria-label="Caption style categories"
          className="inline-flex flex-wrap items-center gap-0.5 rounded-lg bg-muted/70 p-0.5 border border-border"
        >
          {STYLE_BROWSE_TABS.map((tab) => {
            const selected = styleTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setStyleTab(tab.id)}
                className={`cap-word-chip px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {styleTab === 'signature' ? (
          <>
            <div className="grid grid-cols-2 @md/style:grid-cols-3 gap-2">
              {curatedPresets.map((pack) => {
                const isActive = Object.entries(pack.apply).every(([key, value]) => displayedConfig[key as keyof StyleConfig] === value);
                const candidate = {
                  ...styleConfig,
                  ...pack.apply,
                  verticalPosition: pack.apply.position ? undefined : styleConfig.verticalPosition,
                };
                return (
                  <button
                    key={pack.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => preview(candidate, pack.label)}
                    className={`px-3 py-2 rounded-lg text-left border transition-colors cursor-pointer ${
                      isActive
                        ? 'border-primary bg-accent/70 text-foreground'
                        : 'border-border/75 bg-background/40 hover:bg-accent/35 text-foreground'
                    }`}
                  >
                    <div className="text-xs font-bold">{pack.label}</div>
                    <div className="text-[11px] text-muted-foreground leading-snug mt-0.5 line-clamp-1">
                      {pack.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={showAllPresets}
              onClick={() => setShowAllPresets((show) => !show)}
              className="cursor-pointer"
            >
              {showAllPresets ? 'Show fewer presets' : `Show all ${CURATED_PRESET_PACKS.length} presets`}
            </Button>
          </>
        ) : (
          <div
            role="group"
            aria-label={STYLE_BROWSE_TABS.find((t) => t.id === styleTab)?.label}
            className="grid grid-cols-1 @sm/style:grid-cols-2 gap-2"
          >
            {CAPTION_STYLE_CATALOG.filter((s) => s.category === styleTab).map((opt) => {
              const active = displayedConfig.style === opt.id;
              const candidate: StyleConfig = {
                ...styleConfig,
                style: opt.id,
                revealMode: opt.defaultReveal,
                effect: opt.defaultEffect,
                ...(opt.defaultFont ? { fontFamily: opt.defaultFont } : {}),
              };
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => preview(candidate, opt.label)}
                  className={`min-h-[52px] px-3 py-2 rounded-lg text-left border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    active
                      ? 'border-primary bg-accent/70 text-foreground'
                      : 'border-border/75 bg-background/40 hover:bg-accent/35 text-foreground'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{opt.label}</div>
                    <div className="text-[11px] text-muted-foreground leading-snug mt-0.5 line-clamp-1">
                      {opt.desc}
                    </div>
                  </div>
                  <div
                    className="shrink-0 rounded bg-zinc-950/90 border border-white/10 px-2 py-1 text-[11px] leading-none"
                    aria-hidden="true"
                  >
                    {renderStyleSpecimen(opt.id, displayedConfig.accentColor, activeFontMeta.cssFamily)}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <Separator />

      <div className="space-y-3.5">
        <h3 className="text-xs font-semibold">Text and placement</h3>
        <div className="grid grid-cols-1 @md/style:grid-cols-2 gap-2.5">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background/40 px-2.5 py-2">
            <Label htmlFor="spotlight-auto-switch" className="text-xs font-medium cursor-pointer">
              Auto Spotlight
            </Label>
            <Switch
              id="spotlight-auto-switch"
              checked={displayedConfig.spotlightAuto ?? true}
              onCheckedChange={(checked) =>
                updateStyle({ ...displayedConfig, spotlightAuto: Boolean(checked) })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background/40 px-2.5 py-2">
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
              aria-describedby="previous-caption-help"
              checked={effectiveReveal.id !== 'pop' && displayedConfig.pageLayout === 'stack'}
              disabled={effectiveReveal.id === 'pop'}
              onCheckedChange={(checked) => updateStyle({ ...displayedConfig, pageLayout: checked ? 'stack' : 'replace' })}
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background/40 px-2.5 py-2">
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
        <div className="grid grid-cols-1 @sm/style:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="caption-font-trigger" className="text-xs font-semibold">
              Base font
            </Label>
            <Select
              value={displayedConfig.fontFamily}
              onValueChange={(val) => {
                if (val) updateStyle({ ...displayedConfig, fontFamily: val as CaptionFont });
              }}
            >
              <SelectTrigger id="caption-font-trigger" className="w-full h-9 bg-background text-xs">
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
                  {opt.label === 'Lower third' ? 'Lower' : opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="caption-accent-color" className="text-xs font-semibold">
              Accent colour
            </Label>
            <div className="flex items-center gap-2.5">
              <input
                id="caption-accent-color"
                type="color"
                value={displayedConfig.accentColor}
                onChange={(e) => updateStyle({ ...displayedConfig, accentColor: e.target.value })}
                className="w-11 h-9 p-1 rounded-lg border border-input bg-background cursor-pointer"
              />
              <span className="font-mono text-xs text-muted-foreground uppercase tabular-nums">
                {displayedConfig.accentColor}
              </span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 @md/style:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <Label htmlFor="caption-vertical-position">Vertical position</Label>
              <span className="font-mono text-muted-foreground tabular-nums">{customPosition ?? presetPosition}%</span>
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

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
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
            <div className="flex items-center justify-between text-xs font-semibold">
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
            <div className="flex items-center justify-between text-xs font-semibold">
              <Label htmlFor="caption-word-spacing">Word spacing</Label>
              <div className="flex items-center gap-2">
                {clampWordSpacing(displayedConfig.wordSpacing) !== 0.26 && (
                  <button
                    type="button"
                    onClick={() => updateStyle({ ...displayedConfig, wordSpacing: 0.26 })}
                    className="text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5 cursor-pointer"
                    title="Reset word spacing to default (0.26em)"
                  >
                    <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Reset</span>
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
        </div>
      </div>

      <Separator />

      {/* Saved Cloud Presets */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-heading text-xs font-bold text-foreground">
            Saved presets
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="preset-name-input" className="sr-only">
            Preset name
          </Label>
          <Input
            id="preset-name-input"
            type="text"
            maxLength={64}
            placeholder="Preset name (e.g. MrBeast Punch)"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            className="flex-1 h-9 bg-background/60 text-xs"
          />
          <Button
            type="button"
            variant="secondary"
            size="default"
            disabled={savingPreset}
            onClick={handleSave}
            className="h-9 whitespace-nowrap shrink-0 font-semibold cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{signedIn ? 'Save' : 'Sign in'}</span>
          </Button>
        </div>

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
      </div>
    </div>
  );
}
