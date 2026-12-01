import {
  CAPTION_DEPTH_OUTLINE,
  CAPTION_LAYOUT,
  clampWordSpacing,
  createCaptionLayout,
  findActiveCaption,
  findPreviousCaption,
  getActiveCaptionPage,
  getCaptionBlockMotion,
  getCaptionContainerSpec,
  getCaptionFrameFit,
  getCaptionGlow,
  getCaptionPlacement,
  getCaptionWordClock,
  getDepthRowAppearance,
  getPreviousCaptionPage,
  getWordVisualSpec,
  isNegativeEmphasisWord,
  resolveEffectiveEffect,
  resolveEffectiveReveal,
  type AspectRatio,
  type CaptionCue,
  type StyleConfig,
} from './captions';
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
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize export canvas.');
  if (audioGraph) {
    await audioGraph.resumeIfNeeded();
    audioGraph.setImproveEnabled(improveAudio, noiseStrength);
  }
  await document.fonts.ready;
  if (playbackInterrupted()) throw new Error('Video export stopped because the clip was closed or changed.');

  const maximumDimension = Math.max(width, height);
  let foreground: {
    mask: ReturnType<typeof import('./subjectMask').createSubjectMask>;
    ctx: CanvasRenderingContext2D;
    source: CanvasRenderingContext2D;
  } | undefined;
  if (styleConfig.style === 'st-behind-subject') {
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
      video.pause();
      video.currentTime = trimStart;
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
  const pageLayout = styleConfig.pageLayout ?? 'replace';
  const useDifference = styleConfig.blendMode === 'difference';
  const containerSpec = getCaptionContainerSpec(styleConfig.style, effectiveEffect, styleConfig.accentColor);
  const safeWidth = canvas.width * CAPTION_LAYOUT.safeWidth;
  const placement = getCaptionPlacement(styleConfig);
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

  let animation = 0;
  let timer: number | undefined;
  let stopped = false;
  let failExport: (error: Error) => void;
  const renderFrame = (source: HTMLCanvasElement | HTMLVideoElement, currentTime: number, cue: CaptionCue | null) => {
    const vw = 'videoWidth' in source ? source.videoWidth : source.width;
    const vh = 'videoHeight' in source ? source.videoHeight : source.height;
    if (!vw || !vh) return;
    const scale = Math.max(canvas.width / vw, canvas.height / vh);
    const w = vw * scale;
    const h = vh * scale;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    const outlines: { transform: DOMMatrix; font: string; px: number; opacity: number; text: string }[] = [];

    if (cue) {
      const block = getCaptionBlockMotion(styleConfig.style, cue, currentTime, spotlightAuto);
      const fontPx = styleConfig.fontSize * block.fontScale * canvas.width / 340;
      const backdropPadX = containerSpec.hasFullLineBackdrop ? fontPx * CAPTION_LAYOUT.backdropPaddingX : 0;
      const backdropPadY = containerSpec.hasFullLineBackdrop ? fontPx * CAPTION_LAYOUT.backdropPaddingY : 0;
      const lineGap = fontPx * CAPTION_LAYOUT.lineGap;
      const { index: on, elapsed: wordElapsedSec, duration: wordDurationSec } = getCaptionWordClock(cue, currentTime);
      const layout = getLayout(cue, fontPx);
      const page = getActiveCaptionPage(layout, on);
      const rows = page?.rows ?? [];
      const cueElapsed = Math.max(0, currentTime - (page?.start ?? cue.start));
      const cueDuration = Math.max(0.2, (page?.end ?? cue.end) - (page?.start ?? cue.start));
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
        if (useDifference) ctx.globalCompositeOperation = 'difference';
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
      for (const [rowIndex, row] of rows.entries()) {
        const depth = getDepthRowAppearance(styleConfig, rowIndex);
        const px = fontPx * depth.scale;
        const wordGapPx = px * clampWordSpacing(styleConfig.wordSpacing);
        let cursor = -row.width * fontPx / 2;
        for (const { word, index, width } of row.words) {
          const x = cursor + width * px / 2;
          cursor += width * px + wordGapPx;
          const y = rowTop + row.height * fontPx / 2;
          const spec = getWordVisualSpec({
            style: styleConfig.style,
            fontFamily: styleConfig.fontFamily,
            word,
            wordIndex: index,
            activeWordIndex: on,
            accentColor: styleConfig.accentColor,
            revealMode: effectiveReveal,
            effect: effectiveEffect,
            cueElapsedSec: cueElapsed,
            cueDurationSec: cueDuration,
            wordElapsedSec,
            wordDurationSec,
            isSpotlightKey: layout.emphasis.has(index),
            emphasisRole: layout.emphasis.get(index),
            isHeadlineWord: index === layout.headlineIndex,
            isNegative: isNegativeEmphasisWord(word),
            currentTimeSec: currentTime,
          });
          if (spec.isHidden) continue;
          const color = depth.color ?? spec.color;
          const padding = px * CAPTION_LAYOUT.wordPadding;

          ctx.save();
          ctx.translate(x, y + spec.translateYEm * px);
          ctx.rotate((spec.rotateDeg * Math.PI) / 180);
          ctx.scale(spec.scale, spec.scale);
          ctx.globalAlpha = spec.opacity;
          if (useDifference) ctx.globalCompositeOperation = 'difference';
          ctx.font = `${spec.fontStyle} ${spec.fontWeight} ${px}px ${spec.fontCss}`;
          ctx.textAlign = 'center';
          if (foreground) {
            outlines.push({ transform: ctx.getTransform(), font: ctx.font, px, opacity: spec.opacity, text: spec.displayText });
          }

          if (spec.backgroundColor) {
            const backgroundWidth = ctx.measureText(spec.displayText).width + padding * 2;
            ctx.fillStyle = spec.backgroundColor;
            ctx.beginPath();
            ctx.roundRect(-backgroundWidth / 2, -px * 0.61, backgroundWidth, px * 1.22, px * (spec.borderRadiusEm ?? 0.22));
            ctx.fill();
          }

          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;

          if (spec.glitchColorShift && spec.glitchDxPx) {
            ctx.fillStyle = 'rgba(255, 45, 85, 0.72)';
            ctx.fillText(spec.displayText, -spec.glitchDxPx, 0);
            ctx.fillStyle = 'rgba(34, 211, 238, 0.72)';
            ctx.fillText(spec.displayText, spec.glitchDxPx, 0);
          }

          if (spec.shadowMode === 'soft') {
            ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
            ctx.shadowBlur = 7;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 2;
          } else if (spec.shadowMode === 'outline') {
            ctx.lineWidth = Math.max(2, px / 7);
            ctx.strokeStyle = '#000000';
            ctx.lineJoin = 'round';
            ctx.strokeText(spec.displayText, 0, 0);
          } else if (spec.shadowMode === 'heavy-outline') {
            ctx.lineWidth = Math.max(2, px * 0.095);
            ctx.strokeStyle = '#000000';
            ctx.lineJoin = 'round';
            ctx.strokeText(spec.displayText, 0, 0);
          } else if (spec.shadowMode === 'glow') {
            const scale = ctx.getTransform();
            const visibleFont = px * Math.hypot(scale.a, scale.b);
            ctx.fillStyle = color;
            for (const shadow of getCaptionGlow(color)) {
              ctx.shadowColor = shadow.color;
              ctx.shadowBlur = visibleFont * shadow.blurEm;
              ctx.shadowOffsetY = visibleFont * shadow.offsetEm;
              ctx.fillText(spec.displayText, 0, 0);
            }
            ctx.shadowColor = 'transparent';
          } else if (spec.shadowMode === 'neon') {
            ctx.lineWidth = Math.max(2, px / 7);
            ctx.strokeStyle = '#000000';
            ctx.lineJoin = 'round';
            ctx.strokeText(spec.displayText, 0, 0);
            ctx.shadowColor = color;
            ctx.shadowBlur = px * 0.55;
            ctx.fillStyle = color;
            ctx.fillText(spec.displayText, 0, 0);
          }

          if (spec.outlineColor) {
            if (spec.color === 'transparent') {
              ctx.shadowBlur = px * 0.04;
              ctx.shadowOffsetY = px * 0.035;
            }
            ctx.lineWidth = px * (spec.outlineWidthEm ?? 0.1);
            ctx.strokeStyle = spec.outlineColor;
            ctx.lineJoin = 'round';
            ctx.strokeText(spec.displayText, 0, 0);
          }

          ctx.fillStyle = color;
          ctx.fillText(spec.displayText, 0, 0);
          ctx.restore();
        }
        rowTop += row.height * fontPx + lineGap;
      }
      ctx.restore();
    }

    if (foreground && cue && foreground.mask.drawForeground(foreground.ctx, source, width, height)) {
      ctx.drawImage(foreground.ctx.canvas, 0, 0);
      for (const word of outlines) {
        const { color, widthEm, shadow, shadowOffsetEm, shadowBlurEm } = CAPTION_DEPTH_OUTLINE;
        const visibleFont = word.px * Math.hypot(word.transform.a, word.transform.b);
        ctx.save();
        ctx.setTransform(word.transform);
        ctx.font = word.font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = word.opacity;
        ctx.lineJoin = 'round';
        ctx.lineWidth = word.px * widthEm;
        ctx.strokeStyle = color;
        ctx.shadowColor = shadow;
        ctx.shadowOffsetY = visibleFont * shadowOffsetEm;
        ctx.shadowBlur = visibleFont * shadowBlurEm;
        ctx.strokeText(word.text, 0, 0);
        ctx.restore();
      }
    }
  };

  let lastFrameTime = trimStart;
  const drawFrame = async () => {
    if (playbackInterrupted()) {
      failExport(new Error('Video export stopped because the clip was closed or changed.'));
      return;
    }
    const time = video.currentTime;
    if (time >= trimEnd || video.ended) {
      if (recorder.state !== 'inactive') recorder.stop();
      return;
    }
    if (!foreground || time - lastFrameTime >= 1 / 32) {
      const cue = findActiveCaption(captions, time);
      try {
        let source: HTMLCanvasElement | HTMLVideoElement = video;
        if (foreground && cue) {
          // A captured frame and its matte stay together even while the source keeps playing for audio.
          source = snapshotVideo(video, foreground.source, maximumDimension);
          await foreground.mask.update(source);
          if (stopped) return;
        }
        renderFrame(source, time, cue);
        lastFrameTime = time;
      } catch {
        failExport(new Error(foreground ? 'Person masking failed during export. Try another browser or caption style.'
          : 'Could not render video for export. Try downloading again.'));
        return;
      }
    }
    const len = trimEnd - trimStart;
    onProgress(len > 0 ? Math.max(0, Math.min(100, ((time - trimStart) / len) * 100)) : 0);

    if (video.currentTime >= trimEnd || video.ended) {
      if (recorder.state !== 'inactive') recorder.stop();
    } else if (!video.paused) {
      animation = requestAnimationFrame(drawFrame);
    }
  };

  const prevMuted = video.muted;
  if (usedAiVoice && replaceOriginalAudio) {
    video.muted = true;
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      stopped = true;
      cancelAnimationFrame(animation);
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

    if (!foreground) video.currentTime = trimStart;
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
        if (foreground) {
          renderFrame(foreground.source.canvas, trimStart, findActiveCaption(captions, trimStart));
        }
        animation = requestAnimationFrame(drawFrame);
        timer = window.setInterval(() => {
          if (playbackInterrupted()) {
            failExport(new Error('Video export stopped because the clip was closed or changed.'));
          } else if (video.currentTime >= trimEnd || video.ended) {
            window.clearInterval(timer);
            if (recorder.state !== 'inactive') recorder.stop();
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
