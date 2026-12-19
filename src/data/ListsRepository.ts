import type { TagKind } from '../config/tags';
import type {
  AddItemResult,
  CatalogEntry,
  ListView,
  NewItemDetails,
  ScopeTag,
  ShoppingItem,
  ShoppingList,
} from './types';

/**
 * Common data-access contract implemented by both the guest (SQLite) and
 * registered-user (Firestore) backends, so screens/hooks don't need to know
 * which one is currently active.
 */
export interface ListsRepository {
  getLists(): Promise<ShoppingList[]>;
  /** Fires `onChange` whenever the lists collection changes; returns an unsubscribe fn. */
  subscribeLists(onChange: (lists: ShoppingList[]) => void): () => void;

  /** `groupId` is ignored by the guest (local) repository — guests have no groups. */
  createList(name: string, groupId?: string | null): Promise<ShoppingList>;
  renameList(listId: string, name: string): Promise<void>;
  deleteList(listId: string): Promise<void>;
  /**
   * The personal list used for "quick add" (no list picked explicitly).
   * `getExistingDefaultListId` returns it only if it already exists (never
   * creates), so merely opening the app makes no list; `getOrCreateDefaultList`
   * creates it lazily on the first loose item added.
   */
  getExistingDefaultListId(): Promise<string | null>;
  getOrCreateDefaultList(): Promise<ShoppingList>;
  /** Single-list metadata (name, groupId, ...) regardless of whether it's personal or a group list. */
  subscribeListMeta(listId: string, onChange: (list: ShoppingList | null) => void): () => void;

  /** How this person looks at the list (see ListView), never how the others do. */
  subscribeListView(listId: string, onChange: (view: ListView) => void): () => void;
  /** Changes only what is given: switching to categories keeps the order. */
  setListView(listId: string, patch: Partial<ListView>): Promise<void>;

  getItems(listId: string): Promise<ShoppingItem[]>;
  subscribeItems(listId: string, onChange: (items: ShoppingItem[]) => void): () => void;

  /**
   * Adds (or re-targets) an item by name. Because the item id is derived from the
   * normalized name, adding an already-checked product returns `wasAlreadyChecked: true`
   * instead of silently reactivating it — the UI must ask for confirmation before
   * calling `restoreItem`.
   */
  addItem(listId: string, rawName: string, details?: NewItemDetails): Promise<AddItemResult>;
  renameItem(listId: string, itemId: string, newName: string): Promise<void>;
  /**
   * Free text ("2", "2 kg", "1 doboz") rather than a number — quantities are
   * as often a unit or a package as a count. Never reaches the catalog: that
   * is keyed on the product, and "2 kg" is not a different product from "kg".
   */
  setItemQuantity(listId: string, itemId: string, quantity: string | null): Promise<void>;
  setItemFavorite(listId: string, itemId: string, favorite: boolean): Promise<void>;
  /** Also remembered in the catalog, so the product lands in it the next time it is added. */
  setItemCategory(listId: string, itemId: string, categoryId: string | null): Promise<void>;
  /** Remembered in the catalog the same way as the category. */
  setItemStore(listId: string, itemId: string, storeId: string | null): Promise<void>;
  checkItem(listId: string, itemId: string, checkedByName: string | null): Promise<void>;
  restoreItem(listId: string, itemId: string): Promise<void>;
  deleteItem(listId: string, itemId: string): Promise<void>;

  /**
   * Clears everything already bought off the list in one go — the tidy-up
   * after a shop, which item by item is tedious enough that the "Megvéve"
   * section just grows instead.
   *
   * Catalog entries stay: the products were real, and the catalog exists so
   * they can be added again quickly. Only a rename says a name was a mistake.
   */
  deleteCheckedItems(listId: string): Promise<void>;

  /**
   * The whole catalog for a scope (null = the caller's personal one). Backs
   * both the catalog editor and autocomplete: matching happens client-side,
   * since Firestore can only do prefix ranges and suggestions need to match
   * mid-word too.
   */
  getCatalogEntries(groupId: string | null): Promise<CatalogEntry[]>;
  renameCatalogEntry(groupId: string | null, catalogId: string, newName: string): Promise<void>;
  deleteCatalogEntry(groupId: string | null, catalogId: string): Promise<void>;

  /**
   * A scope's tags of one kind (null = the caller's personal ones), sorted by
   * their order. Live, because other members reorder and rename them.
   */
  subscribeTags(kind: TagKind, groupId: string | null, onChange: (tags: ScopeTag[]) => void): () => void;
  /**
   * Writes the default set into a scope that has never had one. Online only in
   * the cloud: a write queued offline could land after someone has already
   * renamed a default, and put the old name back.
   */
  ensureDefaultTags(kind: TagKind, groupId: string | null): Promise<void>;
  /**
   * Resolves as soon as the tag exists on this device, without waiting for the
   * server — the caller usually goes straight on to put an item in it.
   */
  createTag(kind: TagKind, groupId: string | null, name: string, order: number): Promise<ScopeTag>;
  renameTag(kind: TagKind, groupId: string | null, tagId: string, name: string): Promise<void>;
  /**
   * Items in it are left alone: a category that no longer exists reads as
   * "Egyéb", a shop that no longer exists as "anywhere".
   */
  deleteTag(kind: TagKind, groupId: string | null, tagId: string): Promise<void>;
  /** Writes the given orders, for the tags whose order has changed. */
  setTagOrders(kind: TagKind, groupId: string | null, orders: { id: string; order: number }[]): Promise<void>;
}
