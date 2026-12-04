import type { CaptionCue } from './captions';

export const SAMPLE_CLIP_CAPTIONS: CaptionCue[] = [
  { id: 'sample-opening', start: 0, end: 2.3, text: 'Make every word count.', keyWords: ['word'] },
  { id: 'sample-middle', start: 2.3, end: 4.6, text: 'Give it a rhythm.', keyWords: ['rhythm'] },
  { id: 'sample-closing', start: 4.6, end: 6.25, text: 'Make it yours.', keyWords: ['yours'] },
];

export interface DemoClip {
  id: string;
  label: string;
  source: string;
  poster: string;
  duration: number;
  stillTime: number;
  subject: boolean;
  hasAudio?: boolean;
  credit?: { label: string; url: string; licenseUrl: string };
  captions: CaptionCue[];
}

// Keep word onsets with each sample so the same clip can audition any style.
function cue(id: string, start: number, end: number, text: string, beats: [number, number][]): CaptionCue {
  return {
    id, start, end, text,
    wordTiming: text.split(' ').map((word, index) => ({
      text: word,
      start: (beats[index][0] - start) / (end - start),
      end: (beats[index][1] - start) / (end - start),
    })),
  };
}

export const DEMO_CLIPS: DemoClip[] = [
  // Word onsets from the trimmed recording, checked against the spoken transcript.
  {
    id: 'spoken-story',
    label: 'Spoken story',
    source: '/assets/gallery/spoken-story.mp4',
    poster: '/assets/gallery/spoken-story.webp',
    duration: 8.5,
    stillTime: 6.71,
    subject: true,
    hasAudio: true,
    credit: {
      label: 'Wikitongues (trimmed and cropped)',
      url: 'https://commons.wikimedia.org/wiki/File:WIKITONGUES-_Omar_Speaking_English_and_Jamaican_Patois.webm',
      licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
    },
    captions: [
      cue('story-opening', 0, 1.32, 'Like when I say it to the person', [[0.19, 0.32], [0.32, 0.46], [0.46, 0.60], [0.60, 0.78], [0.78, 0.88], [0.88, 0.96], [0.96, 1.08], [1.08, 1.32]]),
      cue('story-understands', 1.32, 2.66, "that understands, it's like", [[1.32, 1.48], [1.48, 1.84], [1.87, 2.15], [2.16, 2.55]]),
      cue('story-right-away', 2.66, 3.58, 'they get it right away.', [[2.66, 2.86], [2.86, 3.06], [3.06, 3.18], [3.18, 3.32], [3.32, 3.58]]),
      cue('story-lead-in', 3.58, 5.68, "It's just like, very like,", [[3.58, 3.78], [3.78, 3.88], [3.88, 4.14], [4.14, 4.98], [5.02, 5.45]]),
      { ...cue('story-picture', 5.68, 6.78, "I'm showing them a picture,", [[5.68, 5.91], [5.91, 6.31], [6.32, 6.56], [6.56, 6.62], [6.62, 6.78]]), keyWords: ['picture'] },
      { ...cue('story-words', 6.78, 8.05, "but I'm using words.", [[6.78, 6.96], [6.96, 7.14], [7.14, 7.36], [7.36, 7.76]]), keyWords: ['words'] },
    ],
  },
  // PNW Production, Pexels License. https://www.pexels.com/video/walking-in-the-street-of-chinatown-7116244/
  {
    id: 'street-night',
    label: 'Neon street',
    source: '/assets/gallery/street-night.mp4',
    poster: '/assets/gallery/street-night.webp',
    duration: 6.875,
    stillTime: 4.65,
    subject: true,
    captions: [
      cue('street-opening', 0, 1.42, 'The city never sleeps.', [[0, 0.15], [0.17, 0.47], [0.53, 0.89], [0.92, 1.33]]),
      cue('street-lights', 1.66, 3.36, 'Follow the neon lights.', [[1.66, 2.01], [2.03, 2.15], [2.22, 2.59], [2.66, 3.26]]),
      cue('street-distance', 3.57, 5.08, 'We walked 10 blocks.', [[3.57, 3.72], [3.75, 3.99], [4.08, 4.67], [4.70, 4.99]]),
      cue('street-closing', 5.27, 6.85, 'One more street.', [[5.27, 5.54], [5.58, 5.94], [6.02, 6.71]]),
    ],
  },
  // ANTONI SHKRABA production, Pexels License. https://www.pexels.com/video/a-woman-running-on-the-rock-formation-8207382/
  {
    id: 'outdoor-motion',
    label: 'Ridge run',
    source: '/assets/gallery/outdoor-motion.mp4',
    poster: '/assets/gallery/outdoor-motion.webp',
    duration: 6.875,
    stillTime: 4.55,
    subject: true,
    captions: [
      cue('run-opening', 0, 1.51, 'The climb looked impossible.', [[0, 0.18], [0.20, 0.54], [0.60, 0.79], [0.84, 1.41]]),
      cue('run-steps', 1.72, 3.39, 'One step at a time.', [[1.72, 1.94], [1.99, 2.39], [2.42, 2.53], [2.58, 2.65], [2.76, 3.27]]),
      cue('run-distance', 3.62, 5.11, 'Only 3 miles left.', [[3.62, 3.86], [3.94, 4.35], [4.38, 4.67], [4.72, 5.04]]),
      cue('run-closing', 5.40, 6.85, 'Keep moving.', [[5.40, 5.78], [5.92, 6.63]]),
    ],
  },
  // Olha Ruskykh, Pexels License. https://www.pexels.com/video/person-making-coffee-6166868/
  {
    id: 'coffee-pour',
    label: 'Coffee pour',
    source: '/assets/gallery/coffee-pour.mp4',
    poster: '/assets/gallery/coffee-pour.webp',
    duration: 6.875,
    stillTime: 4.5,
    subject: false,
    captions: [
      cue('coffee-opening', 0, 1.60, 'The morning starts here.', [[0, 0.13], [0.17, 0.55], [0.60, 0.96], [1.01, 1.51]]),
      cue('coffee-pour', 1.91, 3.37, 'Pour it slowly.', [[1.91, 2.22], [2.24, 2.38], [2.50, 3.27]]),
      cue('coffee-count', 3.58, 5.07, 'Just 2 ingredients.', [[3.58, 3.84], [3.94, 4.47], [4.50, 5.01]]),
      cue('coffee-closing', 5.29, 6.85, 'Make it yours.', [[5.29, 5.61], [5.67, 5.85], [5.94, 6.71]]),
    ],
  },
  // ANTONI SHKRABA production, Pexels License. https://www.pexels.com/video/woman-looking-at-camera-and-speaking-8135208/
  {
    id: 'podcast',
    label: 'Podcast',
    source: '/assets/gallery/podcast.mp4',
    poster: '/assets/gallery/podcast.webp',
    duration: 7,
    stillTime: 4.72,
    subject: true,
    captions: [
      cue('podcast-opening', 0, 1.44, 'We missed the mark.', [[0, 0.14], [0.18, 0.60], [0.63, 0.77], [0.83, 1.29]]),
      cue('podcast-change', 1.70, 3.36, 'Then we changed one thing.', [[1.70, 1.90], [1.93, 2.03], [2.07, 2.50], [2.57, 2.81], [2.83, 3.23]]),
      cue('podcast-figure', 3.56, 5.03, 'Reach grew 42%.', [[3.56, 3.84], [3.86, 4.04], [4.15, 4.85]]),
      cue('podcast-closing', 5.21, 6.85, 'Make every word count.', [[5.21, 5.48], [5.53, 5.90], [5.94, 6.16], [6.20, 6.69]]),
    ],
  },
];

export async function loadSampleCreatorClip(demo?: DemoClip): Promise<File> {
  const response = await fetch(demo?.source ?? '/assets/gallery/podcast.mp4');
  if (!response.ok) throw new Error('Could not load the sample clip. Try again or import your own video.');
  const clip = await response.blob();
  if (!clip.size || !clip.type.startsWith('video/')) throw new Error('The sample clip is unavailable.');
  return new File([clip], demo ? `${demo.label}.mp4` : 'Caption Style Demo.mp4', { type: clip.type });
}
