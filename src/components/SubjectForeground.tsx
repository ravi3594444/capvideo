import { useEffect, useRef, useState, type RefObject } from 'react';

type MaskStatus = 'loading' | 'ready' | 'seeking' | 'no-subject' | 'error';

const PREVIEW_FRAME_SIZE = 960;
const SAMPLE_INTERVAL = 32;
const MAX_FRAME_DELAY = 0.14;
const NO_SUBJECT_NOTICE_DELAY = 350;

export function SubjectForeground({ videoRef, source }: {
  videoRef: RefObject<HTMLVideoElement | null>;
  source: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<MaskStatus>('loading');

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const frameElement = canvas?.parentElement;
    if (!video || !canvas || !frameElement) return;

    const snapshot = document.createElement('canvas');
    const snapshotContext = snapshot.getContext('2d');
    const canvasContext = canvas.getContext('2d');
    if (!snapshotContext || !canvasContext) {
      setStatus('error');
      return;
    }

    let active = true;
    let busy = false;
    let lastStatus: MaskStatus = 'loading';
    let scheduledFrame: number | undefined;
    let lastSampleTime = -Infinity;
    let lastSampleAt = -Infinity;
    let paintedTime = -Infinity;
    let noSubjectSince: number | undefined;
    let revision = 0;
    let refreshPending = false;
    let mask: ReturnType<typeof import('../utils/subjectMask').createSubjectMask> | undefined;

    const onVideoFrame = typeof video.requestVideoFrameCallback === 'function';
    const hasVisibleFrame = () => !document.hidden && !!frameElement.clientWidth && !!frameElement.clientHeight;

    const report = (nextStatus: MaskStatus) => {
      if (lastStatus !== nextStatus) {
        lastStatus = nextStatus;
        setStatus(nextStatus);
      }
    };

    const clearForeground = () => {
      canvasContext.clearRect(0, 0, canvas.width, canvas.height);
      frameElement.style.removeProperty('--caption-depth-anchor');
      paintedTime = -Infinity;
    };

    setStatus('loading');
    clearForeground();

    const sample = async (time: number, now: number) => {
      if (!active || lastStatus === 'error' || video.seeking || video.readyState < 2 || !hasVisibleFrame()) return;
      if (busy || Math.abs(time - lastSampleTime) < 0.001 || !video.videoWidth || !video.videoHeight) return;

      const sampleRevision = revision;
      busy = true;
      lastSampleAt = now;
      lastSampleTime = time;
      try {
        if (!mask) {
          const { createSubjectMask } = await import('../utils/subjectMask');
          if (!active || sampleRevision !== revision) return;
          mask = createSubjectMask();
          time = video.currentTime;
          lastSampleTime = time;
        }

        // The mask and the pixels painted through it must come from the same frame.
        const scale = Math.min(1, PREVIEW_FRAME_SIZE / Math.max(video.videoWidth, video.videoHeight));
        const snapshotWidth = Math.max(1, Math.round(video.videoWidth * scale));
        const snapshotHeight = Math.max(1, Math.round(video.videoHeight * scale));
        if (snapshot.width !== snapshotWidth || snapshot.height !== snapshotHeight) {
          snapshot.width = snapshotWidth;
          snapshot.height = snapshotHeight;
        }
        snapshotContext.drawImage(video, 0, 0, snapshotWidth, snapshotHeight);
        await mask.update(snapshot);

        if (!active || sampleRevision !== revision || video.seeking || !hasVisibleFrame()) return;
        if (Math.abs(video.currentTime - time) > MAX_FRAME_DELAY) {
          clearForeground();
          report('seeking');
          return;
        }

        const viewWidth = frameElement.clientWidth;
        const viewHeight = frameElement.clientHeight;
        const renderScale = Math.min(window.devicePixelRatio, PREVIEW_FRAME_SIZE / Math.max(viewWidth, viewHeight));
        const renderWidth = Math.max(1, Math.round(viewWidth * renderScale));
        const renderHeight = Math.max(1, Math.round(viewHeight * renderScale));
        if (canvas.width !== renderWidth || canvas.height !== renderHeight) {
          canvas.width = renderWidth;
          canvas.height = renderHeight;
        }
        const anchor = mask.getTitleAnchor(renderWidth, renderHeight);
        if (anchor !== undefined && mask.drawForeground(canvasContext, snapshot, renderWidth, renderHeight)) {
          noSubjectSince = undefined;
          paintedTime = time;
          frameElement.style.setProperty('--caption-depth-anchor', `${anchor * 100}%`);
          report('ready');
        } else {
          clearForeground();
          noSubjectSince ??= now;
          report(video.paused || now - noSubjectSince >= NO_SUBJECT_NOTICE_DELAY ? 'no-subject' : 'seeking');
        }
      } catch {
        if (active && sampleRevision === revision) {
          clearForeground();
          report('error');
          cancelScheduledFrame();
        }
      } finally {
        busy = false;
        if (refreshPending && active) {
          refreshPending = false;
          refresh();
        }
      }
    };

    const tick = (now: number, data?: VideoFrameCallbackMetadata) => {
      scheduledFrame = undefined;
      if (!active || video.paused || video.seeking) return;
      const time = data?.mediaTime ?? video.currentTime;
      if (lastStatus === 'ready' && Math.abs(time - paintedTime) > MAX_FRAME_DELAY) {
        clearForeground();
        report('seeking');
      }
      if (now - lastSampleAt >= SAMPLE_INTERVAL) void sample(time, now);
      schedulePlayback();
    };

    const schedulePlayback = () => {
      if (scheduledFrame !== undefined || lastStatus === 'error' || video.paused || video.seeking || !hasVisibleFrame()) return;
      scheduledFrame = onVideoFrame ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    };

    const cancelScheduledFrame = () => {
      if (scheduledFrame === undefined) return;
      if (onVideoFrame) video.cancelVideoFrameCallback(scheduledFrame);
      else cancelAnimationFrame(scheduledFrame);
      scheduledFrame = undefined;
    };

    const refresh = () => {
      if (busy) refreshPending = true;
      else void sample(video.currentTime, performance.now());
      schedulePlayback();
    };

    const resetFrame = () => {
      revision++;
      lastSampleTime = -Infinity;
      lastSampleAt = -Infinity;
      noSubjectSince = undefined;
      cancelScheduledFrame();
      mask?.clear();
      clearForeground();
      if (lastStatus !== 'loading' && lastStatus !== 'error') report('seeking');
    };

    const refreshPausedFrame = () => {
      cancelScheduledFrame();
      refresh();
    };

    const refreshWhenVisible = () => {
      if (hasVisibleFrame()) refresh();
      else cancelScheduledFrame();
    };

    video.addEventListener('loadeddata', refresh);
    video.addEventListener('playing', refresh);
    video.addEventListener('pause', refreshPausedFrame);
    video.addEventListener('ended', refreshPausedFrame);
    video.addEventListener('seeking', resetFrame);
    video.addEventListener('seeked', refresh);
    video.addEventListener('emptied', resetFrame);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    const resize = new ResizeObserver(() => {
      resetFrame();
      refreshWhenVisible();
    });
    resize.observe(frameElement);
    refresh();

    return () => {
      active = false;
      cancelScheduledFrame();
      video.removeEventListener('loadeddata', refresh);
      video.removeEventListener('playing', refresh);
      video.removeEventListener('pause', refreshPausedFrame);
      video.removeEventListener('ended', refreshPausedFrame);
      video.removeEventListener('seeking', resetFrame);
      video.removeEventListener('seeked', refresh);
      video.removeEventListener('emptied', resetFrame);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      resize.disconnect();
      clearForeground();
      mask?.clear();
    };
  }, [videoRef, source]);

  return (
    <>
      <canvas ref={canvasRef} className="caption-subject-foreground" data-mask-status={status} aria-hidden="true" />
      {status === 'loading' && <span className="caption-subject-status" role="status">Preparing subject detection…</span>}
      {status === 'no-subject' && <span className="caption-subject-status" role="status">No person detected. Captions are in front.</span>}
      {status === 'error' && <span className="caption-subject-status" role="status">Subject detection couldn’t start. Captions are in front.</span>}
    </>
  );
}
