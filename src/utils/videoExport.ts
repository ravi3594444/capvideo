import {
  CAPTION_LAYOUT,
  clampWordSpacing,
  createCaptionLayout,
  findActiveCaption,
  findPreviousCaption,
  getActiveCaptionPage,
  getCaptionBlockMotion,
  getCaptionContainerSpec,
  getCaptionFrameFit,
  getCaptionPlacement,
  getCaptionWordClock,
  getPreviousCaptionPage,
  getWordVisualSpec,
  isNegativeEmphasisWord,
  prepareCaptionRenderCues,
  resolveEffectiveEffect,
  resolveEffectiveReveal,
  usesSubjectCaptionOutline,
  type AspectRatio,
  type CaptionCue,
  type StyleConfig,
} from './captions';
import { CAPTION_DEPTH_OUTLINE, CAPTION_DIFFERENCE_OUTLINE, drawCaptionText, drawWipedCaptionText, getCaptionWordPaint } from './captionPaint';
import { createHeadlineBackdropSampler, HEADLINE_WIPE_BLEED_EM, HEADLINE_WORD_PADDING } from './headlineStack';
import type { AudioGraphHandle, NoiseCleanStrength } from './audioEngine';

export const VIDEO_EXPORT_DIMENSIONS = {
  r916: [540, 960],
  r11: [720, 720],
  r169: [960, 540],
} as const satisfies Record<AspectRatio, readonly [number, number]>;

const WEBM_RECORDING_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

function getWebMRecordingType() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function'
    ? WEBM_RECORDING_TYPES.find(type => MediaRecorder.isTypeSupported(type))
    : undefined;
}

export function canExportWebM() {
  return Boolean(getWebMRecordingType());
}

export interface ExportOptions {
  video: HTMLVideoElement;
  captions: CaptionCue[];
  aspect: AspectRatio;
  styleConfig: StyleConfig;
  trimStart: number;
  trimEnd: number;
  improveAudio: boolean;
  noiseStrength?: NoiseCleanStrength;
  audioGraph: AudioGraphHandle | null;
  voiceoverBlob?: Blob | null;
  voiceoverEnabled?: boolean;
  replaceOriginalAudio?: boolean;
  onProgress: (percent: number) => void;
}

function snapshotVideo(video: HTMLVideoElement, target: CanvasRenderingContext2D, maximumDimension: number) {
  const scale = Math.min(1, maximumDimension / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));
  if (target.canvas.width !== width || target.canvas.height !== height) {
    target.canvas.width = width;
    target.canvas.height = height;
  }
  target.drawImage(video, 0, 0, width, height);
  return target.canvas;
}

async function loadCaptionFonts(captions: CaptionCue[], config: StyleConfig) {
  const fonts = new Set<string>();
  const text = captions.map(cue => cue.text).join('');
  if (!text) return;
  const glyphs = [...new Set(text + text.toUpperCase())].join('');
  for (const wordIndex of [0, 1, 2]) {
    for (const activeWordIndex of [wordIndex - 1, wordIndex, wordIndex + 1]) {
      for (const isSpotlightKey of [false, true]) {
        const spec = getWordVisualSpec({
          ...config, word: 'Caption', wordIndex, activeWordIndex, isSpotlightKey,
          isHeadlineWord: isSpotlightKey, emphasisRole: isSpotlightKey ? 'key' : undefined,
          effect: resolveEffectiveEffect(config),
        });
        fonts.add(`${spec.fontStyle} ${spec.fontWeight} 24px ${spec.fontCss}`);
      }
    }
  }
  if (config.pageLayout === 'stack') fonts.add('600 24px "Manrope", sans-serif');
  await Promise.allSettled([...fonts].map(font => document.fonts.load(font, glyphs)));
}

