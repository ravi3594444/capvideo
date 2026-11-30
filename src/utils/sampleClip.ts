import type { CaptionCue } from './captions';

export const SAMPLE_CLIP_CAPTIONS: CaptionCue[] = [
  { id: 'sample-opening', start: 0, end: 2.3, text: 'Make every word count.', keyWords: ['word'] },
  { id: 'sample-middle', start: 2.3, end: 4.6, text: 'Give it a rhythm.', keyWords: ['rhythm'] },
  { id: 'sample-closing', start: 4.6, end: 6.25, text: 'Make it yours.', keyWords: ['yours'] },
];

export async function loadSampleCreatorClip(): Promise<File> {
  const response = await fetch('/assets/gallery/podcast.mp4');
  if (!response.ok) throw new Error('Could not load the sample clip. Try again or import your own video.');
  const clip = await response.blob();
  if (!clip.size || !clip.type.startsWith('video/')) throw new Error('The sample clip is unavailable.');
  return new File([clip], 'Caption Style Demo.mp4', { type: clip.type });
}
