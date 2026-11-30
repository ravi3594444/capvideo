import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  Ellipsis,
  Eraser,
  FileText,
  Film,
  Merge,
  Mic,
  Palette,
  Play,
  Plus,
  Redo2,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wand2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  buildPlainTranscript,
  buildSrt,
  captionsFromSegments,
  captionsFromText,
  captionsFromWords,
  createCueId,
  createNextCue,
  createSampleCaptions,
  extractAutoKeyWords,
  findActiveCaption,
  formatSec,
  isWordSpotlightKey,
  mergeCaptionWithNext,
  parseSrt,
  regroupCaptionsSmart,
  removeFillerWordsFromCues,
  shiftCaptions,
  snapCueStartToTime,
  splitCaption,
  toggleCueKeyWord,
  type CaptionCue,
  type WordsPerPage,
} from '../utils/captions';
import { aiHeaders } from '../lib/aiAccess';
import { useAuth } from '../contexts/AuthContext';
import {
  DIRECT_TRANSCRIPTION_BYTES,
  MAX_TRANSCRIPTION_BYTES,
  getTranscriptionContentType,
} from '../../shared/transcription';
import './CaptionsPanel.css';

export interface ServerCapabilities {
  quotaStorage: boolean;
  deepgram: boolean;
  inception: boolean;
  largeUploads: boolean;
}

interface CaptionsPanelProps {
  videoFile: File | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  duration: number;
  currentTime: number;
  trimStart: number;
  trimEnd: number;
  language: string;
  wordsPerPage: WordsPerPage;
  spotlightAuto: boolean;
  captions: CaptionCue[];
  capabilities: ServerCapabilities | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onLanguageChange: (lang: string) => void;
  onWordsPerPageChange: (density: WordsPerPage) => void;
  onCaptionsChange: (next: CaptionCue[]) => void;
  onSeekTo: (time: number, autoPlay?: boolean) => void;
  onOpenDeployGuide: () => void;
  onOpenStyles?: () => void;
  onRequestVideo: () => void;
  showVideoPicker?: boolean;
}

const LANGUAGE_OPTIONS = [
  { value: 'en-US', label: 'English' },
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'hi-IN-hinglish', label: 'Hinglish (Hindi + English)' },
  { value: 'es-ES', label: 'Spanish' },
  { value: 'pt-BR', label: 'Portuguese' },
  { value: 'fr-FR', label: 'French' },
  { value: 'de-DE', label: 'German' },
  { value: 'ar-SA', label: 'Arabic' },
];

const DENSITY_OPTIONS: { value: WordsPerPage; label: string }[] = [
  { value: '2', label: '2 words' },
  { value: '3', label: '3 words' },
  { value: '4', label: '4 words' },
  { value: 'auto', label: 'Automatic' },
];

function captionCount(count: number) {
  return `${count} ${count === 1 ? 'caption' : 'captions'}`;
}

