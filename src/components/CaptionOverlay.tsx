import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import {
  CAPTION_LAYOUT,
  clampWordSpacing,
  createCaptionLayout,
  getActiveCaptionPage,
  getCaptionBlockMotion,
  getCaptionContainerSpec,
  getCaptionFrameFit,
  getCaptionPlacement,
  getCaptionWordClock,
  getPreviousCaptionPage,
  getWordVisualSpec,
  isNegativeEmphasisWord,
  resolveEffectiveEffect,
  resolveEffectiveReveal,
  usesSubjectCaptionOutline,
  type CaptionCue,
  type StyleConfig,
} from '../utils/captions';
import { CAPTION_DEPTH_OUTLINE, CAPTION_DIFFERENCE_OUTLINE, CAPTION_UNDERLINE, captionInkFillCss, captionShadowCss, captionWipeCss, getCaptionWordPaint } from '../utils/captionPaint';
import { usesContextEmphasis } from '../utils/contextLooks';
import { createHeadlineBackdropSampler, HEADLINE_WIPE_BLEED_EM, HEADLINE_WORD_PADDING } from '../utils/headlineStack';

interface CaptionOverlayProps {
  cue: CaptionCue;
  previousCue?: CaptionCue | null;
  currentTime: number;
  config: StyleConfig;
  onEdit?: (wordIndex: number) => void;
  backdropVideo?: RefObject<HTMLVideoElement | null>;
  subjectOutline?: boolean;
  ariaHidden?: boolean;
}

