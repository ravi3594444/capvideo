import { Button } from '@astryxdesign/core/Button';
import { ArrowDownRight, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, FileVideo, FolderOpen, Pause, Play, Plus, Volume2, VolumeX } from 'lucide-react';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { findActiveCaption, findPreviousCaption, getCaptionLookPreviewTime, prepareCaptionRenderCues, usesSubjectCaptionOutline, type CaptionCue, type StyleConfig } from '../utils/captions';
import type { StudioDraft } from '../utils/draftStorage';
import { DEMO_CLIPS, type DemoClip } from '../utils/sampleClip';
import { CaptionOverlay } from './CaptionOverlay';
import { SubjectForeground } from './SubjectForeground';
import { galleryPreviewCues, galleryTemplates, type GalleryTemplate } from './galleryTemplates';

const categories = [
  { id: 'all', label: 'All styles' },
  { id: 'context', label: 'Context' },
  { id: 'simple', label: 'Clean' },
  { id: 'creator', label: 'Creator' },
  { id: 'font-switch', label: 'Kinetic' },
  { id: 'preset', label: 'Presets' },
] as const;

const reduceMotionQuery = '(prefers-reduced-motion: reduce)';
const compactGalleryQuery = '(max-width: 759px)';
const styleSampleDuration = 2.3;
const maxPreviewTextLength = 96;
const earlierSample: CaptionCue = { id: 'gallery-sample-lead', start: -1.2, end: -0.09, text: 'Start with an idea.' };
const depthDemoClip = DEMO_CLIPS.find(clip => clip.id === 'podcast') ?? DEMO_CLIPS[0];

function makeStyleSample(template: GalleryTemplate): CaptionCue {
  const opening = galleryPreviewCues[0];
  if (!template.sampleText) return opening;
  return { id: template.id, start: opening.start, end: styleSampleDuration, text: template.sampleText };
}

function makeTextSample(text: string, clipDuration?: number): CaptionCue | null {
  if (!text) return null;
  const readingTime = Math.max(styleSampleDuration, text.split(' ').length * 0.33 + 0.35);
  const end = clipDuration === undefined
    ? readingTime
    : clipDuration / Math.max(1, Math.round(clipDuration / readingTime));
  return { id: 'gallery-text-preview', start: 0, end, text };
}

