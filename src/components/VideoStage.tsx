import React, { useEffect, useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { Camera, ChevronDown, Eye, FolderOpen, Mic2, Minus, PencilLine, Play, Plus, Settings2, Sparkles, Upload, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  classifyDroppedFile,
  findActiveCaption,
  findPreviousCaption,
  findStylePreviewCaption,
  formatSec,
  getCaptionLookPreviewTime,
  getCaptionWordTimings,
  isWordSpotlightKey,
  nudgeCaptionWordTiming,
  STYLE_PREVIEW_SAMPLE,
  toggleCueKeyWord,
  type AspectRatio,
  type CaptionCue,
  type CaptionRenderCue,
  type StyleConfig,
  type WordTokenTimed,
} from '../utils/captions';
import { CaptionOverlay } from './CaptionOverlay';
import { SubjectForeground } from './SubjectForeground';
import type { NoiseCleanStrength } from '../utils/audioEngine';
import { DEMO_CLIPS, type DemoClip } from '../utils/sampleClip';

function VideoCaptionOverlay({ videoRef, videoUrl, renderCaptions, styleConfig, stylePreviewCue, previewRun, showAppliedPreview, currentTime, onSelectCueForEdit }: Pick<
  VideoStageProps, 'videoRef' | 'videoUrl' | 'renderCaptions' | 'styleConfig' | 'stylePreviewCue' | 'previewRun' | 'showAppliedPreview' | 'currentTime' | 'onSelectCueForEdit'
>) {
  const [frameTime, setFrameTime] = useState<number | null>(null);
  const [audition, setAudition] = useState<{ run: number; time: number } | null>(null);
  const startedPreview = useRef<number | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    const hasVideoFrames = typeof video.requestVideoFrameCallback === 'function';
    const sampleVideoFrame: VideoFrameRequestCallback = (_, { mediaTime }) => {
      setFrameTime(mediaTime);
      frame = video.requestVideoFrameCallback(sampleVideoFrame);
    };
    const sample = () => {
      setFrameTime(video.currentTime);
      frame = requestAnimationFrame(sample);
    };
    const cancelFrame = () => {
      if (hasVideoFrames) video.cancelVideoFrameCallback(frame);
      else cancelAnimationFrame(frame);
    };
    const start = () => {
      cancelFrame();
      setFrameTime(video.currentTime);
      frame = hasVideoFrames ? video.requestVideoFrameCallback(sampleVideoFrame) : requestAnimationFrame(sample);
    };
    const stop = () => {
      cancelFrame();
      setFrameTime(null);
    };

    video.addEventListener('playing', start);
    video.addEventListener('pause', stop);
    video.addEventListener('ended', stop);
    video.addEventListener('emptied', stop);
    if (!video.paused && !video.ended) start();
    return () => {
      cancelFrame();
      video.removeEventListener('playing', start);
      video.removeEventListener('pause', stop);
      video.removeEventListener('ended', stop);
      video.removeEventListener('emptied', stop);
    };
  }, [videoRef, videoUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video?.paused || !stylePreviewCue || previewRun == null || showAppliedPreview || startedPreview.current === previewRun) return;

    const stillTime = getCaptionLookPreviewTime(stylePreviewCue, styleConfig);
    const lastTime = Math.max(stylePreviewCue.start, stylePreviewCue.end - 0.001);
    const previewDuration = 2.6;
    const firstTime = Math.max(stylePreviewCue.start, Math.min(stillTime - 0.65, lastTime - previewDuration));
    const stopTime = Math.min(lastTime, firstTime + previewDuration);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let lastPaint = start - 28;
    let frame: number;
    const stop = () => {
      startedPreview.current = previewRun;
      cancelAnimationFrame(frame);
      setAudition(null);
    };
    const animate = (now: number) => {
      const elapsed = Math.max(0, now - start) / 1000;
      const time = reduceMotion ? stillTime : Math.min(stopTime, firstTime + elapsed);
      startedPreview.current = previewRun;
      if (reduceMotion || now - lastPaint >= 28 || time >= stopTime) {
        setAudition({ run: previewRun, time });
        lastPaint = now;
      }
      if (!reduceMotion && time < stopTime) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    video.addEventListener('playing', stop);
    video.addEventListener('seeking', stop);
    return () => {
      cancelAnimationFrame(frame);
      video.removeEventListener('playing', stop);
      video.removeEventListener('seeking', stop);
    };
  }, [previewRun, showAppliedPreview, styleConfig, stylePreviewCue, videoRef]);

  const time = frameTime ?? currentTime;
  const activeCue = findActiveCaption(renderCaptions, time);
  const auditionTime = audition && audition.run === previewRun ? audition.time : null;
  const auditionCue = auditionTime == null ? stylePreviewCue : findStylePreviewCaption(renderCaptions, auditionTime);
  const previewCue = frameTime === null && (auditionTime != null || showAppliedPreview || !activeCue?.text.trim()) ? auditionCue : null;
  const cue = previewCue ?? activeCue;
  if (!cue) return null;

  return (
    <>
      <CaptionOverlay
        cue={cue}
        previousCue={styleConfig.pageLayout === 'stack' ? findPreviousCaption(renderCaptions, cue) : null}
        currentTime={previewCue ? auditionTime ?? getCaptionLookPreviewTime(cue, styleConfig) : time}
        config={styleConfig}
        backdropVideo={videoRef}
        subjectOutline
        onEdit={previewCue || cue === STYLE_PREVIEW_SAMPLE ? undefined : (index) => {
          const source = cue.sourceByWord?.[index];
          onSelectCueForEdit(source ?? cue, source ? index - cue.sourceByWord!.indexOf(source) : index);
        }}
      />
      {previewCue && <span className="pointer-events-none absolute right-2 top-2 z-[2] rounded-md border border-white/15 bg-black/80 px-2 py-1 text-[11px] font-semibold text-white">
        {showAppliedPreview ? 'Applied style' : previewCue === STYLE_PREVIEW_SAMPLE ? 'Sample caption' : 'Style preview'}
      </span>}
    </>
  );
}

