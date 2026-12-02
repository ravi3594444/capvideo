import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Captions, Film, Pause, PencilLine, Play, Repeat, SkipBack, SkipForward } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  findActiveCaption,
  formatSec,
  getCaptionTimelineLayout,
  type CaptionCue,
} from '../utils/captions';
import './studio-output.css';

interface StudioTimelineBarProps {
  videoLoaded: boolean;
  videoName?: string;
  duration: number;
  currentTime: number;
  trimStart: number;
  trimEnd: number;
  isPlaying: boolean;
  loopClip: boolean;
  captions: CaptionCue[];
  playbackLocked?: boolean;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onSeekTo: (time: number, autoPlay?: boolean) => void;
  onEditActiveCue: (cue: CaptionCue) => void;
}

function formatTimelineTime(seconds: number, fractional = false) {
  const tenths = Math.round(Math.max(0, seconds) * 10);
  const minutes = String(Math.floor(tenths / 600)).padStart(2, '0');
  const remainder = String(Math.floor(tenths / 10) % 60).padStart(2, '0');
  return `${minutes}:${remainder}${fractional ? `.${tenths % 10}` : ''}`;
}

const RULER_INTERVALS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

function getTimelineTicks(span: number, width: number) {
  const targetStep = span / Math.max(2, Math.floor(width / 100));
  const step = RULER_INTERVALS.find(candidate => candidate >= targetStep) ?? Math.ceil(targetStep / 3600) * 3600;
  return Array.from({ length: Math.floor(span / step + 0.001) + 1 }, (_, index) => index * step);
}

export function PlaybackScrubber({
  currentTime,
  trimStart,
  trimEnd,
  duration,
  playbackLocked,
  onSeekTo,
}: Pick<StudioTimelineBarProps, 'currentTime' | 'trimStart' | 'trimEnd' | 'duration' | 'playbackLocked' | 'onSeekTo'>) {
  const seekEnd = Math.max(trimStart + 0.001, trimEnd || duration || 1);
  return (
    <Slider
      className="studio-playback-scrubber"
      aria-label="Playback position"
      getAriaValueText={(_, value) => formatSec(value)}
      disabled={playbackLocked}
      min={trimStart}
      max={seekEnd}
      step={Math.min(0.05, seekEnd - trimStart)}
      value={[Math.min(Math.max(currentTime, trimStart), seekEnd)]}
      onValueChange={value => onSeekTo(typeof value === 'number' ? value : value[0], false)}
    />
  );
}

function TimelineRuler({
  span,
  currentTime,
  playbackLocked,
  onSeekTo,
}: Pick<StudioTimelineBarProps, 'currentTime' | 'playbackLocked' | 'onSeekTo'> & { span: number }) {
  const ruler = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);

  useEffect(() => {
    const element = ruler.current;
    if (!element) return;
    const resize = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    resize.observe(element);
    return () => resize.disconnect();
  }, []);

  const ticks = getTimelineTicks(span, width);
  const minorSpacing = (ticks[1] ?? span) / span * 20;

  return (
    <div
      className="studio-timeline-ruler"
      ref={ruler}
      style={{ '--timeline-tick-space': `${minorSpacing}%` } as CSSProperties}
    >
      <div className="studio-timeline-ticks" aria-hidden="true">
        {ticks.map(seconds => {
          const position = Math.min(100, seconds / span * 100);
          return (
            <span
              className="studio-timeline-tick"
              key={seconds}
              data-end={position > 89 || undefined}
              style={{ left: `${position}%` }}
            >
              <span>{formatTimelineTime(seconds, Math.abs(seconds - Math.round(seconds)) > 0.005)}</span>
            </span>
          );
        })}
      </div>
      <span className="studio-timeline-ruler-playhead" aria-hidden="true" />
      <PlaybackScrubber
        trimStart={0}
        trimEnd={span}
        duration={span}
        {...{ currentTime, playbackLocked, onSeekTo }}
      />
    </div>
  );
}

