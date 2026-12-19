import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentSnapshot,
  type QueryDocumentSnapshot,
} from '@react-native-firebase/firestore';
import { firestore, auth } from '../../services/firebase';
import { watchDoc, watchQuery } from '../../services/firestoreWatch';
import { reportError } from '../../services/sentry';
import { nameKey, normalizeName, toDisplayName, toItemId } from '../../services/normalize';
import type { ListsRepository } from '../ListsRepository';
import { TAGS_SEEDED_ID, TAG_KINDS, type TagKind } from '../../config/tags';
import { DEFAULT_LIST_VIEW } from '../../utils/itemOrder';
import { sortTags } from '../../utils/sortTags';
import type {
  AddItemResult,
  CatalogEntry,
  ListView,
  NewItemDetails,
  ScopeTag,
  ShoppingItem,
  ShoppingList,
} from '../types';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Nincs bejelentkezve felhasználó.');
  return uid;
}

function toShoppingList(snap: QueryDocumentSnapshot<DocumentData>): ShoppingList {
  const data = snap.data();
  return {
    id: snap.id,
    name: data.name,
    groupId: data.groupId ?? null,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function toShoppingItem(listId: string, snap: QueryDocumentSnapshot<DocumentData>): ShoppingItem {
  const data = snap.data();
  return {
    id: snap.id,
    listId,
    name: data.name,
    normalizedName: data.normalizedName,
    quantity: data.quantity ?? null,
    favorite: data.favorite === true,
    categoryId: data.categoryId ?? null,
    storeId: data.storeId ?? null,
    checked: !!data.checked,
    checkedBy: data.checkedBy ?? null,
    checkedByName: data.checkedByName ?? null,
    checkedAt: data.checkedAt ?? null,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function toListView(data: DocumentData | undefined): ListView {
  return {
    byCategory: data?.byCategory === true,
    order: Array.isArray(data?.order) ? data.order.filter((key) => typeof key === 'string') : [],
  };
}

function toTag(snap: QueryDocumentSnapshot<DocumentData>): ScopeTag {
  const data = snap.data();
  return { id: snap.id, name: data.name, order: data.order ?? 0, createdAt: data.createdAt ?? 0 };
}

/**
 * Starts a write without waiting for the server to confirm it.
 *
 * Firestore applies a write to this device at once and the listeners see it
 * straight away, but the promise only settles when the server answers — which
 * offline is never. Tag edits are made from dialogs that wait on them, so
 * waiting for the server would leave them hanging with no connection.
 */
function writeLocally(write: Promise<unknown>, what: string): void {
  write.catch((error) => reportError(error, `firestore:${what}`));
}

/** Scopes whose defaults are known to be in place, so each is checked once a session. */
const seededScopes = new Set<string>();
/** Checks under way, so screens mounting together share one instead of each writing the set. */
const seedingScopes = new Map<string, Promise<void>>();

/** Registered-user repository backed by Firestore. M2 scope: personal (non-group) lists only. */
class FirestoreListsRepositoryImpl implements ListsRepository {
  async getLists(): Promise<ShoppingList[]> {
    const uid = requireUid();
    const q = query(
      collection(firestore, 'lists'),
      where('ownerId', '==', uid),
      where('groupId', '==', null),
      orderBy('updatedAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map(toShoppingList);
  }

  subscribeLists(onChange: (lists: ShoppingList[]) => void): () => void {
    const uid = requireUid();
    const q = query(
      collection(firestore, 'lists'),
      where('ownerId', '==', uid),
      where('groupId', '==', null),
      orderBy('updatedAt', 'desc')
    );
    return watchQuery('lists', q, (snap) => snap.docs.map(toShoppingList), onChange, []);
  }

  /**
   * Checks for a name collision among sibling lists in the same scope
   * (personal, or a given group). The lists query is normally cached (it
   * backs the visible overview screen), but if it isn't — offline, cold
   * start — this can't confirm a collision either way; assume none rather
   * than blocking list creation/renaming while offline.
   */
  private async listNameExists(groupId: string | null, name: string, excludeListId?: string): Promise<boolean> {
    const uid = requireUid();
    const q = groupId
      ? query(collection(firestore, 'lists'), where('groupId', '==', groupId))
      : query(collection(firestore, 'lists'), where('ownerId', '==', uid), where('groupId', '==', null));
    const snap = await getDocs(q).catch(() => null);
    if (!snap) return false;
    const target = normalizeName(name);
    return snap.docs.some(
      (d) => d.id !== excludeListId && normalizeName((d.data() as DocumentData).name) === target
    );
  }

  async createList(
    name: string,
    groupId: string | null = null,
    skipDuplicateCheck = false
  ): Promise<ShoppingList> {
    const uid = requireUid();
    if (!skipDuplicateCheck && (await this.listNameExists(groupId, name))) {
      throw new Error('Már van ilyen nevű lista ebben a körben.');
    }
    const now = Date.now();
    const ref = doc(collection(firestore, 'lists'));
    const list = {
      name: name.trim(),
      groupId,
      ownerId: uid,
      activeItemCount: 0,
      boughtItemCount: 0,
      lastActivityAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(ref, list);
    return { id: ref.id, name: list.name, groupId, createdAt: now, updatedAt: now };
  }

  async getExistingDefaultListId(): Promise<string | null> {
    const uid = requireUid();
    const userSnap = await getDoc(doc(firestore, 'users', uid)).catch(() => null);
    const defaultListId = userSnap?.exists() ? (userSnap.data() as DocumentData).defaultListId : null;
    if (!defaultListId) return null;
    // If we know the id but can't reach/verify the doc (offline), trust the id
    // from the profile rather than reporting "no default list".
    const existing = await getDoc(doc(firestore, 'lists', defaultListId)).catch(() => null);
    return !existing || existing.exists() ? defaultListId : null;
  }

  async getOrCreateDefaultList(): Promise<ShoppingList> {
    const uid = requireUid();
    const userRef = doc(firestore, 'users', uid);
    const userSnap = await getDoc(userRef).catch(() => null);
    const defaultListId = userSnap?.exists() ? (userSnap.data() as DocumentData).defaultListId : null;

    if (defaultListId) {
      const existing = await getDoc(doc(firestore, 'lists', defaultListId)).catch(() => null);
      if (existing?.exists()) return toShoppingList(existing as QueryDocumentSnapshot<DocumentData>);
      // Couldn't read it, but the profile says it exists — reuse the id instead
      // of minting a second "Bevásárlólista".
      if (!existing) {
        return { id: defaultListId, name: 'Bevásárlólista', groupId: null, createdAt: 0, updatedAt: 0 };
      }
    }

    // Unlike the group default list (deterministic id), the personal one gets a
    // random id — creating it without being able to read the profile first
    // would risk a duplicate list once back online, so refuse instead.
    if (!userSnap) {
      throw new Error('Offline állapotban nem hozható létre az alapértelmezett lista. Csatlakozz az internethez.');
    }

    const list = await this.createList('Bevásárlólista', null, true);
    // Both pointers: this is the list the app is writing into *and* the
    // account's private one. Sharing later moves only the first.
    await setDoc(userRef, { defaultListId: list.id, personalListId: list.id }, { merge: true });
    return list;
  }

  async renameList(listId: string, name: string): Promise<void> {
    const current = await getDoc(doc(firestore, 'lists', listId)).catch(() => null);
    const groupId = current?.exists() ? ((current.data() as DocumentData).groupId ?? null) : null;
    if (await this.listNameExists(groupId, name, listId)) {
      throw new Error('Már van ilyen nevű lista ebben a körben.');
    }
    await updateDoc(doc(firestore, 'lists', listId), { name: name.trim(), updatedAt: Date.now() });
  }

  async deleteList(listId: string): Promise<void> {
    const itemsSnap = await getDocs(collection(firestore, 'lists', listId, 'items'));
    const batch = writeBatch(firestore);
    itemsSnap.docs.forEach((itemDoc) => batch.delete(itemDoc.ref));
    batch.delete(doc(firestore, 'lists', listId));
    await batch.commit();
    // On its own, so failing to tidy up cannot keep the list from going. The
    // other members' views of it stay behind, where nothing reads them.
    writeLocally(deleteDoc(this.listViewRef(listId)), 'delete list view');
  }

  /** Under the user, not the list: on a shared list everyone has their own. */
  private listViewRef(listId: string) {
    return doc(firestore, 'users', requireUid(), 'listViews', listId);
  }

  subscribeListView(listId: string, onChange: (view: ListView) => void): () => void {
    return watchDoc(
      'list-view',
      this.listViewRef(listId),
      (snap) => toListView(snap.data() as DocumentData | undefined),
      onChange,
      DEFAULT_LIST_VIEW
    );
  }

  async setListView(listId: string, patch: Partial<ListView>): Promise<void> {
    writeLocally(setDoc(this.listViewRef(listId), patch, { merge: true }), 'list view');
  }

  subscribeListMeta(listId: string, onChange: (list: ShoppingList | null) => void): () => void {
    return watchDoc(
      'list-meta',
      doc(firestore, 'lists', listId),
      (snap) => (snap.exists() ? toShoppingList(snap as QueryDocumentSnapshot<DocumentData>) : null),
      onChange,
      null
    );
  }

  async getItems(listId: string): Promise<ShoppingItem[]> {
    // Deliberately unordered: ordering happens client-side (favourites first,
    // then alphabetical), and a Firestore orderBy silently drops documents that
    // lack the field — which is exactly how an item once became invisible.
    const q = collection(firestore, 'lists', listId, 'items');
    const snap = await getDocs(q);
    return snap.docs.map((d) => toShoppingItem(listId, d));
  }

  subscribeItems(listId: string, onChange: (items: ShoppingItem[]) => void): () => void {
    const q = collection(firestore, 'lists', listId, 'items');
    return watchQuery('items', q, (snap) => snap.docs.map((d) => toShoppingItem(listId, d)), onChange, []);
  }

  async addItem(listId: string, rawName: string, details: NewItemDetails = {}): Promise<AddItemResult> {
    const quantity = details.quantity ?? null;
    const categoryId = details.categoryId ?? null;
    const storeId = details.storeId ?? null;
    const trimmed = toDisplayName(rawName);
    const { normalizedName, id: slugId } = toItemId(trimmed);
    const now = Date.now();
    const items = collection(firestore, 'lists', listId, 'items');

    const key = nameKey(trimmed);
    const slugRef = doc(items, slugId);

    // A product is found by its name, not its id (see nameKey). The query is
    // answered from the cache while offline, and the list's items listener
    // keeps that cache full — but callers screen against the live items first
    // anyway (see useItemsPanel), so this is a backstop, not the guard.
    const sameFolded = await getDocs(query(items, where('normalizedName', '==', normalizedName))).catch(
      () => null
    );
    let existingSnap: DocumentSnapshot<DocumentData> | undefined = sameFolded?.docs.find(
      (d) => nameKey((d.data() as DocumentData).name ?? '') === key
    );
    // getDoc() throws while offline unless the doc is cached, so a failure
    // reads as "nothing there".
    const slugSnap = existingSnap ? null : await getDoc(slugRef).catch(() => null);
    const slugName = slugSnap?.exists() ? (slugSnap.data() as DocumentData).name : undefined;
    if (!existingSnap && typeof slugName === 'string' && nameKey(slugName) === key) {
      existingSnap = slugSnap!;
    }

    if (existingSnap) {
      const data = existingSnap.data() as DocumentData;
      // A doc missing the fields the items query orders by is invisible in the
      // list, yet still blocks re-adding it — re-adding is the only way a user
      // can reach it, so fall through and rewrite it in full to repair it.
      const isComplete = data.createdAt !== undefined && data.checked !== undefined;
      if (isComplete) {
        const item = toShoppingItem(listId, existingSnap as QueryDocumentSnapshot<DocumentData>);
        return { item, wasAlreadyChecked: item.checked };
      }
    }

    // New products keep the accent-free slug as their id while it is free, so
    // two phones adding the same thing offline still land on one document.
    // A second spelling ("viz" beside "víz") gets a generated id. A doc at the
    // slug with no name at all is one of the broken ones above, and is
    // rewritten in place.
    const itemRef =
      existingSnap?.ref ?? (typeof slugName === 'string' && nameKey(slugName) !== key ? doc(items) : slugRef);
    const id = itemRef.id;

    const uid = requireUid();
    // Every field must be written, including the initial checked-state: the
    // items query orders by `checked` and `createdAt`, and Firestore drops
    // documents that are missing an orderBy field — a partial write here
    // would create an item that never shows up in the list at all.
    await setDoc(itemRef, {
      name: trimmed,
      normalizedName,
      quantity,
      favorite: false,
      categoryId,
      storeId,
      checked: false,
      checkedBy: null,
      checkedByName: null,
      checkedAt: null,
      addedBy: uid,
      createdAt: now,
      updatedAt: now,
    });
    // Catalog is maintained server-side by the onItemCreated trigger, which
    // routes the entry to the group's or the owner's catalog as appropriate.

    const item: ShoppingItem = {
      id,
      listId,
      name: trimmed,
      normalizedName,
      quantity,
      favorite: false,
      categoryId,
      storeId,
      checked: false,
      checkedBy: null,
      checkedByName: null,
      checkedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    return { item, wasAlreadyChecked: false };
  }

  async renameItem(listId: string, itemId: string, newName: string): Promise<void> {
    const trimmed = toDisplayName(newName);
    const normalizedName = normalizeName(trimmed);
    const items = collection(firestore, 'lists', listId, 'items');

    // Renamed in place: ids are storage keys, not names (see nameKey), so
    // there is nothing to move and no field to lose on the way. Only another
    // item already called exactly this blocks it; a spelling that differs in
    // its accents is a different name.
    const sameFolded = await getDocs(query(items, where('normalizedName', '==', normalizedName))).catch(
      () => null
    );
    const taken = sameFolded?.docs.some(
      (d) => d.id !== itemId && nameKey((d.data() as DocumentData).name ?? '') === nameKey(trimmed)
    );
    if (taken) throw new Error('Már van ilyen nevű tétel ezen a listán.');

    // The onItemUpdated trigger carries the catalog entry across to the new
    // name.
    await updateDoc(doc(items, itemId), { name: trimmed, normalizedName, updatedAt: Date.now() });
  }

  async setItemQuantity(listId: string, itemId: string, quantity: string | null): Promise<void> {
    await updateDoc(doc(firestore, 'lists', listId, 'items', itemId), {
      quantity,
      updatedAt: Date.now(),
    });
  }

  async setItemFavorite(listId: string, itemId: string, favorite: boolean): Promise<void> {
    await updateDoc(doc(firestore, 'lists', listId, 'items', itemId), {
      favorite,
      updatedAt: Date.now(),
    });
  }

  async setItemCategory(listId: string, itemId: string, categoryId: string | null): Promise<void> {
    // The catalog remembers it through the onItemUpdated trigger, which knows
    // which scope's catalog the list feeds.
    await updateDoc(doc(firestore, 'lists', listId, 'items', itemId), {
      categoryId,
      updatedAt: Date.now(),
    });
  }

  async setItemStore(listId: string, itemId: string, storeId: string | null): Promise<void> {
    // Remembered in the catalog by the onItemUpdated trigger, like the category.
    await updateDoc(doc(firestore, 'lists', listId, 'items', itemId), {
      storeId,
      updatedAt: Date.now(),
    });
  }

  async checkItem(listId: string, itemId: string, checkedByName: string | null): Promise<void> {
    const uid = requireUid();
    await updateDoc(doc(firestore, 'lists', listId, 'items', itemId), {
      checked: true,
      checkedBy: uid,
      checkedByName,
      checkedAt: Date.now(),
      updatedAt: Date.now(),
    });
  }

  async restoreItem(listId: string, itemId: string): Promise<void> {
    await updateDoc(doc(firestore, 'lists', listId, 'items', itemId), {
      checked: false,
      checkedBy: null,
      checkedByName: null,
      checkedAt: null,
      updatedAt: Date.now(),
    });
  }

  async deleteItem(listId: string, itemId: string): Promise<void> {
    await deleteDoc(doc(firestore, 'lists', listId, 'items', itemId));
  }

  async deleteCheckedItems(listId: string): Promise<void> {
    const snap = await getDocs(
      query(collection(firestore, 'lists', listId, 'items'), where('checked', '==', true))
    );
    if (snap.empty) return;

    // Firestore caps a batch at 500 writes. A shopping list will not get near
    // that, but a silent partial failure at the boundary is the kind of bug
    // that only shows up on someone else's list.
    const CHUNK = 400;
    for (let i = 0; i < snap.docs.length; i += CHUNK) {
      const batch = writeBatch(firestore);
      for (const docSnap of snap.docs.slice(i, i + CHUNK)) batch.delete(docSnap.ref);
      await batch.commit();
    }
  }

  /** Resolves a catalog scope directly — the editor isn't tied to any one list. */
  private catalogCollectionForScope(groupId: string | null) {
    const uid = requireUid();
    return groupId
      ? collection(firestore, 'groups', groupId, 'catalog')
      : collection(firestore, 'users', uid, 'catalog');
  }

  async getCatalogEntries(groupId: string | null): Promise<CatalogEntry[]> {
    const q = query(this.catalogCollectionForScope(groupId), orderBy('normalizedName', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name,
        normalizedName: data.normalizedName,
        usageCount: data.usageCount,
        lastUsedAt: data.lastUsedAt,
        createdAt: data.createdAt,
        categoryId: data.categoryId ?? null,
        storeId: data.storeId ?? null,
      } as CatalogEntry;
    });
  }

  async renameCatalogEntry(groupId: string | null, catalogId: string, newName: string): Promise<void> {
    const trimmed = toDisplayName(newName);
    const normalizedName = normalizeName(trimmed);
    const coll = this.catalogCollectionForScope(groupId);

    // In place, like an item: the id is not the name (see nameKey).
    const sameFolded = await getDocs(query(coll, where('normalizedName', '==', normalizedName)));
    const taken = sameFolded.docs.some(
      (d) => d.id !== catalogId && nameKey((d.data() as DocumentData).name ?? '') === nameKey(trimmed)
    );
    if (taken) throw new Error('Már van ilyen nevű termék a katalógusban.');

    const ref = doc(coll, catalogId);
    if (!(await getDoc(ref)).exists()) throw new Error('A termék már nem létezik a katalógusban.');
    await updateDoc(ref, { name: trimmed, normalizedName });
  }

  async deleteCatalogEntry(groupId: string | null, catalogId: string): Promise<void> {
    await deleteDoc(doc(this.catalogCollectionForScope(groupId), catalogId));
  }

  private tagsCollection(kind: TagKind, groupId: string | null) {
    return groupId
      ? collection(firestore, 'groups', groupId, kind)
      : collection(firestore, 'users', requireUid(), kind);
  }

  subscribeTags(kind: TagKind, groupId: string | null, onChange: (tags: ScopeTag[]) => void): () => void {
    return watchQuery(
      `tags:${kind}`,
      this.tagsCollection(kind, groupId),
      (snap) => sortTags(snap.docs.filter((d) => d.id !== TAGS_SEEDED_ID).map((d) => toTag(d))),
      onChange,
      []
    );
  }

  ensureDefaultTags(kind: TagKind, groupId: string | null): Promise<void> {
    const scopeKey = `${kind}:${groupId ?? `user:${requireUid()}`}`;
    if (seededScopes.has(scopeKey)) return Promise.resolve();
    let pending = seedingScopes.get(scopeKey);
    if (!pending) {
      pending = this.seedDefaultTags(kind, groupId, scopeKey).finally(() => {
        seedingScopes.delete(scopeKey);
      });
      seedingScopes.set(scopeKey, pending);
    }
    return pending;
  }

  private async seedDefaultTags(kind: TagKind, groupId: string | null, scopeKey: string): Promise<void> {
    const coll = this.tagsCollection(kind, groupId);
    const markerRef = doc(coll, TAGS_SEEDED_ID);
    // From the server, never the cache: an empty cache says nothing about
    // whether the defaults were written, and writing them again over a set
    // someone has since edited would undo their edits. Offline this throws,
    // and the next screen that needs them tries again.
    const marker = await getDocFromServer(markerRef).catch(() => null);
    if (!marker) return;
    if (marker.exists()) {
      seededScopes.add(scopeKey);
      return;
    }
    const now = Date.now();
    const batch = writeBatch(firestore);
    for (const tag of TAG_KINDS[kind].defaults()) {
      batch.set(doc(coll, tag.id), { name: tag.name, order: tag.order, createdAt: now });
    }
    batch.set(markerRef, { seededAt: now });
    await batch.commit();
    seededScopes.add(scopeKey);
  }

  async createTag(kind: TagKind, groupId: string | null, name: string, order: number): Promise<ScopeTag> {
    const trimmed = name.trim();
    const { normalizedName, id: baseId } = toItemId(trimmed);
    const coll = this.tagsCollection(kind, groupId);
    // The tags are being watched, so this is normally answered from the cache
    // even offline; if it cannot be answered, assume the slug is free.
    const existing = await getDoc(doc(coll, baseId)).catch(() => null);
    let id = baseId;
    if (existing?.exists()) {
      if (normalizeName((existing.data() as DocumentData).name ?? '') === normalizedName) {
        throw new Error(TAG_KINDS[kind].duplicateName);
      }
      // Taken by a tag since renamed to something else.
      id = `${baseId}-${Date.now().toString(36)}`;
    }
    const tag: ScopeTag = { id, name: trimmed, order, createdAt: Date.now() };
    writeLocally(
      setDoc(doc(coll, id), { name: tag.name, order: tag.order, createdAt: tag.createdAt }),
      `create ${kind}`
    );
    return tag;
  }

  async renameTag(kind: TagKind, groupId: string | null, tagId: string, name: string): Promise<void> {
    writeLocally(
      updateDoc(doc(this.tagsCollection(kind, groupId), tagId), { name: name.trim() }),
      `rename ${kind}`
    );
  }

  async deleteTag(kind: TagKind, groupId: string | null, tagId: string): Promise<void> {
    writeLocally(deleteDoc(doc(this.tagsCollection(kind, groupId), tagId)), `delete ${kind}`);
  }

  async setTagOrders(
    kind: TagKind,
    groupId: string | null,
    orders: { id: string; order: number }[]
  ): Promise<void> {
    if (orders.length === 0) return;
    const coll = this.tagsCollection(kind, groupId);
    const batch = writeBatch(firestore);
    for (const { id, order } of orders) batch.update(doc(coll, id), { order });
    writeLocally(batch.commit(), `reorder ${kind}`);
  }
}

export const FirestoreListsRepository: ListsRepository = new FirestoreListsRepositoryImpl();