const WORD_NUDGE_SECONDS = 0.05;

function CaptionWordTimingControls({ cue, wordIndex, onSelectWord, onAdjust }: {
  cue: CaptionCue;
  wordIndex: number;
  onSelectWord: (index: number) => void;
  onAdjust: (timing: WordTokenTimed[]) => void;
}) {
  const words = getCaptionWordTimings(cue);
  const selected = Math.min(wordIndex, words.length - 1);
  const word = words[selected];
  if (!word) return null;

  return (
    <details className="group/timing rounded-lg border border-border px-3 py-2">
      <summary className="flex cursor-pointer list-none items-center justify-between rounded text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        Word timing
        <ChevronDown className="size-3.5 text-muted-foreground transition-transform group-open/timing:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-3 grid gap-2.5">
        <Label htmlFor="caption-timing-word">Word</Label>
        <select
          id="caption-timing-word"
          value={selected}
          onChange={(event) => onSelectWord(Number(event.target.value))}
          className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
        >
          {words.map(({ text }, i) => <option key={i} value={i}>{i + 1}. {text}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2">
          {(['start', 'end'] as const).map((edge) => {
            const label = edge === 'start' ? 'Start' : 'End';
            const earlier = nudgeCaptionWordTiming(cue, selected, edge, -WORD_NUDGE_SECONDS);
            const later = nudgeCaptionWordTiming(cue, selected, edge, WORD_NUDGE_SECONDS);
            return (
              <div key={edge} role="group" aria-label={`${label} time`} className="grid gap-1.5">
                <span className="text-xs text-muted-foreground">{label}</span>
                <div className="flex items-center justify-between gap-1">
                  <Button type="button" size="icon-sm" variant="outline" disabled={!earlier}
                    aria-label={`Move ${edge} earlier by 0.05 seconds`} onClick={() => earlier && onAdjust(earlier)}>
                    <Minus className="size-3.5" aria-hidden="true" />
                  </Button>
                  <output aria-label={`${label} time in seconds`} className="font-mono text-xs tabular-nums">{word[edge].toFixed(2)}s</output>
                  <Button type="button" size="icon-sm" variant="outline" disabled={!later}
                    aria-label={`Move ${edge} later by 0.05 seconds`} onClick={() => later && onAdjust(later)}>
                    <Plus className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
}

interface VideoStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  videoPickerRef: React.RefObject<HTMLInputElement | null>;
  videoUrl: string | null;
  fileInfo: string;
  duration: number;
  currentTime: number;
  trimStart: number;
  trimEnd: number;
  aspect: AspectRatio;
  captions: CaptionCue[];
  renderCaptions: CaptionRenderCue[];
  styleConfig: StyleConfig;
  stylePreviewCue: CaptionRenderCue | null;
  previewRun?: number | null;
  showAppliedPreview?: boolean;
  previewLabel?: string | null;
  improveAudio: boolean;
  noiseStrength: NoiseCleanStrength;
  audioMeterPct: number;
  audioStatus: string;
  voiceoverActive: boolean;
  replaceOriginalAudio: boolean;
  editingCue: CaptionCue | null;
  editingWordIndex?: number;
  loadingSample: boolean;
  videoExporting: boolean;
  draftToResume?: { title: string; onResume: () => void };
  onFileSelected: (file: File) => void;
  onSrtFileDropped: (file: File) => void;
  onDropError: (message: string) => void;
  onLoadSampleClip: (clip: DemoClip) => void;
  onStartNewProject: () => void;
  onAspectChange: (aspect: AspectRatio) => void;
  onTrimChange: (which: 'start' | 'end', value: number) => void;
  onToggleImproveAudio: () => void;
  onNoiseStrengthChange: (strength: NoiseCleanStrength) => void;
  onSelectCueForEdit: (cue: CaptionCue, wordIndex?: number) => void;
  onSaveEditCue: (cueId: string, nextText: string, keyWords?: string[], wordTiming?: WordTokenTimed[]) => void;
  onCancelEditCue: () => void;
  onLoadedMetadata: () => void;
  onTimeUpdate: () => void;
  onSeeked: () => void;
  onPause: () => void;
  onEnded: () => void;
}

export function VideoStage({
  videoRef,
  videoPickerRef,
  videoUrl,
  fileInfo,
  duration,
  currentTime,
  trimStart,
  trimEnd,
  aspect,
  captions,
  renderCaptions,
  styleConfig,
  stylePreviewCue,
  previewRun = null,
  showAppliedPreview = false,
  previewLabel = null,
  improveAudio,
  noiseStrength,
  audioMeterPct,
  audioStatus,
  voiceoverActive,
  replaceOriginalAudio,
  editingCue,
  editingWordIndex = 0,
  loadingSample,
  videoExporting,
  draftToResume,
  onFileSelected,
  onSrtFileDropped,
  onDropError,
  onLoadSampleClip,
  onStartNewProject,
  onAspectChange,
  onTrimChange,
  onToggleImproveAudio,
  onNoiseStrengthChange,
  onSelectCueForEdit,
  onSaveEditCue,
  onCancelEditCue,
  onLoadedMetadata,
  onTimeUpdate,
  onSeeked,
  onPause,
  onEnded,
}: VideoStageProps) {
  const [draftText, setDraftText] = useState('');
  const [draftKeyWords, setDraftKeyWords] = useState<string[] | undefined>();
  const [draftWordTiming, setDraftWordTiming] = useState<WordTokenTimed[] | undefined>();
  const [timingWordIndex, setTimingWordIndex] = useState(0);
  const [lastEditingId, setLastEditingId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showSafeGuides, setShowSafeGuides] = useState(false);
  const [failedVideoUrl, setFailedVideoUrl] = useState<string | null>(null);
  const fileInputRef = videoPickerRef;
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  if (editingCue && editingCue.id !== lastEditingId) {
    setLastEditingId(editingCue.id);
    setDraftText(editingCue.text);
    setDraftKeyWords(editingCue.keyWords);
    setDraftWordTiming(undefined);
    setTimingWordIndex(editingWordIndex);
  } else if (!editingCue && lastEditingId !== null) {
    setLastEditingId(null);
  }

  const activeCue = findActiveCaption(captions, currentTime);
  const spotlightAuto = styleConfig.spotlightAuto ?? true;

  const handleOpenActiveFix = () => {
    const target = activeCue || captions.slice().sort((a, b) => a.start - b.start)[0];
    if (target) onSelectCueForEdit(target);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const kind = classifyDroppedFile(file);
    if (kind === 'video') {
      onFileSelected(file);
    } else if (kind === 'srt') {
      onSrtFileDropped(file);
    } else {
      onDropError(`Unsupported file “${file.name}”. Drop an MP4, WebM, MOV, or .srt subtitle file.`);
    }
  };

  const editingWords = editingCue ? draftText.trim().split(/\s+/).filter(Boolean) : [];
  const draftCue = editingCue ? { ...editingCue, text: draftText, keyWords: draftKeyWords, wordTiming: draftWordTiming ?? editingCue.wordTiming } : null;
  const saveDraft = () => {
    if (draftCue && draftText.trim()) onSaveEditCue(draftCue.id, draftText.trim(), draftKeyWords, draftWordTiming);
  };

  return (
    <div className="workspace-stage-root @container/stage">
      <Card className="workspace-stage-card">
        <CardHeader className="editor-preview-heading">
          <div className="editor-preview-heading-row">
            <div className="editor-preview-name">
              <CardTitle>
                <h2 className="workspace-section-title">Preview</h2>
              </CardTitle>
              {videoUrl && <CardDescription title={fileInfo} className="editor-preview-filename truncate text-xs tabular-nums" data-auditioning={Boolean(previewLabel)}>
                {showAppliedPreview ? 'Showing applied style' : previewLabel ? `Previewing ${previewLabel}` : fileInfo}
              </CardDescription>}
            </div>
            {videoUrl && (
              <div className="editor-frame-tools">
                <Tabs value={aspect} onValueChange={(value) => onAspectChange(value as AspectRatio)}>
                  <TabsList className="h-8" aria-label="Video frame shape">
                    <TabsTrigger value="r916" className="px-2 text-xs" title="Portrait">9:16</TabsTrigger>
                    <TabsTrigger value="r11" className="px-2 text-xs" title="Square">1:1</TabsTrigger>
                    <TabsTrigger value="r169" className="px-2 text-xs" title="Landscape">16:9</TabsTrigger>
                  </TabsList>
                </Tabs>
                <Button type="button" variant="outline" size="sm" aria-label="Change video" title="Change video"
                  onClick={() => fileInputRef.current?.click()} className="cursor-pointer whitespace-nowrap">
                  <Upload className="size-3.5" aria-hidden="true" />
                  <span className="hidden @2xl/stage:inline">Change video</span>
                </Button>
                <Popover.Root>
                  <Popover.Trigger
                    render={<Button type="button" variant="ghost" size="sm" />}
                    aria-label="Framing & audio"
                    title="Framing & audio"
                  >
                    <Settings2 className="size-4" aria-hidden="true" />
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Positioner side="bottom" align="end" sideOffset={9} collisionPadding={12} className="editor-clip-positioner">
                      <Popover.Popup className="editor-clip-settings">
                        <Popover.Title className="editor-clip-settings-heading">Framing &amp; audio</Popover.Title>
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant={showSafeGuides ? 'default' : 'outline'}
                                size="sm"
                                aria-pressed={showSafeGuides}
                                onClick={() => setShowSafeGuides((v) => !v)}
                                className="cursor-pointer whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Safe area guides</span>
                              </Button>
                              {captions.length > 0 && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={handleOpenActiveFix}
                                  className="cursor-pointer whitespace-nowrap"
                                >
                                  <PencilLine className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Edit current caption</span>
                                </Button>
                              )}
                            </div>

                          <Separator />

                          {duration > 0 && (
                              <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between text-xs font-medium">
                                    <Label htmlFor="trim-start-slider">Trim start</Label>
                                    <span className="font-mono text-muted-foreground tabular-nums">
                                      {formatSec(trimStart)}
                                    </span>
                                  </div>
                                  <Slider
                                    id="trim-start-slider"
                                    aria-label="Trim start"
                                    min={0}
                                    max={Math.max(0.2, duration)}
                                    step={0.1}
                                    value={[trimStart]}
                                    onValueChange={(val) => {
                                      const next = Array.isArray(val) ? val[0] : val;
                                      if (typeof next === 'number') onTrimChange('start', next);
                                    }}
                                  />
                                </div>

                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between text-xs font-medium">
                                    <Label htmlFor="trim-end-slider">Trim end</Label>
                                    <span className="font-mono text-muted-foreground tabular-nums">
                                      {formatSec(trimEnd)}
                                    </span>
                                  </div>
                                  <Slider
                                    id="trim-end-slider"
                                    aria-label="Trim end"
                                    min={0}
                                    max={Math.max(0.2, duration)}
                                    step={0.1}
                                    value={[trimEnd]}
                                    onValueChange={(val) => {
                                      const next = Array.isArray(val) ? val[0] : val;
                                      if (typeof next === 'number') onTrimChange('end', next);
                                    }}
                                  />
                                </div>
                              </div>
                          )}

                          <Separator />

                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <h3 className="font-heading text-xs font-bold text-foreground flex items-center gap-1.5">
                                  <Volume2 className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                                  <span>Remove background noise</span>
                                </h3>
                                <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                                  Cuts fan hum, room echo, and hiss during playback &amp; export.
                                </p>
                              </div>
                              <Switch
                                id="improve-audio-switch"
                                aria-label="Remove background noise"
                                checked={improveAudio}
                                onCheckedChange={() => onToggleImproveAudio()}
                              />
                            </div>

                            {improveAudio && (
                              <div className="space-y-2 pt-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-medium text-muted-foreground">
                                    Filter level
                                  </span>
                                  <div className="inline-flex items-center gap-1 rounded-lg bg-muted/60 p-0.5 border border-border">
                                    <button
                                      type="button"
                                      aria-pressed={noiseStrength === 'clean'}
                                      onClick={() => onNoiseStrengthChange('clean')}
                                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                        noiseStrength === 'clean'
                                          ? 'bg-primary text-primary-foreground'
                                          : 'text-muted-foreground hover:text-foreground'
                                      }`}
                                    >
                                      Natural
                                    </button>
                                    <button
                                      type="button"
                                      aria-pressed={noiseStrength === 'strong'}
                                      onClick={() => onNoiseStrengthChange('strong')}
                                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                        noiseStrength === 'strong'
                                          ? 'bg-primary text-primary-foreground'
                                          : 'text-muted-foreground hover:text-foreground'
                                      }`}
                                    >
                                      Strong isolate
                                    </button>
                                  </div>
                                </div>
                                <Progress value={audioMeterPct} className="h-1.5" aria-label="Audio output level" />
                              </div>
                            )}

                            {audioStatus && !audioStatus.startsWith('Off') && (
                              <p role="status" aria-live="polite" className="text-[11px] text-muted-foreground">
                                {audioStatus}
                              </p>
                            )}

                            {voiceoverActive && (
                              <div className="rounded-lg border border-border bg-muted/50 px-3 py-2 flex items-center gap-2 text-xs text-foreground">
                                <Mic2 className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                                <span>
                                  AI Voiceover active ({replaceOriginalAudio ? 'original noisy audio muted' : 'blended over video audio'}).
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,.mp4,.mov,.m4v,.webm"
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onFileSelected(file);
                e.target.value = '';
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="video/*"
              capture="user"
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onFileSelected(file);
                e.target.value = '';
              }}
            />
          </div>
        </CardHeader>

        <CardContent className="editor-preview-content">
          <div
            data-testid="video-stage"
            data-aspect={aspect}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`workspace-media relative mx-auto overflow-hidden ${dragActive ? 'ring-2 ring-primary/50' : ''} ${videoUrl ? '' : 'workspace-media-empty'}`}
          >
            {videoUrl ? (
              <video
                ref={videoRef}
                src={videoUrl}
                playsInline
                preload="auto"
                onLoadedMetadata={onLoadedMetadata}
                onTimeUpdate={onTimeUpdate}
                onSeeked={onSeeked}
                onPause={onPause}
                onEnded={onEnded}
                onError={() => setFailedVideoUrl(videoUrl)}
                className="w-full h-full object-cover block"
              />
            ) : (
              <div className="editor-dropzone">
                <div className="editor-dropzone-copy">
                  <h3>{captions.length ? 'Attach a video' : 'Add a video'}</h3>
                  <p>{captions.length
                    ? 'Add your clip to preview these captions.'
                    : 'Import a clip to add and preview captions.'}</p>
                  <div className="editor-import-actions">
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => fileInputRef.current?.click()}
                      className="editor-import-button cursor-pointer font-semibold"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Import video</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() => cameraInputRef.current?.click()}
                      className="cursor-pointer border-zinc-700 bg-zinc-900/80 text-zinc-100 hover:bg-zinc-800 pointer-fine:hidden"
                    >
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Record</span>
                    </Button>
                    {captions.length ? (
                      <Button type="button" variant="ghost" size="lg" onClick={onStartNewProject} className="cursor-pointer">
                        <Plus className="size-3.5" aria-hidden="true" /> New project
                      </Button>
                    ) : (
                      <Popover.Root>
                        <Popover.Trigger render={<Button type="button" variant="ghost" size="lg" className="cursor-pointer" />}
                          disabled={loadingSample}>
                          <Play className="size-3.5" aria-hidden="true" />
                          {loadingSample ? 'Loading sample…' : 'Try a sample clip'}
                        </Popover.Trigger>
                        <Popover.Portal>
                          <Popover.Positioner side="bottom" align="start" sideOffset={8} collisionPadding={12} className="editor-clip-positioner">
                            <Popover.Popup className="editor-clip-settings !w-56">
                              <Popover.Title className="editor-clip-settings-heading">Sample videos</Popover.Title>
                              <div className="grid gap-1">
                                {DEMO_CLIPS.map((clip) => (
                                  <div key={clip.id}>
                                    <Popover.Close onClick={() => onLoadSampleClip(clip)}
                                      className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">
                                      <img src={clip.poster} alt="" width={29} height={38} className="h-[38px] w-[29px] rounded object-cover" />
                                      <span>{clip.label}</span>
                                    </Popover.Close>
                                    {clip.credit && <div className="px-2 pb-1 text-[11px] text-muted-foreground">
                                      <a href={clip.credit.url} target="_blank" rel="noreferrer" className="underline">{clip.credit.label}</a>
                                      {' · '}
                                      <a href={clip.credit.licenseUrl} target="_blank" rel="noreferrer" className="underline">CC BY 3.0</a>
                                    </div>}
                                  </div>
                                ))}
                              </div>
                            </Popover.Popup>
                          </Popover.Positioner>
                        </Popover.Portal>
                      </Popover.Root>
                    )}
                  </div>
                  {draftToResume && (
                    <button type="button" className="editor-resume-draft" onClick={draftToResume.onResume}
                      aria-label={`Resume draft ${draftToResume.title}`} title={draftToResume.title}>
                      <FolderOpen className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">Resume {draftToResume.title}</span>
                    </button>
                  )}
                </div>
                <div className="editor-sample-poster" aria-hidden="true">
                  <img src="/assets/gallery/podcast.webp" alt="" width="360" height="640" />
                </div>
              </div>
            )}

            {videoUrl && failedVideoUrl === videoUrl && (
              <div className="editor-media-error" role="alert">
                <p>This video could not play in your browser.</p>
                <Button type="button" variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
                  Choose another video
                </Button>
              </div>
            )}

            {showSafeGuides && (
              <div
                aria-hidden="true"
                data-testid="safe-area-guides"
                className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-2"
              >
                <div className="h-[11%] border border-dashed border-white/40 rounded-md flex items-center justify-center">
                  <span className="font-mono text-[9px] uppercase tracking-wider text-white/75 bg-black/50 px-1.5 py-0.5 rounded">
                    Top status safe margin
                  </span>
                </div>
                <div className="flex-1 flex justify-end items-center pr-1">
                  <div className="w-8 h-28 border border-dashed border-white/35 rounded-md flex items-center justify-center">
                    <span className="font-mono text-[8px] -rotate-90 text-white/65 whitespace-nowrap">
                      Reels / Shorts UI
                    </span>
                  </div>
                </div>
                <div className="h-[22%] border border-dashed border-white/40 rounded-md flex items-end justify-center pb-1">
                  <span className="font-mono text-[9px] uppercase tracking-wider text-white/75 bg-black/50 px-1.5 py-0.5 rounded">
                    Lower UI &amp; caption zone
                  </span>
                </div>
              </div>
            )}

            {dragActive && (
              <div className="pointer-events-none absolute inset-0 z-20 bg-zinc-950/80 backdrop-blur-xs flex items-center justify-center p-4 text-center">
                <div className="rounded-xl border border-dashed border-white/60 px-5 py-4 bg-zinc-900/90">
                  <p className="text-sm font-bold text-white">Drop to load</p>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    Accepts MP4 / WebM video or .srt captions
                  </p>
                </div>
              </div>
            )}

            {videoUrl && failedVideoUrl !== videoUrl && (
              <VideoCaptionOverlay
                key={videoUrl}
                videoRef={videoRef}
                videoUrl={videoUrl}
                renderCaptions={renderCaptions}
                currentTime={currentTime}
                styleConfig={styleConfig}
                stylePreviewCue={stylePreviewCue}
                previewRun={previewRun}
                showAppliedPreview={showAppliedPreview}
                onSelectCueForEdit={onSelectCueForEdit}
              />
            )}
            {videoUrl && failedVideoUrl !== videoUrl && !videoExporting && styleConfig.style === 'st-behind-subject' && (
              <SubjectForeground videoRef={videoRef} source={videoUrl} />
            )}
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(editingCue)}
        onOpenChange={(open) => {
          if (!open) onCancelEditCue();
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display">Edit caption</DialogTitle>
            <DialogDescription className="font-mono text-xs tabular-nums">
              {editingCue ? `${formatSec(editingCue.start)} – ${formatSec(editingCue.end)}` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="tap-fix-textarea">Caption text</Label>
              <Textarea
                id="tap-fix-textarea"
                rows={3}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    saveDraft();
                  }
                }}
              />
            </div>

            {draftCue && editingWords.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>Emphasize words</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {editingWords.map((w, wi) => {
                    const marked = isWordSpotlightKey(w, draftCue, spotlightAuto, wi);
                    return (
                      <button
                        key={`${draftCue.id}_modal_${wi}`}
                        type="button"
                        aria-pressed={marked}
                        onClick={() => setDraftKeyWords(toggleCueKeyWord(draftCue, w, spotlightAuto, wi).keyWords)}
                        className={`px-2 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                          marked
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-muted-foreground border-border hover:text-foreground'
                        }`}
                      >
                        {w}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {draftCue && editingWords.length > 0 && (
              <CaptionWordTimingControls cue={draftCue} wordIndex={timingWordIndex}
                onSelectWord={setTimingWordIndex} onAdjust={setDraftWordTiming} />
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancelEditCue}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!draftText.trim()}
              onClick={saveDraft}
            >
              Save caption
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
