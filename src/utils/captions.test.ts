import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOWED_STYLES } from '../lib/validation';
import { captionInkFillCss, getCaptionGlow, getCaptionWordPaint } from './captionPaint';
import {
  buildSrt,
  captionsFromSegments,
  captionsFromText,
  captionsFromWords,
  classifyDroppedFile,
  clampTextHeight,
  clampVerticalPosition,
  commitCaptionHistory,
  createCaptionHistory,
  createCaptionLayout,
  createNextCue,
  cuesToTimedTokens,
  CURATED_PRESET_PACKS,
  DEFAULT_STYLE_CONFIG,
  ENTRANCE_EFFECT_OPTIONS,
  encodeWav16kMono,
  findActiveCaption,
  findStylePreviewCaption,
  formatSec,
  formatSrtTime,
  getActiveWordIndex,
  getActiveCaptionPage,
  getCaptionWordClock,
  getCaptionWordTimings,
  getCaptionBlockMotion,
  getCaptionEmphasis,
  getCaptionFit,
  getCaptionFrameFit,
  getCaptionFontStack,
  getCaptionPlacement,
  getCaptionPresetStyle,
  getCaptionTimelineLayout,
  getDepthRowAppearance,
  getCaptionContainerSpec,
  getCaptionHeadlineIndex,
  getPreviousCaptionPage,
  getWordVisualSpec,
  getWordVerticalPadding,
  mergeCaptionWithNext,
  nudgeCaptionWordTiming,
  parseSrt,
  prepareHeadlineCues,
  prepareCaptionRenderCues,
  redoCaptionHistory,
  resolveEffectiveEffect,
  shiftCaptions,
  snapCueStartToTime,
  splitCaption,
  STYLE_PREVIEW_SAMPLE,
  storeCaptionEmphasis,
  undoCaptionHistory,
} from './captions';
import { parseStudioDraft, serializeStudioDraft } from './draftStorage';
import { DEFAULT_HEADLINE_SETTINGS } from './headlineStack';

const measureCaptionTestText = (text: string) => text.length * 0.5;

test('formatSec and formatSrtTime format timestamps accurately', () => {
  assert.equal(formatSec(12.34), '12.3s');
  assert.equal(formatSrtTime(0), '00:00:00,000');
  assert.equal(formatSrtTime(3661.25), '01:01:01,250');
  assert.equal(formatSrtTime(59.9999), '00:01:00,000');
});

test('SRT and VTT exports clip cues to the selected video range', () => {
  const cues = [
    { id: 'before', start: 1, end: 1.9, text: 'Before' },
    { id: 'opening', start: 1.8, end: 2.35, text: 'Opening phrase' },
    { id: 'closing', start: 3.7, end: 5, text: 'Closing phrase' },
    { id: 'after', start: 4.3, end: 5.2, text: 'After' },
  ];
  assert.equal(buildSrt(cues, 2, 4), [
    '1\n00:00:00,000 --> 00:00:00,350\nOpening phrase\n',
    '2\n00:00:01,700 --> 00:00:02,000\nClosing phrase\n',
  ].join('\n'));
  assert.equal(buildVtt(cues, 2, 4), [
    'WEBVTT',
    '00:00:00.000 --> 00:00:00.350\nOpening phrase',
    '00:00:01.700 --> 00:00:02.000\nClosing phrase\n',
  ].join('\n\n'));
});

test('buildSrt and parseSrt round-trip with trim offset', () => {
  const cues = [
    { id: 'c1', start: 5.0, end: 7.5, text: 'Hello creator world' },
    { id: 'c2', start: 8.0, end: 10.2, text: 'Captions without watermarks' },
    { id: 'c3', start: 11.0, end: 12.0, text: '   ' },
  ];
  const srt = buildSrt(cues, 5.0);
  assert.match(srt, /00:00:00,000 --> 00:00:02,500/);
  assert.match(srt, /00:00:03,000 --> 00:00:05,200/);
  assert.doesNotMatch(srt, /^3$/m);

  const reParsed = parseSrt(srt, 5.0);
  assert.equal(reParsed.length, 2);
  assert.equal(reParsed[0].start, 5);
  assert.equal(reParsed[0].end, 7.5);
  assert.equal(reParsed[0].text, 'Hello creator world');
});

test('captionsFromWords groups words into 5-word cues inside trim window', () => {
  const words = [
    { word: 'skipped', start: 0.1, end: 0.4 },
    { punctuated_word: 'One', start: 1.0, end: 1.2 },
    { punctuated_word: 'two', start: 1.3, end: 1.5 },
    { punctuated_word: 'three', start: 1.6, end: 1.8 },
    { punctuated_word: 'four', start: 1.9, end: 2.1 },
    { punctuated_word: 'five', start: 2.2, end: 2.4 },
    { punctuated_word: 'six.', start: 2.5, end: 2.8 },
  ];
  const cues = captionsFromWords(words, 0, 1.0, 5.0);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'One two three four five');
  assert.equal(cues[1].text, 'six.');
});

test('spoken emphasis uses uneven source timings after regrouping, splitting and reloading', () => {
  const [cue] = captionsFromWords([
    { word: 'Make', start: 0.12, end: 0.2 },
    { word: 'it', start: 0.22, end: 0.33 },
    { word: 'count', start: 0.96, end: 1.43 },
  ]);
  assert.equal(getActiveWordIndex(cue, 0.85), 1);
  assert.equal(getActiveWordIndex(cue, 0.97), 2);
  assert.equal(getActiveWordIndex({ ...cue, wordTiming: undefined }, 0.85), 1);
  assert.equal(getActiveWordIndex({ ...cue, wordTiming: undefined }, 0.93), 1);
  assert.equal(getActiveWordIndex({ ...cue, text: 'Make it worthwhile' }, 0.85), 1);
  assert.equal(getActiveWordIndex({ ...cue, text: 'Make it worthwhile' }, 0.97), 2);
  assert.equal(getActiveWordIndex(regroupCaptionsSmart([cue], '3')[0], 0.97), 2);
  const [, tail] = splitCaption(cue)!;
  assert.equal(tail.start, 0.96);
  assert.ok(Math.abs(getCaptionWordClock(tail, 1).elapsed - 0.04) < 0.001);
  const draft = parseStudioDraft(JSON.stringify({ captions: [cue] }))!;
  assert.equal(getActiveWordIndex(draft.captions[0], 0.97), 2);
});

test('caption corrections keep measured anchors and time added words within their local gaps', () => {
  const [cue] = captionsFromWords([
    { word: 'First', start: 0.15, end: 0.3 },
    { word: 'really', start: 0.32, end: 0.4 },
    { word: 'verify', start: 0.71, end: 0.95 },
    { word: 'result', start: 1.05, end: 1.36 },
  ]);
  const corrected = { ...cue, text: 'First, verify the result.' };
  const draft = parseStudioDraft(JSON.stringify({ captions: [corrected] }))!;
  const [restored] = draft.captions;
  assert.deepEqual(restored.wordTiming, cue.wordTiming);
  const times = cuesToTimedTokens([restored]).map(({ text, start, end }) => [text, start.toFixed(2), end.toFixed(2)]);
  assert.deepEqual(times, [
    ['First,', '0.15', '0.30'],
    ['verify', '0.71', '0.95'],
    ['the', '0.95', '1.05'],
    ['result.', '1.05', '1.36'],
  ]);
  assert.equal(getActiveWordIndex(restored, 0.64), 0);
  assert.equal(getActiveWordIndex(restored, 0.76), 1);
  assert.equal(getActiveWordIndex(restored, 1), 2);
  assert.equal(getActiveWordIndex(restored, 1.1), 3);
});

test('a short misheard span is divided without moving the timing of neighboring words', () => {
  const [cue] = captionsFromWords([
    { word: 'Press', start: 0.1, end: 0.4 },
    { word: 'onthe', start: 0.4, end: 0.75 },
    { word: 'button', start: 0.75, end: 1.28 },
  ]);
  const corrected = { ...cue, text: 'Press on the button' };
  const times = cuesToTimedTokens([corrected]).map(({ text, start }) => [text, start.toFixed(3)]);
  assert.deepEqual(times, [['Press', '0.100'], ['on', '0.400'], ['the', '0.575'], ['button', '0.750']]);
  assert.equal(getActiveWordIndex(corrected, 0.55), 1);
  assert.equal(getActiveWordIndex(corrected, 0.61), 2);
});