function useMediaMatch(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

const GalleryTemplateCard = memo(function GalleryTemplateCard({ template, selected, reducedMotion, textSample, onSelect }: {
  template: GalleryTemplate;
  selected: boolean;
  reducedMotion: boolean;
  textSample: CaptionCue | null;
  onSelect: (template: GalleryTemplate) => void;
}) {
  const [auditioning, setAuditioning] = useState(false);
  const [time, setTime] = useState(0);
  const sample = useMemo(() => textSample ?? makeStyleSample(template), [template, textSample]);
  const cardStyle = useMemo<StyleConfig>(() => ({ ...template.style, position: 'pos-centre' }), [template]);
  const previewTime = useMemo(() => getCaptionLookPreviewTime(sample, cardStyle), [sample, cardStyle]);

  useEffect(() => {
    if (reducedMotion || !auditioning) return;
    const start = performance.now();
    let frame: number;
    let last = -Infinity;
    const tick = (now: number) => {
      if (now - last >= 1000 / 30) {
        setTime(sample.start + ((now - start) / 1000) % (sample.end - sample.start));
        last = now;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [auditioning, sample, reducedMotion]);

  return (
    <button
      type="button"
      className="gallery-template"
      aria-label={`Preview ${template.title}`}
      aria-pressed={selected}
      onPointerEnter={event => event.pointerType === 'mouse' && setAuditioning(true)}
      onPointerLeave={() => setAuditioning(false)}
      onFocus={event => event.currentTarget.matches(':focus-visible') && setAuditioning(true)}
      onBlur={() => setAuditioning(false)}
      onClick={() => onSelect(template)}
    >
      <span className="gallery-template-art" aria-hidden="true">
        <CaptionOverlay cue={sample} previousCue={!textSample && cardStyle.pageLayout === 'stack' ? earlierSample : undefined}
          currentTime={!reducedMotion && auditioning ? time : previewTime} config={cardStyle} />
      </span>
      <span className="gallery-template-info">
        <strong>{template.title}</strong>
        <ArrowDownRight size={15} aria-hidden="true" />
      </span>
    </button>
  );
});

function GalleryClipPicker({ clip, onChange }: { clip: DemoClip; onChange: (clip: DemoClip) => void }) {
  return (
    <label className="mb-3 flex items-center justify-between gap-2 px-0.5 text-xs text-neutral-400">
      Preview clip
      <span className="relative min-w-0 max-w-48 flex-1">
        <select
          value={clip.id}
          className="w-full appearance-none rounded-md border border-neutral-700 bg-neutral-900 py-2 pr-7 pl-2.5 text-sm text-white"
          onChange={event => {
            const selected = DEMO_CLIPS[event.currentTarget.selectedIndex];
            if (selected) onChange(selected);
          }}
        >
          {DEMO_CLIPS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2" />
      </span>
    </label>
  );
}

function GalleryVideoPreview({ template, clip, reducedMotion, previewText, onUse }: {
  template: GalleryTemplate;
  clip: DemoClip;
  reducedMotion: boolean;
  previewText: string;
  onUse: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [sampleMode, setSampleMode] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [playOverride, setPlayOverride] = useState<boolean | null>(null);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const [inView, setInView] = useState(true);
  const [time, setTime] = useState(() => reducedMotion ? clip.stillTime : 0);
  const pendingSeek = useRef(time);
  const comparisonTime = useRef(time);
  const [blocked, setBlocked] = useState(false);
  const behindSubject = template.style.style === 'st-behind-subject';
  const showSubjectMask = behindSubject && clip.subject;
  const sample = useMemo(() => makeStyleSample(template), [template]);
  const textSample = useMemo(() => makeTextSample(previewText, clip.duration), [previewText, clip.duration]);
  const clipCaptions = useMemo(() => prepareCaptionRenderCues(clip.captions, template.style), [clip.captions, template.style]);
  const canHearSpeech = clip.hasAudio && !sampleMode && !textSample;
  const duration = sampleMode ? sample.end : clip.duration;
  const wantsPlayback = playOverride ?? !reducedMotion;

  const seekPreview = (nextTime: number) => {
    pendingSeek.current = nextTime;
    setTime(nextTime);
    const video = videoRef.current;
    if (video && video.readyState >= 1) video.currentTime = nextTime;
  };

  useEffect(() => {
    const update = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!wantsPlayback || !pageVisible || !inView || blocked) {
      video.pause();
      return;
    }

    let cancelled = false;
    let pendingFrame: number | undefined;
    const hasVideoFrameClock = typeof video.requestVideoFrameCallback === 'function';
    const requestFrame = () => {
      if (hasVideoFrameClock) {
        pendingFrame = video.requestVideoFrameCallback((_now, frame) => updateTime(frame.mediaTime));
      } else {
        pendingFrame = window.requestAnimationFrame(() => updateTime(video.currentTime));
      }
    };

    function updateTime(mediaTime: number) {
      if (cancelled) return;
      if (!video) return;
      if (!video.paused && !video.seeking) {
        if (sampleMode && mediaTime >= duration) video.currentTime = 0;
        else setTime(mediaTime);
      }
      requestFrame();
    }

    void video.play().then(() => {
      if (!cancelled) requestFrame();
    }, () => {
      if (!cancelled) setBlocked(true);
    });

    return () => {
      cancelled = true;
      if (pendingFrame === undefined) return;
      if (hasVideoFrameClock) video.cancelVideoFrameCallback(pendingFrame);
      else window.cancelAnimationFrame(pendingFrame);
    };
  }, [wantsPlayback, pageVisible, inView, blocked, duration, sampleMode]);

  const previewTime = Math.min(time, duration - 0.001);
  const cue = sampleMode ? sample : textSample ?? findActiveCaption(clipCaptions, previewTime);
  const captionTime = !sampleMode && textSample ? previewTime % textSample.end : previewTime;
  const previousCue = template.style.pageLayout === 'stack'
    ? sampleMode ? earlierSample : textSample ? null : findPreviousCaption(clipCaptions, cue)
    : null;
  const showPause = wantsPlayback && !blocked;

  return (
    <>
      <div className="gallery-preview-frame">
        <video
          ref={videoRef}
          muted={!canHearSpeech || !audioEnabled}
          playsInline
          loop
          preload="auto"
          poster={reducedMotion ? undefined : clip.poster}
          aria-label={`${clip.label} with ${!sampleMode && textSample ? 'your text' : 'sample captions'}`}
          onLoadedMetadata={event => {
            if (pendingSeek.current > 0) event.currentTarget.currentTime = Math.min(pendingSeek.current, event.currentTarget.duration);
          }}
          onSeeked={event => setTime(event.currentTarget.currentTime)}
        >
          <source src={clip.source} type="video/mp4" />
        </video>
        {cue && <CaptionOverlay cue={cue} previousCue={previousCue} currentTime={captionTime} config={template.style} backdropVideo={videoRef} subjectOutline={showSubjectMask} ariaHidden />}
        {showSubjectMask && (
          <SubjectForeground videoRef={videoRef} source={clip.source} />
        )}
        {canHearSpeech && <button
          type="button"
          className="gallery-preview-play gallery-preview-audio"
          aria-label={audioEnabled ? 'Mute sample' : 'Unmute sample'}
          title={audioEnabled ? 'Mute sample' : 'Unmute sample'}
          onClick={() => {
            const video = videoRef.current;
            if (video) video.muted = audioEnabled;
            setAudioEnabled(!audioEnabled);
          }}
        >
          {audioEnabled ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
        </button>}
        <button
          type="button"
          className="gallery-preview-play"
          aria-label={showPause ? 'Pause clip' : 'Play clip'}
          onClick={() => {
            setBlocked(false);
            setPlayOverride(!showPause);
            if (!showPause) void videoRef.current?.play().catch(() => setBlocked(true));
          }}
        >
          {showPause ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        </button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={duration - 0.01}
          step={0.01}
          value={Math.min(previewTime, duration - 0.01)}
          aria-label="Preview position"
          aria-valuetext={`${previewTime.toFixed(1)} seconds`}
          className="min-w-0 flex-1 cursor-pointer accent-white"
          onChange={event => {
            setPlayOverride(false);
            videoRef.current?.pause();
            seekPreview(event.currentTarget.valueAsNumber);
          }}
        />
        <span aria-hidden="true" className="shrink-0 text-[11px] text-neutral-400 tabular-nums">
          {previewTime.toFixed(1)} / {duration.toFixed(1)} s
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-neutral-950 p-1" role="group" aria-label="Video preview content">
        {([['Same clip', false], ['Style example', true]] as const).map(([label, isSample]) => (
          <button
            key={label}
            type="button"
            aria-pressed={sampleMode === isSample}
            className="min-h-9 rounded-md px-2 text-xs text-neutral-400 hover:text-white aria-pressed:bg-neutral-800 aria-pressed:text-white"
            onClick={() => {
              if (sampleMode === isSample) return;
              if (isSample) comparisonTime.current = previewTime;
              setSampleMode(isSample);
              seekPreview(isSample ? getCaptionLookPreviewTime(sample, template.style) : comparisonTime.current);
            }}
          >
            {!isSample && textSample ? 'Your text' : label}
          </button>
        ))}
      </div>
      <div className="gallery-preview-details">
        <p>{behindSubject && !clip.subject ? 'No person in this clip. Captions are in front.' : template.description}</p>
        {clip.credit && <small className="gallery-preview-credit">
          <a href={clip.credit.url} target="_blank" rel="noreferrer">{clip.credit.label}</a>
          {' · '}
          <a href={clip.credit.licenseUrl} target="_blank" rel="noreferrer">CC BY 3.0</a>
        </small>}
        <Button
          label="Use this style"
          icon={<ArrowRight size={17} aria-hidden="true" />}
          variant="primary"
          className="gallery-use-style"
          onClick={onUse}
        />
      </div>
    </>
  );
}

interface StudioGalleryProps {
  currentDraft: StudioDraft | null;
  recentDrafts: StudioDraft[];
  onBlank: () => void;
  onResume: (draft: StudioDraft) => void;
  onTemplate: (title: string, style: StyleConfig) => void;
}

export function StudioGallery({ currentDraft, recentDrafts, onBlank, onResume, onTemplate }: StudioGalleryProps) {
  const drafts = currentDraft ? [currentDraft, ...recentDrafts] : recentDrafts;
  const [category, setCategory] = useState<(typeof categories)[number]['id']>('all');
  const [selected, setSelected] = useState(galleryTemplates[0]);
  const [clip, setClip] = useState(DEMO_CLIPS[0]);
  const choseClip = useRef(false);
  const [showMobilePreview, setShowMobilePreview] = useState(false);
  const [textInput, setTextInput] = useState('');
  const previewText = textInput.trim().replace(/\s+/gu, ' ');
  const cardPreviewText = useDeferredValue(previewText);
  const textSample = useMemo(() => makeTextSample(cardPreviewText), [cardPreviewText]);
  const textInputRef = useRef<HTMLInputElement>(null);
  const reducedMotion = useMediaMatch(reduceMotionQuery);
  const compact = useMediaMatch(compactGalleryQuery);
  const templates = category === 'all' ? galleryTemplates : galleryTemplates.filter(template => template.category === category);
  const selectLook = useCallback((template: GalleryTemplate) => {
    setSelected(template);
    if (!choseClip.current && template.style.style === 'st-behind-subject' && !usesSubjectCaptionOutline(template.style)) {
      setClip(current => current === DEMO_CLIPS[0] ? depthDemoClip : current);
    }
  }, []);
  const stepTemplate = (direction: -1 | 1) => {
    const index = templates.indexOf(selected);
    selectLook(templates[(index + direction + templates.length) % templates.length]);
  };
  const applySelected = () => onTemplate(selected.title, selected.style);
  const selectTemplate = useCallback((template: GalleryTemplate) => {
    selectLook(template);
    if (compact) setShowMobilePreview(true);
  }, [compact, selectLook]);
  const preview = (
    <div className="min-w-0">
      <GalleryClipPicker clip={clip} onChange={nextClip => {
        choseClip.current = true;
        setClip(nextClip);
      }} />
      <GalleryVideoPreview key={clip.id} template={selected} clip={clip} reducedMotion={reducedMotion} previewText={previewText} onUse={applySelected} />
    </div>
  );

  return (
    <div className="studio-gallery">
      <header className="gallery-heading">
        <div>
          <h1>Caption styles</h1>
          <p>Find a look, preview it on video, and make it yours.</p>
        </div>
        <Button label="New project" icon={<Plus size={17} aria-hidden="true" />} variant="primary" onClick={onBlank} className="gallery-primary" />
      </header>

      {drafts.length > 0 && (
        <section className="gallery-recent" aria-labelledby="gallery-recent-heading">
          <h2 id="gallery-recent-heading">Recent drafts</h2>
          <div className="gallery-drafts-info">
            {drafts.map((draft) => (
              <button key={draft.id} type="button" className="gallery-draft" onClick={() => onResume(draft)}>
                <span className="gallery-draft-icon"><FileVideo size={20} aria-hidden="true" /></span>
                <span className="gallery-draft-text">
                  <strong>{draft.projectTitle}</strong>
                  <small>{draft.captions.length} {draft.captions.length === 1 ? 'caption' : 'captions'}</small>
                </span>
                <FolderOpen size={17} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="gallery-layout">
        <section className="gallery-library" aria-label="Caption templates">
          <div className="gallery-filter-bar">
            <div className="gallery-filters" role="group" aria-label="Filter caption templates">
              {categories.map(({ id, label }) => (
                <Button
                  key={id}
                  label={label}
                  size="sm"
                  variant="secondary"
                  aria-pressed={id === category}
                  onClick={() => setCategory(id)}
                  className="gallery-filter"
                />
              ))}
            </div>
            <span className="gallery-style-count" aria-live="polite">{templates.length} styles</span>
          </div>
          <div className="gallery-text-preview">
            <label htmlFor="gallery-preview-text">Try your text</label>
            <div className="gallery-text-preview-input">
              <input
                ref={textInputRef}
                id="gallery-preview-text"
                type="text"
                maxLength={maxPreviewTextLength}
                value={textInput}
                placeholder="Type a line to compare styles"
                aria-describedby="gallery-preview-text-help"
                onChange={event => setTextInput(event.currentTarget.value)}
              />
              {textInput && <button type="button" onClick={() => { setTextInput(''); textInputRef.current?.focus(); }}>Reset</button>}
            </div>
            <span id="gallery-preview-text-help" className="sr-only">For comparing styles in Gallery.</span>
          </div>
          <div className="gallery-template-grid">
            {templates.map(template => (
              <GalleryTemplateCard
                key={template.id}
                template={template}
                selected={selected.id === template.id}
                reducedMotion={reducedMotion}
                textSample={textSample}
                onSelect={selectTemplate}
              />
            ))}
          </div>
        </section>

        {!compact && (
          <aside className="gallery-preview-panel" aria-label="Video preview">
            <div className="gallery-preview-heading">
              <h2 aria-live="polite">{selected.title}</h2>
            </div>
            {preview}
          </aside>
        )}
      </div>

      {compact && (
        <Dialog open={showMobilePreview} onOpenChange={setShowMobilePreview}>
          <DialogContent className="gallery-mobile-dialog">
            <div className="flex min-w-0 items-center justify-between gap-2 pr-7">
              <DialogTitle className="gallery-dialog-title truncate">{selected.title}</DialogTitle>
              <div className="flex shrink-0 gap-1" role="group" aria-label="Change preview style">
                <button type="button" className="grid size-8 place-items-center rounded-md bg-neutral-900 hover:bg-neutral-800"
                  aria-label="Previous style" onClick={() => stepTemplate(-1)}>
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <button type="button" className="grid size-8 place-items-center rounded-md bg-neutral-900 hover:bg-neutral-800"
                  aria-label="Next style" onClick={() => stepTemplate(1)}>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
            <DialogDescription className="sr-only">Video preview of {selected.title}</DialogDescription>
            {showMobilePreview && (
              preview
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
