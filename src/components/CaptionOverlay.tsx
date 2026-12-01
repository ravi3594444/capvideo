import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  CAPTION_DEPTH_OUTLINE,
  CAPTION_LAYOUT,
  clampWordSpacing,
  createCaptionLayout,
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
  type CaptionCue,
  type StyleConfig,
} from '../utils/captions';
import { usesContextEmphasis } from '../utils/contextLooks';

interface CaptionOverlayProps {
  cue: CaptionCue;
  previousCue?: CaptionCue | null;
  currentTime: number;
  config: StyleConfig;
  onEdit?: (cue: CaptionCue) => void;
  subjectOutline?: boolean;
  ariaHidden?: boolean;
}

export function CaptionOverlay({ cue, previousCue, currentTime, config, onEdit, subjectOutline, ariaHidden }: CaptionOverlayProps) {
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
  const page = layout && getActiveCaptionPage(layout.current, clock.index);
  const placement = getCaptionPlacement(config);
  const top = `${placement.anchor * 100}%`;
  const effect = resolveEffectiveEffect(config);
  const revealMode = resolveEffectiveReveal(config);
  const contextual = usesContextEmphasis(config.style, revealMode);
  const container = getCaptionContainerSpec(config.style, effect, config.accentColor);
  const previousText = layout && page && revealMode !== 'pop' && config.pageLayout === 'stack'
    ? getPreviousCaptionPage(layout.current, page, layout.previous)
    : '';
  const boxWidth = page
    ? Math.max(...page.rows.map(row => row.width)) + (container.backdropColor ? 2 * CAPTION_LAYOUT.backdropPaddingX : 0)
    : 0;
  const boxHeight = page
    ? page.rows.reduce((height, row) => height + row.height, 0)
      + CAPTION_LAYOUT.lineGap * (page.rows.length - 1)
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

  const renderCaption = (outlineOnly = false) => {
    if (!layout || !page) return null;
    const edit = outlineOnly ? undefined : onEdit;
    const Word = edit ? 'button' : 'span';
    return (
      <span className="cap-content">
        {previousText && <span className="cap-previous" style={{ maxWidth: fit.previousWidth }}>{previousText}</span>}
        <span
          className={`cap-rows ${container.hasFullLineBackdrop ? 'cap-line-backdrop' : ''}`}
          style={{
            gap: `${CAPTION_LAYOUT.lineGap}em`,
            backgroundColor: outlineOnly ? undefined : container.backdropColor ?? undefined,
            borderRadius: container.hasFullLineBackdrop ? `${container.backdropRadiusEm}em` : undefined,
          }}
        >
          {page.rows.map((row, rowIndex) => {
            const depth = getDepthRowAppearance(config, rowIndex);
            return (
              <span
                key={row.words[0].index}
                className="cap-row"
                style={{ fontSize: `${depth.scale}em`, height: `${row.height / depth.scale}em`, gap: `${clampWordSpacing(config.wordSpacing)}em` }}
              >
                {row.words.map(({ word, index, width }) => {
                  const spec = getWordVisualSpec({
                    ...config,
                    word,
                    wordIndex: index,
                    activeWordIndex: clock.index,
                    revealMode,
                    effect,
                    cueElapsedSec: Math.max(0, currentTime - page.start),
                    cueDurationSec: Math.max(0.2, page.end - page.start),
                    wordElapsedSec: clock.elapsed,
                    wordDurationSec: clock.duration,
                    isSpotlightKey: layout.current.emphasis.has(index),
                    emphasisRole: layout.current.emphasis.get(index),
                    isHeadlineWord: index === layout.current.headlineIndex,
                    isNegative: isNegativeEmphasisWord(word),
                    currentTimeSec: currentTime,
                  });
                  const color = depth.color ?? spec.color;
                  let textShadow = spec.shadowMode === 'none' ? 'none' : undefined;
                  if (contextual && spec.shadowMode === 'soft') textShadow = '0 .07em .22em #000d';
                  if (spec.shadowMode === 'neon') {
                    textShadow = `0 0 .18em ${color}, 0 0 .55em ${color}, 0 0 .08em #000`;
                  }
                  if (spec.shadowMode === 'glow') {
                    textShadow = getCaptionGlow(color).reverse().map(shadow =>
                      `0 ${shadow.offsetEm}em ${shadow.blurEm}em ${shadow.color}`).join(', ');
                  }
                  if (spec.glitchColorShift && spec.glitchDxPx) {
                    const dx = spec.glitchDxPx;
                    textShadow = `${-dx}px 0 rgba(255,45,85,0.8), ${dx}px 0 rgba(34,211,238,0.8)`;
                  }
                  const hollow = spec.color === 'transparent' && Boolean(spec.outlineColor);
                  const stroke = outlineOnly ? CAPTION_DEPTH_OUTLINE.color : spec.outlineColor;
                  const strokeWidth = outlineOnly ? CAPTION_DEPTH_OUTLINE.widthEm : spec.outlineWidthEm ?? 0.1;
                  const filter = outlineOnly
                    ? `drop-shadow(0 ${CAPTION_DEPTH_OUTLINE.shadowOffsetEm}em ${CAPTION_DEPTH_OUTLINE.shadowBlurEm}em ${CAPTION_DEPTH_OUTLINE.shadow})`
                    : hollow ? 'drop-shadow(0 .035em .04em #000b)' : undefined;

                  return (
                    <span key={`${cue.id}_${index}`} className="cap-word-slot" style={{ width: `${width}em` }}>
                      {!spec.isHidden && (
                        <Word
                          {...(edit && {
                            type: 'button' as const,
                            onClick: () => edit(cue),
                            title: 'Edit this caption',
                            'aria-label': `Edit caption, ${word}`,
                          })}
                          style={{
                            fontFamily: spec.fontCss,
                            fontWeight: spec.fontWeight,
                            fontStyle: spec.fontStyle,
                            color: outlineOnly ? 'transparent' : color,
                            opacity: spec.opacity,
                            backgroundColor: outlineOnly ? undefined : spec.backgroundColor ?? undefined,
                            transform: `translateY(${spec.translateYEm}em) rotate(${spec.rotateDeg}deg) scale(${spec.scale})`,
                            textShadow: outlineOnly || hollow ? 'none' : textShadow,
                            filter,
                            borderRadius: spec.borderRadiusEm == null ? undefined : `${spec.borderRadiusEm}em`,
                            WebkitTextStroke: stroke ? `${strokeWidth}em ${stroke}` : undefined,
                            paintOrder: stroke ? 'stroke fill' : undefined,
                          }}
                          className={`w border-0 ${index === clock.index ? 'on' : ''}`}
                          data-emphasis={!outlineOnly && contextual && spec.isSpotlightKey ? layout.current.emphasis.get(index) : undefined}
                        >
                          {spec.displayText}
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
        data-contextual={contextual || undefined}
        className={overlayClass}
        style={overlayStyle}
      >
        {renderCaption()}
      </span>
      {subjectOutline && config.style === 'st-behind-subject' && (
        <span className={`${overlayClass} cap-depth-outline`} aria-hidden="true" style={{ ...overlayStyle, mixBlendMode: undefined }}>
          {renderCaption(true)}
        </span>
      )}
    </>
  );
}
