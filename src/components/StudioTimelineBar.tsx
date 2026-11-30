import { useMemo, type MouseEvent } from 'react';
import { Pause, PencilLine, Play, Repeat, SkipBack, SkipForward } from 'lucide-react';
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

export function StudioTimelineBar({
  videoLoaded,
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
  const timelineSpan = Math.max(1, duration || 0, trimEnd || 0, maxCueEnd);
  const activeCue = findActiveCaption(sorted, currentTime);
  const activeIdx = activeCue ? sorted.findIndex(cue => cue.id === activeCue.id) : -1;
  const { clips, laneCount } = useMemo(() => getCaptionTimelineLayout(sorted, timelineSpan), [sorted, timelineSpan]);

  const jumpRelativeCue = (direction: -1 | 1) => {
    const target = activeIdx >= 0
      ? sorted[Math.max(0, Math.min(sorted.length - 1, activeIdx + direction))]
      : direction > 0
        ? sorted.find(cue => cue.start > currentTime) ?? sorted[0]
        : [...sorted].reverse().find(cue => cue.start < currentTime) ?? sorted.at(-1);
    if (target) onSeekTo(target.start, false);
  };

  const handleTrackClick = (event: MouseEvent<HTMLDivElement>) => {
    if (playbackLocked) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    onSeekTo(Math.round(ratio * timelineSpan * 100) / 100, false);
  };

  if (!videoLoaded && !captions.length) {
    return (
      <section aria-label="Timeline" className="workspace-timeline studio-timeline studio-timeline-empty">
        <h3>Timeline</h3>
        <p>Load a clip or add captions to see their timing.</p>
      </section>
    );
  }

  return (
    <section aria-label="Timeline" className="workspace-timeline studio-timeline">
      <div className="studio-timeline-toolbar">
        <div className="studio-timeline-controls" role="group" aria-label="Preview controls">
          {videoLoaded && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={playbackLocked}
              onClick={onTogglePlay}
              className="studio-transport-play"
            >
              {isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              {isPlaying ? 'Pause' : 'Play'}
            </Button>
          )}
          {captions.length > 0 && (
            <>
              <Button type="button" variant="ghost" size="icon" disabled={playbackLocked} title="Previous caption" aria-label="Previous caption" onClick={() => jumpRelativeCue(-1)}>
                <SkipBack aria-hidden="true" />
              </Button>
              <Button type="button" variant="ghost" size="icon" disabled={playbackLocked} title="Next caption" aria-label="Next caption" onClick={() => jumpRelativeCue(1)}>
                <SkipForward aria-hidden="true" />
              </Button>
            </>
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
        <span className="studio-timeline-time">{formatSec(currentTime)} <span>/</span> {formatSec(videoLoaded && duration ? duration : timelineSpan)}</span>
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

      <div className="studio-timeline-seek">
        <PlaybackScrubber
          trimStart={videoLoaded ? trimStart : 0}
          trimEnd={videoLoaded ? trimEnd : 0}
          duration={videoLoaded ? duration : timelineSpan}
          {...{ currentTime, playbackLocked, onSeekTo }}
        />
      </div>

      {captions.length ? (
        <div className="studio-timeline-scroller">
          <div
            data-testid="phrase-timeline-track"
            onClick={handleTrackClick}
            className="studio-timeline-track"
            data-locked={playbackLocked || undefined}
            style={{ height: laneCount * 28 + 6 }}
          >
            {trimEnd > trimStart && (
              <span
                aria-hidden="true"
                className="studio-timeline-trim"
                style={{
                  left: `${Math.max(0, Math.min(100, (trimStart / timelineSpan) * 100))}%`,
                  width: `${Math.max(0, Math.min(100, ((trimEnd - trimStart) / timelineSpan) * 100))}%`,
                }}
              />
            )}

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
                style={{ left: `${left}%`, width: `${width}%`, top: lane * 28 + 5 }}
              >
                {cue.text || `Line ${index + 1}`}
              </button>
            ))}

            <span
              aria-hidden="true"
              className="studio-timeline-playhead"
              style={{ left: `${Math.max(0, Math.min(100, (currentTime / timelineSpan) * 100))}%` }}
            />
          </div>
        </div>
      ) : (
        <p className="studio-timeline-hint">Caption timings appear here as you add captions.</p>
      )}
    </section>
  );
}
