import type { Category } from '../data/types';

/** Sorted by the walk through the shop; the name only breaks ties left by two members reordering at once. */
export function sortCategories(categories: Category[]): Category[] {
  return [...categories].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'hu'));
}
