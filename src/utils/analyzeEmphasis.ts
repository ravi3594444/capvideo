import { EMPHASIS_BATCH_SIZE, getCaptionWords, validateEmphasis } from '../../shared/captionEmphasis';
import { storeCaptionEmphasis, suggestCaptionEmphasis, type CaptionCue } from './captions';

export async function analyzeCaptionEmphasis(
  captions: CaptionCue[], signal: AbortSignal,
  getHeaders?: () => Promise<Record<string, string>>,
) {
  const cues = captions.filter(cue => cue.text.trim()).sort((a, b) => a.start - b.start);
  const keyed = new Map(cues.map(cue => [cue.id, {
    source: cue, keyWords: storeCaptionEmphasis(cue.text, suggestCaptionEmphasis(cue.text)),
  }]));
  let analyzed = 0;
  if (getHeaders) {
    try {
      const headers = await getHeaders();
      const context = 2;
      const stride = EMPHASIS_BATCH_SIZE - context * 2;
      for (let offset = 0; offset < cues.length; offset += stride) {
        signal.throwIfAborted();
        const start = Math.max(0, offset - context);
        const end = Math.min(cues.length, offset + stride);
        const batch = cues.slice(start, end + context);
        const response = await fetch('/api/captions/refine', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'emphasis', texts: batch.map(cue => cue.text.slice(0, 500)) }),
          signal,
        });
        if (!response.ok) break;
        const result = await response.json();
        if (!Array.isArray(result.emphasis) || result.emphasis.length !== batch.length) break;
        for (let index = offset; index < end; index++) {
          const source = cues[index];
          const picks = result.emphasis[index - start];
          if (!Array.isArray(picks) || source.text.length > 500) continue;
          const valid = validateEmphasis(picks, getCaptionWords(source.text));
          if (picks.length && !valid.length) continue;
          keyed.set(source.id, { source, keyWords: storeCaptionEmphasis(source.text, valid) });
          analyzed++;
        }
      }
    } catch {
      // Preserve completed AI batches. The remaining lines still get local emphasis.
      signal.throwIfAborted();
    }
  }

  return { keyed, analyzed };
}
