import { useEffect, useState } from 'react';
import { useRepository } from '../data/useRepository';
import { useAuthStore } from '../store/authStore';
import type { NewItemDetails, ShoppingItem } from '../data/types';

/**
 * Favourites first, then in the order the items were added, the way a list on
 * paper reads. The id only breaks ties, so two items added in the same
 * millisecond (a migration, say) still keep one order on every phone.
 */
function byFavoriteThenAdded(a: ShoppingItem, b: ShoppingItem): number {
  if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
  return (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id);
}

export function useListItems(listId: string | null) {
  const repo = useRepository();
  const user = useAuthStore((state) => state.user);
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!listId) {
      setItems([]);
      setLoading(true);
      return;
    }
    setLoading(true);
    const unsubscribe = repo.subscribeItems(listId, (next) => {
      setItems(next);
      setLoading(false);
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, listId]);

  // Sorted here rather than in the query: the backing stores differ (SQLite vs
  // Firestore), lists are small enough that it's free, and a Firestore orderBy
  // would drop any document missing the field it sorts on.
  const activeItems = items.filter((item) => !item.checked).sort(byFavoriteThenAdded);
  const checkedItems = items.filter((item) => item.checked).sort(byFavoriteThenAdded);

  return {
    items,
    activeItems,
    checkedItems,
    loading,
    addItem: (rawName: string, details?: NewItemDetails) => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.addItem(listId, rawName, details);
    },
    renameItem: (itemId: string, newName: string) => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.renameItem(listId, itemId, newName);
    },
    setItemQuantity: (itemId: string, quantity: string | null) => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.setItemQuantity(listId, itemId, quantity);
    },
    setItemFavorite: (itemId: string, favorite: boolean) => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.setItemFavorite(listId, itemId, favorite);
    },
    setItemCategory: (itemId: string, categoryId: string | null) => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.setItemCategory(listId, itemId, categoryId);
    },
    setItemStore: (itemId: string, storeId: string | null) => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.setItemStore(listId, itemId, storeId);
    },
    // The checker's name comes from the signed-in user, not the caller —
    // previously nothing passed it through and checked items always ended up
    // with checkedByName: null.
    checkItem: (itemId: string) => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.checkItem(listId, itemId, user?.displayName || user?.email || null);
    },
    restoreItem: (itemId: string) => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.restoreItem(listId, itemId);
    },
    deleteItem: (itemId: string) => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.deleteItem(listId, itemId);
    },
    deleteCheckedItems: () => {
      if (!listId) throw new Error('Nincs kiválasztott lista.');
      return repo.deleteCheckedItems(listId);
    },
  };
}
