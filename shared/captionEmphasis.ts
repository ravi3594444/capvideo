export const EMPHASIS_ROLES = ['key', 'positive', 'caution', 'number'] as const;
export type EmphasisRole = typeof EMPHASIS_ROLES[number];

export interface CaptionEmphasis {
  index: number;
  role: EmphasisRole;
}

export const EMPHASIS_BATCH_SIZE = 60;
export const EMPHASIS_AI_LIMIT = 3;

export function getCaptionWords(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

export function isEmphasisRole(value: unknown): value is EmphasisRole {
  return EMPHASIS_ROLES.some((role) => role === value);
}

export function validateEmphasis(
  raw: unknown, words: string[], requireExactWord = false, limit = EMPHASIS_AI_LIMIT,
): CaptionEmphasis[] {
  if (!Array.isArray(raw)) return [];
  const picks = new Map<number, EmphasisRole>();
  for (const entry of raw) {
    const { index, role, word } = entry ?? {};
    if (!Number.isInteger(index) || index < 0 || index >= words.length || !isEmphasisRole(role)) continue;
    if (!/[\p{L}\p{N}]/u.test(words[index]) || (requireExactWord && word !== words[index])) continue;
    if (!picks.has(index)) picks.set(index, role);
    if (picks.size >= limit) break;
  }
  return [...picks].sort(([a], [b]) => a - b).map(([index, role]) => ({ index, role }));
}
