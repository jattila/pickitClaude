import { collection, doc, getDocs, writeBatch } from '@react-native-firebase/firestore';
import { firestore } from './firebase';
import { FirestoreListsRepository } from '../data/cloud/FirestoreListsRepository';

/**
 * Carries categories across when a list changes scope.
 *
 * An item keeps the id of its category, but categories belong to a scope: the
 * group's, or the owner's for personal lists. Without this, sharing a list
 * would leave every item pointing at a category the group does not have, and
 * the whole list would fall into "Egyéb" at the moment it is shown to others.
 *
 * Best-effort throughout: the list has already changed hands by the time this
 * runs, and a missing category only ever costs a heading.
 */

function categoriesOf(groupId: string | null, uid: string) {
  return groupId
    ? collection(firestore, 'groups', groupId, 'categories')
    : collection(firestore, 'users', uid, 'categories');
}

/**
 * A brand-new group takes the sharer's whole set, order and all, so the list
 * looks to the others exactly as it did to its owner. The `_seeded` marker goes
 * along with it, which keeps the defaults from being written over the copy.
 */
export async function copyAllCategoriesToNewGroup(uid: string, groupId: string): Promise<void> {
  await FirestoreListsRepository.ensureDefaultCategories(null);
  const source = await getDocs(categoriesOf(null, uid));
  if (source.empty) return;
  const target = categoriesOf(groupId, uid);
  const batch = writeBatch(firestore);
  for (const category of source.docs) batch.set(doc(target, category.id), category.data());
  await batch.commit();
}

/**
 * A scope that already has its own set keeps it, and its order. Only the
 * categories this list's items use and the scope lacks are added, at the end,
 * where the people who shop that scope can move them.
 */
export async function copyListCategories(
  listId: string,
  uid: string,
  fromGroupId: string | null,
  toGroupId: string | null
): Promise<void> {
  const items = await getDocs(collection(firestore, 'lists', listId, 'items'));
  const usedIds = new Set<string>();
  for (const item of items.docs) {
    const categoryId = item.data().categoryId;
    if (typeof categoryId === 'string') usedIds.add(categoryId);
  }
  if (usedIds.size === 0) return;

  // Defaults first, so they cannot later be written over what is copied here.
  await FirestoreListsRepository.ensureDefaultCategories(toGroupId);

  const target = categoriesOf(toGroupId, uid);
  const [sourceSnap, targetSnap] = await Promise.all([
    getDocs(categoriesOf(fromGroupId, uid)),
    getDocs(target),
  ]);
  const present = new Set(targetSnap.docs.map((d) => d.id));
  const missing = sourceSnap.docs
    .filter((d) => usedIds.has(d.id) && !present.has(d.id))
    .sort((a, b) => (a.data().order ?? 0) - (b.data().order ?? 0));
  if (missing.length === 0) return;

  let nextOrder =
    targetSnap.docs.reduce((max, d) => Math.max(max, Number(d.data().order) || 0), -1) + 1;
  const batch = writeBatch(firestore);
  for (const category of missing) {
    batch.set(doc(target, category.id), { ...category.data(), order: nextOrder });
    nextOrder += 1;
  }
  await batch.commit();
}
