import { getDb } from './db';
import { nameKey, normalizeName, toDisplayName, toItemId } from '../../services/normalize';
import type { ListsRepository } from '../ListsRepository';
import { TAG_KINDS, type TagKind } from '../../config/tags';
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

function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function toShoppingList(row: any): ShoppingList {
  return {
    id: row.id,
    name: row.name,
    groupId: null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toTag(row: any): ScopeTag {
  return { id: row.id, name: row.name, order: row.sortOrder, createdAt: row.createdAt };
}

function toShoppingItem(row: any): ShoppingItem {
  return {
    id: row.id,
    listId: row.listId,
    name: row.name,
    normalizedName: row.normalizedName,
    quantity: row.quantity ?? null,
    favorite: !!row.favorite,
    categoryId: row.categoryId ?? null,
    storeId: row.storeId ?? null,
    checked: !!row.checked,
    checkedBy: null,
    checkedByName: row.checkedByName ?? null,
    checkedAt: row.checkedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Guest-mode repository backed entirely by on-device SQLite — no network involved. */
class LocalListsRepositoryImpl implements ListsRepository {
  private listsListeners = new Set<(lists: ShoppingList[]) => void>();
  private itemsListeners = new Map<string, Set<(items: ShoppingItem[]) => void>>();
  private viewListeners = new Map<string, Set<(view: ListView) => void>>();
  private tagListeners: Record<TagKind, Set<(tags: ScopeTag[]) => void>> = {
    categories: new Set(),
    stores: new Set(),
  };
  // The home screen and an open list both ask for the defaults as they mount;
  // the second ask joins the first instead of racing it.
  private seeding: Partial<Record<TagKind, Promise<void>>> = {};

  private async notifyListsChanged() {
    if (this.listsListeners.size === 0) return;
    const lists = await this.getLists();
    this.listsListeners.forEach((cb) => cb(lists));
  }

  private async notifyItemsChanged(listId: string) {
    const listeners = this.itemsListeners.get(listId);
    if (!listeners || listeners.size === 0) return;
    const items = await this.getItems(listId);
    listeners.forEach((cb) => cb(items));
  }

  private async notifyTagsChanged(kind: TagKind) {
    if (this.tagListeners[kind].size === 0) return;
    const tags = await this.getTags(kind);
    this.tagListeners[kind].forEach((cb) => cb(tags));
  }

  async getLists(): Promise<ShoppingList[]> {
    const db = await getDb();
    const rows = await db.getAllAsync('SELECT * FROM lists ORDER BY updatedAt DESC');
    return rows.map(toShoppingList);
  }

  subscribeLists(onChange: (lists: ShoppingList[]) => void): () => void {
    this.listsListeners.add(onChange);
    this.getLists().then(onChange);
    return () => this.listsListeners.delete(onChange);
  }

  subscribeListMeta(listId: string, onChange: (list: ShoppingList | null) => void): () => void {
    const listener = (lists: ShoppingList[]) => onChange(lists.find((l) => l.id === listId) ?? null);
    this.listsListeners.add(listener);
    this.getLists().then(listener);
    return () => this.listsListeners.delete(listener);
  }

  async createList(
    name: string,
    _groupId: string | null = null,
    skipDuplicateCheck = false
  ): Promise<ShoppingList> {
    // Guests have no groups — always creates a personal list regardless of _groupId.
    const db = await getDb();

    if (!skipDuplicateCheck) {
      const existing = await this.getLists();
      if (existing.some((l) => normalizeName(l.name) === normalizeName(name))) {
        throw new Error('Már van ilyen nevű listád.');
      }
    }

    const now = Date.now();
    const id = generateId('list');
    await db.runAsync('INSERT INTO lists (id, name, createdAt, updatedAt) VALUES (?, ?, ?, ?)', [
      id,
      name.trim(),
      now,
      now,
    ]);
    await this.notifyListsChanged();
    return { id, name: name.trim(), groupId: null, createdAt: now, updatedAt: now };
  }

  async getExistingDefaultListId(): Promise<string | null> {
    const db = await getDb();
    const metaRow = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'defaultListId'"
    );
    if (!metaRow) return null;
    const existing = await db.getFirstAsync<any>('SELECT id FROM lists WHERE id = ?', [metaRow.value]);
    return existing ? metaRow.value : null;
  }

  async getOrCreateDefaultList(): Promise<ShoppingList> {
    const db = await getDb();
    const metaRow = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'defaultListId'"
    );
    if (metaRow) {
      const existing = await db.getFirstAsync<any>('SELECT * FROM lists WHERE id = ?', [metaRow.value]);
      if (existing) return toShoppingList(existing);
    }

    const list = await this.createList('Bevásárlólista', null, true);
    await db.runAsync(
      "INSERT INTO meta (key, value) VALUES ('defaultListId', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [list.id]
    );
    return list;
  }

  async renameList(listId: string, name: string): Promise<void> {
    const db = await getDb();
    const existing = await this.getLists();
    if (existing.some((l) => l.id !== listId && normalizeName(l.name) === normalizeName(name))) {
      throw new Error('Már van ilyen nevű listád.');
    }
    await db.runAsync('UPDATE lists SET name = ?, updatedAt = ? WHERE id = ?', [
      name.trim(),
      Date.now(),
      listId,
    ]);
    await this.notifyListsChanged();
  }

  async deleteList(listId: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM items WHERE listId = ?', [listId]);
    await db.runAsync('DELETE FROM lists WHERE id = ?', [listId]);
    await db.runAsync('DELETE FROM list_views WHERE listId = ?', [listId]);
    await this.notifyListsChanged();
  }

  private async getListView(listId: string): Promise<ListView> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ byCategory: number; itemOrder: string }>(
      'SELECT byCategory, itemOrder FROM list_views WHERE listId = ?',
      [listId]
    );
    return row ? { byCategory: !!row.byCategory, order: JSON.parse(row.itemOrder) } : DEFAULT_LIST_VIEW;
  }

  subscribeListView(listId: string, onChange: (view: ListView) => void): () => void {
    if (!this.viewListeners.has(listId)) this.viewListeners.set(listId, new Set());
    const listeners = this.viewListeners.get(listId)!;
    listeners.add(onChange);
    this.getListView(listId).then(onChange);
    return () => listeners.delete(onChange);
  }

  async setListView(listId: string, { byCategory, order }: Partial<ListView>): Promise<void> {
    const db = await getDb();
    await db.runAsync('INSERT OR IGNORE INTO list_views (listId) VALUES (?)', [listId]);
    if (byCategory !== undefined) {
      await db.runAsync('UPDATE list_views SET byCategory = ? WHERE listId = ?', [byCategory ? 1 : 0, listId]);
    }
    if (order !== undefined) {
      await db.runAsync('UPDATE list_views SET itemOrder = ? WHERE listId = ?', [JSON.stringify(order), listId]);
    }
    const listeners = this.viewListeners.get(listId);
    if (!listeners || listeners.size === 0) return;
    const view = await this.getListView(listId);
    listeners.forEach((cb) => cb(view));
  }

  async getItems(listId: string): Promise<ShoppingItem[]> {
    const db = await getDb();
    const rows = await db.getAllAsync(
      'SELECT * FROM items WHERE listId = ? ORDER BY checked ASC, createdAt ASC',
      [listId]
    );
    return rows.map(toShoppingItem);
  }

  subscribeItems(listId: string, onChange: (items: ShoppingItem[]) => void): () => void {
    if (!this.itemsListeners.has(listId)) this.itemsListeners.set(listId, new Set());
    const listeners = this.itemsListeners.get(listId)!;
    listeners.add(onChange);
    this.getItems(listId).then(onChange);
    return () => listeners.delete(onChange);
  }

  async addItem(listId: string, rawName: string, details: NewItemDetails = {}): Promise<AddItemResult> {
    const quantity = details.quantity ?? null;
    const categoryId = details.categoryId ?? null;
    const storeId = details.storeId ?? null;
    const trimmed = toDisplayName(rawName);
    const { normalizedName, id: slugId } = toItemId(trimmed);
    const db = await getDb();
    const now = Date.now();

    // Found by name, not id (see nameKey): "viz" is not "víz".
    const sameFolded = await db.getAllAsync<any>(
      'SELECT * FROM items WHERE listId = ? AND normalizedName = ?',
      [listId, normalizedName]
    );
    const existing = sameFolded.find((row) => nameKey(row.name) === nameKey(trimmed));
    if (existing) {
      const item = toShoppingItem(existing);
      return { item, wasAlreadyChecked: item.checked };
    }

    // The accent-free slug while it is free, a generated id for a second
    // spelling of it.
    const slugTaken = await db.getFirstAsync('SELECT id FROM items WHERE listId = ? AND id = ?', [
      listId,
      slugId,
    ]);
    const id = slugTaken ? generateId('item') : slugId;

    await db.runAsync(
      `INSERT INTO items (id, listId, name, normalizedName, quantity, favorite, categoryId, storeId, checked, checkedByName, checkedAt, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, 0, NULL, NULL, ?, ?)`,
      [id, listId, trimmed, normalizedName, quantity, categoryId, storeId, now, now]
    );
    await this.upsertCatalog(trimmed, normalizedName, slugId, now, { categoryId, storeId });
    await this.notifyItemsChanged(listId);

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

  /** The catalog entry for exactly this name, if there is one (see nameKey). */
  private async findCatalogRow(name: string, normalizedName: string): Promise<any | null> {
    const db = await getDb();
    const rows = await db.getAllAsync<any>('SELECT * FROM catalog WHERE normalizedName = ?', [
      normalizedName,
    ]);
    return rows.find((row) => nameKey(row.name) === nameKey(name)) ?? null;
  }

  /**
   * A null category or shop leaves the remembered one alone: adding a product
   * without picking one is not a statement that it has none. `slugId` is the
   * id a new entry gets if no other entry holds it already.
   */
  private async upsertCatalog(
    name: string,
    normalizedName: string,
    slugId: string,
    now: number,
    { categoryId, storeId }: { categoryId: string | null; storeId: string | null }
  ) {
    const db = await getDb();
    const existing = await this.findCatalogRow(name, normalizedName);
    if (existing) {
      await db.runAsync(
        `UPDATE catalog SET name = ?, usageCount = usageCount + 1, lastUsedAt = ?,
           categoryId = COALESCE(?, categoryId), storeId = COALESCE(?, storeId) WHERE id = ?`,
        [name, now, categoryId, storeId, existing.id]
      );
      return;
    }
    const slugTaken = await db.getFirstAsync('SELECT id FROM catalog WHERE id = ?', [slugId]);
    await db.runAsync(
      `INSERT INTO catalog (id, name, normalizedName, usageCount, lastUsedAt, createdAt, categoryId, storeId)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?)`,
      [slugTaken ? generateId('cat') : slugId, name, normalizedName, now, now, categoryId, storeId]
    );
  }

  /**
   * Carries a renamed item's catalog entry across to the new name, the same
   * way the onItemUpdated function does for signed-in users. A rename says
   * the old name was wrong, so it does not stay behind as a suggestion.
   */
  private async renameInCatalog(
    oldName: string,
    oldNormalizedName: string,
    newName: string,
    newNormalizedName: string,
    remembered: { categoryId: string | null; storeId: string | null },
    now: number
  ) {
    const { categoryId, storeId } = remembered;
    const db = await getDb();
    const oldEntry = await this.findCatalogRow(oldName, oldNormalizedName);
    const newEntry = await this.findCatalogRow(newName, newNormalizedName);
    if (newEntry) {
      if (oldEntry && oldEntry.id !== newEntry.id) {
        await db.runAsync('DELETE FROM catalog WHERE id = ?', [oldEntry.id]);
      }
      await db.runAsync(
        `UPDATE catalog SET name = ?, lastUsedAt = ?, categoryId = COALESCE(?, categoryId),
           storeId = COALESCE(?, storeId) WHERE id = ?`,
        [newName, now, categoryId, storeId, newEntry.id]
      );
    } else if (oldEntry) {
      await db.runAsync(
        `UPDATE catalog SET name = ?, normalizedName = ?, lastUsedAt = ?,
           categoryId = COALESCE(?, categoryId), storeId = COALESCE(?, storeId) WHERE id = ?`,
        [newName, newNormalizedName, now, categoryId, storeId, oldEntry.id]
      );
    } else {
      await this.upsertCatalog(newName, newNormalizedName, toItemId(newName).id, now, remembered);
    }
  }

  async renameItem(listId: string, itemId: string, newName: string): Promise<void> {
    const db = await getDb();
    const trimmed = toDisplayName(newName);
    const normalizedName = normalizeName(trimmed);
    const now = Date.now();

    const existing = await db.getFirstAsync<any>('SELECT * FROM items WHERE listId = ? AND id = ?', [
      listId,
      itemId,
    ]);
    if (!existing) throw new Error('A tétel már nem létezik.');

    // In place: the id is not the name (see nameKey). Only another item called
    // exactly this blocks it.
    const sameFolded = await db.getAllAsync<any>(
      'SELECT id, name FROM items WHERE listId = ? AND normalizedName = ?',
      [listId, normalizedName]
    );
    if (sameFolded.some((row) => row.id !== itemId && nameKey(row.name) === nameKey(trimmed))) {
      throw new Error('Már van ilyen nevű tétel ezen a listán.');
    }

    await db.runAsync('UPDATE items SET name = ?, normalizedName = ?, updatedAt = ? WHERE listId = ? AND id = ?', [
      trimmed,
      normalizedName,
      now,
      listId,
      itemId,
    ]);
    if (nameKey(existing.name) !== nameKey(trimmed)) {
      await this.renameInCatalog(
        existing.name,
        existing.normalizedName,
        trimmed,
        normalizedName,
        { categoryId: existing.categoryId ?? null, storeId: existing.storeId ?? null },
        now
      );
    }
    await this.notifyItemsChanged(listId);
  }

  async setItemQuantity(listId: string, itemId: string, quantity: string | null): Promise<void> {
    const db = await getDb();
    await db.runAsync('UPDATE items SET quantity = ?, updatedAt = ? WHERE listId = ? AND id = ?', [
      quantity,
      Date.now(),
      listId,
      itemId,
    ]);
    await this.notifyItemsChanged(listId);
  }

  async setItemFavorite(listId: string, itemId: string, favorite: boolean): Promise<void> {
    const db = await getDb();
    await db.runAsync('UPDATE items SET favorite = ?, updatedAt = ? WHERE listId = ? AND id = ?', [
      favorite ? 1 : 0,
      Date.now(),
      listId,
      itemId,
    ]);
    await this.notifyItemsChanged(listId);
  }

  setItemCategory(listId: string, itemId: string, categoryId: string | null): Promise<void> {
    return this.setItemTag(listId, itemId, 'categoryId', categoryId);
  }

  setItemStore(listId: string, itemId: string, storeId: string | null): Promise<void> {
    return this.setItemTag(listId, itemId, 'storeId', storeId);
  }

  private async setItemTag(
    listId: string,
    itemId: string,
    column: 'categoryId' | 'storeId',
    tagId: string | null
  ): Promise<void> {
    const db = await getDb();
    await db.runAsync(`UPDATE items SET ${column} = ?, updatedAt = ? WHERE listId = ? AND id = ?`, [
      tagId,
      Date.now(),
      listId,
      itemId,
    ]);
    // Unlike adding, choosing "none" here is deliberate, so it is remembered
    // as well.
    const item = await db.getFirstAsync<any>('SELECT name, normalizedName FROM items WHERE listId = ? AND id = ?', [
      listId,
      itemId,
    ]);
    const entry = item ? await this.findCatalogRow(item.name, item.normalizedName) : null;
    if (entry) await db.runAsync(`UPDATE catalog SET ${column} = ? WHERE id = ?`, [tagId, entry.id]);
    await this.notifyItemsChanged(listId);
  }

  async checkItem(listId: string, itemId: string, checkedByName: string | null): Promise<void> {
    const db = await getDb();
    const now = Date.now();
    await db.runAsync(
      'UPDATE items SET checked = 1, checkedByName = ?, checkedAt = ?, updatedAt = ? WHERE listId = ? AND id = ?',
      [checkedByName, now, now, listId, itemId]
    );
    await this.notifyItemsChanged(listId);
  }

  async restoreItem(listId: string, itemId: string): Promise<void> {
    const db = await getDb();
    const now = Date.now();
    await db.runAsync(
      'UPDATE items SET checked = 0, checkedByName = NULL, checkedAt = NULL, updatedAt = ? WHERE listId = ? AND id = ?',
      [now, listId, itemId]
    );
    await this.notifyItemsChanged(listId);
  }

  async deleteItem(listId: string, itemId: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM items WHERE listId = ? AND id = ?', [listId, itemId]);
    await this.notifyItemsChanged(listId);
  }

  async deleteCheckedItems(listId: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM items WHERE listId = ? AND checked = 1', [listId]);
    await this.notifyItemsChanged(listId);
  }

  async getCatalogEntries(_groupId: string | null): Promise<CatalogEntry[]> {
    // Guests have no groups — there's only ever the one local catalog table.
    const db = await getDb();
    const rows = await db.getAllAsync('SELECT * FROM catalog ORDER BY normalizedName ASC');
    return rows.map((row: any) => ({
      id: row.id,
      name: row.name,
      normalizedName: row.normalizedName,
      usageCount: row.usageCount,
      lastUsedAt: row.lastUsedAt,
      createdAt: row.createdAt,
      categoryId: row.categoryId ?? null,
      storeId: row.storeId ?? null,
    }));
  }

  async renameCatalogEntry(_groupId: string | null, catalogId: string, newName: string): Promise<void> {
    const db = await getDb();
    const trimmed = toDisplayName(newName);
    const normalizedName = normalizeName(trimmed);

    // In place, like an item: the id is not the name (see nameKey).
    const sameFolded = await db.getAllAsync<any>('SELECT id, name FROM catalog WHERE normalizedName = ?', [
      normalizedName,
    ]);
    if (sameFolded.some((row) => row.id !== catalogId && nameKey(row.name) === nameKey(trimmed))) {
      throw new Error('Már van ilyen nevű termék a katalógusban.');
    }

    const existing = await db.getFirstAsync('SELECT id FROM catalog WHERE id = ?', [catalogId]);
    if (!existing) throw new Error('A termék már nem létezik a katalógusban.');
    await db.runAsync('UPDATE catalog SET name = ?, normalizedName = ? WHERE id = ?', [
      trimmed,
      normalizedName,
      catalogId,
    ]);
  }

  async deleteCatalogEntry(_groupId: string | null, catalogId: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM catalog WHERE id = ?', [catalogId]);
  }

  // Guests have no groups, so every tag method ignores the scope: there is
  // only the one local set of each kind. The table is named after the kind.

  private async getTags(kind: TagKind): Promise<ScopeTag[]> {
    const db = await getDb();
    const rows = await db.getAllAsync(`SELECT * FROM ${kind}`);
    return sortTags(rows.map(toTag));
  }

  subscribeTags(kind: TagKind, _groupId: string | null, onChange: (tags: ScopeTag[]) => void): () => void {
    this.tagListeners[kind].add(onChange);
    this.getTags(kind).then(onChange);
    return () => this.tagListeners[kind].delete(onChange);
  }

  ensureDefaultTags(kind: TagKind, _groupId: string | null): Promise<void> {
    let pending = this.seeding[kind];
    if (!pending) {
      pending = this.seedDefaultTags(kind).finally(() => {
        delete this.seeding[kind];
      });
      this.seeding[kind] = pending;
    }
    return pending;
  }

  private async seedDefaultTags(kind: TagKind): Promise<void> {
    const db = await getDb();
    const { defaults, localSeededKey } = TAG_KINDS[kind];
    const seeded = await db.getFirstAsync('SELECT value FROM meta WHERE key = ?', [localSeededKey]);
    if (seeded) return;
    const now = Date.now();
    // OR IGNORE, and the marker last: if this is cut short, the next run
    // fills in the rest without doubling anything.
    for (const tag of defaults()) {
      await db.runAsync(`INSERT OR IGNORE INTO ${kind} (id, name, sortOrder, createdAt) VALUES (?, ?, ?, ?)`, [
        tag.id,
        tag.name,
        tag.order,
        now,
      ]);
    }
    await db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [localSeededKey, String(now)]);
    await this.notifyTagsChanged(kind);
  }

  async createTag(kind: TagKind, _groupId: string | null, name: string, order: number): Promise<ScopeTag> {
    const db = await getDb();
    const trimmed = name.trim();
    const { normalizedName, id: baseId } = toItemId(trimmed);
    const existing = await this.getTags(kind);
    if (existing.some((t) => normalizeName(t.name) === normalizedName)) {
      throw new Error(TAG_KINDS[kind].duplicateName);
    }
    // The slug can still be taken by a tag since renamed to something else,
    // whose id stayed behind.
    const id = existing.some((t) => t.id === baseId) ? `${baseId}-${generateId('c')}` : baseId;
    const tag: ScopeTag = { id, name: trimmed, order, createdAt: Date.now() };
    await db.runAsync(`INSERT INTO ${kind} (id, name, sortOrder, createdAt) VALUES (?, ?, ?, ?)`, [
      tag.id,
      tag.name,
      tag.order,
      tag.createdAt,
    ]);
    await this.notifyTagsChanged(kind);
    return tag;
  }

  async renameTag(kind: TagKind, _groupId: string | null, tagId: string, name: string): Promise<void> {
    const db = await getDb();
    const trimmed = name.trim();
    const existing = await this.getTags(kind);
    if (existing.some((t) => t.id !== tagId && normalizeName(t.name) === normalizeName(trimmed))) {
      throw new Error(TAG_KINDS[kind].duplicateName);
    }
    await db.runAsync(`UPDATE ${kind} SET name = ? WHERE id = ?`, [trimmed, tagId]);
    await this.notifyTagsChanged(kind);
  }

  async deleteTag(kind: TagKind, _groupId: string | null, tagId: string): Promise<void> {
    const db = await getDb();
    await db.runAsync(`DELETE FROM ${kind} WHERE id = ?`, [tagId]);
    await this.notifyTagsChanged(kind);
  }

  async setTagOrders(
    kind: TagKind,
    _groupId: string | null,
    orders: { id: string; order: number }[]
  ): Promise<void> {
    const db = await getDb();
    for (const { id, order } of orders) {
      await db.runAsync(`UPDATE ${kind} SET sortOrder = ? WHERE id = ?`, [order, id]);
    }
    await this.notifyTagsChanged(kind);
  }
}

export const LocalListsRepository: ListsRepository = new LocalListsRepositoryImpl();
