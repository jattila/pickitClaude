import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StoreIcon } from './StoreIcon';
import { NO_STORE_KEY } from '../config/tags';
import type { Store } from '../data/types';

export interface StoreFilterOption {
  store: Store;
  /** Active items to be bought there. */
  count: number;
}

interface StoreFilterBarProps {
  options: StoreFilterOption[];
  /** Active items with no shop, for "Bárhol". */
  noStoreCount: number;
  /** Every active item, for "Mind". */
  allCount: number;
  /** The keys switched on: store ids and NO_STORE_KEY. None shows everything. */
  selected: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onClear: () => void;
}

/**
 * The shops this list has something to buy at, to narrow it down to the ones
 * on today's route. Each chip switches on and off, "Bárhol" (the items with no
 * shop) included; with none on, the whole list shows. Which switch drags which
 * along is the caller's business.
 */
export function StoreFilterBar({
  options,
  noStoreCount,
  allCount,
  selected,
  onToggle,
  onClear,
}: StoreFilterBarProps) {
  const nothingSelected = selected.size === 0;

  const toggleChip = (key: string, icon: ReactNode, label: string, count: number) => {
    const on = selected.has(key);
    return (
      <Pressable
        key={key}
        style={[styles.chip, on && styles.chipSelected]}
        onPress={() => onToggle(key)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={`${label}, ${count} tétel`}
      >
        {icon}
        <Text style={[styles.label, on && styles.labelSelected]}>{label}</Text>
        <Text style={styles.count}>{count}</Text>
      </Pressable>
    );
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bar}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable
        style={[styles.chip, nothingSelected && styles.chipSelected]}
        onPress={onClear}
        accessibilityRole="button"
        accessibilityState={{ selected: nothingSelected }}
      >
        <Text style={[styles.label, nothingSelected && styles.labelSelected]}>Mind</Text>
        <Text style={styles.count}>{allCount}</Text>
      </Pressable>
      {toggleChip(
        NO_STORE_KEY,
        <Ionicons name="storefront-outline" size={18} color="#999" />,
        'Bárhol',
        noStoreCount
      )}
      {options.map(({ store, count }) =>
        toggleChip(store.id, <StoreIcon store={store} size={20} />, store.name, count)
      )}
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
