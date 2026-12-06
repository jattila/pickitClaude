import { defaultCategories } from './defaultCategories';
import { defaultStores } from './defaultStores';

/**
 * The named, hand-ordered sets a scope keeps for its lists: shop sections
 * ("Pékáru") and shops ("Lidl"). Both behave alike, so one implementation
 * serves both, told apart by this kind. It is also the name of the Firestore
 * subcollection (under users/{uid} and groups/{groupId}) and of the guest
 * database's table that holds them.
 */
export type TagKind = 'categories' | 'stores';

/**
 * Marks a scope whose defaults have been written, so deleting every one does
 * not bring them back. Kept beside the tags themselves in each Firestore
 * collection, under an id no tag can have: slugs never start with an
 * underscore.
 */
export const TAGS_SEEDED_ID = '_seeded';

/**
 * The shop filter's key for "Bárhol": the items with no shop (or one since
 * deleted), kept among the store ids it filters by. Underscored for the same
 * reason as TAGS_SEEDED_ID: no store id can be it.
 */
export const NO_STORE_KEY = '_none';

interface TagKindConfig {
  defaults: () => { id: string; name: string; order: number }[];
  /**
   * The guest database's marker, in its meta table. The categories' predates
   * stores, so it keeps the bare name existing installs already have.
   */
  localSeededKey: string;
  duplicateName: string;
}

export const TAG_KINDS: Record<TagKind, TagKindConfig> = {
  categories: {
    defaults: defaultCategories,
    localSeededKey: '_seeded',
    duplicateName: 'Már van ilyen nevű kategória.',
  },
  stores: {
    defaults: defaultStores,
    localSeededKey: '_seeded_stores',
    duplicateName: 'Már van ilyen nevű bolt.',
  },
};