test('word timing adjustments store only the chosen edge and stay inside adjacent words', () => {
  const [cue] = captionsFromWords([
    { word: 'Watch', start: 1, end: 1.15 },
    { word: 'that', start: 1.3, end: 1.55 },
    { word: 'jump', start: 1.62, end: 1.88 },
  ]);
  assert.equal(nudgeCaptionWordTiming(cue, 0, 'start', -0.05), undefined);
  const adjusted = { ...cue, wordTiming: nudgeCaptionWordTiming(cue, 1, 'start', -0.05) };
  const timing = getCaptionWordTimings(adjusted);
  assert.deepEqual(timing[0], getCaptionWordTimings(cue)[0]);
  assert.equal(timing[1].start.toFixed(2), '1.25');
  assert.equal(timing[1].end.toFixed(2), '1.55');
  assert.deepEqual(timing[2], getCaptionWordTimings(cue)[2]);
  const restricted = { ...adjusted, wordTiming: nudgeCaptionWordTiming(adjusted, 1, 'end', 1) };
  assert.equal(getCaptionWordTimings(restricted)[1].end.toFixed(2), '1.62');
  assert.equal(nudgeCaptionWordTiming(restricted, 1, 'end', 0.05), undefined);
});

test('captionsFromSegments and captionsFromText split long lines cleanly', () => {
  const segCues = captionsFromSegments(
    [{ text: 'one two three four five six seven', start: 2, end: 6 }],
    0,
    0,
    10
  );
  assert.equal(segCues.length, 2);
  assert.equal(segCues[0].text, 'one two three four five');
  assert.equal(segCues[1].text, 'six seven');

  const txtCues = captionsFromText('alpha beta gamma delta epsilon zeta', 1, 5);
  assert.equal(txtCues.length, 2);
});

test('findActiveCaption, getActiveWordIndex, and splitCaption behave deterministically', () => {
  const cues = [
    { id: '1', start: 1, end: 3, text: 'Alpha beta gamma delta' },
    { id: '2', start: 4, end: 6, text: 'Epsilon' },
  ];
  assert.equal(findActiveCaption(cues, 0.5), null);
  assert.equal(findActiveCaption(cues, 1.6)?.id, '1');
  assert.equal(getActiveWordIndex(cues[0], 1.1), 0);
  assert.equal(getActiveWordIndex(cues[0], 2.9), 3);

  const split = splitCaption(cues[0]);
  assert.ok(split);
  assert.equal(split[0].text, 'Alpha beta');
  assert.equal(split[1].text, 'gamma delta');
  assert.equal(splitCaption(cues[1]), null);
});

test('shiftCaptions nudges timings safely and mergeCaptionWithNext combines adjacent cues', () => {
  const cues = [
    { id: 'a', start: 0.2, end: 1.2, text: 'First line' },
    { id: 'b', start: 1.4, end: 2.6, text: 'second line' },
  ];
  const shiftedForward = shiftCaptions(cues, 0.5, 3.0);
  assert.equal(shiftedForward[0].start, 0.7);
  assert.equal(shiftedForward[1].end, 3.0);

  const shiftedBack = shiftCaptions(cues, -1.0);
  assert.equal(shiftedBack[0].start, 0);
  assert.equal(shiftedBack[0].end, 1.0);

  const merged = mergeCaptionWithNext(cues, 'a');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].start, 0.2);
  assert.equal(merged[0].end, 2.6);
  assert.equal(merged[0].text, 'First line second line');
});

test('encodeWav16kMono produces valid RIFF WAVE header', async () => {
  const blob = encodeWav16kMono(new Float32Array([0, 0.5, -0.5, 0]));
  assert.equal(blob.type, 'audio/wav');
  assert.equal(blob.size, 44 + 8);
  const buf = new Uint8Array(await blob.arrayBuffer());
  assert.equal(String.fromCharCode(...buf.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...buf.slice(8, 12)), 'WAVE');
});

test('CaptionHistory commits, deduplicates, undoes, redoes, and caps history', () => {
  const initial = [{ id: '1', start: 0, end: 1, text: 'Hello' }];
  let state = createCaptionHistory(initial);
  assert.equal(commitCaptionHistory(state, initial), state);

  state = commitCaptionHistory(state, [{ id: '1', start: 0, end: 1, text: 'Hello world' }]);
  state = commitCaptionHistory(state, [{ id: '1', start: 0, end: 1, text: 'Final' }], 2);
  state = commitCaptionHistory(state, [{ id: '1', start: 0, end: 1, text: 'Overflow' }], 2);
  assert.equal(state.past.length, 2);
  assert.equal(state.present[0].text, 'Overflow');

  state = undoCaptionHistory(state);
  assert.equal(state.present[0].text, 'Final');
  assert.equal(state.future.length, 1);

  state = redoCaptionHistory(state);
  assert.equal(state.present[0].text, 'Overflow');
  assert.equal(state.future.length, 0);
});

test('classifyDroppedFile distinguishes video, srt, and unsupported files', () => {
  assert.equal(classifyDroppedFile({ name: 'reel.mp4', type: 'video/mp4' }), 'video');
  assert.equal(classifyDroppedFile({ name: 'clip.WEBM', type: '' }), 'video');
  assert.equal(classifyDroppedFile({ name: 'captions.srt', type: 'text/plain' }), 'srt');
  assert.equal(classifyDroppedFile({ name: 'photo.png', type: 'image/png' }), 'unsupported');
});

test('parseStudioDraft validates and sanitizes corrupted or malformed drafts', () => {
  assert.equal(parseStudioDraft(null), null);
  assert.equal(parseStudioDraft('{bad json'), null);

  const validRaw = serializeStudioDraft({
    projectTitle: 'My Launch Clip',
    aspect: 'r11',
    language: 'es-ES',
    loopClip: true,
    styleConfig: { ...DEFAULT_STYLE_CONFIG, fontSize: 99, accentColor: 'not-hex' },
    captions: [{ id: 'c1', start: -2, end: 0, text: 'Hola creators' }],
    updatedAt: 123456,
  });
  const parsed = parseStudioDraft(validRaw);
  assert.ok(parsed);
  assert.equal(parsed.projectTitle, 'My Launch Clip');
  assert.equal(parsed.aspect, 'r11');
  assert.equal(parsed.loopClip, true);
  assert.equal(parsed.styleConfig.fontSize, 38);
  assert.equal(parsed.styleConfig.accentColor, DEFAULT_STYLE_CONFIG.accentColor);
  assert.equal(parsed.captions[0].start, 0);
  assert.equal(parsed.captions[0].end, 0.1);
});

test('createNextCue and snapCueStartToTime advance sequentially and snap cleanly', () => {
  const existing = [{ id: 'c1', start: 0.2, end: 2.2, text: 'First' }];
  const appended = createNextCue(existing, 0, 0, 10, false);
  assert.ok(appended);
  assert.equal(appended.start, 2.2);
  assert.equal(appended.end, 4.2);

  const snapped = snapCueStartToTime(existing[0], 5.4, 8.0);
  assert.equal(snapped.start, 5.4);
  assert.equal(snapped.end, 7.4);

  const snappedAtEnd = snapCueStartToTime(existing[0], 7.96, 8.0);
  assert.equal(snappedAtEnd.start, 7.8);
  assert.equal(snappedAtEnd.end, 8.0);
});

test('splitCaption keeps short cues inside their original timing', () => {
  const cue = { id: 'short', start: 6.8, end: 7, text: 'Two words' };
  const split = splitCaption(cue);
  assert.ok(split);
  assert.equal(split[0].start, cue.start);
  assert.equal(split[0].end, split[1].start);
  assert.equal(split[1].end, cue.end);
});

test('createNextCue places video captions in available gaps within the trim', () => {
  const existing = [
    { id: 'later', start: 3.65, end: 5.5, text: 'Later' },
    { id: 'earlier', start: 0, end: 2.2, text: 'Earlier' },
    { id: 'overlap', start: 1.5, end: 2.8, text: 'Overlapping' },
  ];
  const gap = createNextCue(existing, 2.6, 1, 7, true, 5);
  assert.ok(gap);
  assert.equal(gap.start, 2.8);
  assert.equal(gap.end, 3.65);

  const tail = createNextCue(existing, 7, 1, 7, true, 6.4);
  assert.ok(tail);
  assert.ok(Math.abs(tail.start - 6.2) < 1e-9);
  assert.equal(tail.end, 6.4);

  const full = [...existing, { id: 'middle', start: 2.8, end: 3.65, text: 'Middle' }];
  assert.equal(createNextCue(full, 0, 1, 7, true, 5.5), null);
});