export function CaptionOverlay({ cue, previousCue, currentTime, config, onEdit, backdropVideo, subjectOutline, ariaHidden }: CaptionOverlayProps) {
  const overlayRef = useRef<HTMLSpanElement>(null);
  const [metrics, setMetrics] = useState({ width: 0, height: 0, fontSize: 1, fontRevision: 0 });
  const block = getCaptionBlockMotion(config.style, cue, currentTime, config.spotlightAuto ?? true);
  const fontSize = `min(calc(${config.fontSize * block.fontScale} * var(--caption-font-unit, 1px)), calc(var(--caption-max-font, 1000px) * ${block.fontScale}))`;

  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const frame = overlay?.parentElement;
    if (!overlay || !frame) return;

    const updateMetrics = () => {
      const width = frame.clientWidth;
      const height = frame.clientHeight;
      const fontSize = parseFloat(getComputedStyle(overlay).fontSize) || 1;
      setMetrics(current => current.width === width && current.height === height && current.fontSize === fontSize
        ? current : { ...current, width, height, fontSize });
    };
    const updateFonts = () => setMetrics(current => ({ ...current, fontRevision: current.fontRevision + 1 }));
    updateMetrics();
    const observer = new ResizeObserver(updateMetrics);
    observer.observe(frame);
    document.fonts.addEventListener('loadingdone', updateFonts);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', updateFonts);
    };
  }, [fontSize]);

  const safeWidth = metrics.width * CAPTION_LAYOUT.safeWidth;
  const safeWidthEm = safeWidth / metrics.fontSize;
  const measureContext = useMemo(() => document.createElement('canvas').getContext('2d'), []);
  const layout = useMemo(() => {
    if (!measureContext || !safeWidthEm) return null;
    const measureText = (text: string, font: string) => {
      measureContext.font = font;
      return measureContext.measureText(text).width / 100;
    };
    return {
      current: createCaptionLayout(cue, config, safeWidthEm, measureText),
      previous: config.pageLayout === 'stack' && previousCue
        ? createCaptionLayout(previousCue, config, safeWidthEm, measureText)
        : undefined,
    };
  }, [config, cue, previousCue, safeWidthEm, measureContext, metrics.fontRevision]);

  const clock = getCaptionWordClock(cue, currentTime);
  const page = layout && getActiveCaptionPage(layout.current, clock.index, currentTime);
  const placement = getCaptionPlacement(config);
  const headlineStack = config.style === 'st-headline-stack';
  const [backdropLight, setBackdropLight] = useState(0);
  const sampler = useMemo(() => headlineStack && backdropVideo ? createHeadlineBackdropSampler() : null, [headlineStack, backdropVideo]);
  const frameSample = Math.floor(currentTime * 8);
  useLayoutEffect(() => {
    const video = backdropVideo?.current;
    if (video && sampler) setBackdropLight(sampler(video, metrics.width, metrics.height, placement.anchor, placement.origin));
  }, [backdropVideo, sampler, frameSample, metrics.width, metrics.height, placement.anchor, placement.origin, cue]);

  const top = `${placement.anchor * 100}%`;
  const effect = resolveEffectiveEffect(config);
  const revealMode = resolveEffectiveReveal(config);
  const contextual = usesContextEmphasis(config.style, revealMode);
  const container = getCaptionContainerSpec(config.style, effect, config.accentColor);
  const previousText = layout && page && revealMode !== 'pop' && config.pageLayout === 'stack' && !headlineStack
    ? getPreviousCaptionPage(layout.current, page, layout.previous)
    : '';
  const boxWidth = page
    ? Math.max(...page.rows.map(row => row.width)) + (container.backdropColor ? 2 * CAPTION_LAYOUT.backdropPaddingX : 0)
    : 0;
  const lineGap = headlineStack ? 0 : CAPTION_LAYOUT.lineGap;
  const boxHeight = page
    ? page.rows.reduce((height, row) => height + row.height, 0)
      + lineGap * (page.rows.length - 1)
      + (container.backdropColor ? 2 * CAPTION_LAYOUT.backdropPaddingY : 0)
      + (previousText ? CAPTION_LAYOUT.previousHeight : 0)
    : 0;
  const fit = getCaptionFrameFit(
    config,
    boxWidth * metrics.fontSize,
    boxHeight * metrics.fontSize,
    metrics.width,
    metrics.height,
  );
  const overlayClass = `cap-overlay ${config.position} ${config.style}`;
  const overlayStyle = {
    top: placement.followSubject ? `var(--caption-depth-anchor, ${top})` : top,
    transform: `translateY(${-placement.origin * 100}%)`,
    fontSize,
    '--caption-fit-x': fit.x,
    '--caption-fit-y': fit.y,
    '--caption-block-scale': block.blockScale,
    '--caption-shift': `${block.shift * 100 / CAPTION_LAYOUT.safeWidth}%`,
    '--caption-origin': `${placement.origin * 100}%`,
    mixBlendMode: config.blendMode === 'difference' ? 'difference' : undefined,
  } as CSSProperties;

  const renderCaption = (outline?: typeof CAPTION_DEPTH_OUTLINE) => {
    if (!layout || !page) return null;
    const outlineOnly = Boolean(outline);
    const edit = outlineOnly ? undefined : onEdit;
    const Word = edit ? 'button' : 'span';
    const wordGap = clampWordSpacing(config.wordSpacing);
    return (
      <span className="cap-content">
        {previousText && <span className="cap-previous" style={{ maxWidth: fit.previousWidth, visibility: outlineOnly ? 'hidden' : undefined }}>{previousText}</span>}
        <span
          className={`cap-rows ${container.hasFullLineBackdrop ? 'cap-line-backdrop' : ''}`}
          style={{
            gap: `${lineGap}em`,
            width: headlineStack ? `${boxWidth}em` : undefined,
            backgroundColor: outlineOnly ? undefined : container.backdropColor ?? undefined,
            borderRadius: container.hasFullLineBackdrop ? `${container.backdropRadiusEm}em` : undefined,
          }}
        >
          {page.rows.map((row) => {
            return (
              <span
                key={`${row.words[0].index}_${Boolean(row.headline)}`}
                className="cap-row"
                data-caption-row={headlineStack ? row.headline ? 'headline' : row.align ?? 'plain' : undefined}
                style={{
                  fontSize: `${row.scale}em`, height: `${row.height / row.scale}em`, gap: `${wordGap}em`,
                  alignSelf: row.align === 'start' ? 'flex-start' : row.align === 'end' ? 'flex-end' : undefined,
                }}
              >
                {row.words.map(({ word, index, width, start, duration }) => {
                  const spec = getWordVisualSpec({
                    ...config,
                    word,
                    wordIndex: index,
                    activeWordIndex: clock.index,
                    revealMode,
                    effect,
                    cueElapsedSec: Math.max(0, currentTime - page.start),
                    cueDurationSec: Math.max(headlineStack ? 0.001 : 0.2, (headlineStack ? page.speechWindow?.end ?? page.end : page.end) - page.start),
                    wordElapsedSec: clock.elapsed,
                    wordDurationSec: duration,
                    wordIntervalSec: clock.interval,
                    wordStartSec: start,
                    backdropLight,
                    isSpotlightKey: layout.current.emphasis.has(index),
                    emphasisRole: layout.current.emphasis.get(index),
                    isHeadlineWord: row.headline || index === layout.current.headlineIndex,
                    isNegative: isNegativeEmphasisWord(word),
                    currentTimeSec: currentTime,
                  });
                  const color = outlineOnly ? 'transparent' : row.color ?? spec.color;
                  const { stroke, shadows } = outline ?? getCaptionWordPaint(spec, color);
                  const hollow = color === 'transparent';
                  const shadowList = [...shadows].reverse().map(captionShadowCss);
                  const maskBleed = headlineStack && spec.wipe !== undefined ? HEADLINE_WIPE_BLEED_EM : 0;
                  const maskImage = spec.wipe === undefined ? undefined : captionWipeCss(spec.wipe, maskBleed);
                  const inkFill = outlineOnly ? undefined : spec.inkFill;
                  const underline = outlineOnly ? undefined : spec.underline;

                  return (
                    <span key={`${cue.id}_${index}`} className="cap-word-slot" style={{ width: `${width}em` }}>
                      {!spec.isHidden && (
                        <Word
                          {...(edit && {
                            type: 'button' as const,
                            onClick: () => edit(index),
                            title: 'Edit this caption',
                            'aria-label': `Edit caption, ${word}`,
                          })}
                          data-ink-text={inkFill ? spec.displayText : undefined}
                          style={{
                            fontFamily: spec.fontCss,
                            fontWeight: spec.fontWeight,
                            fontStyle: spec.fontStyle,
                            color,
                            opacity: spec.opacity,
                            maskImage,
                            WebkitMaskImage: maskImage,
                            maskClip: maskBleed ? 'no-clip' : undefined,
                            WebkitMaskClip: maskBleed ? 'no-clip' : undefined,
                            maskPosition: maskBleed ? 'center' : undefined,
                            WebkitMaskPosition: maskBleed ? 'center' : undefined,
                            maskSize: maskBleed ? `calc(100% + ${maskBleed}em) calc(100% + ${maskBleed}em)` : undefined,
                            WebkitMaskSize: maskBleed ? `calc(100% + ${maskBleed}em) calc(100% + ${maskBleed}em)` : undefined,
                            paddingInline: headlineStack ? `${HEADLINE_WORD_PADDING}em` : undefined,
                            backgroundColor: outlineOnly ? 'transparent' : spec.backgroundColor ?? 'transparent',
                            '--caption-ink-fill': inkFill ? captionInkFillCss(color, inkFill) : undefined,
                            transform: `translateY(${spec.translateYEm}em) rotate(${spec.rotateDeg}deg) scale(${spec.scale})`,
                            textShadow: !hollow && !inkFill && shadowList.length ? shadowList.join(', ') : 'none',
                            filter: (hollow || inkFill) && shadowList.length ? shadowList.map(shadow => `drop-shadow(${shadow})`).join(' ') : undefined,
                            borderRadius: spec.borderRadiusEm == null ? undefined : `${spec.borderRadiusEm}em`,
                            WebkitTextStroke: stroke ? `${stroke.widthEm}em ${stroke.color}` : undefined,
                            paintOrder: stroke ? 'stroke fill' : undefined,
                          } as CSSProperties}
                          className={`w border-0 ${index === clock.index ? 'on' : ''}`}
                          data-emphasis={!outlineOnly && (contextual || underline) && spec.isSpotlightKey ? layout.current.emphasis.get(index) : undefined}
                        >
                          {spec.displayText}
                          {underline && <span aria-hidden="true" className="cap-word-underline" style={{
                            top: `calc(50% + ${CAPTION_UNDERLINE.offsetEm}em)`,
                            height: `${CAPTION_UNDERLINE.heightEm}em`,
                            backgroundColor: underline.color,
                            boxShadow: `0 0 .09em ${CAPTION_UNDERLINE.shadow}`,
                            clipPath: `inset(-.15em ${100 * (1 - underline.progress)}% -.15em -.15em round .08em)`,
                          }} />}
                        </Word>
                      )}
                    </span>
                  );
                })}
              </span>
            );
          })}
        </span>
      </span>
    );
  };

  return (
    <>
      <span
        ref={overlayRef}
        aria-hidden={ariaHidden}
        data-testid={onEdit ? 'caption-overlay' : undefined}
        className={overlayClass}
        style={overlayStyle}
      >
        {renderCaption()}
      </span>
      {subjectOutline && usesSubjectCaptionOutline(config) && (
        <span className={`${overlayClass} cap-depth-outline`} aria-hidden="true" style={{ ...overlayStyle, mixBlendMode: undefined }}>
          {renderCaption(CAPTION_DEPTH_OUTLINE)}
        </span>
      )}
      {config.blendMode === 'difference' && (
        <span className={`${overlayClass} cap-difference-outline`} aria-hidden="true" style={{ ...overlayStyle, mixBlendMode: undefined }}>
          {renderCaption(CAPTION_DIFFERENCE_OUTLINE)}
        </span>
      )}
    </>
  );
}