export function CaptionsPanel({
  videoFile,
  videoRef,
  duration,
  currentTime,
  trimStart,
  trimEnd,
  language,
  wordsPerPage,
  spotlightAuto,
  captions,
  capabilities,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onLanguageChange,
  onWordsPerPageChange,
  onCaptionsChange,
  onSeekTo,
  onOpenDeployGuide,
  onOpenStyles,
  onRequestVideo,
  showVideoPicker = true,
}: CaptionsPanelProps) {
  const { user, signInWithGoogle } = useAuth();
  const [generating, setGenerating] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [pickingKeywords, setPickingKeywords] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [missingEnv, setMissingEnv] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [liveInterim, setLiveInterim] = useState('');
  const [scriptOpen, setScriptOpen] = useState(false);
  const [scriptDraft, setScriptDraft] = useState('');
  const [copiedSrt, setCopiedSrt] = useState(false);
  const [copiedTxt, setCopiedTxt] = useState(false);
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  const [toolbarPanel, setToolbarPanel] = useState<'sources' | 'tools' | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const recogRef = useRef<{ stop: () => void } | null>(null);
  const watcherRef = useRef<number | null>(null);

  useEffect(() => {
    if (!pendingFocusId) return;
    const el = document.getElementById(`cap-text-${pendingFocusId}`) as HTMLTextAreaElement | null;
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest' });
      setPendingFocusId(null);
    }
  }, [captions, pendingFocusId]);

  interface SpeechRecInstance {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: ((ev: unknown) => void) | null;
    onerror: ((ev: unknown) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
  }

  const SpeechRec =
    typeof window !== 'undefined'
      ? (window as unknown as { SpeechRecognition?: new () => SpeechRecInstance }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecInstance })
          .webkitSpeechRecognition
      : undefined;

  const shortLang = language === 'hi-IN-hinglish' ? 'hi' : language.split('-')[0];
  const hasVideo = Boolean(videoFile || videoRef.current?.src);

  const handleAutoGenerate = async () => {
    if (!videoFile) {
      setStatusMsg('Choose a video to generate captions from its audio.');
      onRequestVideo();
      return;
    }

    const contentType = getTranscriptionContentType(videoFile);
    if (!contentType || !videoFile.size || videoFile.size > MAX_TRANSCRIPTION_BYTES) {
      setStatusMsg('Choose a supported clip up to 50 MB for automatic captions.');
      return;
    }
    if (capabilities && !capabilities.deepgram) {
      setStatusMsg('Automatic captions are unavailable. You can still add or import captions manually.');
      return;
    }
    if (videoFile.size > DIRECT_TRANSCRIPTION_BYTES && capabilities && !capabilities.largeUploads) {
      setStatusMsg('Large clip uploads are unavailable. Try a clip under 4 MB or import captions.');
      return;
    }

    setGenerating(true);
    setMissingEnv(null);
    setStatusMsg(user ? 'Preparing to upload your clip…' : 'Sign in with Google to start…');

    try {
      const headers = await aiHeaders(signInWithGoogle);
      let request: RequestInit;
      setStatusMsg('Uploading the clip…');
      if (videoFile.size > DIRECT_TRANSCRIPTION_BYTES) {
        const grant = await fetch('/api/transcription-upload', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ size: videoFile.size, contentType }),
        });
        const { url, uploadId, error } = await grant.json();
        if (!grant.ok) throw new Error(error || 'Could not prepare the upload.');
        const uploaded = await fetch(url, {
          method: 'PUT',
          headers: { 'Content-Type': contentType },
          body: videoFile,
        });
        if (!uploaded.ok) throw new Error('The clip upload failed. Try again.');
        request = {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ uploadId, language: shortLang }),
        };
      } else {
        const form = new FormData();
        form.append('file', new Blob([videoFile], { type: contentType }), videoFile.name || 'clip.mp4');
        form.append('language', shortLang);
        request = { method: 'POST', headers, body: form };
      }

      setStatusMsg('Generating captions from speech…');
      const res = await fetch('/api/transcribe', request);
      const data = await res.json();
      if (!res.ok) {
        if (data?.missingEnvVar) setMissingEnv(String(data.missingEnvVar));
        throw new Error(data?.error || `HTTP ${res.status}`);
      }

      let made: CaptionCue[] = [];
      const effectiveEnd = trimEnd > trimStart ? trimEnd : duration || Number.POSITIVE_INFINITY;

      if (Array.isArray(data.words) && data.words.length > 0) {
        made = captionsFromWords(data.words, 0, trimStart, effectiveEnd, wordsPerPage);
      }
      if (!made.length && Array.isArray(data.utterances) && data.utterances.length > 0) {
        made = captionsFromSegments(
          data.utterances.map((u: { transcript?: string; start: number; end: number }) => ({
            text: u.transcript || '',
            start: u.start,
            end: u.end,
          })),
          0,
          trimStart,
          effectiveEnd
        );
      }
      if (!made.length && typeof data.transcript === 'string' && data.transcript.trim()) {
        made = captionsFromText(data.transcript, trimStart, duration || trimStart + 10);
      }

      if (!made.length) {
        setStatusMsg('No speech detected. Try pasting a script or adding captions manually.');
      } else {
        onCaptionsChange(made);
        setStatusMsg(`Generated ${captionCount(made.length)}. Review the text and timing before export.`);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Automatic caption generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleQuickAiPolish = async () => {
    const valid = captions.some((c) => c.text.trim().length > 0);
    if (!valid) {
      setStatusMsg('Write or generate at least one caption before polishing with AI.');
      return;
    }

    setPolishing(true);
    setMissingEnv(null);
    setStatusMsg(user ? 'Fixing punctuation and typos…' : 'Sign in with Google to start…');
    try {
      const headers = await aiHeaders(signInWithGoogle);
      setStatusMsg('Fixing punctuation and typos…');
      const res = await fetch('/api/captions/refine', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          texts: captions.map((c) => c.text),
          action: 'cleanup',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.missingEnvVar) setMissingEnv(String(data.missingEnvVar));
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      const nextTexts: string[] = data.texts;
      onCaptionsChange(
        captions.map((c, idx) => ({
          ...c,
          text:
            typeof nextTexts[idx] === 'string' && nextTexts[idx].trim()
              ? nextTexts[idx].trim()
              : c.text,
        }))
      );
      setStatusMsg('Updated spelling and punctuation. Use Undo to revert.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Caption cleanup failed.');
    } finally {
      setPolishing(false);
    }
  };

  const handleAutoPickSpotlightKeywords = async () => {
    const valid = captions.some((c) => c.text.trim().length > 0);
    if (!valid) {
      setStatusMsg('Add or generate captions first to pick Spotlight key words.');
      return;
    }

    setPickingKeywords(true);
    try {
      if (capabilities?.inception && user) {
        const headers = await aiHeaders();
        const res = await fetch('/api/captions/refine', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            texts: captions.map((c) => c.text),
            action: 'keywords',
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.keyWordsList)) {
            onCaptionsChange(
              captions.map((c, idx) => ({
                ...c,
                keyWords: Array.isArray(data.keyWordsList[idx]) && data.keyWordsList[idx].length > 0
                  ? data.keyWordsList[idx]
                  : extractAutoKeyWords(c.text),
              }))
            );
            setStatusMsg('Updated Spotlight words in every caption.');
            return;
          }
        }
      }
    } catch {
      // Fall back to the local keyword picker when cloud AI is unavailable.
    } finally {
      setPickingKeywords(false);
    }

    onCaptionsChange(
      captions.map((c) => ({
        ...c,
        keyWords: extractAutoKeyWords(c.text),
      }))
    );
    setStatusMsg('Updated Spotlight words in every caption.');
  };

  const handleDensityRegroup = (nextDensity: WordsPerPage) => {
    onWordsPerPageChange(nextDensity);
    const regrouped = regroupCaptionsSmart(captions, nextDensity, 0.75);
    onCaptionsChange(regrouped);
    setStatusMsg(`Regrouped the text into ${captionCount(regrouped.length)}.`);
  };

  const handleRemoveFillers = () => {
    if (!captions.length) return;
    const cleaned = removeFillerWordsFromCues(captions);
    onCaptionsChange(cleaned);
    setStatusMsg('Removed filler words from the caption text. Use Undo to revert.');
  };

  const stopBrowserListening = (msg?: string) => {
    setListening(false);
    setLiveInterim('');
    if (watcherRef.current) {
      window.clearInterval(watcherRef.current);
      watcherRef.current = null;
    }
    if (recogRef.current) {
      try {
        recogRef.current.stop();
      } catch {
        // ignore
      }
      recogRef.current = null;
    }
    videoRef.current?.pause();
    if (msg) setStatusMsg(msg);
  };

  const startBrowserListening = () => {
    const vid = videoRef.current;
    if (!SpeechRec || !vid || !vid.src) {
      setStatusMsg('Load a video first before starting browser mic listening.');
      return;
    }

    const recog = new SpeechRec();
    recog.lang = language === 'hi-IN-hinglish' ? 'hi-IN' : language;
    recog.continuous = true;
    recog.interimResults = true;
    recogRef.current = recog;

    const collected: CaptionCue[] = [];
    onCaptionsChange([]);
    vid.currentTime = trimStart;

    recog.onresult = (rawEv: unknown) => {
      const ev = rawEv as {
        resultIndex: number;
        results: Array<{ isFinal: boolean; 0: { transcript: string } }>;
      };
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = res[0].transcript.trim();
        if (!txt) continue;
        if (res.isFinal) {
          const now = vid.currentTime;
          const prevEnd = collected.length ? collected[collected.length - 1].end : trimStart;
          const st = Math.max(
            prevEnd,
            now - Math.min(4, Math.max(1.2, txt.split(/\s+/).length * 0.38))
          );
          collected.push({
            id: createCueId(collected.length),
            start: Math.round(st * 100) / 100,
            end: Math.round((now + 0.4) * 100) / 100,
            text: txt,
          });
          onCaptionsChange([...collected]);
          setStatusMsg(`Listening… ${collected.length} phrases captured.`);
        } else {
          interim = txt;
        }
      }
      setLiveInterim(interim);
    };

    recog.onerror = (rawErr: unknown) => {
      const err = rawErr as { error?: string };
      if (err.error === 'not-allowed') {
        stopBrowserListening('Microphone access was blocked. Allow it or enter captions manually.');
      }
    };

    recog.onend = () => {
      if (vid.currentTime < trimEnd - 0.3 && !vid.paused) {
        try {
          recog.start();
        } catch {
          // ignore
        }
      }
    };

    setListening(true);
    setStatusMsg('Listening through your microphone. Keep your speakers audible.');
    try {
      recog.start();
    } catch {
      // ignore
    }
    void vid.play();

    watcherRef.current = window.setInterval(() => {
      if (vid.currentTime >= trimEnd - 0.15 || vid.ended) {
        stopBrowserListening(`Captured ${captionCount(collected.length)} through the microphone.`);
      }
    }, 300);
  };

  const handleAddRow = () => {
    if (hasVideo && duration <= 0) {
      setStatusMsg('Wait for the video to load, then add a line.');
      return;
    }
    const playhead = videoRef.current?.currentTime ?? currentTime;
    const nextCue = createNextCue(captions, playhead, trimStart, duration, hasVideo, trimEnd || duration);
    if (!nextCue) {
      setStatusMsg('There is no room for another caption in this clip. Split a line or shorten its timing to make room.');
      return;
    }
    onCaptionsChange([...captions, nextCue]);
    if (hasVideo) {
      videoRef.current?.pause();
      onSeekTo(nextCue.start);
    }
    setPendingFocusId(nextCue.id);
    setStatusMsg(`Added a caption at ${formatSec(nextCue.start)}. Enter its text below.`);
  };

  const handleImportSrt = async (file: File) => {
    let parsed: CaptionCue[];
    try {
      parsed = parseSrt(await file.text(), trimStart);
    } catch {
      setStatusMsg('Could not read that SRT file. Try importing it again.');
      return;
    }
    if (!parsed.length) {
      setStatusMsg('No valid captions found in that SRT file.');
      return;
    }
    onCaptionsChange(parsed);
    setToolbarPanel(null);
    setStatusMsg(`Imported ${captionCount(parsed.length)} from ${file.name}.`);
  };

  const handleCopySrt = async () => {
    const srt = buildSrt(captions, trimStart, trimEnd > trimStart ? trimEnd : Infinity);
    if (!srt.trim()) {
      setStatusMsg('There are no captions within the current trim range.');
      return;
    }
    try {
      await navigator.clipboard.writeText(srt);
      setCopiedSrt(true);
      setStatusMsg('Copied .srt subtitle cues to clipboard.');
      window.setTimeout(() => setCopiedSrt(false), 1800);
    } catch {
      setStatusMsg('Clipboard permission unavailable in this browser.');
    }
  };

  const handleCopyTranscript = async () => {
    const txt = buildPlainTranscript(captions);
    if (!txt.trim()) {
      setStatusMsg('Add captions first before copying plain transcript.');
      return;
    }
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedTxt(true);
      setStatusMsg('Copied clean plain-text transcript to clipboard.');
      window.setTimeout(() => setCopiedTxt(false), 1800);
    } catch {
      setStatusMsg('Clipboard permission unavailable in this browser.');
    }
  };

  const sortedCaptions = useMemo(() => captions.slice().sort((a, b) => a.start - b.start), [captions]);
  const hasCaptions = sortedCaptions.length > 0;
  const activeCueId = findActiveCaption(captions, currentTime)?.id;
  const autoAvailable = capabilities?.deepgram !== false;
  const sourceBusy = generating || listening;

  const captionSources = (
    <div className="caption-sources">
      <div className="caption-source-primary">
        <h3><Wand2 size={15} aria-hidden="true" /> Automatic captions</h3>
        {!autoAvailable && <p className="text-xs caption-panel-muted">Automatic captions are unavailable.</p>}
        {autoAvailable && (
          videoFile ? (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-28 flex-1 space-y-1">
                  <Label htmlFor="caption-lang-trigger" className="text-xs caption-panel-muted">Language</Label>
                  <Select value={language} onValueChange={(value) => value && onLanguageChange(value)}>
                    <SelectTrigger id="caption-lang-trigger" className="h-9 w-full bg-background text-xs" disabled={sourceBusy}>
                      <SelectValue>{LANGUAGE_OPTIONS.find((option) => option.value === language)?.label ?? 'English'}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {LANGUAGE_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={sourceBusy}
                  onClick={() => void handleAutoGenerate()}
                  className="caption-primary-action h-9 flex-1"
                >
                  {generating ? 'Generating…' : 'Generate captions'}
                </Button>
              </div>
              <p className="text-[11px] caption-panel-muted">Sends your clip to Deepgram for transcription.</p>
            </>
          ) : showVideoPicker ? (
            <Button type="button" size="sm" onClick={onRequestVideo} className="caption-primary-action self-start">
              <Film aria-hidden="true" /> Choose a video
            </Button>
          ) : (
            <p className="text-xs caption-panel-muted">Import a video to generate captions.</p>
          )
        )}
      </div>
      <div className="caption-source-alternatives" role="group" aria-label="Other caption sources">
        {!hasCaptions && (
          <Button type="button" variant="ghost" size="sm" onClick={handleAddRow} disabled={sourceBusy}>
            <Plus aria-hidden="true" /> Write a caption
          </Button>
        )}
        <Button type="button" variant="ghost" size="sm" onClick={() => setScriptOpen(true)} disabled={sourceBusy}>
          <FileText aria-hidden="true" /> Paste script
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => srtInputRef.current?.click()} disabled={sourceBusy}>
          <Upload aria-hidden="true" /> Import SRT
        </Button>
        {hasVideo && SpeechRec && !listening && (
          <Button type="button" variant="ghost" size="sm" onClick={startBrowserListening} disabled={generating}>
            <Mic aria-hidden="true" /> Use microphone
          </Button>
        )}
        {!hasCaptions && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={sourceBusy}
            onClick={() => {
              onCaptionsChange(createSampleCaptions());
              setStatusMsg('Loaded sample captions.');
            }}
          >
            <Play aria-hidden="true" /> Try sample captions
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="caption-inspector @container/captions">
      {(hasCaptions || canUndo || canRedo) && (
        <div className="caption-toolbar" role="group" aria-label="Caption actions">
          {hasCaptions && (
            <div className="caption-toolbar-start">
              <Button type="button" size="sm" className="caption-primary-action" onClick={handleAddRow} disabled={sourceBusy}>
                <Plus aria-hidden="true" /> Add line
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-expanded={toolbarPanel === 'sources'}
                aria-controls="caption-source-options"
                className="caption-import-button"
                onClick={() => setToolbarPanel((open) => open === 'sources' ? null : 'sources')}
              >
                Import <ChevronDown aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-expanded={toolbarPanel === 'tools'}
                aria-controls="caption-batch-options"
                aria-label="Tools for all captions"
                title="Tools for all captions"
                onClick={() => setToolbarPanel((open) => open === 'tools' ? null : 'tools')}
              >
                <SlidersHorizontal aria-hidden="true" />
              </Button>
              {onOpenStyles && (
                <Button type="button" variant="ghost" size="icon-sm" onClick={onOpenStyles} aria-label="Style captions" title="Style captions">
                  <Palette aria-hidden="true" />
                </Button>
              )}
            </div>
          )}
          <div className="caption-toolbar-history" role="group" aria-label="Caption edit history">
            <Button type="button" variant="ghost" size="icon-sm" disabled={!canUndo || sourceBusy} onClick={() => {
              onUndo();
              setStatusMsg('Undid caption edit.');
            }} aria-label="Undo caption edit" title="Undo (Ctrl+Z)">
              <Undo2 aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" disabled={!canRedo || sourceBusy} onClick={() => {
              onRedo();
              setStatusMsg('Redid caption edit.');
            }} aria-label="Redo caption edit" title="Redo (Ctrl+Shift+Z)">
              <Redo2 aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      <section id="caption-source-options" className="caption-toolbar-content" aria-label="Caption sources" hidden={hasCaptions && toolbarPanel !== 'sources'}>
        {hasCaptions && <p className="text-xs caption-panel-muted">Importing replaces the current captions. Undo restores them.</p>}
        {captionSources}
      </section>
      <input
        ref={srtInputRef}
        type="file"
        accept=".srt,application/x-subrip,text/plain"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleImportSrt(file);
          event.target.value = '';
        }}
      />
      {listening && (
        <div className="caption-listening flex flex-wrap items-center gap-2">
          <Button type="button" variant="destructive" size="sm" onClick={() => stopBrowserListening('Microphone stopped.')}>
            Stop microphone
          </Button>
          {liveInterim && <p className="min-w-0 break-words text-xs">Hearing “{liveInterim}”</p>}
        </div>
      )}
      <div role="status" aria-live="polite" className="caption-status empty:hidden">
        {statusMsg && (
          <>
            <span>{statusMsg}</span>
            {missingEnv && (
              <Button type="button" variant="link" size="xs" onClick={onOpenDeployGuide} className="h-auto p-0">
                View {missingEnv} Vercel setup
              </Button>
            )}
          </>
        )}
      </div>

      {hasCaptions && (
        <section aria-label="Caption transcript">
          <div id="caption-batch-options" className="caption-toolbar-content caption-batch-tools" hidden={toolbarPanel !== 'tools'}>
            <fieldset className="space-y-1.5" disabled={sourceBusy}>
              <legend className="mb-1.5 text-xs font-medium caption-panel-muted">Words per phrase</legend>
              <div className="flex flex-wrap items-center gap-1">
                {DENSITY_OPTIONS.map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    variant={wordsPerPage === option.value ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={wordsPerPage === option.value}
                    onClick={() => handleDensityRegroup(option.value)}
                    className={wordsPerPage === option.value ? 'caption-primary-action' : undefined}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </fieldset>
            <fieldset disabled={sourceBusy}>
              <legend className="mb-1.5 text-xs font-medium caption-panel-muted">Clean up text</legend>
              <div className="flex flex-wrap gap-1">
                <Button type="button" variant="outline" size="sm" onClick={handleRemoveFillers}>
                  <Eraser aria-hidden="true" /> Remove filler words
                </Button>
                <Button type="button" variant="outline" size="sm" disabled={polishing} onClick={() => void handleQuickAiPolish()}>
                  <Wand2 aria-hidden="true" /> {polishing ? 'Checking…' : 'Fix spelling with AI'}
                </Button>
                <Button type="button" variant="outline" size="sm" disabled={pickingKeywords} onClick={() => void handleAutoPickSpotlightKeywords()}>
                  <Sparkles aria-hidden="true" /> {pickingKeywords ? 'Picking words…' : 'Pick Spotlight words'}
                </Button>
              </div>
            </fieldset>
            <fieldset disabled={sourceBusy}>
              <legend className="mb-1.5 text-xs font-medium caption-panel-muted">Shift all timings</legend>
              <div className="flex flex-wrap gap-1">
                <Button type="button" variant="outline" size="sm" onClick={() => {
                  onCaptionsChange(shiftCaptions(captions, -0.2, duration || undefined));
                  setStatusMsg('Shifted captions 0.2 seconds earlier.');
                }}>0.2s earlier</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => {
                  onCaptionsChange(shiftCaptions(captions, 0.2, duration || undefined));
                  setStatusMsg('Shifted captions 0.2 seconds later.');
                }}>0.2s later</Button>
              </div>
            </fieldset>
            <fieldset disabled={sourceBusy}>
              <legend className="mb-1.5 text-xs font-medium caption-panel-muted">Copy or clear</legend>
              <div className="flex flex-wrap gap-1">
                <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyTranscript()}>
                  {copiedTxt ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {copiedTxt ? 'Copied text' : 'Copy text'}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => void handleCopySrt()}>
                  {copiedSrt ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {copiedSrt ? 'Copied SRT' : 'Copy SRT'}
                </Button>
                <Button type="button" variant="destructive" size="sm" onClick={() => {
                  onCaptionsChange([]);
                  setStatusMsg('Cleared all captions. Use Undo to restore them.');
                }}>Clear captions</Button>
              </div>
            </fieldset>
          </div>

          <ol className="caption-cue-list">
            {sortedCaptions.map((cue, index) => {
              const isActive = cue.id === activeCueId;
              const cueWords = cue.text.trim().split(/\s+/).filter(Boolean);
              const timeRange = `${formatSec(cue.start)}–${formatSec(cue.end)}`;
              return (
                <li
                  key={cue.id}
                  data-testid={`caption-row-${index}`}
                  aria-current={isActive ? 'true' : undefined}
                  className="cue-row-opt caption-cue"
                >
                  <div className="caption-cue-row">
                    {hasVideo ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={listening}
                        onClick={() => onSeekTo(cue.start, true)}
                        aria-label={`Play line ${index + 1}`}
                        title={timeRange}
                        className="caption-cue-time"
                      >
                        <Play aria-hidden="true" /> {formatSec(cue.start)}
                      </Button>
                    ) : (
                      <time dateTime={`PT${cue.start}S`} title={timeRange} className="caption-cue-time">{formatSec(cue.start)}</time>
                    )}
                    <Label htmlFor={`cap-text-${cue.id}`} className="sr-only">Caption {index + 1} text</Label>
                    <Textarea
                      id={`cap-text-${cue.id}`}
                      rows={1}
                      placeholder="Enter caption text…"
                      value={cue.text}
                      disabled={sourceBusy}
                      onChange={(event) => {
                        const text = event.target.value;
                        onCaptionsChange(captions.map((caption) => caption.id === cue.id ? { ...caption, text } : caption));
                      }}
                      className="caption-cue-text"
                    />
                  </div>
                  <details className="caption-cue-tools" name="caption-cue-tools">
                    <summary title="Timing and edits"><Ellipsis size={17} aria-hidden="true" /><span className="sr-only">Timing and edits for line {index + 1}</span></summary>
                    <fieldset disabled={sourceBusy} className="caption-cue-controls">
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="space-y-1">
                          <Label htmlFor={`cap-start-${cue.id}`} className="text-xs caption-panel-muted">Start (s)</Label>
                          <Input
                            id={`cap-start-${cue.id}`}
                            type="number"
                            step={0.1}
                            min={0}
                            aria-label={`Line ${index + 1} start time in seconds`}
                            value={Number(cue.start.toFixed(1))}
                            onChange={(event) => {
                              const start = Math.max(0, parseFloat(event.target.value) || 0);
                              onCaptionsChange(captions.map((caption) => caption.id === cue.id
                                ? { ...caption, start, end: caption.end <= start ? start + 0.5 : caption.end }
                                : caption));
                            }}
                            className="h-8 w-18 bg-background font-mono text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`cap-end-${cue.id}`} className="text-xs caption-panel-muted">End (s)</Label>
                          <Input
                            id={`cap-end-${cue.id}`}
                            type="number"
                            step={0.1}
                            min={0.2}
                            aria-label={`Line ${index + 1} end time in seconds`}
                            value={Number(cue.end.toFixed(1))}
                            onChange={(event) => {
                              const end = Math.max(cue.start + 0.2, parseFloat(event.target.value) || cue.end);
                              onCaptionsChange(captions.map((caption) => caption.id === cue.id ? { ...caption, end } : caption));
                            }}
                            className="h-8 w-18 bg-background font-mono text-xs tabular-nums"
                          />
                        </div>
                        {hasVideo && (
                          <Button type="button" size="default" variant="outline" onClick={() => {
                            const snapped = snapCueStartToTime(cue, currentTime, duration || undefined);
                            onCaptionsChange(captions.map((caption) => caption.id === cue.id ? snapped : caption));
                            setStatusMsg(`Set line ${index + 1} to start at ${formatSec(snapped.start)}.`);
                          }}>
                            <Clock aria-hidden="true" /> Set start to playhead
                          </Button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Button type="button" variant="outline" size="sm" disabled={cueWords.length < 2} onClick={() => {
                          const split = splitCaption(cue);
                          if (split) onCaptionsChange(captions.flatMap((caption) => caption.id === cue.id ? split : [caption]));
                        }}>
                          <Scissors aria-hidden="true" /> Split line
                        </Button>
                        <Button type="button" variant="outline" size="sm" disabled={index >= sortedCaptions.length - 1} onClick={() => onCaptionsChange(mergeCaptionWithNext(sortedCaptions, cue.id))}>
                          <Merge aria-hidden="true" /> Merge with next
                        </Button>
                        <Button type="button" variant="destructive" size="sm" aria-label={`Delete caption ${index + 1}`} onClick={() => onCaptionsChange(captions.filter((caption) => caption.id !== cue.id))}>
                          <Trash2 aria-hidden="true" /> Delete
                        </Button>
                      </div>
                      {cueWords.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs caption-panel-muted">Select words to emphasize in Spotlight.</p>
                          <div className="flex flex-wrap gap-1" role="group" aria-label={`Spotlight words for line ${index + 1}`}>
                            {cueWords.map((word, wordIndex) => {
                              const marked = isWordSpotlightKey(word, cue, spotlightAuto);
                              return (
                                <Button
                                  key={`${cue.id}_chip_${wordIndex}`}
                                  type="button"
                                  variant={marked ? 'default' : 'outline'}
                                  size="sm"
                                  aria-pressed={marked}
                                  onClick={() => {
                                    const updated = toggleCueKeyWord(cue, word, spotlightAuto);
                                    onCaptionsChange(captions.map((caption) => caption.id === cue.id ? updated : caption));
                                  }}
                                  className={`cap-word-chip whitespace-normal break-all ${marked ? 'caption-primary-action' : ''}`}
                                >
                                  {word}
                                </Button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </fieldset>
                  </details>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <Dialog open={scriptOpen} onOpenChange={setScriptOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display font-bold">Paste a script or SRT</DialogTitle>
            <DialogDescription className="text-xs">
              {duration > 0
                ? 'Plain text is timed across the clip. SRT keeps its timestamps.'
                : 'Plain text gets an estimated timing. SRT keeps its timestamps.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="paste-script-textarea" className="text-xs">
              Script or SRT text
            </Label>
            <Textarea
              id="paste-script-textarea"
              rows={5}
              placeholder="Paste your text here…"
              value={scriptDraft}
              onChange={(e) => setScriptDraft(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setScriptOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!scriptDraft.trim()}
              onClick={() => {
                const clean = scriptDraft.trim();
                if (!clean) return;
                if (clean.includes('-->')) {
                  const fromSrt = parseSrt(clean, trimStart);
                  if (fromSrt.length) {
                    onCaptionsChange(fromSrt);
                    setScriptDraft('');
                    setScriptOpen(false);
                    setStatusMsg(`Imported ${captionCount(fromSrt.length)} from pasted SRT.`);
                    return;
                  }
                }
                const spanEnd =
                  trimEnd > trimStart
                    ? trimEnd
                    : duration > 0
                      ? duration
                      : Math.max(4, clean.split(/\s+/).length * 0.42);
                const raw = captionsFromText(clean, trimStart, spanEnd);
                const generated = regroupCaptionsSmart(raw, wordsPerPage, 0.75);
                onCaptionsChange(generated);
                setScriptDraft('');
                setScriptOpen(false);
                setStatusMsg(`Created ${captionCount(generated.length)} from your script.`);
              }}
            >
              {hasCaptions ? 'Replace captions' : 'Add captions'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