test('curated headline, outline, and label treatments resolve from saved style settings', () => {
  const settings = (id: string) => ({ ...DEFAULT_STYLE_CONFIG, ...CURATED_PRESET_PACKS.find(pack => pack.id === id)?.apply });
  const cue = { id: 'headline', start: 0, end: 2, text: 'Make every word count.', keyWords: ['word'] };
  const words = cue.text.split(' ');
  const headline = settings('pack-headline-beat');
  const index = getCaptionHeadlineIndex(cue, words, headline.style, headline.effect ?? 'none');
  const layout = createCaptionLayout(cue, headline, 30, measureCaptionTestText);
  assert.equal(index, 2);
  assert.equal(layout.headlineIndex, index);
  assert.deepEqual(layout.pages.flatMap(page => page.rows.flatMap(row => row.words.map(item => item.word))), words);
  assert.ok(layout.pages.every(page => page.rows.length <= 2));
  const comic = settings('pack-comic-beat');
  const comicWord = getWordVisualSpec({ ...comic, word: 'word', wordIndex: 2, activeWordIndex: 2, isSpotlightKey: true });
  assert.equal(comicWord.shadowMode, 'outline');
  assert.equal(comicWord.displayText, 'word');
  assert.equal(comicWord.color, '#e5c6ff');
  const label = settings('pack-white-label');
  assert.equal(getCaptionContainerSpec(label.style, label.effect, label.accentColor).backdropColor, '#f9f8f6');
});

test('featured preset settings use existing saved styles and create distinct caption treatments', () => {
  assert.equal(new Set(CURATED_PRESET_PACKS.map(pack => pack.id)).size, CURATED_PRESET_PACKS.length);
  assert.ok(CURATED_PRESET_PACKS.every(pack => pack.apply.style && ALLOWED_STYLES.includes(pack.apply.style)));
  const featured = CURATED_PRESET_PACKS.filter(pack => pack.featured);
  assert.equal(featured.length, 5);
  assert.equal(new Set(featured.map(pack => pack.intent)).size, 4);

  const config = (id: string) => ({ ...DEFAULT_STYLE_CONFIG, ...CURATED_PRESET_PACKS.find(pack => pack.id === id)?.apply });
  const broadcast = config('pack-broadcast');
  const conversation = config('pack-conversation');
  assert.equal(getCaptionContainerSpec(broadcast.style, broadcast.effect, broadcast.accentColor).backdropColor, '#161a22e6');
  assert.equal(getCaptionContainerSpec(conversation.style, conversation.effect, conversation.accentColor).backdropColor, '#104a44e6');

  const beat = { word: 'spoken', wordIndex: 1, activeWordIndex: 1 };
  const press = config('pack-press-card');
  const pressPlate = getCaptionContainerSpec(press.style, press.effect, press.accentColor);
  assert.equal(pressPlate.backdropColor, '#f5e9d4');
  assert.equal(pressPlate.backdropRadiusEm, 0.12);
  assert.equal(getWordVisualSpec({ ...press, ...beat }).color, '#171214');

  const signalPill = getWordVisualSpec({ ...config('pack-signal-highlight'), ...beat });
  assert.equal(signalPill.backgroundColor, '#ffdc75');
  assert.equal(signalPill.borderRadiusEm, 0.5);
  assert.equal(getWordVisualSpec({ ...config('pack-heavy-outline'), ...beat }).shadowMode, 'heavy-outline');

  const fieldNotes = config('pack-field-notes');
  assert.equal(getCaptionContainerSpec(fieldNotes.style, fieldNotes.effect, fieldNotes.accentColor).backdropColor, '#4a261be6');
  const typing = getWordVisualSpec({ ...fieldNotes, ...beat, cueElapsedSec: 0.04 });
  assert.match(typing.fontCss, /JetBrains Mono/);
  assert.equal(typing.displayText, 'spoken');
  assert.ok(typing.wipe !== undefined && typing.wipe < 0.5);

  const softAccent = config('pack-candy-wave');
  const key = getWordVisualSpec({ ...softAccent, ...beat, isSpotlightKey: true });
  const support = getWordVisualSpec({ ...softAccent, ...beat, wordIndex: 0 });
  assert.equal(key.color, '#ffd6ad');
  assert.equal(support.color, '#ffffff');
  assert.equal(key.backgroundColor, null);

  const typeRemix = config('pack-type-remix');
  const baseBeat = getWordVisualSpec({ ...typeRemix, ...beat, wordIndex: 0 });
  const monoBeat = getWordVisualSpec({ ...typeRemix, ...beat, word: '42%', isSpotlightKey: true, emphasisRole: 'number' });
  const serifBeat = getWordVisualSpec({ ...typeRemix, ...beat, wordIndex: 2, activeWordIndex: 2, isSpotlightKey: true });
  assert.equal(baseBeat.fontCss, getCaptionFontStack(typeRemix.fontFamily));
  assert.equal(monoBeat.displayText, '42%');
  assert.match(monoBeat.fontCss, /JetBrains Mono/);
  assert.equal(serifBeat.fontStyle, 'italic');
  assert.match(serifBeat.fontCss, /Playfair Display/);
});

test('getWordVisualSpec supports zero-background minimal and keeps key-word font accents', () => {
  const minimal = getWordVisualSpec({
    style: 'st-minimal',
    fontFamily: 'system',
    word: 'clean',
    wordIndex: 0,
    activeWordIndex: 0,
    accentColor: '#ffd60a',
  });
  assert.equal(minimal.backgroundColor, null);
  assert.equal(minimal.scale, 1);
  assert.match(minimal.fontCss, /system-ui/);

  const inactiveSwitch = getWordVisualSpec({
    style: 'st-font-switch',
    fontFamily: 'manrope',
    word: 'watch',
    wordIndex: 0,
    activeWordIndex: 1,
    accentColor: '#22d3ee',
  });
  const activeSwitch = getWordVisualSpec({
    style: 'st-font-switch',
    fontFamily: 'manrope',
    word: 'this',
    wordIndex: 1,
    activeWordIndex: 1,
    accentColor: '#22d3ee',
    isSpotlightKey: true,
  });
  assert.match(inactiveSwitch.fontCss, /Manrope/);
  assert.equal(inactiveSwitch.fontStyle, 'normal');
  assert.match(activeSwitch.fontCss, /Playfair Display/);
  assert.equal(activeSwitch.fontStyle, 'italic');
  assert.equal(activeSwitch.color, '#22d3ee');
  assert.equal(activeSwitch.backgroundColor, null);

  const activeSnap = getWordVisualSpec({
    style: 'st-font-snap',
    fontFamily: 'manrope',
    word: 'now',
    wordIndex: 2,
    activeWordIndex: 2,
    accentColor: '#ffd60a',
    isSpotlightKey: true,
  });
  assert.match(activeSnap.fontCss, /Oswald/);
  assert.equal(activeSnap.displayText, 'NOW');

  const cinemaContainer = getCaptionContainerSpec('st-cinema');
  assert.equal(cinemaContainer.hasFullLineBackdrop, true);
  assert.ok(cinemaContainer.backdropColor);
});

import {
  buildPlainTranscript,
  buildVtt,
  clampWordSpacing,
  extractAutoKeyWords,
  findPreviousCaption,
  isNegativeEmphasisWord,
  isWordSpotlightKey,
  regroupCaptionsSmart,
  removeFillerWordsFromCues,
  toggleCueKeyWord,
} from './captions';

