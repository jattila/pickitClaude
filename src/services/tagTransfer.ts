import { collection, doc, getDocs, writeBatch } from '@react-native-firebase/firestore';
import { firestore } from './firebase';
import { FirestoreListsRepository } from '../data/cloud/FirestoreListsRepository';
import type { TagKind } from '../config/tags';

/**
 * Carries categories and shops across when a list changes scope.
 *
 * An item keeps the ids of its category and shop, but both belong to a scope:
 * the group's, or the owner's for personal lists. Without this, sharing a list
 * would leave every item pointing at tags the group does not have, and the
 * whole list would fall into "Egyéb" and lose its shops at the moment it is
 * shown to others.
 *
 * Best-effort throughout: the list has already changed hands by the time this
 * runs, and a missing tag only ever costs a heading or an icon.
 */

const KINDS: TagKind[] = ['categories', 'stores'];

/** The item field that points at a tag of this kind. */
const ITEM_FIELD: Record<TagKind, 'categoryId' | 'storeId'> = {
  categories: 'categoryId',
  stores: 'storeId',
};

function tagsOf(kind: TagKind, groupId: string | null, uid: string) {
  return groupId
    ? collection(firestore, 'groups', groupId, kind)
    : collection(firestore, 'users', uid, kind);
}

/**
 * A brand-new group takes the sharer's whole sets, order and all, so the list
 * looks to the others exactly as it did to its owner. The `_seeded` markers go
 * along with them, which keeps the defaults from being written over the copy.
 */
export async function copyAllTagsToNewGroup(uid: string, groupId: string): Promise<void> {
  for (const kind of KINDS) {
    await FirestoreListsRepository.ensureDefaultTags(kind, null);
    const source = await getDocs(tagsOf(kind, null, uid));
    if (source.empty) continue;
    const target = tagsOf(kind, groupId, uid);
    const batch = writeBatch(firestore);
    for (const tag of source.docs) batch.set(doc(target, tag.id), tag.data());
    await batch.commit();
  }
}

/**
 * A scope that already has its own sets keeps them, and their order. Only the
 * tags this list's items use and the scope lacks are added, at the end, where
 * the people who shop that scope can move them.
 */
export async function copyListTags(
  listId: string,
  uid: string,
  fromGroupId: string | null,
  toGroupId: string | null
): Promise<void> {
  const items = await getDocs(collection(firestore, 'lists', listId, 'items'));
  for (const kind of KINDS) {
    const usedIds = new Set<string>();
    for (const item of items.docs) {
      const tagId = item.data()[ITEM_FIELD[kind]];
      if (typeof tagId === 'string') usedIds.add(tagId);
    }
    if (usedIds.size === 0) continue;

    // Defaults first, so they cannot later be written over what is copied here.
    await FirestoreListsRepository.ensureDefaultTags(kind, toGroupId);

    const target = tagsOf(kind, toGroupId, uid);
    const [sourceSnap, targetSnap] = await Promise.all([
      getDocs(tagsOf(kind, fromGroupId, uid)),
      getDocs(target),
    ]);
    const present = new Set(targetSnap.docs.map((d) => d.id));
    const missing = sourceSnap.docs
      .filter((d) => usedIds.has(d.id) && !present.has(d.id))
      .sort((a, b) => (a.data().order ?? 0) - (b.data().order ?? 0));
    if (missing.length === 0) continue;

    let nextOrder =
      targetSnap.docs.reduce((max, d) => Math.max(max, Number(d.data().order) || 0), -1) + 1;
    const batch = writeBatch(firestore);
    for (const tag of missing) {
      batch.set(doc(target, tag.id), { ...tag.data(), order: nextOrder });
      nextOrder += 1;
    }
    await batch.commit();
  }
}
