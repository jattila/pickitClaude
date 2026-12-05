import { useMemo, useRef, useState } from 'react';
import { Alert, Keyboard } from 'react-native';
import type { ScrollView } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { useRepository } from '../data/useRepository';
import { useListItems } from './useListItems';
import { useListMeta } from './useListMeta';
import { useUserSettings } from './useUserSettings';
import { useCategories } from './useCategories';
import { useAuthStore } from '../store/authStore';
import { nameKey, normalizeName } from '../services/normalize';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PromptDialog } from '../components/PromptDialog';
import { PickerDialog } from '../components/PickerDialog';
import { RecentPurchaseBanner } from '../components/RecentPurchaseBanner';
import type { CatalogEntry, ShoppingItem } from '../data/types';
import type { CatalogMatch } from '../components/ItemNameInput';

export interface ItemSection {
  key: string;
  /** Null for the active items while nothing on the list has a category. */
  title: string | null;
  kind: 'active' | 'category' | 'checked';
  data: ShoppingItem[];
}

/** Who the category picker is choosing for: an item on the list, or the next one to be added. */
type CategoryTarget = { kind: 'item'; item: ShoppingItem } | { kind: 'input' };

const NO_CATEGORY = '__none';
const NEW_CATEGORY = '__new';

const NO_CATALOG_MATCH: CatalogMatch = { exact: null, similar: null };

/**
 * A new spelling of something already known, differing from it only in its
 * accents. Whether it is the same product is the user's call, since in
 * Hungarian it often is not ("tök" and "tok").
 */
interface SimilarPrompt {
  name: string;
  quantity: string | null;
  pickedCategoryId: string | null;
  match: { kind: 'item'; item: ShoppingItem } | { kind: 'catalog'; entry: CatalogEntry };
}

/**
 * A bought item typed in again, and what was typed with it: putting it back is
 * how you say you need it again, and the amount may well be new.
 */
interface RestorePrompt {
  item: ShoppingItem;
  quantity: string | null;
  pickedCategoryId: string | null;
}

/**
 * Shared logic behind an items list + quick-add input: sections, the
 * scroll-to-newly-added-item behavior, and the rename/delete/restore dialogs.
 * Used by both the list detail screen and the overview screen's quick-add panel.
 *
 * `ensureListId` (optional) lets a screen defer creating its hidden default list
 * until the first item is actually added — when `listId` is null and the user
 * adds, we resolve/create the target list on demand.
 */
