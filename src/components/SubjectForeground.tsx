import { useEffect, useRef, useState, type RefObject } from 'react';

export function SubjectForeground({ videoRef, source }: {
  videoRef: RefObject<HTMLVideoElement | null>;
  source: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'seeking' | 'error'>('loading');

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const frameElement = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!video || !canvas || !frameElement) return;
    if (!ctx) {
      setStatus('error');
      return;
    }

    let active = true;
    let failed = false;
    let frame = 0;
    let busy = false;
    let lastTime = -1;
    let lastSample = -Infinity;
    let revision = 0;
    let mask: ReturnType<typeof import('../utils/subjectMask').createSubjectMask> | undefined;
    setStatus('loading');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const paint = () => {
      if (!mask || video.seeking || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return false;
      const ratio = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      const width = Math.max(1, Math.round(video.videoWidth * ratio));
      const height = Math.max(1, Math.round(video.videoHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (!mask.drawForeground(ctx, video, width, height)) return false;
      const anchor = mask.getTitleAnchor(frameElement.clientWidth, frameElement.clientHeight);
      if (anchor !== undefined) frameElement.style.setProperty('--caption-depth-anchor', `${anchor * 100}%`);
      return true;
    };

    const sample = async (now: number) => {
      if (!active || failed || busy || video.seeking || video.readyState < 2 || video.currentTime === lastTime) return;
      const sampleRevision = revision;
      busy = true;
      lastSample = now;
      lastTime = video.currentTime;
      try {
        if (!mask) {
          const { createSubjectMask } = await import('../utils/subjectMask');
          if (!active) return;
          mask = createSubjectMask();
        }
        if (sampleRevision !== revision) return;
        await mask.update(video);
        if (active && sampleRevision === revision && paint()) setStatus('ready');
      } catch {
        if (active) {
          failed = true;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          setStatus('error');
        }
      } finally {
        busy = false;
        if (sampleRevision !== revision) void sample(performance.now());
      }
    };

    const schedule = typeof video.requestVideoFrameCallback === 'function'
      ? video.requestVideoFrameCallback.bind(video) : requestAnimationFrame;
    const tick = (now: number) => {
      if (failed) return;
      if (!video.paused) {
        paint();
        if (now - lastSample >= 30) void sample(now);
      }
      frame = schedule(tick);
    };
    const clearFrame = () => {
      revision++;
      lastTime = -1;
      lastSample = -Infinity;
      mask?.clear();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!failed) setStatus(current => current === 'ready' ? 'seeking' : current);
    };
    const updatePausedFrame = () => {
      clearFrame();
      void sample(performance.now());
    };
    const refreshOnPause = () => {
      void sample(performance.now());
    };
    video.addEventListener('loadeddata', updatePausedFrame);
    video.addEventListener('seeking', clearFrame);
    video.addEventListener('seeked', updatePausedFrame);
    video.addEventListener('pause', refreshOnPause);
    const resize = new ResizeObserver(paint);
    resize.observe(frameElement);
    void sample(performance.now());
    frame = schedule(tick);
    return () => {
      active = false;
      if (typeof video.cancelVideoFrameCallback === 'function') video.cancelVideoFrameCallback(frame);
      else cancelAnimationFrame(frame);
      video.removeEventListener('loadeddata', updatePausedFrame);
      video.removeEventListener('seeking', clearFrame);
      video.removeEventListener('seeked', updatePausedFrame);
      video.removeEventListener('pause', refreshOnPause);
      resize.disconnect();
      frameElement.style.removeProperty('--caption-depth-anchor');
      mask?.clear();
    };
  }, [videoRef, source]);

  return (
    <>
      <canvas ref={canvasRef} className="caption-subject-foreground" data-mask-status={status} aria-hidden="true" />
      {(status === 'loading' || status === 'error') && <span className="caption-subject-status" role="status">
        {status === 'loading' ? 'Loading subject mask…' : 'Subject mask unavailable. Showing captions in front.'}
      </span>}
    </>
  );
}
