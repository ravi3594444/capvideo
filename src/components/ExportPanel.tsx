import { useRef, useState, type RefObject } from 'react';
import { Captions, CheckCircle2, Download, FileText, Film, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  buildPlainTranscript,
  buildSrt,
  buildVtt,
  type AspectRatio,
  type CaptionCue,
  type StyleConfig,
} from '../utils/captions';
import type { AudioGraphHandle, NoiseCleanStrength } from '../utils/audioEngine';
import { canExportWebM, exportBurnedInWebM, VIDEO_EXPORT_DIMENSIONS } from '../utils/videoExport';
import './studio-output.css';

interface ExportPanelProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoLoaded: boolean;
  captions: CaptionCue[];
  aspect: AspectRatio;
  styleConfig: StyleConfig;
  trimStart: number;
  trimEnd: number;
  improveAudio: boolean;
  noiseStrength: NoiseCleanStrength;
  getAudioGraph: (video: HTMLVideoElement) => AudioGraphHandle | null;
  voiceoverBlob: Blob | null;
  voiceoverEnabled: boolean;
  replaceOriginalAudio: boolean;
  projectTitle: string;
  onRequestVideo?: () => void;
  onOpenCaptions?: () => void;
  onExportingChange?: (exporting: boolean) => void;
}

const aspectLabels = { r916: 'Portrait', r11: 'Square', r169: 'Landscape' } as const;

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    link.remove();
  }, 800);
}