test('regroupCaptionsSmart enforces break rules for numbers, titles, sentences, and pause hold', () => {
  const input = [
    {
      id: 'r1',
      start: 0,
      end: 3.6,
      text: 'Do three push-ups with Dr. Smith today. It will work great!',
    },
    {
      id: 'r2',
      start: 6.0,
      end: 7.0,
      text: 'Done fast',
    },
  ];
  const regrouped = regroupCaptionsSmart(input, '2', 0.8);
  assert.ok(regrouped.length >= 3);
  // Sentence boundary "." forces break cleanly between sentences
  const sentenceBreakIdx = regrouped.findIndex((c) => c.text.includes('today.'));
  assert.ok(sentenceBreakIdx >= 0);
  assert.ok(!regrouped[sentenceBreakIdx].text.includes('It will'));
  // Title "Dr." stays bound with "Smith"
  assert.ok(regrouped.some((c) => c.text.includes('Dr. Smith')));
  // Number "three" stays bound with "push-ups"
  assert.ok(regrouped.some((c) => c.text.includes('three push-ups')));
  // Weak word "will" is not left stranded at end of a multi-word page
  assert.ok(!regrouped.some((c) => /\bwill$/i.test(c.text.trim())));
  // Pause hold extends short caption end safely without overlapping next cue at 6.0s
  const lastBeforeGap = regrouped[regrouped.length - 2];
  assert.ok(lastBeforeGap.end < 6.0);
});

test('Spotlight auto key words highlight numbers, prices, entities, negative words, and support manual toggle', () => {
  const cue = { id: 'k1', start: 0, end: 2, text: 'Save $49 in Tokyo never stop' };
  const auto = extractAutoKeyWords(cue.text);
  assert.ok(auto.includes('$49'));
  assert.ok(auto.includes('tokyo'));
  assert.ok(auto.includes('never'));
  assert.equal(isNegativeEmphasisWord('never'), true);
  assert.equal(isWordSpotlightKey('$49', cue, true), true);

  const toggledOff = toggleCueKeyWord(cue, '$49', true);
  assert.equal(isWordSpotlightKey('$49', toggledOff, true), false);

  const toggledOn = toggleCueKeyWord(toggledOff, 'Save', true);
  assert.equal(isWordSpotlightKey('Save', toggledOn, true), true);
});

test('emphasis ranks short hooks, skips hesitations, and pulses only on the selected beat', () => {
  assert.deepEqual(extractAutoKeyWords('Eee umm like'), []);
  assert.deepEqual(extractAutoKeyWords('Make it count.'), ['count']);
  assert.deepEqual(extractAutoKeyWords('Only ₹499 today.'), ['₹499']);
  assert.deepEqual(extractAutoKeyWords('Speed vs quality').sort(), ['quality', 'speed']);
  const settings = {
    ...DEFAULT_STYLE_CONFIG,
    effect: 'scaleUp' as const,
    word: 'count',
    wordIndex: 2,
    activeWordIndex: 2,
    wordDurationSec: 0.4,
    cueElapsedSec: 0.8,
  };
  const settled = getWordVisualSpec({ ...settings, isSpotlightKey: true, wordElapsedSec: 0.37 });
  const peak = getWordVisualSpec({ ...settings, isSpotlightKey: true, wordElapsedSec: 0.07 });
  const ordinary = getWordVisualSpec({ ...settings, isSpotlightKey: false, wordElapsedSec: 0.07 });
  assert.ok(peak.scale > settled.scale);
  assert.ok(peak.scale <= 1.06);
  assert.equal(ordinary.scale, settled.scale);
  assert.equal(getCaptionHeadlineIndex({ id: 'plain', start: 0, end: 1, text: 'Make it count.', keyWords: [] }, ['Make', 'it', 'count.'], 'st-minimal', 'scaleUp'), -1);
});

test('calm captions emphasize with color or a keyword tag without enlarging the text', () => {
  const look = (id: string) => ({ ...DEFAULT_STYLE_CONFIG, ...CURATED_PRESET_PACKS.find(pack => pack.id === id)?.apply });
  const beat = { word: 'count', wordIndex: 2, activeWordIndex: 2, wordElapsedSec: 0.07, isSpotlightKey: true };
  const accent = look('pack-color-spotlight');
  const colored = getWordVisualSpec({ ...accent, ...beat });
  assert.equal(colored.color, '#bcf57a');
  assert.equal(colored.scale, 1);
  assert.equal(colored.backgroundColor, null);
  const tag = look('pack-lavender-note');
  assert.equal(getWordVisualSpec({ ...tag, ...beat }).backgroundColor, '#d3c1fd');
  const ordinaryWord = getWordVisualSpec({ ...tag, ...beat, isSpotlightKey: false });
  assert.equal(ordinaryWord.color, '#ffffff');
  assert.equal(ordinaryWord.backgroundColor, null);
});

test('removeFillerWordsFromCues, buildVtt, buildPlainTranscript, and two-axis animations work cleanly', () => {
  const cleaned = removeFillerWordsFromCues([
    { id: 'f1', start: 0, end: 2, text: 'Um hello, uh watch this!' },
    { id: 'f2', start: 2, end: 3, text: 'um' },
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].text, 'hello, watch this!');

  const vtt = buildVtt(cleaned, 0);
  assert.match(vtt, /^WEBVTT/);
  assert.match(vtt, /00:00:00\.000 --> 00:00:02\.000/);
  assert.equal(buildPlainTranscript(cleaned), 'hello, watch this!');

  const popHidden = getWordVisualSpec({
    style: 'st-pop',
    word: 'wait',
    wordIndex: 0,
    activeWordIndex: 1,
    accentColor: '#ffd60a',
    revealMode: 'pop',
    effect: 'glitch',
    currentTimeSec: 0.4,
  });
  assert.equal(popHidden.isHidden, true);

  const spotlightColor = getWordVisualSpec({
    style: 'st-font-switch',
    word: '$99',
    wordIndex: 0,
    activeWordIndex: 2,
    accentColor: '#22d3ee',
    revealMode: 'spotlight',
    effect: 'none',
    isSpotlightKey: true,
  });
  assert.equal(spotlightColor.scale, 1);
  assert.equal(spotlightColor.color, '#22d3ee');

  const prev = findPreviousCaption(
    [
      { id: 'p1', start: 0, end: 1.5, text: 'Line one' },
      { id: 'p2', start: 1.6, end: 3.0, text: 'Line two' },
    ],
    { id: 'p2', start: 1.6, end: 3.0, text: 'Line two' }
  );
  assert.equal(prev?.id, 'p1');
});

test('clampWordSpacing bounds values and parseStudioDraft persists wordSpacing cleanly', () => {
  assert.equal(clampWordSpacing(undefined), 0.26);
  assert.equal(clampWordSpacing(-1), 0.06);
  assert.equal(clampWordSpacing(2.5), 0.9);
  assert.equal(clampWordSpacing(0.484), 0.48);

  const parsed = parseStudioDraft(
    JSON.stringify({
      projectTitle: 'Spacing Test',
      aspect: 'r916',
      language: 'en-US',
      loopClip: false,
      styleConfig: { ...DEFAULT_STYLE_CONFIG, wordSpacing: 0.64 },
      captions: [{ id: 'c1', start: 0, end: 1.2, text: 'Wide gap' }],
      updatedAt: 1000,
    })
  );
  assert.ok(parsed);
  assert.equal(parsed?.styleConfig.wordSpacing, 0.64);
});





test('custom text height fits without changing width and caption placement stays within safe margins', () => {
  assert.equal(clampTextHeight(undefined), 100);
  assert.equal(clampTextHeight(220), 180);
  assert.equal(clampVerticalPosition(-10), 0);
  assert.equal(clampVerticalPosition(NaN), undefined);
  assert.deepEqual(getCaptionFit(100, 80, 160, 100, 1.8), { x: 1, y: 1.25 });
  assert.deepEqual(getCaptionFit(200, 80, 100, 100, 0.6), { x: 0.5, y: 0.3 });
  assert.deepEqual(getCaptionPlacement({ position: 'pos-centre' }), { anchor: 0.5, origin: 0.5, safeHeight: 0.92 });
  assert.deepEqual(getCaptionPlacement({ position: 'pos-bottom', verticalPosition: 0 }), { anchor: 0.06, origin: 0, safeHeight: 0.88 });
  assert.deepEqual(getCaptionPlacement({ position: 'pos-centre', verticalPosition: 100 }), { anchor: 0.94, origin: 1, safeHeight: 0.88 });

  const draft = parseStudioDraft(JSON.stringify({
    styleConfig: { ...DEFAULT_STYLE_CONFIG, textHeight: 155, verticalPosition: 0 }, captions: [],
  }));
  assert.equal(draft?.styleConfig.textHeight, 155);
  assert.equal(draft?.styleConfig.verticalPosition, 0);
  const legacy = parseStudioDraft(JSON.stringify({ styleConfig: DEFAULT_STYLE_CONFIG, captions: [] }));
  assert.equal(legacy?.styleConfig.textHeight, 100);
  assert.equal(legacy?.styleConfig.verticalPosition, undefined);
});

