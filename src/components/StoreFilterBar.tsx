import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { StoreIcon } from './StoreIcon';
import type { Store } from '../data/types';

export interface StoreFilterOption {
  store: Store;
  /** Active items to be bought there. */
  count: number;
}

interface StoreFilterBarProps {
  options: StoreFilterOption[];
  /** Every active item, for "Mind". */
  allCount: number;
  /** The shop being shown, or null for all of them. */
  selectedId: string | null;
  onSelect: (storeId: string | null) => void;
}

/**
 * The shops this list has something to buy at, to narrow it down to one while
 * standing in it. Items with no shop can be bought anywhere, so they stay in
 * view whichever is picked.
 */
export function StoreFilterBar({ options, allCount, selectedId, onSelect }: StoreFilterBarProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bar}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable
        style={[styles.chip, selectedId === null && styles.chipSelected]}
        onPress={() => onSelect(null)}
        accessibilityRole="button"
        accessibilityState={{ selected: selectedId === null }}
      >
        <Text style={[styles.label, selectedId === null && styles.labelSelected]}>Mind</Text>
        <Text style={styles.count}>{allCount}</Text>
      </Pressable>
      {options.map(({ store, count }) => {
        const selected = store.id === selectedId;
        return (
          <Pressable
            key={store.id}
            style={[styles.chip, selected && styles.chipSelected]}
            onPress={() => onSelect(selected ? null : store.id)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${store.name}, ${count} tétel`}
          >
            <StoreIcon store={store} size={20} />
            <Text style={[styles.label, selected && styles.labelSelected]}>{store.name}</Text>
            <Text style={styles.count}>{count}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexGrow: 0,
    backgroundColor: 'white',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
  },
  content: {
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    backgroundColor: 'white',
  },
  chipSelected: {
    borderColor: '#4A90D9',
    backgroundColor: '#EAF2FB',
  },
  label: {
    fontSize: 14,
    color: '#444',
  },
  labelSelected: {
    color: '#2F6DAE',
    fontWeight: '600',
  },
  count: {
    fontSize: 12,
    color: '#999',
  },
});
