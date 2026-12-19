import { FROZEN_CATEGORY_ID } from '../config/defaultCategories';
import { normalizeName } from '../services/normalize';
import type { Category } from '../data/types';

// All three are matched against normalizeName(): lower case, no accents.

/** "mirelit borsó", "fagyasztott málna", "gyorsfagyasztott zöldség". */
const FROZEN_PRODUCT = /\bmirelit|fagyasztott/;

/**
 * Names the words appear in without the thing being frozen: freezer bags and
 * boxes ("mirelit zacskó", but not "mirelit borsó zacskós"), and "nem
 * fagyasztott csirke".
 */
const NOT_FROZEN =
  /\bmirelit(es)?[\s-]*(zacsko|tasak|zsak|doboz|folia)(?!o?s)|\bnem (mirelit|[a-z]*fagyasztott)/;

/** What a section for them may be called: "Fagyasztott", "Mirelit áru", "Mélyhűtött". */
const FROZEN_SECTION = /mirelit|fagyaszt|melyhut/;

/**
 * The category a product belongs in by its name alone, for an item nobody has
 * put in one: frozen goods say so themselves. Null for everything else, and
 * when the scope has no section for them.
 *
 * Worked out when shown and never stored, so it covers what was already on the
 * lists, follows a rename, and gives way to any category picked by hand.
 */
export function automaticCategory(name: string, categories: Iterable<Category>): Category | null {
  const normalized = normalizeName(name);
  if (!FROZEN_PRODUCT.test(normalized) || NOT_FROZEN.test(normalized)) return null;

  const all = [...categories];
  const named = all.filter((category) => FROZEN_SECTION.test(normalizeName(category.name)));
  const isDefault = (category: Category) => category.id === FROZEN_CATEGORY_ID;
  // The default one counts under any name: a rename leaves its id alone.
  return named.find(isDefault) ?? named[0] ?? all.find(isDefault) ?? null;
}
