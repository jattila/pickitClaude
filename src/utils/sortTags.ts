import type { ScopeTag } from '../data/types';

/** Sorted by their hand-set order; the name only breaks ties left by two members reordering at once. */
export function sortTags<T extends ScopeTag>(tags: T[]): T[] {
  return [...tags].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'hu'));
}
