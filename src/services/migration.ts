import { collection, doc, getDocs, writeBatch } from '@react-native-firebase/firestore';
import { firestore } from './firebase';
import { getDb } from '../data/local/db';
import { TAGS_SEEDED_ID, TAG_KINDS, type TagKind } from '../config/tags';
import { nameKey } from './normalize';
import { reportError } from './sentry';

const BATCH_LIMIT = 400; // stay comfortably under Firestore's 500-write batch cap

interface LocalList {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

interface LocalItem {
  id: string;
  name: string;
  normalizedName: string;
  quantity: string | null;
  favorite: number;
  categoryId: string | null;
  storeId: string | null;
  checked: number;
  checkedByName: string | null;
  checkedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

interface LocalCatalogEntry {
  id: string;
  name: string;
  normalizedName: string;
  usageCount: number;
  lastUsedAt: number;
  createdAt: number;
  categoryId: string | null;
  storeId: string | null;
}

interface LocalTag {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: number;
}

interface LocalListView {
  listId: string;
  byCategory: number;
  itemOrder: string;
}

export interface MigrationResult {
  /** Whether anything actually moved — drives the "your list is in the cloud now" notice. */
  migrated: boolean;
  /** The guest's quick-add list, to be recorded on the profile the caller writes. */
  defaultListId: string | null;
}

/** Cheap enough to ask on any screen that needs to word itself differently. */
export async function hasLocalData(): Promise<boolean> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM lists');
  return (row?.count ?? 0) > 0;
}

/**
 * Moves everything the phone holds locally into a freshly created account, once,
 * and then empties the local database.
 *
 * This runs exactly one time per account: the first verification after
 * registration, which is the only moment a guest's list would otherwise be lost.
 * Every later sign-in leaves local data alone — on a shared or borrowed phone,
 * migrating would sweep somebody else's shopping list into the account that
 * happens to be signing in.
 *
 * Deliberately does not touch the `users/{uid}` document itself — it returns the
 * default list id for the caller to write instead. The caller uses that
 * document's absence to decide whether to run this at all, so a half-written
 * profile here would look like a finished one and permanently strand whatever is
 * left. (Its `catalog` subcollection is fair game: writing into a subcollection
 * does not bring the parent document into existence.)
 */
export async function migrateGuestDataToCloud(uid: string): Promise<MigrationResult> {
  const db = await getDb();
  const lists = await db.getAllAsync<LocalList>('SELECT * FROM lists');
  if (lists.length === 0) return { migrated: false, defaultListId: null };

  const defaultMeta = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM meta WHERE key = 'defaultListId'"
  );
  const defaultListId = defaultMeta?.value ?? null;

  let batch = writeBatch(firestore);
  let opCount = 0;
  const queue = async (write: () => void) => {
    write();
    opCount += 1;
    if (opCount >= BATCH_LIMIT) {
      await batch.commit();
      batch = writeBatch(firestore);
      opCount = 0;
    }
  };
  const flush = async () => {
    if (opCount > 0) {
      await batch.commit();
      batch = writeBatch(firestore);
      opCount = 0;
    }
  };

  const itemsByList = new Map<string, LocalItem[]>();
  for (const list of lists) {
    itemsByList.set(
      list.id,
      await db.getAllAsync<LocalItem>('SELECT * FROM items WHERE listId = ?', [list.id])
    );
  }

  // Lists must be committed *before* their items: the items/{itemId} security
  // rule does a get() on the parent list doc, and within a single atomic batch
  // that get() only sees the database state from before the batch — writing a
  // list and its own items together makes the parent look like it doesn't exist
  // yet, and the whole batch is rejected.
  for (const list of lists) {
    await queue(() =>
      batch.set(doc(firestore, 'lists', list.id), {
        name: list.name,
        groupId: null,
        ownerId: uid,
        // Counters start at 0 — the onItemCreated trigger increments them as the
        // migrated items land, so setting them here would double-count.
        activeItemCount: 0,
        boughtItemCount: 0,
        lastActivityAt: list.updatedAt,
        createdAt: list.createdAt,
        updatedAt: list.updatedAt,
      })
    );
  }
  await flush();

  // By name, not id: a catalog entry and its item need not share one.
  const migratedNames = new Set<string>();
  for (const list of lists) {
    for (const item of itemsByList.get(list.id) ?? []) {
      migratedNames.add(nameKey(item.name));
      await queue(() =>
        batch.set(doc(firestore, 'lists', list.id, 'items', item.id), {
          name: item.name,
          normalizedName: item.normalizedName,
          quantity: item.quantity ?? null,
          favorite: !!item.favorite,
          categoryId: item.categoryId ?? null,
          storeId: item.storeId ?? null,
          checked: !!item.checked,
          checkedBy: item.checked ? uid : null,
          checkedByName: item.checkedByName ?? null,
          checkedAt: item.checkedAt ?? null,
          addedBy: uid,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        })
      );
    }
  }
  await flush();

