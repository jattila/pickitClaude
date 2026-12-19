import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RowMenuButton, type RowMenuItem } from './RowMenuButton';
import { StoreIcon } from './StoreIcon';
import { useRowSizes } from '../hooks/useRowSizes';
import type { RowReorder } from './ReorderableRows';
import type { ShoppingItem, Store } from '../data/types';

interface ItemRowProps {
  item: ShoppingItem;
  /** The shop the item is to be bought at, if it has one that still exists. */
  store?: Store | null;
  onCheck: () => void;
  onRequestRestore: () => void;
  onRenameRequest: () => void;
  onQuantityRequest: () => void;
  onCategoryRequest: () => void;
  onStoreRequest: () => void;
  onToggleFavorite: () => void;
  onDeleteRequest: () => void;
  /** Only while the list is in the person's own order. */
  reorder?: RowReorder;
}

function formatCheckedAt(timestamp: number | null): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });
}

export function ItemRow({
  item,
  store,
  onCheck,
  onRequestRestore,
  onRenameRequest,
  onQuantityRequest,
  onCategoryRequest,
  onStoreRequest,
  onToggleFavorite,
  onDeleteRequest,
  reorder,
}: ItemRowProps) {
  const sizes = useRowSizes();
  const deleteAction: RowMenuItem = {
    key: 'delete',
    icon: 'trash-outline',
    label: 'Törlés',
    onPress: onDeleteRequest,
    destructive: true,
  };

  // No "restore" entry: tapping a checked row already asks for it. No
  // favourite either, as the star beside the ⋮ does that in one tap.
  const menuItems: RowMenuItem[] = item.checked
    ? [deleteAction]
    : [
        { key: 'rename', icon: 'create-outline', label: 'Átnevezés', onPress: onRenameRequest },
        {
          key: 'quantity',
          icon: 'document-text-outline',
          label: 'Megjegyzés',
          onPress: onQuantityRequest,
        },
        {
          key: 'category',
          icon: 'pricetag-outline',
          label: 'Kategória',
          onPress: onCategoryRequest,
        },
        {
          key: 'store',
          icon: 'storefront-outline',
          label: 'Bolt',
          onPress: onStoreRequest,
        },
        deleteAction,
      ];

  // What the ≡ handle does, for those who cannot drag it.
  const moves = [
    { name: 'moveUp', label: 'Feljebb', run: reorder?.onMoveUp },
    { name: 'moveDown', label: 'Lejjebb', run: reorder?.onMoveDown },
  ].filter((move) => move.run);

  return (
    <Pressable
      style={[styles.row, sizes.row(13)]}
      onPress={item.checked ? onRequestRestore : onCheck}
      accessibilityActions={moves.map(({ name, label }) => ({ name, label }))}
      onAccessibilityAction={(event) =>
        moves.find((move) => move.name === event.nativeEvent.actionName)?.run?.()
      }
    >
      <View style={[styles.checkbox, item.checked && styles.checkboxChecked]}>
        {item.checked ? <Text style={styles.checkmark}>✓</Text> : null}
      </View>
      <View style={styles.textColumn}>
        <Text style={[sizes.text(16), item.checked && styles.nameChecked]}>
          {item.name}
          {item.quantity ? <Text style={[styles.quantity, sizes.text(14)]}> · {item.quantity}</Text> : null}
        </Text>
        {item.checked ? (
          <Text style={[styles.checkedMeta, sizes.text(12)]}>
            {item.checkedByName ? `${item.checkedByName} · ` : ''}
            {formatCheckedAt(item.checkedAt)}
          </Text>
        ) : null}
      </View>
      {store ? (
        <View style={[styles.storeIcon, item.checked && styles.storeIconChecked]}>
          <StoreIcon store={store} size={20} />
        </View>
      ) : null}
      <Pressable
        onPress={onToggleFavorite}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={item.favorite ? 'Kedvenc törlése' : 'Kedvencnek jelölés'}
      >
        <Text style={[styles.favoriteIcon, item.favorite && styles.favoriteIconOn]}>
          {item.favorite ? '★' : '☆'}
        </Text>
      </Pressable>
      <RowMenuButton items={menuItems} />
      {reorder?.handle}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 20,
    paddingRight: 12,
    backgroundColor: 'white',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
    gap: 12,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#BBB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#4A90D9',
    borderColor: '#4A90D9',
  },
  checkmark: {
    color: 'white',
    fontSize: 14,
    fontWeight: '700',
  },
  textColumn: {
    flex: 1,
  },
  nameChecked: {
    textDecorationLine: 'line-through',
    color: '#999',
  },
  storeIcon: {
    marginRight: 10,
  },
  // Bought rows are greyed out; the icon fades with them.
  storeIconChecked: {
    opacity: 0.45,
  },
  favoriteIcon: {
    fontSize: 22,
    color: '#CCC',
  },
  favoriteIconOn: {
    color: '#E8A33D',
  },
  quantity: {
    color: '#888',
  },
  checkedMeta: {
    color: '#AAA',
    marginTop: 2,
  },
});
