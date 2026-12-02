import React, { useEffect, useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { Camera, Eye, FolderOpen, Mic2, PencilLine, Play, Plus, Settings2, Sparkles, Upload, Volume2 } from 'lucide-react';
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
  formatSec,
  getCaptionSpecimenTime,
  isWordSpotlightKey,
  STYLE_PREVIEW_SAMPLE,
  toggleCueKeyWord,
  type AspectRatio,
  type CaptionCue,
  type CaptionRenderCue,
  type StyleConfig,
} from '../utils/captions';
import { CaptionOverlay } from './CaptionOverlay';
import { SubjectForeground } from './SubjectForeground';
import type { NoiseCleanStrength } from '../utils/audioEngine';

function VideoCaptionOverlay({ videoRef, videoUrl, renderCaptions, styleConfig, stylePreviewCue, currentTime, onSelectCueForEdit }: Pick<
  VideoStageProps, 'videoRef' | 'videoUrl' | 'renderCaptions' | 'styleConfig' | 'stylePreviewCue' | 'currentTime' | 'onSelectCueForEdit'
>) {
  const [frameTime, setFrameTime] = useState<number | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    let lastFrame = 0;
    const sample = (now: number) => {
      if (now - lastFrame >= 31) {
        lastFrame = now;
        setFrameTime(video.currentTime);
      }
      frame = requestAnimationFrame(sample);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      setFrameTime(video.currentTime);
      frame = requestAnimationFrame(sample);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      setFrameTime(null);
    };

    video.addEventListener('playing', start);
    video.addEventListener('pause', stop);
    video.addEventListener('ended', stop);
    video.addEventListener('emptied', stop);
    if (!video.paused && !video.ended) start();
    return () => {
      cancelAnimationFrame(frame);
      video.removeEventListener('playing', start);
      video.removeEventListener('pause', stop);
      video.removeEventListener('ended', stop);
      video.removeEventListener('emptied', stop);
    };
  }, [videoRef, videoUrl]);

  const time = frameTime ?? currentTime;
  const activeCue = findActiveCaption(renderCaptions, time);
  const previewCue = frameTime === null && !activeCue?.text.trim() ? stylePreviewCue : null;
  const cue = previewCue ?? activeCue;
  if (!cue) return null;

  return (
    <>
      <CaptionOverlay
        cue={cue}
        previousCue={styleConfig.pageLayout === 'stack' ? findPreviousCaption(renderCaptions, cue) : null}
        currentTime={previewCue ? getCaptionSpecimenTime(cue, styleConfig.style) : time}
        config={styleConfig}
        backdropVideo={videoRef}
        subjectOutline
        onEdit={cue === STYLE_PREVIEW_SAMPLE ? undefined : (index) => onSelectCueForEdit(cue.sourceByWord?.[index] ?? cue)}
      />
      {previewCue && <span className="pointer-events-none absolute right-2 top-2 z-[2] rounded bg-black/75 px-2 py-1 text-[11px] text-white">
        Style preview
      </span>}
    </>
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
  previewLabel?: string | null;
  improveAudio: boolean;
  noiseStrength: NoiseCleanStrength;
  audioMeterPct: number;
  audioStatus: string;
  voiceoverActive: boolean;
  replaceOriginalAudio: boolean;
  editingCue: CaptionCue | null;
  loadingSample: boolean;
  videoExporting: boolean;
  draftToResume?: { title: string; onResume: () => void };
  onFileSelected: (file: File) => void;
  onSrtFileDropped: (file: File) => void;
  onDropError: (message: string) => void;
  onLoadSampleClip: () => void;
  onStartNewProject: () => void;
  onAspectChange: (aspect: AspectRatio) => void;
  onTrimChange: (which: 'start' | 'end', value: number) => void;
  onToggleImproveAudio: () => void;
  onNoiseStrengthChange: (strength: NoiseCleanStrength) => void;
  onSelectCueForEdit: (cue: CaptionCue) => void;
  onSaveEditCue: (cueId: string, nextText: string, keyWords?: string[]) => void;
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
  previewLabel = null,
  improveAudio,
  noiseStrength,
  audioMeterPct,
  audioStatus,
  voiceoverActive,
  replaceOriginalAudio,
  editingCue,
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
  const draftCue = editingCue ? { ...editingCue, text: draftText, keyWords: draftKeyWords } : null;
  const saveDraft = () => {
    if (draftCue && draftText.trim()) onSaveEditCue(draftCue.id, draftText.trim(), draftKeyWords);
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
                {previewLabel ? `Previewing ${previewLabel}` : fileInfo}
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
                      <Button
                        type="button"
                        variant="ghost"
                        size="lg"
                        disabled={loadingSample}
                        onClick={onLoadSampleClip}
                        className="cursor-pointer"
                      >
                        <Play className="size-3.5" aria-hidden="true" />
                        {loadingSample ? 'Loading sample…' : 'Try a sample clip'}
                      </Button>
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
        <DialogContent>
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