export async function exportBurnedInWebM(
  opts: ExportOptions
): Promise<{ blob: Blob; usedCleanAudio: boolean; usedAiVoice: boolean }> {
  const {
    video,
    captions,
    aspect,
    styleConfig,
    trimStart,
    trimEnd,
    improveAudio,
    noiseStrength = 'clean',
    audioGraph,
    voiceoverBlob,
    voiceoverEnabled = false,
    replaceOriginalAudio = true,
    onProgress,
  } = opts;

  const mimeType = getWebMRecordingType();
  if (!mimeType) {
    throw new Error('This browser cannot export WebM video. You can still download subtitles below.');
  }
  const wasConnected = video.isConnected;
  const sourceUrl = video.src;
  const playbackInterrupted = () => video.error || (wasConnected && !video.isConnected) || video.src !== sourceUrl;

  const [width, height] = VIDEO_EXPORT_DIMENSIONS[aspect];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const videoContext = canvas.getContext('2d');
  const captionLayer = styleConfig.blendMode === 'difference' ? document.createElement('canvas') : null;
  if (captionLayer) {
    captionLayer.width = width;
    captionLayer.height = height;
  }
  const ctx = captionLayer ? captionLayer.getContext('2d') : videoContext;
  if (!videoContext || !ctx) throw new Error('Could not initialize export canvas.');
  if (audioGraph) {
    await audioGraph.resumeIfNeeded();
    audioGraph.setImproveEnabled(improveAudio, noiseStrength);
  }
  await loadCaptionFonts(captions, styleConfig);
  if (playbackInterrupted()) throw new Error('Video export stopped because the clip was closed or changed.');

  video.pause();
  if (Math.abs(video.currentTime - trimStart) > 0.001) video.currentTime = trimStart;
  if (video.seeking) {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        video.removeEventListener('seeked', onSeeked);
        reject(new Error('Could not seek to the export start.'));
      }, 5000);
      function onSeeked() {
        window.clearTimeout(timeout);
        resolve();
      }
      video.addEventListener('seeked', onSeeked, { once: true });
    });
  }
  if (playbackInterrupted()) throw new Error('Video export stopped because the clip was closed or changed.');

  const renderCaptions = prepareCaptionRenderCues(captions, styleConfig);
  const maximumDimension = Math.max(width, height);
  let foreground: {
    mask: ReturnType<typeof import('./subjectMask').createSubjectMask>;
    ctx: CanvasRenderingContext2D;
    source: CanvasRenderingContext2D;
  } | undefined;
  if (styleConfig.style === 'st-behind-subject' && renderCaptions.some(cue =>
    cue.start < trimEnd && cue.end > trimStart && cue.text.trim(),
  )) {
    try {
      const { createSubjectMask, loadSubjectMask } = await import('./subjectMask');
      await loadSubjectMask();
      const layer = document.createElement('canvas');
      layer.width = width;
      layer.height = height;
      const layerCtx = layer.getContext('2d');
      const sourceCtx = document.createElement('canvas').getContext('2d');
      if (!layerCtx || !sourceCtx) throw new Error('Could not initialize subject layer.');
      const mask = createSubjectMask();
      await mask.update(snapshotVideo(video, sourceCtx, maximumDimension));
      foreground = { mask, ctx: layerCtx, source: sourceCtx };
    } catch {
      throw new Error('Behind Subject could not load its person mask. Try another browser or choose a different caption style.');
    }
  }

  const canvasStream = canvas.captureStream(30);
  let elementStream: MediaStream | undefined;
  let voiceStream: MediaStream | undefined;
  let voiceContext: AudioContext | undefined;
  let voiceSource: AudioBufferSourceNode | undefined;
  let originalMixSource: MediaStreamAudioSourceNode | undefined;
  let ownsVoiceContext = false;
  const usedAiVoice = Boolean(voiceoverEnabled && voiceoverBlob);
  let usedCleanAudio = false;

  const releaseRecordingSources = () => {
    for (const stream of [canvasStream, elementStream, voiceStream]) {
      stream?.getTracks().forEach(track => track.stop());
    }
    originalMixSource?.disconnect();
    if (voiceSource) {
      try {
        voiceSource.stop();
      } catch {
        // The source may not have started if setup or playback failed.
      }
      voiceSource.disconnect();
    }
    if (ownsVoiceContext && voiceContext?.state !== 'closed') {
      void voiceContext?.close().catch(() => {});
    }
  };

  let recorder: MediaRecorder;
  try {
    let originalAudioTrack: MediaStreamTrack | undefined;
    if (!usedAiVoice || !replaceOriginalAudio) {
      // The graph gives us an audio track before playback, including on browsers
      // where capturing a media element returns no audio or is unavailable.
      originalAudioTrack = audioGraph?.destinationStream.getAudioTracks().find(track => track.readyState === 'live');
      usedCleanAudio = Boolean(originalAudioTrack && improveAudio);
      if (!originalAudioTrack) {
        const element = video as HTMLVideoElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        };
        elementStream = element.captureStream?.() ?? element.mozCaptureStream?.();
        originalAudioTrack = elementStream?.getAudioTracks().find(track => track.readyState === 'live');
        if (!elementStream && !audioGraph) {
          throw new Error('This browser cannot capture the clip’s audio for video export.');
        }
      }
    }

    let audioTrack = originalAudioTrack;
    if (usedAiVoice && voiceoverBlob) {
      const AudioCtx = window.AudioContext
        || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      voiceContext = audioGraph?.context;
      if (!voiceContext && AudioCtx) {
        voiceContext = new AudioCtx();
        ownsVoiceContext = true;
      }
      if (!voiceContext) throw new Error('This browser cannot mix voiceover audio for video export.');

      let buffer: AudioBuffer;
      try {
        buffer = await voiceContext.decodeAudioData(await voiceoverBlob.arrayBuffer());
      } catch {
        throw new Error('Could not read the voiceover audio. Turn off voiceover or generate it again.');
      }

      const mix = voiceContext.createMediaStreamDestination();
      voiceStream = mix.stream;
      voiceSource = voiceContext.createBufferSource();
      voiceSource.buffer = buffer;
      voiceSource.connect(mix);
      if (originalAudioTrack) {
        originalMixSource = voiceContext.createMediaStreamSource(new MediaStream([originalAudioTrack]));
        const originalGain = voiceContext.createGain();
        originalGain.gain.value = 0.25;
        originalMixSource.connect(originalGain);
        originalGain.connect(mix);
      }
      [audioTrack] = voiceStream.getAudioTracks();
    }

    const combined = new MediaStream(canvasStream.getVideoTracks());
    if (audioTrack) combined.addTrack(audioTrack);
    recorder = new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 2500000 });
  } catch (error) {
    releaseRecordingSources();
    foreground?.mask.clear();
    throw error;
  }
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };

  const effectiveReveal = resolveEffectiveReveal(styleConfig);
  const effectiveEffect = resolveEffectiveEffect(styleConfig);
  const spotlightAuto = styleConfig.spotlightAuto ?? true;
  const depthOutline = Boolean(foreground) && usesSubjectCaptionOutline(styleConfig);
  const headlineStack = styleConfig.style === 'st-headline-stack';
  const pageLayout = headlineStack ? 'replace' : styleConfig.pageLayout ?? 'replace';
  const wordGap = clampWordSpacing(styleConfig.wordSpacing);
  const containerSpec = getCaptionContainerSpec(styleConfig.style, effectiveEffect, styleConfig.accentColor);
  const safeWidth = canvas.width * CAPTION_LAYOUT.safeWidth;
  const placement = getCaptionPlacement(styleConfig);
  const sampleBackdrop = headlineStack ? createHeadlineBackdropSampler() : null;
  let wipeContext: CanvasRenderingContext2D | undefined;
  const layouts = new Map<CaptionCue, ReturnType<typeof createCaptionLayout>>();

  const getLayout = (cue: CaptionCue, fontPx: number) => {
    let layout = layouts.get(cue);
    if (!layout) {
      layout = createCaptionLayout(cue, styleConfig, safeWidth / fontPx, (text, font) => {
        ctx.font = font;
        return ctx.measureText(text).width / 100;
      });
      layouts.set(cue, layout);
    }
    return layout;
  };

  const useVideoFrameClock = Boolean(foreground)
    && typeof video.requestVideoFrameCallback === 'function'
    && typeof video.cancelVideoFrameCallback === 'function';
  let animation: number | undefined;
  let videoFrame: number | undefined;
  let timer: number | undefined;
  let stopped = false;
  let rendering = false;
  let failExport: (error: Error) => void;
  const renderFrame = (source: HTMLCanvasElement | HTMLVideoElement, currentTime: number, cue: CaptionCue | null) => {
    const vw = 'videoWidth' in source ? source.videoWidth : source.width;
    const vh = 'videoHeight' in source ? source.videoHeight : source.height;
    if (!vw || !vh) return;
    const scale = Math.max(canvas.width / vw, canvas.height / vh);
    const w = vw * scale;
    const h = vh * scale;
    videoContext.fillStyle = '#000';
    videoContext.fillRect(0, 0, canvas.width, canvas.height);
    videoContext.drawImage(source, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    const outlines: {
      transform: DOMMatrix; font: string; px: number; opacity: number; text: string; wipe?: number; width: number;
    }[] = [];

    if (cue) {
      if (captionLayer) ctx.clearRect(0, 0, width, height);
      const block = getCaptionBlockMotion(styleConfig.style, cue, currentTime, spotlightAuto);
      const fontPx = styleConfig.fontSize * block.fontScale * canvas.width / 340;
      const backdropPadX = containerSpec.hasFullLineBackdrop ? fontPx * CAPTION_LAYOUT.backdropPaddingX : 0;
      const backdropPadY = containerSpec.hasFullLineBackdrop ? fontPx * CAPTION_LAYOUT.backdropPaddingY : 0;
      const lineGap = headlineStack ? 0 : fontPx * CAPTION_LAYOUT.lineGap;
      const backdropLight = sampleBackdrop?.(video, canvas.width, canvas.height, placement.anchor, placement.origin);
      const { index: on, elapsed: wordElapsedSec, interval: wordIntervalSec } = getCaptionWordClock(cue, currentTime);
      const layout = getLayout(cue, fontPx);
      const page = getActiveCaptionPage(layout, on, currentTime);
      const rows = page?.rows ?? [];
      const cueElapsed = Math.max(0, currentTime - (page?.start ?? cue.start));
      const pageEnd = (headlineStack ? page?.speechWindow?.end : undefined) ?? page?.end ?? cue.end;
      const cueDuration = Math.max(headlineStack ? 0.001 : 0.2, pageEnd - (page?.start ?? cue.start));
      ctx.textBaseline = 'middle';

      const previousCue = pageLayout === 'stack' && effectiveReveal !== 'pop' && page?.firstWordIndex === 0
        ? findPreviousCaption(captions, cue)
        : null;
      const previousText = page && pageLayout === 'stack' && effectiveReveal !== 'pop'
        ? getPreviousCaptionPage(layout, page, previousCue ? getLayout(previousCue, fontPx) : undefined)
        : '';
      const boxWidth = Math.max(0, ...rows.map(row => row.width * fontPx)) + backdropPadX * 2;
      const rowsHeight = rows.reduce((height, row) => height + row.height * fontPx, 0) + lineGap * Math.max(0, rows.length - 1);
      const previousHeight = previousText ? fontPx * CAPTION_LAYOUT.previousHeight : 0;
      const blockHeight = previousHeight + rowsHeight + backdropPadY * 2;
      const fit = getCaptionFrameFit(styleConfig, boxWidth, blockHeight, canvas.width, canvas.height);
      const scaleX = fit.x * block.blockScale;
      const scaleY = fit.y * block.blockScale;
      const anchor = placement.followSubject ? foreground?.mask.getTitleAnchor(width, height) ?? placement.anchor : placement.anchor;
      const top = canvas.height * anchor - blockHeight * scaleY * placement.origin;

      ctx.save();
      ctx.translate(canvas.width * (0.5 + block.shift), top);
      ctx.scale(scaleX, scaleY);

      if (previousText) {
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.font = `600 ${fontPx * 0.76}px "Manrope", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 6;
        let text = previousText;
        if (ctx.measureText(text).width > fit.previousWidth) {
          const characters = Array.from(text);
          while (characters.length && ctx.measureText(`${characters.join('')}…`).width > fit.previousWidth) characters.pop();
          text = `${characters.join('').trimEnd()}…`;
        }
        ctx.fillText(text, 0, previousHeight / 2);
        ctx.restore();
      }

      if (rows.length && containerSpec.backdropColor) {
        ctx.fillStyle = containerSpec.backdropColor;
        ctx.beginPath();
        ctx.roundRect(-boxWidth / 2, previousHeight, boxWidth, rowsHeight + backdropPadY * 2, fontPx * containerSpec.backdropRadiusEm);
        ctx.fill();
      }

      let rowTop = previousHeight + backdropPadY;
      for (const row of rows) {
        const px = fontPx * row.scale;
        const wordGapPx = px * wordGap;
        const rowWidth = row.width * fontPx;
        let cursor = row.align === 'start' ? -boxWidth / 2 : row.align === 'end' ? boxWidth / 2 - rowWidth : -rowWidth / 2;
        for (const { word, index, width: slotWidth, start, duration } of row.words) {
          const x = cursor + slotWidth * px / 2;
          cursor += slotWidth * px + wordGapPx;
          const y = rowTop + row.height * fontPx / 2;
          const spec = getWordVisualSpec({
            ...styleConfig,
            word,
            wordIndex: index,
            activeWordIndex: on,
            revealMode: effectiveReveal,
            effect: effectiveEffect,
            cueElapsedSec: cueElapsed,
            cueDurationSec: cueDuration,
            wordElapsedSec,
            wordDurationSec: duration,
            wordIntervalSec,
            wordStartSec: start,
            backdropLight,
            isSpotlightKey: layout.emphasis.has(index),
            emphasisRole: layout.emphasis.get(index),
            isHeadlineWord: row.headline || index === layout.headlineIndex,
            isNegative: isNegativeEmphasisWord(word),
            currentTimeSec: currentTime,
          });
          if (spec.isHidden) continue;
          const color = row.color ?? spec.color;

          ctx.save();
          ctx.translate(x, y + spec.translateYEm * px);
          ctx.rotate((spec.rotateDeg * Math.PI) / 180);
          ctx.scale(spec.scale, spec.scale);
          ctx.globalAlpha = spec.opacity;
          ctx.font = `${spec.fontStyle} ${spec.fontWeight} ${px}px ${spec.fontCss}`;
          ctx.textAlign = 'center';
          const paint = getCaptionWordPaint(spec, color);
          if (spec.wipe !== undefined && !wipeContext) {
            const layer = document.createElement('canvas');
            layer.width = canvas.width;
            layer.height = canvas.height;
            wipeContext = layer.getContext('2d') ?? undefined;
          }
          const wordPadding = headlineStack ? HEADLINE_WORD_PADDING : CAPTION_LAYOUT.wordPadding;
          const paintedWidth = ctx.measureText(spec.displayText).width + 2 * wordPadding * px;
          if (depthOutline || captionLayer) {
            outlines.push({ transform: ctx.getTransform(), font: ctx.font, px, opacity: spec.opacity,
              text: spec.displayText, wipe: spec.wipe, width: paintedWidth });
          }
          const backgroundColor = spec.backgroundColor;
          const drawBackground = backgroundColor ? (context: CanvasRenderingContext2D) => {
            context.fillStyle = backgroundColor;
            context.beginPath();
            context.roundRect(-paintedWidth / 2, -px * 0.635, paintedWidth, px * 1.27, px * (spec.borderRadiusEm ?? 0.22));
            context.fill();
          } : undefined;
          if (spec.wipe !== undefined && wipeContext) {
            drawWipedCaptionText(ctx, wipeContext, spec.displayText, px, color, paint, spec.wipe, paintedWidth, spec.inkFill, drawBackground,
              headlineStack ? HEADLINE_WIPE_BLEED_EM : 0);
          } else {
            drawBackground?.(ctx);
            drawCaptionText(ctx, spec.displayText, px, color, paint, spec.inkFill);
          }
          ctx.restore();
        }
        rowTop += row.height * fontPx + lineGap;
      }
      ctx.restore();
      if (captionLayer) {
        videoContext.save();
        videoContext.globalCompositeOperation = 'difference';
        videoContext.drawImage(captionLayer, 0, 0);
        videoContext.restore();
      }
    }

    const drawOutlines = (paint: typeof CAPTION_DEPTH_OUTLINE) => {
      for (const word of outlines) {
        videoContext.save();
        videoContext.setTransform(word.transform);
        videoContext.font = word.font;
        videoContext.textAlign = 'center';
        videoContext.textBaseline = 'middle';
        videoContext.globalAlpha = word.opacity;
        if (word.wipe !== undefined && wipeContext) {
          drawWipedCaptionText(videoContext, wipeContext, word.text, word.px, 'transparent', paint, word.wipe, word.width,
            undefined, undefined, headlineStack ? HEADLINE_WIPE_BLEED_EM : 0);
        } else {
          drawCaptionText(videoContext, word.text, word.px, 'transparent', paint);
        }
        videoContext.restore();
      }
    };
    if (foreground && cue && foreground.mask.drawForeground(foreground.ctx, source, width, height)) {
      videoContext.drawImage(foreground.ctx.canvas, 0, 0);
      if (depthOutline) drawOutlines(CAPTION_DEPTH_OUTLINE);
    }
    if (captionLayer) drawOutlines(CAPTION_DIFFERENCE_OUTLINE);
  };

  const reachedTrimEnd = () => video.currentTime >= trimEnd || video.ended;
  const finishRecording = () => {
    video.pause();
    // Keep the final in-range frame if masking is still in progress at the trim end.
    if (!rendering && recorder.state !== 'inactive') recorder.stop();
  };
  const cancelScheduledFrame = () => {
    if (animation !== undefined) cancelAnimationFrame(animation);
    if (videoFrame !== undefined) video.cancelVideoFrameCallback(videoFrame);
    animation = undefined;
    videoFrame = undefined;
  };
  const scheduleFrame = () => {
    if (stopped || video.paused) return;
    const renderNext = (time: number) => {
      cancelScheduledFrame();
      void drawFrame(time);
    };
    if (useVideoFrameClock) {
      videoFrame = video.requestVideoFrameCallback((_now, { mediaTime }) => renderNext(mediaTime));
      // Video presentation may be throttled while the export panel is in view.
      animation = requestAnimationFrame(() => {
        animation = requestAnimationFrame(() => renderNext(video.currentTime));
      });
    } else {
      animation = requestAnimationFrame(() => renderNext(video.currentTime));
    }
  };
  let lastFrameTime = trimStart;
  async function drawFrame(time: number) {
    if (stopped) return;
    if (playbackInterrupted()) {
      failExport(new Error('Video export stopped because the clip was closed or changed.'));
      return;
    }
    if (time >= trimEnd) {
      finishRecording();
      return;
    }
    if (time < trimStart - 0.005) {
      scheduleFrame();
      return;
    }
    if (!foreground || time - lastFrameTime >= 1 / 32) {
      const activeCue = findActiveCaption(renderCaptions, time);
      const cue = activeCue?.text.trim() ? activeCue : null;
      rendering = true;
      try {
        let source: HTMLCanvasElement | HTMLVideoElement = video;
        if (foreground && cue) {
          // A captured frame and its matte stay together even while the source keeps playing for audio.
          source = snapshotVideo(video, foreground.source, maximumDimension);
          await foreground.mask.update(source);
          if (stopped) return;
          if (playbackInterrupted()) {
            failExport(new Error('Video export stopped because the clip was closed or changed.'));
            return;
          }
        }
        renderFrame(source, time, cue);
        lastFrameTime = time;
      } catch {
        failExport(new Error(foreground ? 'Person masking failed during export. Try another browser or caption style.'
          : 'Could not render video for export. Try downloading again.'));
        return;
      } finally {
        rendering = false;
      }
    }
    const len = trimEnd - trimStart;
    onProgress(len > 0 ? Math.max(0, Math.min(100, ((time - trimStart) / len) * 100)) : 0);

    if (reachedTrimEnd()) finishRecording();
    else scheduleFrame();
  }

  const prevMuted = video.muted;
  if (usedAiVoice && replaceOriginalAudio) {
    video.muted = true;
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      stopped = true;
      cancelScheduledFrame();
      window.clearInterval(timer);
      foreground?.mask.clear();
      releaseRecordingSources();
      video.muted = prevMuted;
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      video.pause();
      cleanup();
      if (!chunks.length) {
        reject(new Error('The browser recorded an empty video. Try a longer clip or a different browser.'));
        return;
      }
      resolve({
        blob: new Blob(chunks, { type: mimeType }),
        usedCleanAudio,
        usedAiVoice,
      });
    };
    failExport = (error) => {
      if (settled) return;
      settled = true;
      recorder.onstop = null;
      if (recorder.state !== 'inactive') recorder.stop();
      video.pause();
      cleanup();
      reject(error);
    };
    recorder.onerror = () => failExport(new Error('Recording failed in browser MediaRecorder.'));

    video
      .play()
      .then(async () => {
        if (playbackInterrupted()) {
          failExport(new Error('Video export stopped because the clip was closed or changed.'));
          return;
        }
        if (voiceContext && voiceSource) {
          if (voiceContext.state !== 'running') await voiceContext.resume();
          voiceSource.start();
        }
        recorder.start(250);
        renderFrame(foreground?.source.canvas ?? video, trimStart, findActiveCaption(renderCaptions, trimStart));
        scheduleFrame();
        timer = window.setInterval(() => {
          if (playbackInterrupted()) {
            failExport(new Error('Video export stopped because the clip was closed or changed.'));
          } else if (reachedTrimEnd()) {
            finishRecording();
          } else if (video.paused) {
            failExport(new Error('Playback paused during export. Try downloading again.'));
          }
        }, 200);
      })
      .catch(() => {
        failExport(
          new Error('Could not start playback for export. Tap Play once, then retry export.')
        );
      });
  });
}
