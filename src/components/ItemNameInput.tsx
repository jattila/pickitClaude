import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCatalogSuggestions } from '../hooks/useCatalogSuggestions';
import { automaticCategory } from '../utils/autoCategory';
import { lowercaseFirstChar, nameKey, normalizeName, toDisplayName } from '../services/normalize';
import { StoreIcon } from './StoreIcon';
import type { CatalogEntry, Category, Store } from '../data/types';

/** What the scope's catalog knows of a name being added. */
export interface CatalogMatch {
  /** The product with exactly this name. */
  exact: CatalogEntry | null;
  /** Failing that, the most bought one whose name differs from it only in accents. */
  similar: CatalogEntry | null;
}

interface ItemNameInputProps {
  listId: string | null;
  onSubmit: (name: string, quantity: string | null, catalog: CatalogMatch) => void;
  /** nameKeys of what is already on the list — filtered out of the suggestions. */
  excludeNameKeys?: string[];
  /** Names the catalog scope directly, for group screens. */
  groupId?: string | null;
  /** The scope's categories, to name the one each suggestion will go in. */
  categoriesById?: Map<string, Category>;
  /** Picked for the next item; shown as a chip above the field until it is added. */
  category?: Category | null;
  onCategoryPress?: () => void;
  onCategoryClear?: () => void;
  /** The scope's shops, to show the one each suggestion was last bought at. */
  storesById?: Map<string, Store>;
  /** Likewise picked for the next item, and shown beside the category's chip. */
  store?: Store | null;
  onStorePress?: () => void;
  onStoreClear?: () => void;
}

