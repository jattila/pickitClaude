/** How big the rows' text is, and how far apart the rows are. */
export type DisplaySize = 'small' | 'normal' | 'large';

export interface DisplaySizes {
  textSize: DisplaySize;
  rowSpacing: DisplaySize;
}

export const DEFAULT_DISPLAY_SIZE: DisplaySize = 'normal';

export const DISPLAY_SIZE_OPTIONS: { value: DisplaySize; label: string }[] = [
  { value: 'small', label: 'Kisebb' },
  { value: 'normal', label: 'Normál' },
  { value: 'large', label: 'Nagyobb' },
];

/** What a row's own text sizes are multiplied by. */
export const TEXT_SCALE: Record<DisplaySize, number> = { small: 0.875, normal: 1, large: 1.1875 };

/**
 * Added to a row's own padding, above and below alike. No tighter than this: a
 * one-line item row is then about 43 points high, and the smaller it gets the
 * easier it is to hit the wrong row.
 */
export const ROW_PADDING_CHANGE: Record<DisplaySize, number> = { small: -5, normal: 0, large: 6 };

/** Null for anything this version does not know. */
export function toDisplaySize(value: unknown): DisplaySize | null {
  return DISPLAY_SIZE_OPTIONS.find((option) => option.value === value)?.value ?? null;
}

/** The sizes among an account's settings; those never saved are missing. */
export function toDisplaySizes(
  settings: { textSize?: unknown; rowSpacing?: unknown } | null | undefined
): Partial<DisplaySizes> {
  const textSize = toDisplaySize(settings?.textSize);
  const rowSpacing = toDisplaySize(settings?.rowSpacing);
  return { ...(textSize && { textSize }), ...(rowSpacing && { rowSpacing }) };
}