export function useItemsPanel(listId: string | null, ensureListId?: () => Promise<string>) {
  const repo = useRepository();
  const {
    activeItems,
    checkedItems,
    renameItem,
    setItemQuantity,
    setItemFavorite,
    setItemCategory,
    checkItem,
    restoreItem,
    deleteItem,
    deleteCheckedItems,
  } = useListItems(listId);
  const list = useListMeta(listId);
  const settings = useUserSettings();
  const myUid = useAuthStore((state) => state.user?.uid);
  // A list's categories are its scope's: the group's when shared, the owner's
  // otherwise. Held back until the list says which, so the personal set does
  // not flash up on a shared list first.
  const {
    categories,
    byId: categoriesById,
    createCategory,
  } = useCategories(list?.groupId ?? null, !listId || !!list);

  const [pendingRestoreConfirm, setPendingRestoreConfirm] = useState<RestorePrompt | null>(null);
  const [renamingItem, setRenamingItem] = useState<ShoppingItem | null>(null);
  const [quantityItem, setQuantityItem] = useState<ShoppingItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<ShoppingItem | null>(null);
  const [restoreRequest, setRestoreRequest] = useState<ShoppingItem | null>(null);
  const [clearingChecked, setClearingChecked] = useState(false);
  // Held as a name, not an id: a new item's id is only known once it is
  // written, and offline that write does not report back.
  const [scrollTargetKey, setScrollTargetKey] = useState<string | null>(null);
  const [similarPrompt, setSimilarPrompt] = useState<SimilarPrompt | null>(null);
  const [dismissedRecentIds, setDismissedRecentIds] = useState<Set<string>>(new Set());
  const [categoryTarget, setCategoryTarget] = useState<CategoryTarget | null>(null);
  const [newCategoryTarget, setNewCategoryTarget] = useState<CategoryTarget | null>(null);
  // Picked beside the input for the next item; cleared once it is added.
  const [inputCategoryId, setInputCategoryId] = useState<string | null>(null);

  const scrollViewRef = useRef<ScrollView>(null);

  /** A remembered category, unless it has been deleted since. */
  const stillExists = (categoryId: string | null | undefined) =>
    categoryId && categoriesById.has(categoryId) ? categoryId : null;

  /**
   * Puts a bought item back with what was typed alongside its name. Nothing
   * typed keeps the amount and section it had: restoring alone never clears
   * them.
   */
  const restoreWith = ({ item, quantity, pickedCategoryId }: RestorePrompt) => {
    restoreItem(item.id).catch(() => undefined);
    if (quantity && quantity !== item.quantity) {
      setItemQuantity(item.id, quantity).catch(() => undefined);
    }
    if (pickedCategoryId && pickedCategoryId !== item.categoryId) {
      setItemCategory(item.id, pickedCategoryId).catch(() => undefined);
    }
  };

  /**
   * Re-adding an item already on the list is how you'd naturally correct its
   * amount or its section, so honour what was given alongside it. Only a
   * category picked here, though: the remembered one is the same suggestion
   * the item may have been moved away from.
   */
  const addToExisting = async (
    item: ShoppingItem,
    quantity: string | null,
    pickedCategoryId: string | null
  ) => {
    if (item.checked) {
      setPendingRestoreConfirm({ item, quantity, pickedCategoryId });
      return;
    }
    setScrollTargetKey(nameKey(item.name));
    try {
      if (pickedCategoryId && pickedCategoryId !== item.categoryId) {
        setItemCategory(item.id, pickedCategoryId).catch(() => undefined);
      }
      if (quantity) await setItemQuantity(item.id, quantity);
    } catch (e: any) {
      Alert.alert('Nem sikerült hozzáadni', e?.message ?? 'Ismeretlen hiba történt.');
    }
  };

  const addNew = async (name: string, quantity: string | null, categoryId: string | null) => {
    setScrollTargetKey(nameKey(name));
    try {
      const targetId = listId ?? (ensureListId ? await ensureListId() : null);
      if (!targetId) {
        setScrollTargetKey(null);
        return;
      }
      const { wasAlreadyChecked, item } = await repo.addItem(targetId, name, quantity, categoryId);
      if (wasAlreadyChecked) {
        setScrollTargetKey(null);
        // `categoryId` here may be only the remembered one, which is not
        // applied to an item already on the list (see addToExisting).
        setPendingRestoreConfirm({ item, quantity, pickedCategoryId: null });
      }
    } catch (e: any) {
      // Fires from a Pressable's onPress, so an uncaught rejection here would
      // otherwise surface as an unhandled-promise-rejection redbox instead of
      // a normal, recoverable error.
      setScrollTargetKey(null);
      Alert.alert('Nem sikerült hozzáadni', e?.message ?? 'Ismeretlen hiba történt.');
    }
  };

  /**
   * `catalog` is what the scope's catalog knows of the name: the product
   * itself, or one spelled differently only in its accents. A category picked
   * beside the input wins over the one the catalog remembers.
   */
  const handleAdd = async (
    name: string,
    quantity: string | null = null,
    catalog: CatalogMatch = NO_CATALOG_MATCH
  ) => {
    const pickedCategoryId = stillExists(inputCategoryId);
    setInputCategoryId(null);

    // Screened against the items on screen before anything is written. This
    // is the real "don't re-add / don't silently un-check" guard: it comes
    // from the live listener, which is cache-backed and so still correct
    // offline, unlike a fresh read of a document the client has never fetched.
    const onList = [...activeItems, ...checkedItems];
    const key = nameKey(name);
    const same = onList.find((item) => nameKey(item.name) === key);
    if (same) {
      await addToExisting(same, quantity, pickedCategoryId);
      return;
    }

    // A spelling the catalog already has is a product of its own, settled the
    // first time it was asked about, or picked from the suggestions.
    if (!catalog.exact) {
      const folded = normalizeName(name);
      // Active items come first in onList, so an active one is preferred.
      const similarItem = onList.find((item) => normalizeName(item.name) === folded);
      const match: SimilarPrompt['match'] | null = similarItem
        ? { kind: 'item', item: similarItem }
        : catalog.similar
          ? { kind: 'catalog', entry: catalog.similar }
          : null;
      if (match) {
        setSimilarPrompt({ name, quantity, pickedCategoryId, match });
        return;
      }
    }

    await addNew(name, quantity, pickedCategoryId ?? stillExists(catalog.exact?.categoryId));
  };

  // A bought item answered "the same" is put straight back, rather than
  // asked about again in a second dialog: what was typed already says it is
  // wanted, and one dialog opening as another closes is not reliable on iOS.
  const confirmSimilar = () => {
    const prompt = similarPrompt;
    setSimilarPrompt(null);
    if (!prompt) return;
    const { match, quantity, pickedCategoryId } = prompt;
    if (match.kind === 'item') {
      if (match.item.checked) restoreWith({ item: match.item, quantity, pickedCategoryId });
      else addToExisting(match.item, quantity, pickedCategoryId);
      return;
    }
    // The catalog's spelling, with the section it remembers for it.
    addNew(match.entry.name, quantity, pickedCategoryId ?? stillExists(match.entry.categoryId));
  };

  const addSimilarSeparately = () => {
    const prompt = similarPrompt;
    setSimilarPrompt(null);
    if (prompt) addNew(prompt.name, prompt.quantity, prompt.pickedCategoryId);
  };

  const similarMessage = (() => {
    if (!similarPrompt) return '';
    const { match, name } = similarPrompt;
    if (match.kind === 'catalog') {
      return `A katalógusban „${match.entry.name}” néven szerepel. A beírt „${name}” ugyanaz?`;
    }
    const { item } = match;
    if (!item.checked) return `Már van „${item.name}” a listán. A beírt „${name}” ugyanaz?`;
    const by = item.checkedByName ? ` (${item.checkedByName})` : '';
    return `„${item.name}” már megvéve${by}. A beírt „${name}” ugyanaz? Ha igen, visszateszem a listára.`;
  })();

  // The row to scroll to, once the item with that name is on screen.
  const scrollTargetId = scrollTargetKey
    ? ([...activeItems, ...checkedItems].find((item) => nameKey(item.name) === scrollTargetKey)?.id ??
      null)
    : null;

  const handleTargetLayout = (event: LayoutChangeEvent) => {
    const y = event.nativeEvent.layout.y;
    scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
    setScrollTargetKey(null);
  };

  // The active items are grouped by category, in the order the shop is walked,
  // with anything uncategorised last. Until something on the list has a
  // category there is nothing to group, and the list stays one block without
  // headings, as it always was. The bought items stay one block either way:
  // by then the walk is over.
  const sections: ItemSection[] = (() => {
    const result: ItemSection[] = [];
    const known = (item: ShoppingItem) => !!item.categoryId && categoriesById.has(item.categoryId);
    if (!activeItems.some(known)) {
      result.push({ key: 'active', title: null, kind: 'active', data: activeItems });
    } else {
      for (const category of categories) {
        const data = activeItems.filter((item) => item.categoryId === category.id);
        result.push({ key: `category:${category.id}`, title: category.name, kind: 'category', data });
      }
      result.push({
        key: 'category:none',
        title: 'Egyéb',
        kind: 'category',
        data: activeItems.filter((item) => !known(item)),
      });
    }
    result.push({ key: 'checked', title: 'Megvéve', kind: 'checked', data: checkedItems });
    return result.filter((section) => section.data.length > 0);
  })();

  const applyCategory = (target: CategoryTarget, categoryId: string | null) => {
    if (target.kind === 'input') {
      setInputCategoryId(categoryId);
      return;
    }
    if (categoryId === (target.item.categoryId ?? null)) return;
    setItemCategory(target.item.id, categoryId).catch((e: any) =>
      Alert.alert('Nem sikerült a kategóriát beállítani', e?.message ?? 'Ismeretlen hiba történt.')
    );
  };

  const pickerSelectedKey = (() => {
    if (!categoryTarget) return null;
    const current =
      categoryTarget.kind === 'item' ? categoryTarget.item.categoryId : inputCategoryId;
    return current && categoriesById.has(current) ? current : NO_CATEGORY;
  })();

  const toggleFavorite = (item: ShoppingItem) => {
    setItemFavorite(item.id, !item.favorite).catch(() => undefined);
  };

  const dialogs = (
    <>
      <PickerDialog
        visible={!!categoryTarget}
        title="Kategória"
        message={categoryTarget?.kind === 'item' ? categoryTarget.item.name : undefined}
        options={[
          ...categories.map((category) => ({ key: category.id, label: category.name })),
          { key: NO_CATEGORY, label: 'Kategória nélkül' },
          { key: NEW_CATEGORY, label: '+ Új kategória…' },
        ]}
        selectedKey={pickerSelectedKey}
        onCancel={() => setCategoryTarget(null)}
        onSelect={(key) => {
          const target = categoryTarget;
          setCategoryTarget(null);
          if (!target) return;
          if (key === NEW_CATEGORY) setNewCategoryTarget(target);
          else applyCategory(target, key === NO_CATEGORY ? null : key);
        }}
      />

      <PromptDialog
        visible={!!newCategoryTarget}
        title="Új kategória"
        placeholder="pl. Bio bolt, Gyógyszer"
        confirmLabel="Létrehozás"
        capitalize
        onCancel={() => setNewCategoryTarget(null)}
        onConfirm={async (name) => {
          const target = newCategoryTarget;
          const created = await createCategory(name);
          if (target) applyCategory(target, created.id);
          setNewCategoryTarget(null);
        }}
      />

      <ConfirmDialog
        visible={!!similarPrompt}
        title="Ugyanaz a termék?"
        message={similarMessage}
        confirmLabel={
          similarPrompt?.match.kind === 'item' && similarPrompt.match.item.checked
            ? 'Visszateszem'
            : 'Ugyanaz'
        }
        secondaryLabel="Külön tétel"
        onSecondary={addSimilarSeparately}
        filledActions
        onCancel={() => setSimilarPrompt(null)}
        onConfirm={confirmSimilar}
      />

      <ConfirmDialog
        visible={!!pendingRestoreConfirm}
        title="Ezt már megvették"
        message={`"${pendingRestoreConfirm?.item.name}" már be van jelölve mint megvéve${
          pendingRestoreConfirm?.item.checkedByName ? ` (${pendingRestoreConfirm.item.checkedByName})` : ''
        }. Visszateszed a listára?`}
        confirmLabel="Visszateszem"
        onCancel={() => setPendingRestoreConfirm(null)}
        onConfirm={() => {
          if (pendingRestoreConfirm) restoreWith(pendingRestoreConfirm);
          setPendingRestoreConfirm(null);
        }}
      />

      <ConfirmDialog
        visible={!!restoreRequest}
        title="Visszateszed a listára?"
        message={`"${restoreRequest?.name}" jelenleg megvéve${
          restoreRequest?.checkedByName ? ` (${restoreRequest.checkedByName})` : ''
        }.`}
        confirmLabel="Visszateszem"
        onCancel={() => setRestoreRequest(null)}
        onConfirm={() => {
          if (restoreRequest) restoreItem(restoreRequest.id);
          setRestoreRequest(null);
        }}
      />

      <PromptDialog
        visible={!!renamingItem}
        title="Tétel átnevezése"
        initialValue={renamingItem?.name ?? ''}
        onCancel={() => setRenamingItem(null)}
        onConfirm={async (name) => {
          if (renamingItem) await renameItem(renamingItem.id, name);
          setRenamingItem(null);
        }}
      />

      <PromptDialog
        visible={!!quantityItem}
        title="Mennyiség"
        placeholder="pl. 2 kg, 1 doboz"
        initialValue={quantityItem?.quantity ?? ''}
        // allowEmpty: submitting nothing is how you clear a quantity you no
        // longer want, which the dialog otherwise treats as "nothing to do".
        allowEmpty
        onCancel={() => setQuantityItem(null)}
        onConfirm={async (value) => {
          if (quantityItem) await setItemQuantity(quantityItem.id, value.trim() || null);
          setQuantityItem(null);
        }}
      />

      <ConfirmDialog
        visible={!!deletingItem}
        title="Tétel törlése"
        message={`Biztosan törlöd: "${deletingItem?.name}"?`}
        confirmLabel="Törlés"
        destructive
        onCancel={() => setDeletingItem(null)}
        onConfirm={() => {
          if (deletingItem) deleteItem(deletingItem.id);
          setDeletingItem(null);
        }}
      />

      <ConfirmDialog
        visible={clearingChecked}
        title="Megvett tételek törlése"
        message={`${checkedItems.length} megvett tétel kerül le a listáról.`}
        confirmLabel="Törlés"
        destructive
        onCancel={() => setClearingChecked(false)}
        onConfirm={() => {
          setClearingChecked(false);
          deleteCheckedItems().catch(() => undefined);
        }}
      />
    </>
  );

  // The names already on the list (active or bought), so the autocomplete
  // does not suggest what is already here. Names, not ids: a catalog entry and
  // its item do not necessarily share one (see nameKey).
  const existingNameKeys = [...activeItems, ...checkedItems].map((item) => nameKey(item.name));

  // "Someone else already bought this recently" only makes sense on a shared
  // (group) list — personal/guest lists have no one else who could have.
  const recentPurchases = useMemo(() => {
    if (!list?.groupId || !settings.recentPurchaseWarningEnabled) return [];
    const windowMs = settings.recentPurchaseWindowMinutes * 60_000;
    const now = Date.now();
    return checkedItems.filter(
      (item) =>
        item.checkedBy &&
        item.checkedBy !== myUid &&
        item.checkedAt &&
        now - item.checkedAt <= windowMs &&
        !dismissedRecentIds.has(item.id)
    );
  }, [list?.groupId, settings, checkedItems, myUid, dismissedRecentIds]);

  const recentPurchaseBanners = (
    <>
      {recentPurchases.map((item) => (
        <RecentPurchaseBanner
          key={item.id}
          item={item}
          onDismiss={() => setDismissedRecentIds((prev) => new Set(prev).add(item.id))}
        />
      ))}
    </>
  );

  return {
    scrollViewRef,
    sections,
    categoriesById,
    requestItemCategory: (item: ShoppingItem) => setCategoryTarget({ kind: 'item', item }),
    inputCategory: inputCategoryId ? (categoriesById.get(inputCategoryId) ?? null) : null,
    openInputCategoryPicker: () => {
      // The picker is a dialog over the keyboard otherwise, and its last
      // options would sit underneath it.
      Keyboard.dismiss();
      setCategoryTarget({ kind: 'input' });
    },
    clearInputCategory: () => setInputCategoryId(null),
    scrollTargetId,
    handleTargetLayout,
    handleAdd,
    existingNameKeys,
    recentPurchaseBanners,
    setRestoreRequest,
    setRenamingItem,
    setQuantityItem,
    toggleFavorite,
    setDeletingItem,
    clearCheckedRequest: () => setClearingChecked(true),
    checkedCount: checkedItems.length,
    checkItem,
    dialogs,
  };
}