export function ItemNameInput({
  listId,
  onSubmit,
  excludeNameKeys,
  groupId,
  categoriesById,
  category,
  onCategoryPress,
  onCategoryClear,
  storesById,
  store,
  onStorePress,
  onStoreClear,
}: ItemNameInputProps) {
  const [value, setValue] = useState('');
  const [quantity, setQuantity] = useState('');
  const nameRef = useRef<TextInput>(null);
  const quantityRef = useRef<TextInput>(null);
  const { suggestions: allSuggestions, entries } = useCatalogSuggestions(value, groupId);
  const suggestions = excludeNameKeys?.length
    ? allSuggestions.filter((s) => !excludeNameKeys.includes(nameKey(s.name)))
    : allSuggestions;

  const submit = (name: string) => {
    const trimmed = toDisplayName(name);
    if (!trimmed) return;
    // By name, not id: an entry's id does not say which spelling it holds.
    const key = nameKey(trimmed);
    const folded = normalizeName(trimmed);
    const exact = entries.find((entry) => nameKey(entry.name) === key) ?? null;
    const similar = exact
      ? null
      : (entries
          .filter((entry) => entry.normalizedName === folded)
          .sort((a, b) => b.usageCount - a.usageCount)[0] ?? null);
    onSubmit(trimmed, quantity.trim() || null, { exact, similar });
    setValue('');
    setQuantity('');
    // The quantity is typed last, so that is where the cursor sits when an
    // item goes in, whether by the keyboard's key, the button or a suggestion.
    // The next thing typed is the next item's name, not its amount.
    if (quantityRef.current?.isFocused()) nameRef.current?.focus();
  };

  return (
    <View>
      {suggestions.length > 0 ? (
        <View style={styles.suggestions}>
          {suggestions.map((suggestion) => {
            // The one it was last in, or the one its name calls for.
            const itsCategory =
              (suggestion.categoryId && categoriesById?.get(suggestion.categoryId)) ||
              automaticCategory(suggestion.name, categoriesById?.values() ?? []);
            const lastStore = suggestion.storeId ? storesById?.get(suggestion.storeId) : undefined;
            return (
              <Pressable
                key={suggestion.id}
                style={styles.suggestionRow}
                onPress={() => submit(suggestion.name)}
              >
                <Text style={styles.suggestionText}>
                  {suggestion.name}
                  {itsCategory ? (
                    <Text style={styles.suggestionCategory}> · {itsCategory.name}</Text>
                  ) : null}
                </Text>
                {lastStore ? <StoreIcon store={lastStore} size={18} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {category || store ? (
        <View style={styles.chipRow}>
          {category ? (
            <Pressable
              style={styles.chip}
              onPress={onCategoryClear}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Kategória: ${category.name}. Törlés`}
            >
              <Ionicons name="pricetag" size={13} color="#4A90D9" />
              <Text style={styles.chipLabel}>{category.name}</Text>
              <Ionicons name="close" size={15} color="#4A90D9" />
            </Pressable>
          ) : null}
          {store ? (
            <Pressable
              style={styles.chip}
              onPress={onStoreClear}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Bolt: ${store.name}. Törlés`}
            >
              <StoreIcon store={store} size={16} />
              <Text style={styles.chipLabel}>{store.name}</Text>
              <Ionicons name="close" size={15} color="#4A90D9" />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={[styles.inputRow, (category || store) && styles.inputRowUnderChip]}>
        <TextInput
          ref={nameRef}
          value={value}
          onChangeText={(text) => setValue(lowercaseFirstChar(text))}
          placeholder="Új tétel neve…"
          style={styles.input}
          autoCapitalize="none"
          onSubmitEditing={() => submit(value)}
          returnKeyType="done"
        />
        {/* Free text: an amount ("2 kg") or anything else worth noting. The
            full word does not fit without taking room from the name. */}
        <TextInput
          ref={quantityRef}
          value={quantity}
          onChangeText={setQuantity}
          placeholder="megj."
          accessibilityLabel="Megjegyzés"
          style={styles.quantityInput}
          autoCapitalize="none"
          onSubmitEditing={() => submit(value)}
          returnKeyType="done"
          // Keep the keyboard up: submit() moves the cursor on to the name
          // field, and letting this field blur first would close and reopen it.
          submitBehavior="submit"
        />
        {onCategoryPress ? (
          <Pressable
            onPress={onCategoryPress}
            hitSlop={6}
            style={styles.categoryButton}
            accessibilityRole="button"
            accessibilityLabel="Kategória választása"
          >
            <Ionicons
              name={category ? 'pricetag' : 'pricetag-outline'}
              size={22}
              color={category ? '#4A90D9' : '#999'}
            />
          </Pressable>
        ) : null}
        {onStorePress ? (
          <Pressable
            onPress={onStorePress}
            hitSlop={6}
            style={styles.categoryButton}
            accessibilityRole="button"
            accessibilityLabel="Bolt választása"
          >
            <Ionicons
              name={store ? 'storefront' : 'storefront-outline'}
              size={22}
              color={store ? '#4A90D9' : '#999'}
            />
          </Pressable>
        ) : null}
        <Pressable style={styles.addButton} onPress={() => submit(value)}>
          <Text style={styles.addButtonLabel}>Hozzáad</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 8,
    backgroundColor: 'white',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E0E0E0',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  quantityInput: {
    width: 74,
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 15,
  },
  // The chip row above carries the dividing line instead.
  inputRowUnderChip: {
    borderTopWidth: 0,
  },
  categoryButton: {
    paddingHorizontal: 2,
    paddingVertical: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: 'white',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E0E0E0',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: '#EAF2FB',
  },
  chipLabel: {
    fontSize: 13,
    color: '#2F6DAE',
  },
  addButton: {
    backgroundColor: '#4A90D9',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  addButtonLabel: {
    color: 'white',
    fontWeight: '600',
  },
  suggestions: {
    backgroundColor: '#FAFAFA',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E0E0E0',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  suggestionText: {
    flex: 1,
    fontSize: 15,
    color: '#333',
  },
  suggestionCategory: {
    fontSize: 13,
    color: '#999',
  },
});