  // Products the guest typed at some point but which aren't on any list right
  // now. The onItemCreated trigger rebuilds catalog entries for everything that
  // *is* on a list, so copying those too would double-count their usage — these
  // are the only ones that would otherwise vanish from autocomplete.
  //
  // A product the account already has keeps its own entry. An id the account
  // uses for another spelling ("víz" under viz, the guest's "viz") is left to
  // it, and the guest's entry gets a new one.
  const catalog = await db.getAllAsync<LocalCatalogEntry>('SELECT * FROM catalog');
  const accountCatalogRef = collection(firestore, 'users', uid, 'catalog');
  const accountCatalog = await getDocs(accountCatalogRef).catch(() => null);
  const accountNames = new Set(accountCatalog?.docs.map((d) => nameKey(String(d.data().name ?? ''))) ?? []);
  const accountIds = new Set(accountCatalog?.docs.map((d) => d.id) ?? []);
  for (const entry of catalog) {
    const key = nameKey(entry.name);
    if (migratedNames.has(key) || accountNames.has(key)) continue;
    const ref = accountIds.has(entry.id) ? doc(accountCatalogRef) : doc(accountCatalogRef, entry.id);
    await queue(() =>
      batch.set(ref, {
        name: entry.name,
        normalizedName: entry.normalizedName,
        usageCount: entry.usageCount,
        lastUsedAt: entry.lastUsedAt,
        createdAt: entry.createdAt,
        categoryId: entry.categoryId ?? null,
        storeId: entry.storeId ?? null,
      })
    );
  }
  await flush();

  // The categories and shops the migrated items point at. Any the account
  // already has are left as they are; if they cannot be read, everything is
  // copied, which at worst puts the guest's names back over the same ids.
  const kinds: TagKind[] = ['categories', 'stores'];
  for (const kind of kinds) {
    const tags = await db.getAllAsync<LocalTag>(`SELECT * FROM ${kind}`);
    const seededHere = await db.getFirstAsync('SELECT value FROM meta WHERE key = ?', [
      TAG_KINDS[kind].localSeededKey,
    ]);
    const accountTags = await getDocs(collection(firestore, 'users', uid, kind)).catch(() => null);
    const inAccount = new Set(accountTags?.docs.map((d) => d.id) ?? []);
    for (const tag of tags) {
      if (inAccount.has(tag.id)) continue;
      await queue(() =>
        batch.set(doc(firestore, 'users', uid, kind, tag.id), {
          name: tag.name,
          order: tag.sortOrder,
          createdAt: tag.createdAt,
        })
      );
    }
    // Carried over so the defaults the guest deleted do not come back.
    if (seededHere && !inAccount.has(TAGS_SEEDED_ID)) {
      await queue(() =>
        batch.set(doc(firestore, 'users', uid, kind, TAGS_SEEDED_ID), { seededAt: Date.now() })
      );
    }
  }
  await flush();

  // How the guest had each list set up. List and item ids carry over as they
  // are, so the saved order still fits. Last and on its own: the lists are
  // safely up by now, and losing an order is no reason to hold them back.
  try {
    const views = await db.getAllAsync<LocalListView>('SELECT * FROM list_views');
    const viewBatch = writeBatch(firestore);
    const moved = views.filter((view) => itemsByList.has(view.listId));
    for (const view of moved) {
      viewBatch.set(doc(firestore, 'users', uid, 'listViews', view.listId), {
        byCategory: !!view.byCategory,
        order: JSON.parse(view.itemOrder),
      });
    }
    if (moved.length > 0) await viewBatch.commit();
  } catch (error) {
    reportError(error, 'migration:list-views');
  }

  // Everything is up. Clearing the local tables is what makes the account's copy
  // the only one: from here the phone's storage starts a separate, empty life and
  // is seen again only after signing out.
  await db.execAsync(
    'DELETE FROM items; DELETE FROM lists; DELETE FROM catalog; DELETE FROM categories; DELETE FROM stores; DELETE FROM list_views;'
  );
  await db.runAsync("DELETE FROM meta WHERE key = 'defaultListId'");
  // The next guest on this phone starts with the default categories and shops again.
  for (const kind of kinds) {
    await db.runAsync('DELETE FROM meta WHERE key = ?', [TAG_KINDS[kind].localSeededKey]);
  }

  return { migrated: true, defaultListId };
}
