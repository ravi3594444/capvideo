export interface HeadlineSettings {
  supportColor: string;
  size: number;
  glow: number;
  spread: number;
  stroke: boolean;
  shadow: boolean;
}

export const HEADLINE_LIMITS = {
  size: { min: 140, max: 280 },
  glow: { min: 0, max: 100 },
  spread: { min: 15, max: 75 },
};

export const DEFAULT_HEADLINE_SETTINGS: HeadlineSettings = {
  supportColor: '#ffffff', size: 220, glow: 38, spread: 34, stroke: true, shadow: true,
};

export function readHeadlineSettings(value: unknown): HeadlineSettings | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { supportColor, size, glow, spread, stroke, shadow } = value as Partial<HeadlineSettings>;
  const inRange = (number: unknown, { min, max }: { min: number; max: number }): number is number =>
    typeof number === 'number' && Number.isInteger(number) && number >= min && number <= max;
  if (
    Object.keys(value).length !== 6 || typeof supportColor !== 'string' || !/^#[\da-f]{6}$/i.test(supportColor)
    || !inRange(size, HEADLINE_LIMITS.size) || !inRange(glow, HEADLINE_LIMITS.glow) || !inRange(spread, HEADLINE_LIMITS.spread)
    || typeof stroke !== 'boolean' || typeof shadow !== 'boolean'
  ) return undefined;
  return { supportColor, size, glow, spread, stroke, shadow };
}
