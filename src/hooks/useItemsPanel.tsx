import { useMemo, useRef, useState } from 'react';
import { Alert, Keyboard } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import type Animated from 'react-native-reanimated';
import { useAnimatedRef, useScrollOffset } from 'react-native-reanimated';
import { useRepository } from '../data/useRepository';
import { useListItems } from './useListItems';
import { useListMeta } from './useListMeta';
import { useListView } from './useListView';
import { useUserSettings } from './useUserSettings';
import { useTags } from './useTags';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { nameKey, normalizeName } from '../services/normalize';
import { automaticCategory } from '../utils/autoCategory';
import { moveInOrder, sortByManualOrder } from '../utils/itemOrder';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PromptDialog } from '../components/PromptDialog';
import { PickerDialog } from '../components/PickerDialog';
import { RecentPurchaseBanner } from '../components/RecentPurchaseBanner';
import { StoreIcon } from '../components/StoreIcon';
import { StoreFilterBar } from '../components/StoreFilterBar';
import { CategorySwitch } from '../components/CategorySwitch';
import { NO_STORE_KEY } from '../config/tags';
import type { TagKind } from '../config/tags';
import type { CatalogEntry, ShoppingItem } from '../data/types';
import type { CatalogMatch } from '../components/ItemNameInput';
import { reportShownError } from '../services/sentry';

export interface ItemSection {
  key: string;
  /** Null for the active items while they are not grouped by category. */
  title: string | null;
  kind: 'active' | 'category' | 'checked';
  /** In the person's own order, so its rows can be dragged (see ReorderableRows). */
  reorderable?: boolean;
  data: ShoppingItem[];
}

/** Who a picker is choosing for: an item on the list, or the next one to be added. */
type PickerTarget = { kind: 'item'; item: ShoppingItem } | { kind: 'input' };

/** The category or shop picker, open for one target. */
interface TagPicker {
  tagKind: TagKind;
  target: PickerTarget;
}

const NO_TAG = '__none';
const NEW_TAG = '__new';

const PICKER_TEXTS: Record<
  TagKind,
  {
    title: string;
    none: string;
    noneHint?: string;
    create: string;
    newTitle: string;
    placeholder: string;
    failed: string;
  }
> = {
  categories: {
    title: 'Kategória',
    none: 'Kategória nélkül',
    create: '+ Új kategória…',
    newTitle: 'Új kategória',
    placeholder: 'pl. Bio bolt, Gyógyszer',
    failed: 'Nem sikerült a kategóriát beállítani',
  },
  stores: {
    title: 'Bolt',
    none: 'Bárhol',
    noneHint: 'Nincs megadva bolt',
    create: '+ Új bolt…',
    newTitle: 'Új bolt',
    placeholder: 'pl. Príma, piac',
    failed: 'Nem sikerült a boltot beállítani',
  },
};

/** What was picked beside the input for the item being added. */
interface Picked {
  categoryId: string | null;
  storeId: string | null;
}

const NOTHING_PICKED: Picked = { categoryId: null, storeId: null };

const NO_CATALOG_MATCH: CatalogMatch = { exact: null, similar: null };

/**
 * A new spelling of something already known, differing from it only in its
 * accents. Whether it is the same product is the user's call, since in
 * Hungarian it often is not ("tök" and "tok").
 */
interface SimilarPrompt {
  name: string;
  quantity: string | null;
  picked: Picked;
  match: { kind: 'item'; item: ShoppingItem } | { kind: 'catalog'; entry: CatalogEntry };
}

/**
 * A bought item typed in again, and what was typed with it: putting it back is
 * how you say you need it again, and the amount may well be new.
 */