export function StudioTimelineBar({
  videoLoaded,
  videoName,
  duration,
  currentTime,
  trimStart,
  trimEnd,
  isPlaying,
  loopClip,
  captions,
  playbackLocked = false,
  onTogglePlay,
  onToggleLoop,
  onSeekTo,
  onEditActiveCue,
}: StudioTimelineBarProps) {
  const sorted = useMemo(() => captions.slice().sort((a, b) => a.start - b.start), [captions]);
  const maxCueEnd = sorted.reduce((max, cue) => Math.max(max, cue.end), 0);
  const timelineSpan = Math.max(duration || 0, trimEnd || 0, maxCueEnd) || 1;
  const activeCue = findActiveCaption(sorted, currentTime);
  const activeIdx = activeCue ? sorted.findIndex(cue => cue.id === activeCue.id) : -1;
  const { clips, laneCount } = useMemo(() => getCaptionTimelineLayout(sorted, timelineSpan), [sorted, timelineSpan]);
  const hasTimeline = videoLoaded || captions.length > 0;
  const position = (seconds: number) => Math.max(0, Math.min(100, seconds / timelineSpan * 100));
  const hasTrim = videoLoaded && trimEnd > trimStart && (trimStart > 0.001 || trimEnd < duration - 0.001);

  const jumpRelativeCue = (direction: -1 | 1) => {
    const target = activeIdx >= 0
      ? sorted[Math.max(0, Math.min(sorted.length - 1, activeIdx + direction))]
      : direction > 0
        ? sorted.find(cue => cue.start > currentTime) ?? sorted[0]
        : [...sorted].reverse().find(cue => cue.start < currentTime) ?? sorted.at(-1);
    if (target) onSeekTo(target.start, false);
  };

  const handleTrackClick = (event: MouseEvent<HTMLDivElement>) => {
    if (playbackLocked || !hasTimeline) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    onSeekTo(Math.round(ratio * timelineSpan * 100) / 100, false);
  };

  return (
    <section aria-label="Timeline" className="workspace-timeline studio-timeline">
      <div className="studio-timeline-toolbar">
        <h3 className="studio-timeline-title">Timeline</h3>
        {hasTimeline && (
          <div className="studio-timeline-controls" role="group" aria-label="Preview controls">
            {captions.length > 0 && (
              <Button type="button" variant="ghost" size="icon" disabled={playbackLocked} title="Previous caption" aria-label="Previous caption" onClick={() => jumpRelativeCue(-1)}>
                <SkipBack aria-hidden="true" />
              </Button>
            )}
            {videoLoaded && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                disabled={playbackLocked}
                onClick={onTogglePlay}
                className="studio-transport-play"
              >
                {isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </Button>
            )}
            {captions.length > 0 && (
              <Button type="button" variant="ghost" size="icon" disabled={playbackLocked} title="Next caption" aria-label="Next caption" onClick={() => jumpRelativeCue(1)}>
                <SkipForward aria-hidden="true" />
              </Button>
            )}
            {videoLoaded && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Loop clip"
                aria-label="Loop"
                aria-pressed={loopClip}
                disabled={playbackLocked}
                onClick={onToggleLoop}
              >
                <Repeat aria-hidden="true" />
              </Button>
            )}
          </div>
        )}
        <div className="studio-timeline-readout">
          {hasTimeline && (
            <span className="studio-timeline-time" title={`${formatTimelineTime(currentTime, true)} of ${formatTimelineTime(timelineSpan, true)}`}>
              <strong>{formatTimelineTime(currentTime, true)}</strong>
              <span> / {formatTimelineTime(timelineSpan, true)}</span>
            </span>
          )}
          {activeCue && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={playbackLocked}
              onClick={() => onEditActiveCue(activeCue)}
              aria-label="Edit caption"
              title={activeCue.text || 'Edit current caption'}
              className="studio-timeline-edit"
            >
              <PencilLine aria-hidden="true" />
              <span>Edit caption</span>
            </Button>
          )}
        </div>
      </div>

      <div className="studio-timeline-lanes studio-timeline-scroller" style={{ '--timeline-playhead': `${position(currentTime)}%` } as CSSProperties}>
        <div className="studio-timeline-lane studio-timeline-ruler-row">
          <div className="studio-timeline-track-label" aria-hidden="true" />
          {hasTimeline ? (
            <TimelineRuler span={timelineSpan} {...{ currentTime, playbackLocked, onSeekTo }} />
          ) : (
            <div className="studio-timeline-ruler" aria-hidden="true" />
          )}
        </div>
        {videoLoaded && (
          <div className="studio-timeline-lane">
            <div className="studio-timeline-track-label" id="studio-timeline-video-track-label">
              <span className="studio-timeline-lane-name"><Film size={15} aria-hidden="true" /><span>Video</span></span>
            </div>
            <div className="studio-timeline-track studio-timeline-video-track" role="group" aria-labelledby="studio-timeline-video-track-label"
              onClick={handleTrackClick} data-ready={hasTimeline || undefined} data-locked={playbackLocked || undefined}>
              {duration > 0 && (
                <div className="studio-timeline-media" style={{ width: `${position(duration)}%` }} title={videoName}>
                  <span>{videoName || 'Video clip'}</span>
                  <small>{formatTimelineTime(duration, true)}</small>
                </div>
              )}
              {hasTrim && <span className="studio-timeline-trim" aria-hidden="true" style={{ left: `${position(trimStart)}%`, width: `${position(trimEnd) - position(trimStart)}%` }} />}
              <span aria-hidden="true" className="studio-timeline-playhead" />
            </div>
          </div>
        )}
        <div className="studio-timeline-lane">
          <div className="studio-timeline-track-label" id="studio-timeline-caption-track-label">
            <span className="studio-timeline-lane-name"><Captions size={15} aria-hidden="true" /><span>Captions</span></span>
          </div>
          <div
            data-testid="phrase-timeline-track"
            role="group"
            aria-labelledby="studio-timeline-caption-track-label"
            onClick={handleTrackClick}
            className="studio-timeline-track"
            data-locked={playbackLocked || undefined}
            data-ready={hasTimeline || undefined}
            style={{ height: laneCount * 33 + 10 }}
          >
            {clips.map(({ cue, left, width, lane }, index) => (
              <button
                key={cue.id}
                type="button"
                className="studio-timeline-clip"
                disabled={playbackLocked}
                onClick={event => {
                  event.stopPropagation();
                  onSeekTo(cue.start, false);
                }}
                title={`Line ${index + 1} (${formatSec(cue.start)}–${formatSec(cue.end)}): ${cue.text}`}
                aria-current={activeCue?.id === cue.id ? 'true' : undefined}
                style={{ left: `${left}%`, width: `${width}%`, top: lane * 33 + 7 }}
              >
                {cue.text || `Line ${index + 1}`}
              </button>
            ))}
            {captions.length === 0 && (
              <p className="studio-timeline-hint">
                {videoLoaded ? 'Caption timings appear here as you add captions.' : 'Load a clip or add captions to see their timing.'}
              </p>
            )}
            {hasTrim && (
              <span
                aria-hidden="true"
                className="studio-timeline-trim"
                style={{
                  left: `${position(trimStart)}%`,
                  width: `${position(trimEnd) - position(trimStart)}%`,
                }}
              />
            )}
            {hasTimeline && <span aria-hidden="true" className="studio-timeline-playhead" />}
          </div>
        </div>
      </div>
    </section>
  );
}
