import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Button as AstryxButton } from '@astryxdesign/core/Button';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import {
  AlertCircle,
  ArrowLeft,
  Captions,
  ChevronDown,
  CircleHelp,
  CloudUpload,
  Download,
  Film,
  FolderOpen,
  LogIn,
  Maximize2,
  Palette,
  Pause,
  Play,
  Pipette,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { aiHeaders } from './lib/aiAccess';
import { TopNav, VIEW_HREFS, type AppView } from './components/TopNav';
import { StudioGallery } from './components/StudioGallery';
import { VideoStage } from './components/VideoStage';
import { PlaybackScrubber, StudioTimelineBar } from './components/StudioTimelineBar';
import { CaptionsPanel, type ServerCapabilities } from './components/CaptionsPanel';
import { StylePanel } from './components/StylePanel';
import { ReferenceMatchPanel } from './components/ReferenceMatchPanel';
import { AIRefinePanel } from './components/AIRefinePanel';
import { ExportPanel } from './components/ExportPanel';
import { ProjectsDashboard } from './components/ProjectsDashboard';
import { DeployGuideView } from './components/DeployGuideView';
import { HowItWorksView } from './components/HowItWorksView';
import {
  clampWordSpacing,
  commitCaptionHistory,
  createCaptionHistory,
  DEFAULT_STYLE_CONFIG,
  findStylePreviewCaption,
  parseSrt,
  prepareCaptionRenderCues,
  redoCaptionHistory,
  undoCaptionHistory,
  type AspectRatio,
  type CaptionCue,
  type CaptionHistoryState,
  type StyleConfig,
} from './utils/captions';
import { hasStudioDraftContent, loadRecentDrafts, saveLocalDraft, type StudioDraft } from './utils/draftStorage';
import { analyzeCaptionEmphasis } from './utils/analyzeEmphasis';
import { applyDocumentSeo, resolveView } from './utils/seo';
import {
  createAudioCleanGraph,
  type AudioGraphHandle,
  type NoiseCleanStrength,
} from './utils/audioEngine';
import { loadSampleCreatorClip, type DemoClip } from './utils/sampleClip';
import { useIsCompactLayout } from './hooks/useMediaQuery';
import {
  deleteProjectFromFirestore,
  deleteStylePresetFromFirestore,
  loadProjectCaptions,
  saveProjectToFirestore,
  saveStylePresetToFirestore,
  subscribeUserPresets,
  subscribeUserProjects,
  type CloudProject,
  type CloudStylePreset,
} from './lib/firestoreService';

type InspectorTab = 'captions' | 'style' | 'reference' | 'ai' | 'export';

const WORKFLOW_TABS = [
  { id: 'captions', label: 'Captions', Icon: Captions },
  { id: 'style', label: 'Styles', Icon: Palette },
  { id: 'export', label: 'Export', Icon: Download },
] as const;

const ADVANCED_TABS = [
  { id: 'reference', label: 'Reference', Icon: Pipette },
  { id: 'ai', label: 'AI tools', Icon: Sparkles },
] as const;

const INSPECTOR_TABS = [...WORKFLOW_TABS, ...ADVANCED_TABS];
const INSPECTOR_MIN_WIDTH = 326;
const DEFAULT_INSPECTOR_WIDTH = 388;

function getInitialView(): AppView {
  if (typeof window === 'undefined') return 'landing';
  return resolveView(window.location.pathname, window.location.hash) ?? 'landing';
}

function InspectorPanel({ tab, activeTab, children }: { tab: InspectorTab; activeTab: InspectorTab; children: ReactNode }) {
  const active = tab === activeTab;
  return (
    <section
      role="region"
      id={`inspector-panel-${tab}`}
      aria-labelledby={active ? 'workspace-inspector-title' : undefined}
      hidden={!active}
      tabIndex={active ? 0 : -1}
      className="workspace-panel"
    >
      {(active || tab === 'captions') && children}
    </section>
  );
}

function StudioApp() {
  const { user, loading: authLoading, authError, signInWithGoogle, signOutUser, clearAuthError } =
    useAuth();

  const [activeView, setActiveView] = useState<AppView>(() => getInitialView());
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('captions');
  const [mobilePane, setMobilePane] = useState<'preview' | 'edit'>('preview');
  const [activeLocalId, setActiveLocalId] = useState<string>(() => crypto.randomUUID());
  const [recentDrafts, setRecentDrafts] = useState(loadRecentDrafts);
  const projectSwitchVersion = useRef(0);
  const mediaLoadVersion = useRef(0);
  const videoExportingRef = useRef(false);
  const [videoExporting, setVideoExporting] = useState(false);
  const captionProjectVersion = projectSwitchVersion.current;
  const captionMediaVersion = mediaLoadVersion.current;
  const isCompact = useIsCompactLayout();
  const videoPickerRef = useRef<HTMLInputElement | null>(null);
  const workspaceGridRef = useRef<HTMLDivElement>(null);
  const inspectorResize = useRef<{ x: number; width: number } | null>(null);
  const [workspaceWidth, setWorkspaceWidth] = useState(0);
  const [preferredInspectorWidth, setPreferredInspectorWidth] = useState<number>();
  const maxInspectorWidth = workspaceWidth ? Math.max(INSPECTOR_MIN_WIDTH, Math.min(570, Math.round(workspaceWidth * .43))) : 570;
  const defaultInspectorWidth = workspaceWidth ? Math.max(346, Math.min(454, Math.round(workspaceWidth * .29))) : DEFAULT_INSPECTOR_WIDTH;
  const inspectorWidth = Math.max(INSPECTOR_MIN_WIDTH, Math.min(maxInspectorWidth, preferredInspectorWidth ?? defaultInspectorWidth));

  useLayoutEffect(() => {
    if (activeView !== 'studio' || isCompact) return;
    const grid = workspaceGridRef.current;
    if (!grid) return;
    const updateWidth = () => setWorkspaceWidth(grid.clientWidth);
    const observer = new ResizeObserver(updateWidth);
    updateWidth();
    observer.observe(grid);
    return () => observer.disconnect();
  }, [activeView, isCompact]);

  const navigate = (view: AppView) => {
    if (activeView === 'studio' && view !== 'studio' && videoExportingRef.current) {
      toast.info('Keep Studio open while your video exports.');
      return;
    }
    const href = VIEW_HREFS[view];
    if (view === 'landing') {
      window.location.assign(href);
      return;
    }
    if (window.location.pathname + window.location.hash !== href) {
      window.history.pushState(null, '', href);
    }
    if (activeView === 'studio' && view !== 'studio') {
      videoRef.current?.pause();
      audioGraphRef.current?.dispose();
      audioGraphRef.current = null;
      voiceAudioRef.current?.pause();
      setIsPlaying(false);
      setImproveAudio(false);
    }
    setActiveView(view);
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    const syncView = () => setActiveView(getInitialView());
    window.addEventListener('popstate', syncView);
    return () => window.removeEventListener('popstate', syncView);
  }, []);

  // Project & local-draft state
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectTitle, setProjectTitle] = useState('Untitled Reel');
  const [aspect, setAspect] = useState<AspectRatio>('r916');
  const [language, setLanguage] = useState('en-US');
  const [loopClip, setLoopClip] = useState(false);
  const [styleConfig, setStyleConfig] = useState<StyleConfig>(DEFAULT_STYLE_CONFIG);
  const [previewStyleState, setPreviewStyleState] = useState<{
    config: StyleConfig;
    label: string;
    compareApplied?: boolean;
  } | null>(null);
  const [stylePreviewRun, setStylePreviewRun] = useState(0);
  const [captionHistory, setCaptionHistory] = useState<CaptionHistoryState>(() => createCaptionHistory([]));

  const previewShowingApplied = previewStyleState?.compareApplied === true;
  const stageStyleConfig = previewShowingApplied ? styleConfig : previewStyleState?.config ?? styleConfig;

  const captions = captionHistory.present;
  const renderCaptions = useMemo(() => prepareCaptionRenderCues(captions, stageStyleConfig), [captions, stageStyleConfig]);
  const canUndo = captionHistory.past.length > 0;
  const canRedo = captionHistory.future.length > 0;

  const updateCaptions = useCallback((next: CaptionCue[]) => {
    setCaptionHistory((prev) => commitCaptionHistory(prev, next));
  }, []);

  const resetCaptionHistory = useCallback((next: CaptionCue[]) => {
    setCaptionHistory(createCaptionHistory(next));
  }, []);

  const handleUndo = useCallback(() => {
    setCaptionHistory((prev) => undoCaptionHistory(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setCaptionHistory((prev) => redoCaptionHistory(prev));
  }, []);

  // Video & playback state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const loadedMediaUrl = useRef<string | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileInfo, setFileInfo] = useState('No video yet');
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const stylePreviewCue = inspectorTab === 'style' ? findStylePreviewCaption(renderCaptions, currentTime) : null;
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [editingCue, setEditingCue] = useState<{ cue: CaptionCue; wordIndex: number } | null>(null);

  const draftSnapshot = useMemo<StudioDraft>(() => ({
    id: activeLocalId,
    projectTitle,
    aspect,
    language,
    loopClip,
    styleConfig,
    captions,
    updatedAt: Date.now(),
  }), [activeLocalId, projectTitle, aspect, language, loopClip, styleConfig, captions]);
  const currentDraft = videoFile || hasStudioDraftContent(draftSnapshot) ? draftSnapshot : null;
  const draftToResume = !currentDraft ? recentDrafts.find((draft) => draft.id !== activeLocalId) : undefined;

  // Web Audio noise removal & AI Voiceover state
  const audioGraphRef = useRef<AudioGraphHandle | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const [improveAudio, setImproveAudio] = useState(false);
  const [noiseStrength, setNoiseStrength] = useState<NoiseCleanStrength>('clean');
  const [audioMeterPct, setAudioMeterPct] = useState(0);
  const [audioStatus, setAudioStatus] = useState(
    'Off · Hearing original audio. Toggle on to remove background noise.'
  );
  const [voiceoverBlob, setVoiceoverBlob] = useState<Blob | null>(null);
  const [voiceoverUrl, setVoiceoverUrl] = useState<string | null>(null);
  const [voiceoverEnabled, setVoiceoverEnabled] = useState(false);
  const [replaceOriginalAudio, setReplaceOriginalAudio] = useState(true);

  // Cloud Firestore state
  const [cloudProjects, setCloudProjects] = useState<CloudProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [cloudPresets, setCloudPresets] = useState<CloudStylePreset[]>([]);
  const [savingProject, setSavingProject] = useState(false);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);
  const [analyzingEmphasis, setAnalyzingEmphasis] = useState(false);
  const [emphasisStatus, setEmphasisStatus] = useState('');
  const emphasisJob = useRef<AbortController | null>(null);
  const hasCaptionText = captions.some(cue => cue.text.trim());
  useEffect(() => () => emphasisJob.current?.abort(), []);

  const handleAnalyzeEmphasis = async () => {
    if (emphasisJob.current || !hasCaptionText) return;
    const job = new AbortController();
    emphasisJob.current = job;
    const useAi = Boolean(capabilities?.inception && user);
    setAnalyzingEmphasis(true);
    setEmphasisStatus(useAi ? 'Reading your transcript…' : 'Finding key words…');
    try {
      const { keyed, analyzed } = await analyzeCaptionEmphasis(captions, job.signal, useAi ? () => aiHeaders() : undefined);
      if (job.signal.aborted) return;
      setCaptionHistory(history => commitCaptionHistory(history, history.present.map(cue => {
        const result = keyed.get(cue.id);
        if (!result || cue.text !== result.source.text || cue.keyWords?.join('\u0000') !== result.source.keyWords?.join('\u0000')) return cue;
        return { ...cue, keyWords: result.keyWords };
      })));
      setEmphasisStatus(analyzed === keyed.size ? 'AI emphasis applied. Use Undo to revert.'
        : analyzed > 0 ? 'AI and local emphasis applied. Use Undo to revert.'
          : useAi ? 'AI was unavailable. Local emphasis applied.' : 'Local emphasis applied.');
    } catch {
      if (!job.signal.aborted) setEmphasisStatus('Could not analyze emphasis. Try again.');
    } finally {
      if (emphasisJob.current === job) {
        emphasisJob.current = null;
        setAnalyzingEmphasis(false);
      }
    }
  };

  useEffect(() => {
    applyDocumentSeo(activeView);
  }, [activeView]);

  // Save changes during editing and flush them on reload or tab close.
  useEffect(() => {
    const persist = () => saveLocalDraft(draftSnapshot);
    const timer = window.setTimeout(persist, 250);
    window.addEventListener('pagehide', persist);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', persist);
    };
  }, [draftSnapshot]);

  useEffect(() => {
    fetch('/api/capabilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setCapabilities({
            quotaStorage: Boolean(data.quotaStorage),
            deepgram: Boolean(data.deepgram),
            inception: Boolean(data.inception),
            largeUploads: Boolean(data.largeUploads),
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) {
      setCloudProjects([]);
      setCloudPresets([]);
      return;
    }
    setProjectsLoading(true);
    const unsubProjects = subscribeUserProjects(
      user.uid,
      (list) => {
        setCloudProjects(list);
        setProjectsLoading(false);
      },
      (err) => {
        setProjectsLoading(false);
        toast.error(`Firestore read error: ${err.message}`);
      }
    );
    const unsubPresets = subscribeUserPresets(user.uid, (list) => {
      setCloudPresets(list);
    });
    return () => {
      unsubProjects();
      unsubPresets();
    };
  }, [user]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!improveAudio || !audioGraphRef.current || !videoRef.current || videoRef.current.paused) {
        setAudioMeterPct(0);
        return;
      }
      setAudioMeterPct(audioGraphRef.current.sampleRmsPercent());
    }, 90);
    return () => window.clearInterval(timer);
  }, [improveAudio]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = Boolean(voiceoverEnabled && voiceoverUrl && replaceOriginalAudio);
  }, [voiceoverEnabled, voiceoverUrl, replaceOriginalAudio]);

  useEffect(() => {
    return () => {
      audioGraphRef.current?.dispose();
    };
  }, []);

  const playPreview = useCallback(async (video: HTMLVideoElement) => {
    try {
      if (audioGraphRef.current) await audioGraphRef.current.resumeIfNeeded();
      if (videoExportingRef.current || videoRef.current !== video) return;
      await video.play();
      if (videoRef.current !== video || video.paused || videoExportingRef.current) return;
      setIsPlaying(true);
      const voice = voiceAudioRef.current;
      if (voice && voiceoverEnabled && voiceoverUrl) {
        voice.currentTime = Math.max(0, video.currentTime - trimStart);
        void voice.play().catch(() => {});
      }
    } catch (error) {
      if (videoRef.current !== video || (error instanceof DOMException && error.name === 'AbortError')) return;
      toast.error('Could not play this video. Try a different clip or format.');
    }
  }, [trimStart, voiceoverEnabled, voiceoverUrl]);

  // Keyboard shortcuts: Space (play/pause), ArrowLeft/Right (±1s), Ctrl/Cmd+Z (Undo/Redo)
  useEffect(() => {
    if (activeView !== 'studio') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (videoExportingRef.current) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isEditingInput =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isEditingInput) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !isEditingInput) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (isEditingInput || target?.closest('button, [role="button"], a, summary, [role="slider"], [role="dialog"]')) return;
      if (isCompact && mobilePane === 'edit' && inspectorTab !== 'captions') return;

      const vid = videoRef.current;
      if (!vid || !videoUrl) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (vid.paused) {
          if (vid.currentTime < trimStart || (trimEnd > trimStart && vid.currentTime >= trimEnd - 0.05)) vid.currentTime = trimStart;
          void playPreview(vid);
        } else {
          vid.pause();
          setIsPlaying(false);
        }
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        const next = Math.max(trimStart, vid.currentTime - 1);
        vid.currentTime = next;
        setCurrentTime(next);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        const next = Math.min(trimEnd || duration, vid.currentTime + 1);
        vid.currentTime = next;
        setCurrentTime(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, videoUrl, trimStart, trimEnd, duration, handleUndo, handleRedo, playPreview, isCompact, mobilePane, inspectorTab]);

  const handleFileSelected = (file: File) => {
    if (videoExportingRef.current) return;
    ++mediaLoadVersion.current;
    setLoadingSample(false);
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoUrl(nextUrl);
    setFileInfo(`${file.name} · ${(file.size / 1048576).toFixed(1)} MB`);
    if (projectTitle === 'Untitled Reel') {
      setProjectTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Untitled Reel');
    }
  };

  const handleInspectorTabChange = (tab: InspectorTab) => {
    if (videoExportingRef.current) return;
    if (tab !== 'style') setPreviewStyleState(null);
    setInspectorTab(tab);
    setMobilePane('edit');
    if (isCompact) {
      if (tab !== 'captions') {
        videoRef.current?.pause();
        voiceAudioRef.current?.pause();
        setIsPlaying(false);
      }
      window.scrollTo(0, 0);
    }
  };

  const openMobilePreview = () => {
    if (videoExportingRef.current) return;
    setMobilePane('preview');
    window.scrollTo(0, 0);
  };

  const replayStyleOnVideo = () => {
    if (videoExportingRef.current) return;
    videoRef.current?.pause();
    setPreviewStyleState((current) => current ? { ...current, compareApplied: false } : current);
    setStylePreviewRun((current) => current + 1);
    if (isCompact) openMobilePreview();
  };

  const handleSrtFileDropped = async (file: File) => {
    try {
      const text = await file.text();
      if (captionProjectVersion !== projectSwitchVersion.current || captionMediaVersion !== mediaLoadVersion.current) return;
      const parsed = parseSrt(text, trimStart);
      if (!parsed.length) {
        toast.error(`Could not find valid subtitle cues in “${file.name}”.`);
        return;
      }
      updateCaptions(parsed);
      handleInspectorTabChange('captions');
      toast.success(`Imported ${parsed.length} captions from “${file.name}”.`);
    } catch {
      toast.error(`Could not read “${file.name}”.`);
    }
  };

  const handleLoadSampleClip = async (clip: DemoClip) => {
    const version = ++mediaLoadVersion.current;
    setLoadingSample(true);
    try {
      const sampleFile = await loadSampleCreatorClip(clip);
      if (version !== mediaLoadVersion.current) return;
      handleFileSelected(sampleFile);
      setCaptionHistory((history) => history.present.length ? history : commitCaptionHistory(history, clip.captions));
    } catch (err) {
      if (version !== mediaLoadVersion.current) return;
      setLoadingSample(false);
      toast.error(err instanceof Error ? err.message : 'Could not load the sample clip.');
    }
  };

  const handleLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = Boolean(voiceoverEnabled && voiceoverUrl && replaceOriginalAudio);
    if (videoUrl && loadedMediaUrl.current === videoUrl) {
      vid.currentTime = Math.min(Math.max(currentTime, trimStart), trimEnd || duration);
      return;
    }
    loadedMediaUrl.current = videoUrl;
    const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 2.1;
    setDuration(dur);
    setTrimStart(0);
    setTrimEnd(dur);
    setCurrentTime(0);
  };

  const openCaptionEditor = (cue: CaptionCue, wordIndex = 0) => {
    if (videoExportingRef.current) return;
    videoRef.current?.pause();
    voiceAudioRef.current?.pause();
    setIsPlaying(false);
    setEditingCue({ cue, wordIndex });
  };

  const handleTogglePlay = async () => {
    if (videoExportingRef.current) return;
    const vid = videoRef.current;
    if (!vid || !videoUrl) return;
    if (vid.paused) {
      if (vid.currentTime < trimStart || vid.currentTime >= trimEnd - 0.05) {
        vid.currentTime = trimStart;
      }
      await playPreview(vid);
    } else {
      vid.pause();
      voiceAudioRef.current?.pause();
      setIsPlaying(false);
    }
  };

  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) return;
    setCurrentTime(vid.currentTime);
    if (!videoExportingRef.current && trimEnd > 0 && vid.currentTime >= trimEnd && !vid.paused) {
      const va = voiceAudioRef.current;
      if (loopClip) {
        vid.currentTime = trimStart;
        setCurrentTime(trimStart);
        if (va && voiceoverEnabled && voiceoverUrl) {
          va.currentTime = 0;
          void va.play().catch(() => {});
        }
      } else {
        vid.pause();
        if (va && !va.paused) va.pause();
        setIsPlaying(false);
      }
    }
  };

  const handleEnded = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const va = voiceAudioRef.current;
    if (loopClip && !videoExportingRef.current) {
      vid.currentTime = trimStart;
      setCurrentTime(trimStart);
      void playPreview(vid);
    } else {
      if (va && !va.paused) va.pause();
      setIsPlaying(false);
    }
  };

  const handleTrimChange = (which: 'start' | 'end', val: number) => {
    const clamped = Math.max(0, Math.min(duration, val));
    if (which === 'start') {
      setTrimStart(Math.min(clamped, Math.max(0, trimEnd - 0.2)));
    } else {
      setTrimEnd(Math.max(clamped, Math.min(duration, trimStart + 0.2)));
    }
  };

  const getPreviewAudioGraph = (video: HTMLVideoElement) => {
    const graph = audioGraphRef.current;
    if (graph?.sourceElement === video) return graph;
    graph?.dispose();
    audioGraphRef.current = createAudioCleanGraph(video);
    return audioGraphRef.current;
  };

  const handleToggleImproveAudio = async () => {
    const vid = videoRef.current;
    if (!vid || !videoUrl) {
      setAudioStatus('Load a video first, then turn on background noise removal.');
      return;
    }
    const graph = getPreviewAudioGraph(vid);
    if (!graph) {
      setAudioStatus('Web Audio API is unavailable in this browser. Original audio will be used.');
      return;
    }
    const next = !improveAudio;
    await graph.resumeIfNeeded();
    graph.setImproveEnabled(next, noiseStrength);
    setImproveAudio(next);
    setAudioStatus(
      next
        ? `On (${noiseStrength === 'strong' ? 'Strong isolate' : 'Natural clean'}) · Rumble cut, hiss low-pass, vocal presence & gate active for preview and export.`
        : 'Off · Hearing original audio. Toggle on to remove background noise.'
    );
  };

  const handleNoiseStrengthChange = (strength: NoiseCleanStrength) => {
    setNoiseStrength(strength);
    if (improveAudio && audioGraphRef.current) {
      audioGraphRef.current.setImproveEnabled(true, strength);
      setAudioStatus(
        `On (${strength === 'strong' ? 'Strong isolate' : 'Natural clean'}) · Rumble cut, hiss low-pass, vocal presence & gate active for preview and export.`
      );
    }
  };

  const handleVoiceoverGenerated = (blob: Blob) => {
    if (voiceoverUrl) URL.revokeObjectURL(voiceoverUrl);
    const url = URL.createObjectURL(blob);
    setVoiceoverBlob(blob);
    setVoiceoverUrl(url);
    setVoiceoverEnabled(true);
    toast.success('Deepgram AI voiceover ready and synced to preview & export.');
  };

  const handleSeekTo = (time: number, autoPlay = false) => {
    if (videoExportingRef.current) return;
    const vid = videoRef.current;
    if (!vid || !videoUrl) {
      if (!autoPlay) setCurrentTime(time);
      return;
    }
    vid.currentTime = time;
    setCurrentTime(time);
    const va = voiceAudioRef.current;
    if (va && voiceoverEnabled && voiceoverUrl) {
      va.currentTime = Math.max(0, time - trimStart);
    }
    if (autoPlay) void playPreview(vid);
  };

  const handleSaveProject = async () => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSavingProject(true);
    try {
      const savedId = await saveProjectToFirestore(
        user.uid,
        {
          id: activeProjectId || undefined,
          title: projectTitle,
          aspectRatio: aspect,
          duration,
          trimStart,
          trimEnd,
          language,
          style: styleConfig.style,
          fontFamily: styleConfig.fontFamily,
          position: styleConfig.position,
          accentColor: styleConfig.accentColor,
          fontSize: styleConfig.fontSize,
          wordSpacing: clampWordSpacing(styleConfig.wordSpacing),
          revealMode: styleConfig.revealMode,
          effect: styleConfig.effect,
          wordsPerPage: styleConfig.wordsPerPage,
          pageLayout: styleConfig.pageLayout,
          spotlightAuto: styleConfig.spotlightAuto,
          blendMode: styleConfig.blendMode,
          headline: styleConfig.headline,
          audioCleanEnabled: improveAudio,
        },
        captions
      );
      setActiveProjectId(savedId);
      toast.success(`Saved “${projectTitle}” (${captions.length} captions) to Firestore.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setSavingProject(false);
    }
  };

  const archiveCurrentDraft = () => {
    saveLocalDraft(draftSnapshot);
    setRecentDrafts(loadRecentDrafts());
  };

  const resetProjectMedia = () => {
    ++mediaLoadVersion.current;
    emphasisJob.current?.abort();
    emphasisJob.current = null;
    setAnalyzingEmphasis(false);
    setEmphasisStatus('');
    setLoadingSample(false);
    videoRef.current?.pause();
    voiceAudioRef.current?.pause();
    audioGraphRef.current?.dispose();
    audioGraphRef.current = null;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (voiceoverUrl) URL.revokeObjectURL(voiceoverUrl);
    setVideoFile(null);
    setVideoUrl(null);
    setFileInfo('No video yet');
    setDuration(0);
    setTrimStart(0);
    setTrimEnd(0);
    setCurrentTime(0);
    setIsPlaying(false);
    setImproveAudio(false);
    setVoiceoverBlob(null);
    setVoiceoverUrl(null);
    setVoiceoverEnabled(false);
    setReplaceOriginalAudio(true);
    setNoiseStrength('clean');
    setAudioStatus('Off · Hearing original audio.');
    setEditingCue(null);
    setPreviewStyleState(null);
    setInspectorTab('captions');
    setMobilePane('preview');
  };

  const openLocalProject = (draft: StudioDraft) => {
    ++projectSwitchVersion.current;
    if (draft.id === activeLocalId) {
      openMobilePreview();
      navigate('studio');
      return;
    }

    archiveCurrentDraft();
    resetProjectMedia();
    setActiveProjectId(null);
    setActiveLocalId(draft.id || crypto.randomUUID());
    setProjectTitle(draft.projectTitle);
    setAspect(draft.aspect);
    setLanguage(draft.language);
    setLoopClip(draft.loopClip);
    setStyleConfig(draft.styleConfig);
    resetCaptionHistory(draft.captions);
    navigate('studio');
  };

  const startProject = (title = 'Untitled Reel', style = DEFAULT_STYLE_CONFIG) => {
    openLocalProject({
      id: crypto.randomUUID(),
      projectTitle: title,
      aspect: 'r916',
      language: 'en-US',
      loopClip: false,
      styleConfig: style,
      captions: [],
      updatedAt: Date.now(),
    });
  };

  const handleOpenCloudProject = async (proj: CloudProject) => {
    if (!user) return;
    const version = ++projectSwitchVersion.current;
    try {
      const loadedCues = await loadProjectCaptions(proj.id, user.uid);
      if (projectSwitchVersion.current !== version) return;
      archiveCurrentDraft();
      resetProjectMedia();
      setActiveLocalId(crypto.randomUUID());
      setActiveProjectId(proj.id);
      setLoopClip(false);
      setProjectTitle(proj.title);
      setAspect(proj.aspectRatio);
      setLanguage(proj.language);
      setStyleConfig({
        style: proj.style,
        fontFamily: proj.fontFamily || 'manrope',
        position: proj.position,
        accentColor: proj.accentColor,
        fontSize: proj.fontSize,
        wordSpacing: clampWordSpacing(proj.wordSpacing ?? DEFAULT_STYLE_CONFIG.wordSpacing),
        revealMode: proj.revealMode || DEFAULT_STYLE_CONFIG.revealMode,
        effect: proj.effect || DEFAULT_STYLE_CONFIG.effect,
        wordsPerPage: proj.wordsPerPage || DEFAULT_STYLE_CONFIG.wordsPerPage,
        pageLayout: proj.pageLayout || DEFAULT_STYLE_CONFIG.pageLayout,
        spotlightAuto: proj.spotlightAuto ?? true,
        blendMode: proj.blendMode || 'normal',
        headline: proj.headline,
      });
      setImproveAudio(proj.audioCleanEnabled);
      setDuration(proj.duration);
      setTrimStart(proj.trimStart);
      setTrimEnd(proj.trimEnd);
      resetCaptionHistory(loadedCues);
      navigate('studio');
      toast.success(
        `Loaded “${proj.title}” (${loadedCues.length} captions). Re-attach video file to preview playback.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load project captions.');
    }
  };

  return (
    <Theme theme={neutralTheme} mode="dark">
      <div data-lg-theme="dark" data-app-view={activeView} className="caption-app text-foreground">
        {activeView !== 'studio' && <TopNav
          activeView={activeView}
          onNavigate={navigate}
          user={user}
          authLoading={authLoading}
          savingProject={savingProject}
          onPrimaryAction={() => void handleSaveProject()}
        />}

        {authError && (
          <div className="workspace-auth-alert max-w-7xl mx-auto w-full px-4 sm:px-6 pt-4">
            <Alert variant="destructive">
              <AlertCircle className="w-4 h-4" aria-hidden="true" />
              <AlertDescription className="flex items-center justify-between gap-3 text-xs">
                <span>{authError}</span>
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={clearAuthError}
                  className="p-0 h-auto cursor-pointer"
                >
                  Dismiss
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        )}

        <main>
          {activeView === 'gallery' && (
            <StudioGallery
              currentDraft={currentDraft}
              recentDrafts={recentDrafts.filter((draft) => draft.id !== activeLocalId)}
              onBlank={() => startProject()}
              onTemplate={startProject}
              onResume={openLocalProject}
            />
          )}
          {activeView === 'studio' && (
            <div className="workspace-studio" data-mobile-pane={mobilePane} data-inspector={inspectorTab}>
              <div className="workspace-project-bar">
                <div className="workspace-project-name">
                  <button type="button" aria-label="Back to Gallery" title="Back to Gallery"
                    disabled={videoExporting} onClick={() => navigate('gallery')} className="editor-gallery-back">
                    <ArrowLeft size={17} aria-hidden="true" />
                  </button>
                  <span className="editor-brand-mark" aria-hidden="true"><Captions size={19} /></span>
                  <div className="editor-project-title">
                    <h1 className="sr-only">Caption Studio</h1>
                    <Label htmlFor="project-title-input" className="sr-only">Project title</Label>
                    <Input
                      id="project-title-input"
                      type="text"
                      maxLength={120}
                      value={projectTitle}
                      onChange={(event) => setProjectTitle(event.target.value)}
                      className="workspace-title-input"
                    />
                    <p className="workspace-draft">
                      {activeProjectId ? 'Cloud project' : 'Local draft'}
                    </p>
                  </div>
                </div>
                <div className="workspace-project-actions">
                  <details className="workspace-tools-menu" inert={videoExporting} onKeyDown={(event) => {
                    if (event.key !== 'Escape' || !event.currentTarget.open) return;
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector('summary')?.focus();
                  }}>
                    <summary>
                      <SlidersHorizontal size={15} aria-hidden="true" />
                      <span>Tools</span>
                      <ChevronDown size={13} aria-hidden="true" />
                    </summary>
                    <nav aria-label="Additional tools">
                      {ADVANCED_TABS.map(({ id, label, Icon }) => (
                        <button key={id} type="button" className="workspace-tool"
                          disabled={videoExporting}
                          aria-current={id === inspectorTab && (!isCompact || mobilePane === 'edit') ? 'true' : undefined}
                          aria-controls={`inspector-panel-${id}`}
                          onClick={(event) => {
                            const menu = event.currentTarget.closest('details');
                            if (menu) {
                              menu.open = false;
                              menu.querySelector('summary')?.focus();
                            }
                            handleInspectorTabChange(id);
                          }}>
                          <Icon size={16} aria-hidden="true" />
                          {label}
                        </button>
                      ))}
                      <div className="workspace-menu-divider" />
                      <button type="button" className="workspace-tool"
                        onClick={() => navigate('projects')}>
                        <FolderOpen size={16} aria-hidden="true" /> Projects
                      </button>
                      <button type="button" className="workspace-tool"
                        onClick={() => navigate('guide')}>
                        <CircleHelp size={16} aria-hidden="true" /> Help
                      </button>
                      {isCompact && <button type="button" className="workspace-tool" disabled={authLoading || savingProject}
                        onClick={(event) => {
                          event.currentTarget.closest('details')?.removeAttribute('open');
                          void handleSaveProject();
                        }}>
                        {user ? <CloudUpload size={16} aria-hidden="true" /> : <LogIn size={16} aria-hidden="true" />}
                        {user ? 'Save project' : 'Sign in with Google'}
                      </button>}
                    </nav>
                  </details>
                  <button type="button" className="workspace-account" disabled={authLoading || savingProject || videoExporting}
                    onClick={() => void handleSaveProject()} title={user ? 'Save project' : 'Sign in with Google'}>
                    {user ? <CloudUpload size={16} aria-hidden="true" /> : <LogIn size={16} aria-hidden="true" />}
                    {savingProject ? 'Saving…' : user ? 'Save project' : 'Sign in'}
                  </button>
                  <button type="button" id="inspector-tab-export" className="workspace-export-action" disabled={videoExporting}
                    aria-current={inspectorTab === 'export' ? 'true' : undefined} aria-controls="inspector-panel-export"
                    onClick={() => handleInspectorTabChange('export')}>
                    <Download size={16} aria-hidden="true" /> Export
                  </button>
                </div>
              </div>

              <div ref={workspaceGridRef} className="workspace-grid" style={{ '--studio-inspector-width': `${inspectorWidth}px` } as CSSProperties}>
                <div id="studio-video-preview" className="workspace-player">
                  <div className="workspace-preview" data-has-clip={Boolean(videoUrl)} inert={videoExporting}>
                    <VideoStage
                      videoRef={videoRef}
                      videoPickerRef={videoPickerRef}
                      videoUrl={videoUrl}
                      fileInfo={fileInfo}
                      duration={duration}
                      currentTime={currentTime}
                      trimStart={trimStart}
                      trimEnd={trimEnd}
                      aspect={aspect}
                      captions={captions}
                      renderCaptions={renderCaptions}
                      styleConfig={stageStyleConfig}
                      stylePreviewCue={previewStyleState ? stylePreviewCue : null}
                      previewLabel={previewStyleState?.label ?? null}
                      previewRun={previewStyleState ? stylePreviewRun : null}
                      showAppliedPreview={previewShowingApplied}
                      improveAudio={improveAudio}
                      noiseStrength={noiseStrength}
                      audioMeterPct={audioMeterPct}
                      audioStatus={audioStatus}
                      voiceoverActive={Boolean(voiceoverEnabled && voiceoverUrl)}
                      replaceOriginalAudio={replaceOriginalAudio}
                      editingCue={editingCue?.cue ?? null}
                      editingWordIndex={editingCue?.wordIndex}
                      loadingSample={loadingSample}
                      videoExporting={videoExporting}
                      onFileSelected={handleFileSelected}
                      onSrtFileDropped={(file) => void handleSrtFileDropped(file)}
                      onDropError={(msg) => toast.error(msg)}
                      onLoadSampleClip={(clip) => void handleLoadSampleClip(clip)}
                      draftToResume={draftToResume && {
                        title: draftToResume.projectTitle,
                        onResume: () => openLocalProject(draftToResume),
                      }}
                      onStartNewProject={() => startProject()}
                      onAspectChange={setAspect}
                      onTrimChange={handleTrimChange}
                      onToggleImproveAudio={() => void handleToggleImproveAudio()}
                      onNoiseStrengthChange={handleNoiseStrengthChange}
                      onSelectCueForEdit={openCaptionEditor}
                      onSaveEditCue={(cueId, text, keyWords, wordTiming) => {
                        updateCaptions(
                          captions.map((cue) => cue.id === cueId ? { ...cue, text, keyWords, ...(wordTiming ? { wordTiming } : {}) } : cue)
                        );
                        setEditingCue(null);
                      }}
                      onCancelEditCue={() => setEditingCue(null)}
                      onLoadedMetadata={handleLoadedMetadata}
                      onTimeUpdate={handleTimeUpdate}
                      onSeeked={() => {
                        if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
                      }}
                      onPause={() => {
                        voiceAudioRef.current?.pause();
                        setIsPlaying(false);
                      }}
                      onEnded={handleEnded}
                    />
                    {videoUrl && (
                      <div className="editor-mini-transport">
                        <AstryxButton size="md" variant="secondary" isIconOnly
                          label={isPlaying ? 'Pause preview' : 'Play preview'}
                          icon={isPlaying ? <Pause size={16} /> : <Play size={16} />}
                          onClick={() => void handleTogglePlay()} />
                        <div className="min-w-0 flex-1">
                          <PlaybackScrubber {...{ trimStart, trimEnd, duration, currentTime }} onSeekTo={handleSeekTo} />
                        </div>
                        <AstryxButton size="md" variant="secondary" isIconOnly label="Full preview"
                          icon={<Maximize2 size={16} />} onClick={openMobilePreview} />
                      </div>
                    )}
                    <audio
                      ref={voiceAudioRef}
                      src={voiceoverUrl ?? undefined}
                      preload="metadata"
                      className="hidden"
                    />
                  </div>
                </div>

                <div
                  className="workspace-divider"
                  role="separator"
                  aria-label="Resize editing panel"
                  aria-orientation="vertical"
                  aria-controls="studio-inspector"
                  aria-valuemin={INSPECTOR_MIN_WIDTH}
                  aria-valuemax={maxInspectorWidth}
                  aria-valuenow={inspectorWidth}
                  aria-valuetext={`${inspectorWidth} pixels`}
                  title="Drag to resize. Double-click to reset."
                  tabIndex={0}
                  onPointerDown={(event) => {
                    if (event.button !== 0 || !event.isPrimary) return;
                    event.currentTarget.focus();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    inspectorResize.current = { x: event.clientX, width: inspectorWidth };
                  }}
                  onPointerMove={(event) => {
                    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !inspectorResize.current) return;
                    setPreferredInspectorWidth(inspectorResize.current.width + inspectorResize.current.x - event.clientX);
                  }}
                  onLostPointerCapture={() => { inspectorResize.current = null; }}
                  onDoubleClick={() => setPreferredInspectorWidth(undefined)}
                  onKeyDown={(event) => {
                    const widths: Record<string, number | undefined> = {
                      ArrowLeft: inspectorWidth + 16,
                      ArrowRight: inspectorWidth - 16,
                      Home: INSPECTOR_MIN_WIDTH,
                      End: maxInspectorWidth,
                      Enter: undefined,
                    };
                    if (!Object.hasOwn(widths, event.key)) return;
                    event.preventDefault();
                    event.stopPropagation();
                    setPreferredInspectorWidth(widths[event.key]);
                  }}
                />

                <div className="workspace-inspector" id="studio-inspector">
                  <header className="workspace-inspector-heading">
                    <h2 id="workspace-inspector-title">{INSPECTOR_TABS.find(({ id }) => id === inspectorTab)?.label}</h2>
                    <nav className="workspace-workflow" aria-label="Editing workflow">
                      {WORKFLOW_TABS.filter(({ id }) => id !== 'export').map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          id={`inspector-tab-${id}`}
                          type="button"
                          disabled={videoExporting}
                          aria-current={id === inspectorTab ? 'true' : undefined}
                          aria-controls={`inspector-panel-${id}`}
                          onClick={() => handleInspectorTabChange(id)}
                          className="workspace-tool"
                        >
                          <Icon size={16} aria-hidden="true" />
                          {label}
                        </button>
                      ))}
                    </nav>
                    {inspectorTab === 'captions' && captions.length > 0 && <span className="workspace-cue-count">{captions.length} {captions.length === 1 ? 'cue' : 'cues'}</span>}
                  </header>

                  <InspectorPanel tab="captions" activeTab={inspectorTab}>
                    <CaptionsPanel
                      key={activeLocalId}
                      videoFile={videoFile}
                      videoRef={videoRef}
                      duration={duration}
                      currentTime={currentTime}
                      trimStart={trimStart}
                      trimEnd={trimEnd}
                      language={language}
                      wordsPerPage={styleConfig.wordsPerPage ?? 'auto'}
                      spotlightAuto={styleConfig.spotlightAuto ?? true}
                      captions={captions}
                      capabilities={capabilities}
                      analyzingEmphasis={analyzingEmphasis}
                      emphasisStatus={emphasisStatus}
                      onAnalyzeEmphasis={() => void handleAnalyzeEmphasis()}
                      canUndo={canUndo}
                      canRedo={canRedo}
                      onUndo={handleUndo}
                      onRedo={handleRedo}
                      onLanguageChange={setLanguage}
                      onWordsPerPageChange={(wordsPerPage) =>
                        setStyleConfig((prev) => ({ ...prev, wordsPerPage }))
                      }
                      onCaptionsChange={(next) => {
                        if (captionProjectVersion === projectSwitchVersion.current && captionMediaVersion === mediaLoadVersion.current) updateCaptions(next);
                      }}
                      onSeekTo={handleSeekTo}
                      onOpenDeployGuide={() => navigate('deploy')}
                      onRequestVideo={() => videoPickerRef.current?.click()}
                      showVideoPicker={isCompact}
                      onOpenStyles={() => handleInspectorTabChange('style')}
                    />
                  </InspectorPanel>

                  <InspectorPanel tab="style" activeTab={inspectorTab}>
                    <StylePanel
                      styleConfig={styleConfig}
                      previewConfig={previewStyleState?.config ?? null}
                      previewLabel={previewStyleState?.label ?? null}
                      showAppliedPreview={previewShowingApplied}
                      onComparePreview={() => setPreviewStyleState((current) => current
                        ? { ...current, compareApplied: !current.compareApplied }
                        : current)}
                      sampleCue={stylePreviewCue}
                      videoInView={!isCompact && Boolean(videoUrl)}
                      analyzingEmphasis={analyzingEmphasis}
                      emphasisStatus={emphasisStatus}
                      canAnalyzeEmphasis={hasCaptionText}
                      aiEmphasisAvailable={Boolean(capabilities?.inception && user)}
                      onAnalyzeEmphasis={() => void handleAnalyzeEmphasis()}
                      presets={cloudPresets}
                      signedIn={Boolean(user)}
                      onChange={(next) => {
                        setPreviewStyleState(null);
                        setStyleConfig(next);
                      }}
                      onPreviewChange={(next, label) => {
                        if (!next) {
                          setPreviewStyleState(null);
                        } else {
                          setPreviewStyleState({ config: next, label: label ?? 'Preview' });
                          setStylePreviewRun((current) => current + 1);
                        }
                      }}
                      onViewOnVideo={isCompact && videoUrl ? previewShowingApplied ? openMobilePreview : replayStyleOnVideo : undefined}
                      onReplayOnVideo={videoUrl ? replayStyleOnVideo : undefined}
                      onSavePreset={async (name) => {
                        if (!user) return;
                        await saveStylePresetToFirestore(user.uid, {
                          name,
                          style: styleConfig.style,
                          fontFamily: styleConfig.fontFamily,
                          position: styleConfig.position,
                          accentColor: styleConfig.accentColor,
                          fontSize: styleConfig.fontSize,
                          wordSpacing: clampWordSpacing(styleConfig.wordSpacing),
                          revealMode: styleConfig.revealMode,
                          effect: styleConfig.effect,
                          wordsPerPage: styleConfig.wordsPerPage,
                          pageLayout: styleConfig.pageLayout,
                          spotlightAuto: styleConfig.spotlightAuto,
                          blendMode: styleConfig.blendMode,
                          headline: styleConfig.headline,
                        });
                      }}
                      onDeletePreset={async (presetId) => {
                        if (!user) return;
                        await deleteStylePresetFromFirestore(user.uid, presetId);
                      }}
                      onSignInPrompt={() => void signInWithGoogle()}
                    />
                  </InspectorPanel>

                  <InspectorPanel tab="reference" activeTab={inspectorTab}>
                    <ReferenceMatchPanel
                      styleConfig={styleConfig}
                      onApplyLook={setStyleConfig}
                    />
                  </InspectorPanel>

                  <InspectorPanel tab="ai" activeTab={inspectorTab}>
                    <AIRefinePanel
                      captions={captions}
                      capabilities={capabilities}
                      voiceoverUrl={voiceoverUrl}
                      voiceoverEnabled={voiceoverEnabled}
                      replaceOriginalAudio={replaceOriginalAudio}
                      onVoiceoverGenerated={handleVoiceoverGenerated}
                      onToggleVoiceoverEnabled={setVoiceoverEnabled}
                      onChangeReplaceOriginalAudio={setReplaceOriginalAudio}
                      onCaptionsChange={updateCaptions}
                      onOpenDeployGuide={() => navigate('deploy')}
                    />
                  </InspectorPanel>

                  <InspectorPanel tab="export" activeTab={inspectorTab}>
                    <ExportPanel
                      videoRef={videoRef}
                      videoLoaded={Boolean(videoUrl)}
                      captions={captions}
                      aspect={aspect}
                      styleConfig={styleConfig}
                      trimStart={trimStart}
                      trimEnd={trimEnd}
                      improveAudio={improveAudio}
                      noiseStrength={noiseStrength}
                      getAudioGraph={getPreviewAudioGraph}
                      voiceoverBlob={voiceoverBlob}
                      voiceoverEnabled={voiceoverEnabled}
                      replaceOriginalAudio={replaceOriginalAudio}
                      projectTitle={projectTitle}
                      onRequestVideo={() => videoPickerRef.current?.click()}
                      onOpenCaptions={() => handleInspectorTabChange('captions')}
                      onExportingChange={(exporting) => {
                        videoExportingRef.current = exporting;
                        setVideoExporting(exporting);
                        if (exporting) voiceAudioRef.current?.pause();
                      }}
                    />
                  </InspectorPanel>
                </div>

                <div className="editor-timeline" data-empty={!videoUrl && captions.length === 0}>
                  <StudioTimelineBar
                    videoLoaded={Boolean(videoUrl)}
                    videoName={videoFile?.name}
                    duration={duration}
                    currentTime={currentTime}
                    trimStart={trimStart}
                    trimEnd={trimEnd}
                    isPlaying={isPlaying}
                    loopClip={loopClip}
                    captions={captions}
                    playbackLocked={videoExporting}
                    onTogglePlay={() => void handleTogglePlay()}
                    onToggleLoop={() => setLoopClip((prev) => !prev)}
                    onSeekTo={handleSeekTo}
                    onEditActiveCue={openCaptionEditor}
                  />
                </div>
              </div>
              <nav className="editor-mobile-dock glassy-chrome" aria-label="Mobile workspace">
                {([
                  { id: 'preview', label: 'Preview', Icon: Film },
                  ...WORKFLOW_TABS,
                ] as const).map(({ id, label, Icon }) => {
                  const active = id === 'preview'
                    ? mobilePane === 'preview'
                    : mobilePane === 'edit' && inspectorTab === id;
                  return (
                    <button
                      key={id} type="button" disabled={videoExporting}
                      aria-current={active ? 'true' : undefined}
                      aria-controls={id === 'preview' ? 'studio-video-preview' : `inspector-panel-${id}`}
                      className="workspace-tool"
                      onClick={() => {
                        if (id === 'preview') openMobilePreview();
                        else handleInspectorTabChange(id);
                      }}
                    >
                      <Icon size={18} aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </nav>
            </div>
          )}

          {activeView === 'projects' && (
            <ProjectsDashboard
              user={user}
              authLoading={authLoading}
              projects={cloudProjects}
              projectsLoading={projectsLoading}
              presets={cloudPresets}
              activeProjectId={activeProjectId}
              onSignIn={() => void signInWithGoogle()}
              onSignOut={() => void signOutUser()}
              onNewProject={() => navigate('gallery')}
              onOpenProject={(proj) => void handleOpenCloudProject(proj)}
              onDeleteProject={async (projectId) => {
                if (!user) return;
                await deleteProjectFromFirestore(projectId, user.uid);
                if (activeProjectId === projectId) setActiveProjectId(null);
              }}
            />
          )}

          {activeView === 'deploy' && <DeployGuideView capabilities={capabilities} />}

          {activeView === 'guide' && <HowItWorksView onOpenStudio={() => navigate('gallery')} />}
        </main>

        <Toaster theme="dark" position={isCompact ? 'top-center' : 'bottom-right'} mobileOffset={8} />
      </div>
    </Theme>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <TooltipProvider>
        <StudioApp />
      </TooltipProvider>
    </AuthProvider>
  );
}