interface RestorePrompt {
  item: ShoppingItem;
  quantity: string | null;
  picked: Picked;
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
    items,
    activeItems,
    checkedItems,
    renameItem,
    setItemQuantity,
    setItemFavorite,
    setItemCategory,
    setItemStore,
    checkItem,
    restoreItem,
    deleteItem,
    deleteCheckedItems,
  } = useListItems(listId);
  const list = useListMeta(listId);
  const { byCategory, order, setByCategory, setOrder } = useListView(listId);
  const settings = useUserSettings();
  const myUid = useAuthStore((state) => state.user?.uid);
  // A list's categories and shops are its scope's: the group's when shared,
  // the owner's otherwise. Held back until the list says which, so the
  // personal set does not flash up on a shared list first.
  const scopeKnown = !listId || !!list;
  const categoryTags = useTags('categories', list?.groupId ?? null, scopeKnown);
  const storeTags = useTags('stores', list?.groupId ?? null, scopeKnown);
  const tagsOf = { categories: categoryTags, stores: storeTags };
  const { tags: categories, byId: categoriesById } = categoryTags;
  const { tags: stores, byId: storesById } = storeTags;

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
  const [tagPicker, setTagPicker] = useState<TagPicker | null>(null);
  const [newTagPicker, setNewTagPicker] = useState<TagPicker | null>(null);
  // Picked beside the input for the next item; cleared once it is added.
  const [inputCategoryId, setInputCategoryId] = useState<string | null>(null);
  const [inputStoreId, setInputStoreId] = useState<string | null>(null);
  const storeFilters = useUiStore((state) => state.storeFilters);
  const setStoreFilter = useUiStore((state) => state.setStoreFilter);

  const scrollViewRef = useAnimatedRef<Animated.ScrollView>();
  // Followed from the start, not from the first drag: it only hears of the
  // position when it changes, and the list may have been scrolled by then.
  const scrollOffset = useScrollOffset(scrollViewRef);

  /** A remembered category, unless it has been deleted since. */
  const categoryExists = (categoryId: string | null | undefined) =>
    categoryId && categoriesById.has(categoryId) ? categoryId : null;
  /** Likewise a shop. */
  const storeExists = (storeId: string | null | undefined) =>
    storeId && storesById.has(storeId) ? storeId : null;

  /** The filter's keys still meaning something: deleted shops drop out. */
  const liveFilterKeys = (keys: string[] | undefined) =>
    (keys ?? []).filter((key) => key === NO_STORE_KEY || storeExists(key));

  /**
   * Switches an item's shop on in the filter, so what was just added does not
   * vanish the moment it lands. Read from the store rather than this render,
   * since it runs after an await.
   */
  const revealInFilter = (storeId: string | null) => {
    if (!listId) return;
    const keys = liveFilterKeys(useUiStore.getState().storeFilters[listId]);
    const key = storeExists(storeId) ?? NO_STORE_KEY;
    if (keys.length > 0 && !keys.includes(key)) setStoreFilter(listId, [...keys, key]);
  };

  /** Moves an item into what was picked beside the input, where that differs. */
  const applyPicked = (item: ShoppingItem, picked: Picked) => {
    if (picked.categoryId && picked.categoryId !== item.categoryId) {
      setItemCategory(item.id, picked.categoryId).catch(() => undefined);
    }
    if (picked.storeId && picked.storeId !== item.storeId) {
      setItemStore(item.id, picked.storeId).catch(() => undefined);
    }
  };

  /**
   * Puts a bought item back with what was typed alongside its name. Nothing
   * typed keeps the amount, section and shop it had: restoring alone never
   * clears them.
   */
  const restoreWith = ({ item, quantity, picked }: RestorePrompt) => {
    revealInFilter(picked.storeId ?? item.storeId);
    restoreItem(item.id).catch(() => undefined);
    if (quantity && quantity !== item.quantity) {
      setItemQuantity(item.id, quantity).catch(() => undefined);
    }
    applyPicked(item, picked);
  };

  /**
   * Re-adding an item already on the list is how you'd naturally correct its
   * amount, its section or its shop, so honour what was given alongside it.
   * Only what was picked here, though: the remembered ones are the same
   * suggestions the item may have been moved away from.
   */
  const addToExisting = async (item: ShoppingItem, quantity: string | null, picked: Picked) => {
    if (item.checked) {
      setPendingRestoreConfirm({ item, quantity, picked });
      return;
    }
    setScrollTargetKey(nameKey(item.name));
    revealInFilter(picked.storeId ?? item.storeId);
    try {
      applyPicked(item, picked);
      if (quantity) await setItemQuantity(item.id, quantity);
    } catch (e: any) {
      reportShownError(e, 'items:restore');
      Alert.alert('Nem sikerült hozzáadni', e?.message ?? 'Ismeretlen hiba történt.');
    }
  };

  const addNew = async (name: string, quantity: string | null, tags: Picked) => {
    setScrollTargetKey(nameKey(name));
    try {
      const targetId = listId ?? (ensureListId ? await ensureListId() : null);
      if (!targetId) {
        setScrollTargetKey(null);
        return;
      }
      const { wasAlreadyChecked, item } = await repo.addItem(targetId, name, { quantity, ...tags });
      if (wasAlreadyChecked) {
        setScrollTargetKey(null);
        // `tags` here may be only the remembered ones, which are not applied
        // to an item already on the list (see addToExisting).
        setPendingRestoreConfirm({ item, quantity, picked: NOTHING_PICKED });
      } else {
        revealInFilter(tags.storeId);
      }
    } catch (e: any) {
      // Fires from a Pressable's onPress, so an uncaught rejection here would
      // otherwise surface as an unhandled-promise-rejection redbox instead of
      // a normal, recoverable error.
      setScrollTargetKey(null);
      reportShownError(e, 'items:add');
      Alert.alert('Nem sikerült hozzáadni', e?.message ?? 'Ismeretlen hiba történt.');
    }
  };

  /**
   * `catalog` is what the scope's catalog knows of the name: the product
   * itself, or one spelled differently only in its accents. A category or
   * shop picked beside the input wins over the one the catalog remembers.
   */
  const handleAdd = async (
    name: string,
    quantity: string | null = null,
    catalog: CatalogMatch = NO_CATALOG_MATCH
  ) => {
    const picked: Picked = {
      categoryId: categoryExists(inputCategoryId),
      storeId: storeExists(inputStoreId),
    };
    setInputCategoryId(null);
    setInputStoreId(null);

    // Screened against the items on screen before anything is written. This
    // is the real "don't re-add / don't silently un-check" guard: it comes
    // from the live listener, which is cache-backed and so still correct
    // offline, unlike a fresh read of a document the client has never fetched.
    const onList = [...activeItems, ...checkedItems];
    const key = nameKey(name);
    const same = onList.find((item) => nameKey(item.name) === key);
    if (same) {
      await addToExisting(same, quantity, picked);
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
        setSimilarPrompt({ name, quantity, picked, match });
        return;
      }
    }

    await addNew(name, quantity, {
      categoryId: picked.categoryId ?? categoryExists(catalog.exact?.categoryId),
      storeId: picked.storeId ?? storeExists(catalog.exact?.storeId),
    });
  };

  // A bought item answered "the same" is put straight back, rather than
  // asked about again in a second dialog: what was typed already says it is
  // wanted, and one dialog opening as another closes is not reliable on iOS.
  const confirmSimilar = () => {
    const prompt = similarPrompt;
    setSimilarPrompt(null);
    if (!prompt) return;
    const { match, quantity, picked } = prompt;
    if (match.kind === 'item') {
      if (match.item.checked) restoreWith({ item: match.item, quantity, picked });
      else addToExisting(match.item, quantity, picked);
      return;
    }
    // The catalog's spelling, with the section and shop it remembers for it.
    addNew(match.entry.name, quantity, {
      categoryId: picked.categoryId ?? categoryExists(match.entry.categoryId),
      storeId: picked.storeId ?? storeExists(match.entry.storeId),
    });
  };

  const addSimilarSeparately = () => {
    const prompt = similarPrompt;
    setSimilarPrompt(null);
    if (prompt) addNew(prompt.name, prompt.quantity, prompt.picked);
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

  // The shops the list is narrowed down to, those still existing. An item
  // with no shop, or one since deleted, falls under "Bárhol".
  const storeFilter = new Set(listId ? liveFilterKeys(storeFilters[listId]) : []);
  const filterKeyOf = (item: ShoppingItem) => storeExists(item.storeId) ?? NO_STORE_KEY;
  const shownActiveItems =
    storeFilter.size > 0 ? activeItems.filter((item) => storeFilter.has(filterKeyOf(item))) : activeItems;

  // The row to scroll to, once the item with that name is on screen.
  const scrollTargetId = scrollTargetKey
    ? ([...shownActiveItems, ...checkedItems].find((item) => nameKey(item.name) === scrollTargetKey)
        ?.id ?? null)
    : null;

  const handleTargetLayout = (event: LayoutChangeEvent) => {
    const y = event.nativeEvent.layout.y;
    scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
    setScrollTargetKey(null);
  };

  /** The category an item was put in, or failing that the one its name calls for. */
  const categoryIdOf = (item: ShoppingItem) =>
    categoryExists(item.categoryId) ?? automaticCategory(item.name, categories)?.id ?? null;
  const activeCategoryIds = new Map(activeItems.map((item) => [item.id, categoryIdOf(item)]));
  // Decided on the whole list, so picking a shop does not make the headings
  // come and go.
  const canGroup = [...activeCategoryIds.values()].some((categoryId) => categoryId !== null);

  // The active items are one block in the person's own order, where the
  // favourites stay where they were put. With the switch on they are grouped
  // by category instead, in the order the shop is walked, favourites first and
  // anything uncategorised last; until something on the list has a category
  // there is nothing to group. The bought items stay one block either way, and
  // unfiltered: by then the walk is over.
  const sections: ItemSection[] = (() => {
    const result: ItemSection[] = [];
    if (!byCategory || !canGroup) {
      const data = sortByManualOrder(shownActiveItems, order);
      result.push({ key: 'active', title: null, kind: 'active', reorderable: true, data });
    } else {
      for (const category of categories) {
        const data = shownActiveItems.filter((item) => activeCategoryIds.get(item.id) === category.id);
        result.push({ key: `category:${category.id}`, title: category.name, kind: 'category', data });
      }
      result.push({
        key: 'category:none',
        title: 'Egyéb',
        kind: 'category',
        data: shownActiveItems.filter((item) => !activeCategoryIds.get(item.id)),
      });
    }
    result.push({ key: 'checked', title: 'Megvéve', kind: 'checked', data: checkedItems });
    return result.filter((section) => section.data.length > 0);
  })();

  const applyTag = ({ tagKind, target }: TagPicker, tagId: string | null) => {
    if (target.kind === 'input') {
      if (tagKind === 'categories') setInputCategoryId(tagId);
      else setInputStoreId(tagId);
      return;
    }
    const current = tagKind === 'categories' ? target.item.categoryId : target.item.storeId;
    if (tagId === (current ?? null)) return;
    const write = tagKind === 'categories' ? setItemCategory : setItemStore;
    write(target.item.id, tagId).catch((e: any) => {
      reportShownError(e, `items:set-${tagKind}`);
      Alert.alert(PICKER_TEXTS[tagKind].failed, e?.message ?? 'Ismeretlen hiba történt.');
    });
  };

  const pickerSelectedKey = (() => {
    if (!tagPicker) return null;
    const { tagKind, target } = tagPicker;
    const current =
      tagKind === 'categories'
        ? target.kind === 'item'
          ? categoryIdOf(target.item)
          : inputCategoryId
        : target.kind === 'item'
          ? target.item.storeId
          : inputStoreId;
    return current && tagsOf[tagKind].byId.has(current) ? current : NO_TAG;
  })();

  // Taking a frozen product out of every category would only put it back where
  // its name does, so the picker does not offer that. Another can be picked.
  const offerNoTag = !(
    tagPicker?.tagKind === 'categories' &&
    tagPicker.target.kind === 'item' &&
    automaticCategory(tagPicker.target.item.name, categories)
  );

  // The dialogs fade out after closing, so they keep showing the kind they
  // were opened for rather than flipping to another as they go.
  const lastPickerKind = useRef<TagKind>('categories');
  const pickerKind = tagPicker?.tagKind ?? newTagPicker?.tagKind ?? lastPickerKind.current;
  lastPickerKind.current = pickerKind;
  const pickerTexts = PICKER_TEXTS[pickerKind];

  const toggleFavorite = (item: ShoppingItem) => {
    setItemFavorite(item.id, !item.favorite).catch(() => undefined);
  };

  const dialogs = (
    <>
      <PickerDialog
        visible={!!tagPicker}
        title={pickerTexts.title}
        message={tagPicker?.target.kind === 'item' ? tagPicker.target.item.name : undefined}
        options={[
          ...tagsOf[pickerKind].tags.map((tag) => ({
            key: tag.id,
            label: tag.name,
            leading: pickerKind === 'stores' ? <StoreIcon store={tag} size={24} /> : undefined,
          })),
          ...(offerNoTag ? [{ key: NO_TAG, label: pickerTexts.none, hint: pickerTexts.noneHint }] : []),
          { key: NEW_TAG, label: pickerTexts.create },
        ]}
        selectedKey={pickerSelectedKey}
        onCancel={() => setTagPicker(null)}
        onSelect={(key) => {
          const picker = tagPicker;
          setTagPicker(null);
          if (!picker) return;
          if (key === NEW_TAG) setNewTagPicker(picker);
          else applyTag(picker, key === NO_TAG ? null : key);
        }}
      />

      <PromptDialog
        visible={!!newTagPicker}
        title={pickerTexts.newTitle}
        placeholder={pickerTexts.placeholder}
        confirmLabel="Létrehozás"
        capitalize
        onCancel={() => setNewTagPicker(null)}
        onConfirm={async (name) => {
          const picker = newTagPicker;
          if (picker) {
            const created = await tagsOf[picker.tagKind].createTag(name);
            applyTag(picker, created.id);
          }
          setNewTagPicker(null);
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
        title="Megjegyzés"
        placeholder="pl. 2 kg, laktózmentes"
        initialValue={quantityItem?.quantity ?? ''}
        // allowEmpty: submitting nothing is how you clear a note you no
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

  // The shops with something left to buy, and those switched on even once
  // they have nothing left, so they do not vanish from under the finger. No
  // bar at all while nothing on the list has a shop and nothing is on.
  const storeFilterOptions = stores
    .map((store) => ({ store, count: activeItems.filter((item) => item.storeId === store.id).length }))
    .filter(({ store, count }) => count > 0 || storeFilter.has(store.id));
  const noStoreCount = activeItems.filter((item) => filterKeyOf(item) === NO_STORE_KEY).length;
  const changeStoreFilter = (keys: string[]) => {
    if (!listId) return;
    // A pending scroll would otherwise fire whenever its row turns up.
    setScrollTargetKey(null);
    setStoreFilter(listId, keys);
  };
  const hasStore = (keys: Iterable<string>) => [...keys].some((key) => key !== NO_STORE_KEY);
  /**
   * "Bárhol" is a plain switch. The first shop switched on brings it along,
   * since narrowing down to a shop should not hide the milk and bread that
   * can be bought there too; switched off after that, it stays off. The last
   * shop switched off clears the filter, "Bárhol" included: what it was
   * brought along for has gone.
   */
  const toggleStoreFilter = (key: string) => {
    if (key === NO_STORE_KEY) {
      changeStoreFilter(
        storeFilter.has(key) ? [...storeFilter].filter((k) => k !== key) : [...storeFilter, key]
      );
    } else if (storeFilter.has(key)) {
      const rest = [...storeFilter].filter((k) => k !== key);
      changeStoreFilter(hasStore(rest) ? rest : []);
    } else if (!hasStore(storeFilter)) {
      changeStoreFilter([NO_STORE_KEY, key]);
    } else {
      changeStoreFilter([...storeFilter, key]);
    }
  };
  const storeFilterBar =
    listId && (storeFilterOptions.length > 0 || storeFilter.size > 0) ? (
      <StoreFilterBar
        options={storeFilterOptions}
        noStoreCount={noStoreCount}
        allCount={activeItems.length}
        selected={storeFilter}
        onToggle={toggleStoreFilter}
        onClear={() => changeStoreFilter([])}
      />
    ) : null;

  // Nothing to switch on while nothing has a category, but it must stay
  // reachable while it is on.
  const categorySwitch =
    listId && (byCategory || canGroup) ? (
      <CategorySwitch
        value={byCategory}
        onValueChange={(value) => {
          // As with the shop filter: the row it waits for may never turn up.
          setScrollTargetKey(null);
          setByCategory(value);
        }}
      />
    ) : null;

  // Over all the items, the bought and the filtered out ones included, so
  // they keep their places too.
  const moveItem = (itemId: string, visibleIds: string[], toIndex: number) =>
    setOrder(moveInOrder(items, order, itemId, visibleIds, toIndex));

  // The picker is a dialog over the keyboard otherwise, and its last options
  // would sit underneath it.
  const openInputPicker = (tagKind: TagKind) => {
    Keyboard.dismiss();
    setTagPicker({ tagKind, target: { kind: 'input' } });
  };

  return {
    scrollViewRef,
    scrollOffset,
    sections,
    categorySwitch,
    moveItem,
    categoriesById,
    storesById,
    /** The shop an item is to be bought at, if it still exists. */
    storeOf: (item: ShoppingItem) => (item.storeId ? (storesById.get(item.storeId) ?? null) : null),
    storeFilterBar,
    storeFilterActive: storeFilter.size > 0,
    requestItemCategory: (item: ShoppingItem) =>
      setTagPicker({ tagKind: 'categories', target: { kind: 'item', item } }),
    requestItemStore: (item: ShoppingItem) =>
      setTagPicker({ tagKind: 'stores', target: { kind: 'item', item } }),
    inputCategory: inputCategoryId ? (categoriesById.get(inputCategoryId) ?? null) : null,
    openInputCategoryPicker: () => openInputPicker('categories'),
    clearInputCategory: () => setInputCategoryId(null),
    inputStore: inputStoreId ? (storesById.get(inputStoreId) ?? null) : null,
    openInputStorePicker: () => openInputPicker('stores'),
    clearInputStore: () => setInputStoreId(null),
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
