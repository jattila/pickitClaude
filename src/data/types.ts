export interface ShoppingList {
  id: string;
  name: string;
  groupId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ShoppingItem {
  id: string; // slug(normalizedName), unique per list
  listId: string;
  name: string;
  normalizedName: string;
  /**
   * The "Megjegyzés" on screen. It began as the amount only, and keeps that
   * name because the released versions read and write it under it.
   */
  quantity: string | null;
  /** Favourites sort to the top of their section. Per-item, not per-product. */
  favorite: boolean;
  /**
   * The shop section it belongs to, in the list's scope (the group's
   * categories, or the owner's). Null, or an id that no longer exists, shows
   * it under "Egyéb".
   */
  categoryId: string | null;
  /**
   * Where to buy it, among the scope's shops. Null means anywhere, and so does
   * an id that no longer exists.
   */
  storeId: string | null;
  checked: boolean;
  checkedBy: string | null; // uid of whoever checked it; always null locally (guests have no other members)
  checkedByName: string | null;
  checkedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * How one person looks at one list. Theirs alone, even on a shared list: the
 * others neither see it nor are moved by it.
 */
export interface ListView {
  /** On: grouped by category. Off: one block in their own order. */
  byCategory: boolean;
  /** Item keys in their order (see itemOrderKey); empty until something is moved. */
  order: string[];
}

export interface CatalogEntry {
  id: string; // slug(normalizedName)
  name: string;
  normalizedName: string;
  usageCount: number;
  lastUsedAt: number;
  createdAt: number;
  /** The category this product was last put in, offered again the next time it is added. */
  categoryId: string | null;
  /** Likewise the shop it was last bought at. */
  storeId: string | null;
}

/**
 * One of a scope's named, hand-ordered sets (see TagKind): each group has its
 * own, and so does each user for their personal lists.
 *
 * The id is fixed when the tag is made, so a rename never cuts the items that
 * point at it loose.
 */
export interface ScopeTag {
  id: string;
  name: string;
  order: number;
  createdAt: number;
}

/** A shop section ("Pékáru", "Tejtermék, tojás"); `order` is the walk through the shop. */
export type Category = ScopeTag;

/** A shop ("Lidl"); `order` is where it sits in the list's shop filter. */
export type Store = ScopeTag;

/** What can come along with a name when an item is added. */
export interface NewItemDetails {
  quantity?: string | null;
  categoryId?: string | null;
  storeId?: string | null;
}

/** Result of attempting to add an item that already exists and is checked — used to drive the "restore?" confirm dialog. */
export interface AddItemResult {
  item: ShoppingItem;
  wasAlreadyChecked: boolean;
}

export interface Group {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  /**
   * The group's "whole shopping list" — the one that surfaces inline on every
   * member's home screen rather than as a row among the others.
   *
   * Set when someone shares their main list; null when the group was formed by
   * sharing a single list (a party list, say), which belongs among the rows.
   * Absent on groups created before sharing existed, and those fall back to the
   * deterministic `gdefault_` list, so nothing pre-existing changes shape.
   */
  mainListId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface GroupMember {
  uid: string;
  displayName: string;
  /**
   * Denormalized from users/{uid}. Members can't read each other's user docs
   * (those hold settings and digest state), so the email has to live here to
   * be visible in the member list. Null for members who joined before this
   * field existed.
   */
  email: string | null;
  role: 'owner' | 'member';
  joinedAt: number;
  /** Suspended members are pulled out of the group's memberIds, so every rule denies them until reinstated. */
  suspended: boolean;
}