test('style preview selects a nearby caption outside timed playback', () => {
  const opening = { id: 'one', start: 1, end: 2, text: 'Opening caption' };
  const closing = { id: 'two', start: 4, end: 5, text: 'Closing caption' };
  const blank = { id: 'blank', start: 2, end: 4, text: '   ' };
  const cues = [closing, opening, blank];
  assert.equal(findStylePreviewCaption(cues, 0), opening);
  assert.equal(findStylePreviewCaption(cues, 1.5), opening);
  assert.equal(findStylePreviewCaption(cues, 3.75), closing);
  assert.equal(findStylePreviewCaption(cues, 5), closing);
  assert.equal(findStylePreviewCaption([blank], 3), STYLE_PREVIEW_SAMPLE);
  assert.equal(findActiveCaption(cues, 5), null);
});

test('the font picker overrides single-font styles and keeps font-switch accents', () => {
  const word = { word: 'Hello', wordIndex: 0, activeWordIndex: 0, accentColor: '#ffd60a' };
  for (const style of ['st-behind-subject', 'st-editorial', 'st-typewriter', 'st-hormozi'] as const) {
    const chosen = getWordVisualSpec({ ...word, style, fontFamily: 'system' });
    assert.equal(chosen.fontCss, getCaptionFontStack('system'));
  }
  assert.equal(getWordVisualSpec({ ...word, style: 'st-editorial' }).fontCss, getCaptionFontStack('editorial'));
  assert.equal(getWordVisualSpec({ ...word, style: 'st-font-switch', fontFamily: 'mono', isSpotlightKey: true }).fontCss, getCaptionFontStack('editorial'));
  assert.equal(getWordVisualSpec({ ...word, style: 'st-font-switch', fontFamily: 'mono', activeWordIndex: 1 }).fontCss, getCaptionFontStack('mono'));
});

test('timeline separates overlapping clips and selects the newest active line', () => {
  const first = { id: 'one', start: 0.5, end: 3, text: 'First line' };
  const second = { id: 'two', start: 1.25, end: 2, text: 'Second line' };
  const third = { id: 'three', start: 2.5, end: 4, text: 'Third line' };
  const short = { id: 'tail', start: 4.99, end: 5, text: 'End' };
  const cues = [first, second, third, short];
  const { clips, laneCount } = getCaptionTimelineLayout(cues, 5);
  assert.equal(laneCount, 2);
  assert.deepEqual(clips.map(clip => clip.lane), [0, 1, 1, 0]);
  assert.equal(clips.at(-1)!.left + clips.at(-1)!.width, 100);
  assert.equal(findActiveCaption(cues, 1.5), second);
  assert.equal(findActiveCaption(cues, 2.2), first);
  assert.equal(findStylePreviewCaption(cues, 2.75), third);
});

test('animated words reserve room above and below their line', () => {
  assert.deepEqual(getWordVerticalPadding(120, 30, 1, 0, 0), { above: 0, below: 0 });
  assert.deepEqual(getWordVerticalPadding(120, 32, 1.5, -4, 0), { above: 12, below: 4 });
  const rotated = getWordVerticalPadding(120, 30, 1, 4, -8);
  assert(rotated.above > 0 && rotated.below > rotated.above);
});

test('depth captions drift as a large, two-tone stack and hero motion follows a marked word', () => {
  const cue = { id: 'test', text: 'Captions behind subjects', keyWords: ['behind'], start: 0, end: 3 };
  const config = { ...DEFAULT_STYLE_CONFIG, style: 'st-behind-subject' as const };
  const { pages: [{ rows }] } = createCaptionLayout(cue, config, 20, measureCaptionTestText);
  assert.deepEqual(rows.map(row => row.words.map(({ word }) => word)), [['Captions'], ['behind', 'subjects']]);
  assert.equal(getDepthRowAppearance({ ...config, accentColor: '#e7fa69', revealMode: 'flash' }, 1).color, '#e7fa69');
  const start = getCaptionBlockMotion(config.style, cue, 0);
  const end = getCaptionBlockMotion(config.style, cue, 3);
  assert.ok(start.fontScale > 1.5);
  assert.ok(start.shift > 0 && end.shift < 0);
  assert.equal(getCaptionBlockMotion('st-hero-moment', cue, 0.2).blockScale, 1);
  const peak = getCaptionBlockMotion('st-hero-moment', cue, 1.18).blockScale;
  assert.ok(peak > 1.18 && peak <= 1.22);
  assert.equal(getCaptionBlockMotion('st-hero-moment', cue, 2.18).blockScale, 1);
  const heroFit = getCaptionFrameFit({ ...config, style: 'st-hero-moment' }, 290, 91, 300, 534);
  assert.ok(290 * heroFit.x * peak <= 300 * 0.88 + 0.001);
  const depthFit = getCaptionFrameFit(config, 290, 91, 300, 534);
  assert.ok(290 * depthFit.x / 2 + 300 * 0.05 <= 300 * 0.44 + 0.001);
  assert.equal(getCaptionPlacement({ ...config, position: 'pos-centre' }).followSubject, true);
  assert.equal(getCaptionPlacement({ ...config, position: 'pos-centre', verticalPosition: 20 }).followSubject, undefined);
});

test('long cues turn into timed phrases of at most two rows, with a compact tail', () => {
  const cue = { id: 'long', start: 2, end: 11, text: 'One two three four five six seven eight nine' };
  const layout = createCaptionLayout(cue, DEFAULT_STYLE_CONFIG, 4, measureCaptionTestText);
  assert.deepEqual(layout.pages.map(page => [page.start, page.end]), [[2, 5], [5, 9], [9, 11]]);
  assert.deepEqual(layout.pages.map(page => page.rows.flatMap(row => row.words.map(item => item.word))), [
    ['One', 'two', 'three'], ['four', 'five', 'six', 'seven'], ['eight', 'nine'],
  ]);
  assert.ok(layout.pages.every(page => page.rows.length === 2));
  assert.equal(getActiveCaptionPage(layout, getActiveWordIndex(cue, 8.8)), layout.pages[1]);
});

test('line breaks keep short phrases together and dense captions get an extra page', () => {
  const cue = { id: 'phrases', start: 2, end: 6, text: 'Hold on for a moment.' };
  const config = { ...DEFAULT_STYLE_CONFIG, style: 'st-minimal', effect: 'none' } as const;
  const words = createCaptionLayout(cue, config, 8, measureCaptionTestText).pages.map(page =>
    page.rows.flatMap(row => row.words.map(item => item.word)).join(' '));
  assert.deepEqual(words, ['Hold on', 'for a moment.']);

  const dense = { ...cue, text: 'Longer moments deserve room' };
  const layout = createCaptionLayout(dense, config, 5, measureCaptionTestText);
  assert.deepEqual(layout.pages.map(page => page.firstWordIndex), [0, 2]);
  assert.ok(layout.pages.every(page => page.rows.every(row => row.width <= 5)));
});