export function ExportPanel({
  videoRef,
  videoLoaded,
  captions,
  aspect,
  styleConfig,
  trimStart,
  trimEnd,
  improveAudio,
  noiseStrength,
  getAudioGraph,
  voiceoverBlob,
  voiceoverEnabled,
  replaceOriginalAudio,
  projectTitle,
  onRequestVideo,
  onOpenCaptions,
  onExportingChange,
}: ExportPanelProps) {
  const recording = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const safeSlug = projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'caption-lite';
  const hasCaptions = captions.some(cue => cue.text.trim());
  const supportsWebM = canExportWebM();
  const [width, height] = VIDEO_EXPORT_DIMENSIONS[aspect];
  const videoAction = hasCaptions ? 'Download captioned video' : 'Download video';

  const handleExportVideo = async () => {
    const video = videoRef.current;
    if (recording.current || !video) return;
    recording.current = true;
    onExportingChange?.(true);
    setExporting(true);
    setProgress(0);
    setNotice(null);

    try {
      const { blob, usedCleanAudio, usedAiVoice } = await exportBurnedInWebM({
        video,
        captions,
        aspect,
        styleConfig,
        trimStart,
        trimEnd,
        improveAudio,
        noiseStrength,
        audioGraph: getAudioGraph(video),
        voiceoverBlob,
        voiceoverEnabled,
        replaceOriginalAudio,
        onProgress: percent => setProgress(Math.round(percent)),
      });
      triggerDownload(blob, `${safeSlug}.webm`);
      const audioLabel = usedAiVoice ? ' with AI voiceover' : usedCleanAudio ? ' with cleaned audio' : '';
      setNotice({ type: 'success', text: `Downloaded ${safeSlug}.webm${audioLabel}.` });
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Video export failed.' });
    } finally {
      recording.current = false;
      setExporting(false);
      onExportingChange?.(false);
    }
  };

  const handleExportSubtitles = (format: 'srt' | 'vtt') => {
    const end = trimEnd > trimStart ? trimEnd : Infinity;
    const text = format === 'srt' ? buildSrt(captions, trimStart, end) : buildVtt(captions, trimStart, end);
    if (!text || text.trim() === 'WEBVTT') {
      setNotice({ type: 'error', text: 'There are no captions within the current trim range.' });
      return;
    }
    const filename = `${safeSlug}.${format}`;
    triggerDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
    setNotice({ type: 'success', text: `Downloaded ${filename}.` });
  };

  const handleExportTranscript = async () => {
    const text = buildPlainTranscript(captions);
    triggerDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${safeSlug}-transcript.txt`);
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ type: 'success', text: 'Downloaded and copied your transcript.' });
    } catch {
      setNotice({ type: 'success', text: 'Downloaded your transcript.' });
    }
  };

  return (
    <div className="studio-export">
      <section className="studio-export-video" aria-labelledby="studio-video-export-title">
        <div className="studio-export-head">
          <span className="studio-export-icon"><Film size={20} aria-hidden="true" /></span>
          <div>
            <h3 id="studio-video-export-title">{hasCaptions ? 'Captioned video' : 'Video file'}</h3>
            <p>{hasCaptions ? 'Captions are embedded in the video without a watermark.' : 'Download your clip without a watermark.'}</p>
          </div>
        </div>
        <ul className="studio-export-specs" aria-label="Output format">
          <li>WebM</li>
          <li>{width} × {height}</li>
          <li>{aspectLabels[aspect]}</li>
        </ul>
        {videoLoaded ? (
          <Button
            type="button"
            size="lg"
            disabled={exporting || !supportsWebM}
            onClick={() => void handleExportVideo()}
            className="studio-export-primary"
          >
            <Download aria-hidden="true" />
            {exporting ? 'Recording video…' : videoAction}
          </Button>
        ) : onRequestVideo ? (
          <Button type="button" size="lg" onClick={onRequestVideo} className="studio-export-primary">
            <Upload aria-hidden="true" />
            Add video
          </Button>
        ) : (
          <p className="studio-export-help">Add a clip in Preview to export video.</p>
        )}
        {videoLoaded && !supportsWebM && (
          <p className="studio-export-help">WebM export is unavailable in this browser.</p>
        )}
        {exporting && (
          <div className="studio-export-progress">
            <Progress value={progress} aria-label="Video export progress" />
            <p><span>Keep this tab open while recording.</span><span>{progress}%</span></p>
          </div>
        )}
      </section>

      <section className="studio-export-text" aria-labelledby="studio-text-export-title">
        <h3 id="studio-text-export-title">Subtitles &amp; transcript</h3>
        {hasCaptions ? (
          <ul className="studio-export-list">
            <li>
              <Captions size={16} aria-hidden="true" />
              <div><strong>SRT subtitles</strong><span>Timed text for video editors</span></div>
              <Button type="button" variant="outline" size="icon" title="Download .srt" aria-label="Download .srt" disabled={exporting} onClick={() => handleExportSubtitles('srt')}>
                <Download aria-hidden="true" />
              </Button>
            </li>
            <li>
              <Captions size={16} aria-hidden="true" />
              <div><strong>VTT subtitles</strong><span>Timed text for web players</span></div>
              <Button type="button" variant="outline" size="icon" title="Download .vtt" aria-label="Download .vtt" disabled={exporting} onClick={() => handleExportSubtitles('vtt')}>
                <Download aria-hidden="true" />
              </Button>
            </li>
            <li>
              <FileText size={16} aria-hidden="true" />
              <div><strong>Plain transcript</strong><span>Download and copy as text</span></div>
              <Button type="button" variant="outline" size="icon" title="Download & copy transcript" aria-label="Download & copy transcript" disabled={exporting} onClick={() => void handleExportTranscript()}>
                <Download aria-hidden="true" />
              </Button>
            </li>
          </ul>
        ) : (
          <div className="studio-export-prerequisite">
            <p className="studio-export-help">Add captions to get a subtitle file or transcript.</p>
            {onOpenCaptions && (
              <Button type="button" variant="outline" size="sm" disabled={exporting} onClick={onOpenCaptions}>
                Add captions
              </Button>
            )}
          </div>
        )}
      </section>

      {notice && (
        <div className="studio-export-notice" data-status={notice.type} role={notice.type === 'error' ? 'alert' : 'status'}>
          {notice.type === 'success' && <CheckCircle2 size={16} aria-hidden="true" />}
          <span>{notice.text}</span>
        </div>
      )}
    </div>
  );
}
