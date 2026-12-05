import { getFirestore, CollectionReference, DocumentReference, DocumentSnapshot } from 'firebase-admin/firestore';

/**
 * What makes two names the same product: case and spacing do not matter,
 * accents do ("víz" and "viz" are two names). A copy of nameKey in the app's
 * src/services/normalize.ts; change both together.
 */
export function nameKey(rawName: string): string {
  return rawName.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * A list's catalog lives with its scope so catalogs never mix: group lists feed
 * the shared group catalog, personal lists feed the owner's personal one.
 */
export function catalogCollectionForList(list: FirebaseFirestore.DocumentData): CollectionReference {
  const db = getFirestore();
  return list.groupId
    ? db.collection('groups').doc(list.groupId).collection('catalog')
    : db.collection('users').doc(list.ownerId).collection('catalog');
}

/**
 * The entry for exactly this name, if the catalog has one. Entries are found by
 * name, never by id: an id is the accent-free slug of whichever spelling got
 * there first, so it does not say which spelling an entry holds, and an item's
 * id says nothing about its entry's.
 */
export async function findCatalogEntry(
  catalog: CollectionReference,
  name: string,
  normalizedName: string
): Promise<DocumentSnapshot | null> {
  if (typeof name !== 'string' || typeof normalizedName !== 'string') return null;
  const snap = await catalog.where('normalizedName', '==', normalizedName).get();
  return snap.docs.find((d) => nameKey(String(d.get('name') ?? '')) === nameKey(name)) ?? null;
}

/**
 * The category and shop an item carries, for its product's catalog entry to
 * remember. Only those it has: adding a product without picking one is not a
 * statement that it has none.
 */
export function rememberedTags(item: FirebaseFirestore.DocumentData): {
  categoryId?: string;
  storeId?: string;
} {
  return {
    ...(typeof item.categoryId === 'string' ? { categoryId: item.categoryId } : {}),
    ...(typeof item.storeId === 'string' ? { storeId: item.storeId } : {}),
  };
}

/**
 * Where a new entry goes: the item's own id while the catalog has nothing
 * there, so an entry and its item usually share one, otherwise a generated id.
 */
export async function newCatalogRef(catalog: CollectionReference, preferredId: string): Promise<DocumentReference> {
  const preferred = catalog.doc(preferredId);
  return (await preferred.get()).exists ? catalog.doc() : preferred;
}
