import { toItemId } from '../services/normalize';

/**
 * The shops every scope starts with: the big Hungarian chains first, the
 * drugstores last. Their ids are the slugs of these names, the same
 * everywhere, for the same reasons as the categories' (see defaultCategories),
 * and the icons are drawn by id (see StoreIcon), so a renamed default keeps
 * its own.
 */
const DEFAULT_STORE_NAMES = [
  'Aldi',
  'Lidl',
  'Tesco',
  'Spar',
  'Auchan',
  'CBA',
  'Coop',
  'Roni',
  'Interspar',
  'Penny',
  'dm',
  'Rossmann',
];

export function defaultStores(): { id: string; name: string; order: number }[] {
  return DEFAULT_STORE_NAMES.map((name, index) => ({ id: toItemId(name).id, name, order: index }));
}
