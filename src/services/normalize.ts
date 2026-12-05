/**
 * Shared name normalization used by both the local (SQLite) and cloud (Firestore) repositories,
 * so that "only one entry per product" and catalog dedupe behave identically in both places.
 */

export function normalizeName(rawName: string): string {
  return rawName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip diacritics (á -> a, ő -> o, ü -> u, ...)
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * What makes two names the same product: case and spacing do not matter,
 * accents do. In Hungarian they tell words apart — "tök" and "tok", "méz" and
 * "mez" — so "víz" and "viz" are two names, and when one is typed while the
 * other is around the app asks rather than guessing.
 *
 * Document ids are not identities: an item or catalog entry made before this
 * sits under the accent-free slug of whichever spelling came first, and a
 * second spelling gets a generated id. Look products up by this key, never by
 * id. The Cloud Functions keep a copy (functions/src/items/catalogPath.ts);
 * change both together.
 */
export function nameKey(rawName: string): string {
  return rawName.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
}

export function slugify(normalizedName: string): string {
  const slug = normalizedName
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  return slug || 'item';
}

export function toItemId(rawName: string): { normalizedName: string; id: string } {
  const normalizedName = normalizeName(rawName);
  return { normalizedName, id: slugify(normalizedName) };
}

/** Lowercases just the first character, leaving the rest (and whitespace) untouched. */
export function lowercaseFirstChar(text: string): string {
  if (!text) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** Trims the raw input and lowercases just the first letter, e.g. "Tejföl" -> "tejföl". */
export function toDisplayName(rawName: string): string {
  return lowercaseFirstChar(rawName.trim());
}
