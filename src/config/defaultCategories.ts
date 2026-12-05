import { toItemId } from '../services/normalize';

/**
 * The categories every scope starts with, in the order a typical Hungarian
 * supermarket is walked: fresh produce by the door, frozen food near the
 * tills so it stays cold, household goods last.
 *
 * Their ids are the slugs of these names, the same everywhere. That is what
 * lets two members fill in a group's set at the same moment without making
 * doubles, and a personal list keep its sections when it is shared.
 */
const DEFAULT_CATEGORY_NAMES = [
  'Zöldség, gyümölcs',
  'Pékáru',
  'Hús, hal',
  'Felvágott, sajt',
  'Tejtermék, tojás',
  'Tészta, rizs, liszt',
  'Konzerv, szósz, fűszer',
  'Édesség, nassolnivaló',
  'Italok',
  'Fagyasztott',
  'Háztartás',
  'Drogéria',
];

export function defaultCategories(): { id: string; name: string; order: number }[] {
  return DEFAULT_CATEGORY_NAMES.map((name, index) => ({ id: toItemId(name).id, name, order: index }));
}

/**
 * Marks a scope whose defaults have been written, so deleting every category
 * does not bring them back. Kept beside the categories themselves, under an id
 * no category can have: slugs never start with an underscore.
 */
export const CATEGORIES_SEEDED_ID = '_seeded';