test('Contrast Cut follows an exact spoken occurrence and survives draft storage and splitting', () => {
  const cue = {
    id: 'context', start: 0, end: 3, text: 'Value means value.',
    keyWords: storeCaptionEmphasis('Value means value.', [{ index: 2, role: 'positive' }]),
    wordTiming: [
      { text: 'Value', start: 0, end: 0.2 }, { text: 'means', start: 0.2, end: 0.7 },
      { text: 'value.', start: 0.7, end: 1 },
    ],
  };
  const looks = CURATED_PRESET_PACKS.filter(look => look.intent === 'context');
  assert.equal(looks.length, 11);
  const config = getCaptionPresetStyle(looks.find(look => look.id === 'pack-contrast-cut')!);
  const layout = createCaptionLayout(cue, config, 20, measureCaptionTestText);
  assert.deepEqual([...layout.emphasis], [[2, 'positive']]);
  const colorAt = (time: number, index: number) => {
    const clock = getCaptionWordClock(cue, time);
    return getWordVisualSpec({ ...config, word: cue.text.split(' ')[index], wordIndex: index,
      activeWordIndex: clock.index, wordElapsedSec: clock.elapsed, emphasisRole: layout.emphasis.get(index),
    }).color;
  };
  assert.equal(colorAt(0.4, 0), '#ffffff');
  assert.equal(colorAt(2, 2), '#ffffff');
  assert.equal(colorAt(2.2, 2), '#a5efbf');
  assert.equal(colorAt(2.2, 1), '#ffffff');

  const draft = { projectTitle: 'Context', aspect: 'r916', language: 'en-US', loopClip: false,
    styleConfig: config, captions: [cue], updatedAt: 0 } as const;
  const restored = parseStudioDraft(serializeStudioDraft({ ...draft, captions: [cue] }))!.captions[0];
  assert.deepEqual(getCaptionEmphasis(restored), [{ index: 2, role: 'positive' }]);
  const [first, second] = splitCaption(restored)!;
  assert.deepEqual(getCaptionEmphasis(first), []);
  assert.deepEqual(getCaptionEmphasis(second), [{ index: 0, role: 'positive' }]);
  assert.deepEqual(getCaptionEmphasis(mergeCaptionWithNext([first, second], first.id)[0]), [{ index: 2, role: 'positive' }]);
  const regrouped = regroupCaptionsSmart([first, second], '2');
  assert.deepEqual(regrouped.flatMap(item => getCaptionEmphasis(item).map(mark => item.text.split(' ')[mark.index])), ['value.']);
  assert.deepEqual(getCaptionEmphasis({ ...cue, text: 'New words here.' }, false), []);
});

test('Focus Cut shows key colors and steady glow from the first visible frame', () => {
  const focus = getCaptionPresetStyle(CURATED_PRESET_PACKS.find(look => look.id === 'pack-focus-cut')!);
  const phrase = ['The', 'lesson', 'stays'];
  const renderAtWord = (activeWordIndex: number) => phrase.map((word, index) => getWordVisualSpec({
    ...focus, word, wordIndex: index, activeWordIndex, wordElapsedSec: 0.12, emphasisRole: index === 1 ? 'key' : undefined,
  }));
  const [before, on, after] = [0, 1, 2].map(renderAtWord);
  assert.deepEqual(before.map(spec => spec.color), ['#ffffff', focus.accentColor, '#ffffff']);
  assert.deepEqual(on, before);
  assert.deepEqual(after, on);
  assert.ok([...before, ...on, ...after].every(spec => spec.shadowMode === 'glow' && !spec.isHidden));
  assert.deepEqual(getCaptionGlow(before[0].color).map(shadow => shadow.blurEm), getCaptionGlow(before[1].color).map(shadow => shadow.blurEm));
  assert.match(getCaptionGlow(before[0].color)[2].color, /^#ffffff/);
  assert.ok(getCaptionGlow(before[1].color)[2].color.startsWith(focus.accentColor));
});

test('Headline Stack keeps spoken words in order across three aligned rows', () => {
  const config = getCaptionPresetStyle(CURATED_PRESET_PACKS.find(look => look.id === 'pack-headline-stack')!);
  const text = 'It takes quiet practice and practice takes patience';
  const cue = { id: 'stack', start: 0, end: 8, text, keyWords: storeCaptionEmphasis(text, [{ index: 5, role: 'key' }]) };
  const layout = createCaptionLayout(cue, config, 14, measureCaptionTestText);
  const rows = layout.pages[0].rows;
  assert.deepEqual(rows.map(row => row.words.map(item => item.word)), [
    ['It', 'takes', 'quiet', 'practice', 'and'], ['practice'], ['takes', 'patience'],
  ]);
  assert.deepEqual(rows.map(row => row.align), ['start', undefined, 'end']);
  assert.equal(rows[1].words[0].index, 5);
  assert.ok(rows[1].scale > rows[0].scale * 2);
  const trailing = rows[2].words.map(({ word, index, start }) => getWordVisualSpec({
    ...config, word, wordIndex: index, activeWordIndex: 6, currentTimeSec: 6.25, wordStartSec: start,
  }));
  assert.deepEqual(trailing.map(spec => spec.isHidden), [false, true]);
  assert.ok(layout.pages.every(page => page.rows.every(row => row.width <= 14.001)));
  const single = createCaptionLayout({ ...cue, text: 'Unbelievable.', keyWords: ['unbelievable'] }, config, 6, measureCaptionTestText);
  assert.equal(single.pages[0].rows.length, 1);
  assert.equal(single.pages[0].rows[0].headline, true);
  assert.ok(single.pages[0].rows[0].width <= 6.001);
});

test('Headline Stack picks the significant figure and leaves quiet phrases in support type', () => {
  const config = getCaptionPresetStyle(CURATED_PRESET_PACKS.find(look => look.id === 'pack-headline-stack')!);
  const cue = { id: 'figure', start: 0, end: 2, text: 'Reach grew 42% overnight.' };
  const page = createCaptionLayout(cue, config, 14, measureCaptionTestText).pages[0];
  assert.equal(page.rows.find(row => row.headline)?.words[0].word, '42%');
  assert.equal(createCaptionLayout({ ...cue, text: 'Today changed everything.' }, config, 14, measureCaptionTestText)
    .pages[0].rows.find(row => row.headline)?.words[0].word, 'everything.');
  assert.ok(createCaptionLayout({ ...cue, text: 'Uh, you know, it is.' }, config, 14, measureCaptionTestText)
    .pages[0].rows.every(row => !row.headline));
});

test('Headline Stack breaks dense phrases at readable seams without dropping spoken words', () => {
  const config = getCaptionPresetStyle(CURATED_PRESET_PACKS.find(look => look.id === 'pack-headline-stack')!);
  const text = 'Detailed research supported rapid conversations and encouraged meaningful improvement.';
  const cue = { id: 'dense', start: 0, end: 6, text, keyWords: ['conversations'] };
  const { pages } = createCaptionLayout(cue, config, 7, measureCaptionTestText);
  assert.ok(pages.length > 1);
  assert.equal(pages.flatMap(page => page.rows.flatMap(row => row.words.map(word => word.word))).join(' '), text);
  assert.equal(pages.flatMap(page => page.rows).find(row => row.headline)?.words[0].word, 'conversations');
  assert.ok(pages.every(page => page.rows.length <= 3 && page.rows.every(row => row.width <= 7 && (row.headline || row.scale >= 0.60))));
});

test('Headline Stack joins short cues into a phrase while keeping source times and edits', () => {
  const config = getCaptionPresetStyle(CURATED_PRESET_PACKS.find(look => look.id === 'pack-headline-stack')!);
  const first = { id: 'first', start: 0, end: 1.1, text: 'A little extra' };
  const second = { id: 'second', start: 1.2, end: 3, text: 'practice can change your week.', keyWords: ['practice'], wordTiming: [
    { text: 'practice', start: 0.1, end: 0.37 }, { text: 'can', start: 0.39, end: 0.48 }, { text: 'change', start: 0.49, end: 0.6 },
    { text: 'your', start: 0.65, end: 0.75 }, { text: 'week.', start: 0.8, end: 1 },
  ] };
  const next = { id: 'next', start: 3.25, end: 4.5, text: 'You can do it.' };
  const rendered = prepareHeadlineCues([first, second, next]);
  assert.equal(rendered.length, 2);
  assert.equal(rendered[0].sourceByWord?.[3], second);
  assert.equal(rendered[0].sourceByWord?.[2], first);
  const layout = createCaptionLayout(rendered[0], config, 20, measureCaptionTestText);
  const title = layout.pages[0].rows[1].words[0];
  assert.equal(title.word, 'practice');
  assert.ok(Math.abs(title.start - 1.38) < 0.0001);
  assert.equal(createCaptionLayout(rendered[1], config, 20, measureCaptionTestText).pages[0].rows[0].headline, false);
  assert.equal(prepareHeadlineCues([first, { ...second, start: 1.8 }]).length, 2);
  assert.equal(prepareHeadlineCues([first, { ...second, start: 0.9 }]).length, 2);
});

test('editorial looks join a spoken phrase and keep each rendered word linked to its source cue', () => {
  const first = { id: 'early', start: 0, end: 0.78, text: 'We learned' };
  const next = { id: 'late', start: 0.85, end: 2, text: 'through practice.' };
  const captions = [first, next];
  const preset = CURATED_PRESET_PACKS.find(look => look.id === 'pack-spotlight')!;
  const config = getCaptionPresetStyle(preset);
  const [phrase] = prepareCaptionRenderCues(captions, config);
  assert.equal(phrase.text, 'We learned through practice.');
  assert.deepEqual(phrase.sourceByWord, [first, first, next, next]);
  assert.equal(getCaptionWordClock(phrase, 0.83).index, 1);
  assert.equal(getCaptionWordClock(phrase, 0.86).index, 2);
  assert.strictEqual(prepareCaptionRenderCues(captions, DEFAULT_STYLE_CONFIG), captions);
});

test('editorial accents paint the strongest word on its beat, hold it, and clear during a longer pause', () => {
  const cue = {
    id: 'accent', start: 0, end: 4, text: 'We grew 42%. Then paused.',
    wordTiming: [
      { text: 'We', start: 0, end: 0.05 }, { text: 'grew', start: 0.06, end: 0.12 },
      { text: '42%.', start: 0.15, end: 0.24 }, { text: 'Then', start: 0.61, end: 0.69 },
      { text: 'paused.', start: 0.74, end: 0.83 },
    ],
  };
  const preset = CURATED_PRESET_PACKS.find(look => look.id === 'pack-spotlight')!;
  const config = getCaptionPresetStyle(preset);
  const layout = createCaptionLayout(cue, config, 20, measureCaptionTestText);
  assert.deepEqual([...layout.emphasis], [[2, 'number']]);
  assert.ok(getActiveCaptionPage(layout, 2, 1.03));
  assert.equal(getActiveCaptionPage(layout, 2, 1.5), undefined);
  const spec = (time: number) => getWordVisualSpec({ ...config, word: '42%.', wordIndex: 2,
    activeWordIndex: time < 0.6 ? 1 : 2, isSpotlightKey: true, emphasisRole: 'number', wordStartSec: 0.6,
    wordDurationSec: 0.36, currentTimeSec: time });
  assert.equal(spec(0.55).underline, undefined);
  assert.equal(spec(0.55).color, '#ffffff');
  assert.ok(spec(0.71).underline!.progress > 0 && spec(0.71).underline!.progress < 1);
  assert.equal(spec(1.03).underline!.progress, 1);
  assert.equal(spec(1.03).color, '#9fdbff');
  assert.equal(spec(0.71).fontCss, spec(1.03).fontCss);

  const marker = getCaptionPresetStyle(CURATED_PRESET_PACKS.find(look => look.id === 'pack-marker-mix')!);
  const mark = getWordVisualSpec({ ...marker, word: 'wins', wordIndex: 1, activeWordIndex: 1, isSpotlightKey: true,
    wordStartSec: 0.6, currentTimeSec: 0.55 });
  assert.ok(mark.isHidden);
  assert.match(mark.fontCss, /Caveat/);
});

test('Headline Stack reveals a painted word on its own timing and holds the glow through the phrase', () => {
  const config = { ...getCaptionPresetStyle(CURATED_PRESET_PACKS.find(look => look.id === 'pack-headline-stack')!),
    headline: { ...DEFAULT_HEADLINE_SETTINGS, glow: 72, supportColor: '#f5eada', stroke: false, shadow: false } };
  const opts = { ...config, word: 'rhythm', wordIndex: 2, activeWordIndex: 2, wordStartSec: 0.6, isHeadlineWord: true };
  assert.equal(getWordVisualSpec({ ...opts, currentTimeSec: 0.5, cueElapsedSec: 0.5 }).isHidden, true);
  const first = getWordVisualSpec({ ...opts, currentTimeSec: 0.61, cueElapsedSec: 0.61 });
  const last = getWordVisualSpec({ ...opts, currentTimeSec: 1.2, cueElapsedSec: 1.2, activeWordIndex: 3 });
  assert.equal(first.displayText, 'rhythm');
  assert.equal(first.color, config.accentColor);
  assert.equal(last.color, first.color);
  assert.equal(first.opacity, 1);
  assert.ok(first.wipe && first.wipe < 0.4);
  assert.equal(last.wipe, undefined);
  assert.equal(last.isHidden, false);
  assert.deepEqual(getCaptionWordPaint(first), getCaptionWordPaint(last));
  assert.equal(getCaptionWordPaint(first).stroke, undefined);
  assert.equal(getCaptionWordPaint(first).shadows.length, 2);
  const support = getWordVisualSpec({ ...opts, currentTimeSec: 1, isHeadlineWord: false });
  assert.equal(support.color, '#f5eada');
  assert.ok(support.glow!.strength < first.glow!.strength);
  const bright = getWordVisualSpec({ ...opts, headline: { ...config.headline, stroke: true }, backdropLight: 1, currentTimeSec: 1.2 });
  assert.ok(bright.glow!.strength < first.glow!.strength);
  assert.ok(getCaptionWordPaint(bright).stroke);
  const raw = serializeStudioDraft({ projectTitle: 'Stack', aspect: 'r916', language: 'en-US', loopClip: false,
    styleConfig: config, captions: [], updatedAt: 0 });
  assert.deepEqual(parseStudioDraft(raw)?.styleConfig.headline, config.headline);
});

test('Headline Stack writes longer words more slowly and settles within short captions', () => {
  const config = getCaptionPresetStyle(CURATED_PRESET_PACKS.find(look => look.id === 'pack-headline-stack')!);
  const frame = (word: string, elapsed: number, duration = 1.8) => getWordVisualSpec({
    ...config, word, wordIndex: 1, activeWordIndex: 1, wordStartSec: 0, isHeadlineWord: true,
    currentTimeSec: elapsed, cueElapsedSec: elapsed, cueDurationSec: duration,
  });
  assert.ok(frame('results', 0.28).wipe! > frame('productivity', 0.28).wipe!);
  assert.equal(frame('results', 0.53).wipe, undefined);
  assert.ok(frame('productivity', 0.53).wipe);
  assert.equal(frame('productivity', 0.71).wipe, undefined);
  assert.equal(frame('productivity', 0.23, 0.28).wipe, undefined);
});

test('editorial emphasis keeps its typography stable and applies the look’s chosen color on speech', () => {
  const config = (id: string) => getCaptionPresetStyle(CURATED_PRESET_PACKS.find(pack => pack.id === id)!);
  const editorial = config('pack-editorial-accent');
  const word = { word: 'growth', wordIndex: 1, activeWordIndex: 1, emphasisRole: 'positive', isSpotlightKey: true, wordElapsedSec: 0.1 } as const;
  const before = getWordVisualSpec({ ...editorial, ...word, activeWordIndex: 0 });
  const on = getWordVisualSpec({ ...editorial, ...word });
  const held = getWordVisualSpec({ ...editorial, ...word, activeWordIndex: 2 });
  assert.equal(before.fontStyle, 'italic');
  assert.equal(on.fontStyle, before.fontStyle);
  assert.equal(on.fontWeight, before.fontWeight);
  assert.equal(on.scale, before.scale);
  assert.equal(before.color, '#fff4e6');
  assert.equal(on.color, editorial.accentColor);
  assert.equal(held.color, on.color);
  assert.equal(on.outlineColor, '#241914');

  const marker = config('pack-marker-line');
  assert.equal(getWordVisualSpec({ ...marker, ...word }).backgroundColor, marker.accentColor);
  assert.equal(getWordVisualSpec({ ...marker, ...word, emphasisRole: 'number' }).backgroundColor, marker.accentColor);
  const broadcast = config('pack-studio-lower-third');
  const next = getWordVisualSpec({ ...broadcast, ...word, activeWordIndex: 0 });
  const active = getWordVisualSpec({ ...broadcast, ...word });
  assert.equal(active.color, broadcast.accentColor);
  assert.equal(active.fontWeight, next.fontWeight);
  assert.equal(active.scale, next.scale);
});

test('highlight chips, classic outlines and progressive karaoke have distinct paint', () => {
  const active = { word: 'color', wordIndex: 0, activeWordIndex: 0, accentColor: '#ffd60a' };
  const highlight = getWordVisualSpec({ ...active, style: 'st-highlight', revealMode: 'karaoke' });
  assert.equal(highlight.backgroundColor, active.accentColor);
  assert.equal(highlight.color, '#111111');
  assert.equal(getCaptionWordPaint(highlight).stroke, undefined);

  const classic = getWordVisualSpec({ ...active, style: 'st-classic', revealMode: 'karaoke' });
  assert.equal(classic.backgroundColor, null);
  assert.equal(classic.color, active.accentColor);
  assert.deepEqual(getCaptionWordPaint(classic).stroke, { color: '#09090d', widthEm: 0.10 });

  const karaoke = { ...active, style: 'st-karaoke', revealMode: 'karaoke', wordDurationSec: 0.4 } as const;
  const sung = getWordVisualSpec({ ...karaoke, wordElapsedSec: 0.2 });
  assert.equal(sung.backgroundColor, null);
  assert.deepEqual(sung.inkFill, { color: active.accentColor, progress: 0.5 });
  assert.match(captionInkFillCss(sung.color, sung.inkFill!), /^linear-gradient\(to right, #ffd60a.+#f1f2f6/);
  assert.equal(getWordVisualSpec({ ...karaoke, wordElapsedSec: 0 }).inkFill, undefined);
  assert.equal(getWordVisualSpec({ ...karaoke, wordElapsedSec: 0.4 }).color, active.accentColor);
  assert.equal(getWordVisualSpec({ ...karaoke, activeWordIndex: 1, wordElapsedSec: 0 }).color, active.accentColor);
  assert.equal(getWordVisualSpec({ ...karaoke, wordIndex: 1 }).color, '#f1f2f6');

  const contrast = getWordVisualSpec({ ...active, style: 'st-classic', revealMode: 'spotlight', effect: 'maskSlide' });
  assert.equal(contrast.backgroundColor, null);
  assert.equal(contrast.color, '#ffffff');

  const rim = getWordVisualSpec({ ...active, style: 'st-hormozi', revealMode: 'flash' });
  assert.deepEqual(getCaptionWordPaint(rim).stroke, { color: '#000000', widthEm: 0.12 });
});

test('flash typography stays stable and neon keeps its semantic accent after the spoken beat', () => {
  const active = { word: 'breakthrough', wordIndex: 1, activeWordIndex: 1, accentColor: '#b7ef80' };
  for (const style of ['st-cinema', 'st-editorial', 'st-minimal'] as const) {
    const settings = { ...active, style, revealMode: 'flash', isSpotlightKey: true, isNegative: true } as const;
    const spoken = getWordVisualSpec(settings);
    const upcoming = getWordVisualSpec({ ...settings, activeWordIndex: 0 });
    assert.deepEqual(spoken, upcoming);
  }
  const neon = { ...active, style: 'st-neon', revealMode: 'spotlight', effect: 'neonPulse' } as const;
  const support = getWordVisualSpec({ ...neon, wordElapsedSec: 0.1 });
  const before = getWordVisualSpec({ ...neon, activeWordIndex: 0, isSpotlightKey: true });
  const accent = getWordVisualSpec({ ...neon, wordElapsedSec: 0.1, isSpotlightKey: true });
  const held = getWordVisualSpec({ ...neon, activeWordIndex: 2, isSpotlightKey: true });
  assert.deepEqual([support.color, before.color, accent.color, held.color], ['#ffffff', '#ffffff', '#b7ef80', '#b7ef80']);
  assert.ok(accent.glow!.strength > held.glow!.strength && held.glow!.strength > support.glow!.strength);
  const caution = getWordVisualSpec({ ...neon, wordElapsedSec: 0.1, isSpotlightKey: true, emphasisRole: 'caution' });
  assert.equal(caution.color, '#ff9b9f');
});

test('local emphasis reads figures and nearby negation without coloring filler words', () => {
  assert.deepEqual(getCaptionEmphasis({ text: 'Revenue rose 42%.' }), [{ index: 2, role: 'number' }]);
  assert.deepEqual(getCaptionEmphasis({ text: 'There is no risk.' }), [{ index: 3, role: 'positive' }]);
  assert.deepEqual(getCaptionEmphasis({ text: 'Uh, it was.' }), []);
});

test('stack uses one previous phrase and one current row, while pop follows source word timing', () => {
  const cue = {
    id: 'timed', start: 2, end: 6, text: 'One two three four',
    wordTiming: [
      { text: 'One', start: 0, end: 0.15 }, { text: 'two', start: 0.2, end: 0.55 },
      { text: 'three', start: 0.625, end: 0.7 }, { text: 'four', start: 0.75, end: 1 },
    ],
  };
  const config = { ...DEFAULT_STYLE_CONFIG, wordsPerPage: '2', pageLayout: 'stack' } as const;
  const stack = createCaptionLayout(cue, config, 8, measureCaptionTestText);
  const previous = createCaptionLayout({ ...cue, text: 'The phrase before this' }, config, 8, measureCaptionTestText);
  assert.ok(stack.pages.every(page => page.rows.length === 1));
  assert.equal(stack.pages[1].start, 4.5);
  assert.equal(getPreviousCaptionPage(stack, stack.pages[0], previous), 'before this');
  assert.equal(getPreviousCaptionPage(stack, stack.pages[1], previous), 'One two');
  const narrow = createCaptionLayout(cue, config, 3, measureCaptionTestText);
  assert.equal(narrow.pages[1].rows.length, 2);
  assert.equal(getPreviousCaptionPage(narrow, narrow.pages[1], previous), '');

  const pop = createCaptionLayout(cue, { ...config, revealMode: 'pop' }, 3, measureCaptionTestText);
  assert.equal(pop.pages.length, 4);
  const page = getActiveCaptionPage(pop, getActiveWordIndex(cue, 4.51));
  assert.deepEqual(page?.rows[0].words.map(item => item.word), ['three']);
});

test('spoken motion settles before a fast word switch and later typewriter words still write in', () => {
  const word = { ...DEFAULT_STYLE_CONFIG, word: 'first', wordIndex: 0, activeWordIndex: 0, wordStartSec: 1, wordIntervalSec: 0.075, wordDurationSec: 0.075 };
  const frame = (time: number) => getWordVisualSpec({ ...word, style: 'st-bounce', effect: 'bounce', isSpotlightKey: true,
    wordElapsedSec: time - 1, currentTimeSec: time });
  assert.ok(Math.abs(frame(1).translateYEm) < 0.001);
  assert.ok(frame(1.0375).translateYEm < -0.05);
  assert.equal(frame(1.0375).scale, 1);
  assert.ok(Math.abs(frame(1.075).translateYEm) < 0.001);

  const typing = getWordVisualSpec({ ...word, style: 'st-typewriter', effect: 'typewriter', revealMode: 'build',
    word: 'आगे', wordIndex: 5, activeWordIndex: 5, cueElapsedSec: 1.45, wordElapsedSec: 0.02, currentTimeSec: 1.02 });
  assert.equal(typing.displayText, 'आगे');
  assert.ok(typing.wipe !== undefined && typing.wipe < 0.5);
});

test('older effects open with the real caption text and without palette cycling or forced pops', () => {
  const word = { ...DEFAULT_STYLE_CONFIG, word: 'Signal', wordIndex: 1, activeWordIndex: 1, wordElapsedSec: 0.03 };
  const retired = ['scramble', 'glitch', 'bounce'] as const;
  assert.ok(ENTRANCE_EFFECT_OPTIONS.every(({ id }) => !retired.some(effect => id === (effect as string))));
  assert.equal(resolveEffectiveEffect({ ...DEFAULT_STYLE_CONFIG, effect: 'scramble' }), 'typewriter');
  for (const effect of ['scramble', 'glitch'] as const) {
    const spec = getWordVisualSpec({ ...word, style: 'st-typewriter', effect, revealMode: 'build' });
    assert.equal(spec.displayText, 'Signal');
    assert.ok(spec.wipe !== undefined);
  }

  const pop = getWordVisualSpec({ ...word, style: 'st-pop', effect: 'bounce', revealMode: 'pop' });
  assert.equal(pop.scale, 1);
  assert.equal(pop.rotateDeg, 0);
  const flow = (wordIndex: number, isSpotlightKey: boolean) => getWordVisualSpec({ ...word,
    style: 'st-cycle', effect: 'bounce', accentColor: '#ffd6ad', wordIndex, isSpotlightKey });
  assert.deepEqual([flow(0, false).color, flow(1, true).color, flow(2, false).color], ['#ffffff', '#ffd6ad', '#ffffff']);
});
