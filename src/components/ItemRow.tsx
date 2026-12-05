import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RowMenuButton, type RowMenuItem } from './RowMenuButton';
import type { ShoppingItem } from '../data/types';

interface ItemRowProps {
  item: ShoppingItem;
  onCheck: () => void;
  onRequestRestore: () => void;
  onRenameRequest: () => void;
  onQuantityRequest: () => void;
  onCategoryRequest: () => void;
  onToggleFavorite: () => void;
  onDeleteRequest: () => void;
}

function formatCheckedAt(timestamp: number | null): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });
}

export function ItemRow({
  item,
  onCheck,
  onRequestRestore,
  onRenameRequest,
  onQuantityRequest,
  onCategoryRequest,
  onToggleFavorite,
  onDeleteRequest,
}: ItemRowProps) {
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
          icon: 'calculator-outline',
          label: 'Mennyiség',
          onPress: onQuantityRequest,
        },
        {
          key: 'category',
          icon: 'pricetag-outline',
          label: 'Kategória',
          onPress: onCategoryRequest,
        },
        deleteAction,
      ];

  return (
    <Pressable style={styles.row} onPress={item.checked ? onRequestRestore : onCheck}>
      <View style={[styles.checkbox, item.checked && styles.checkboxChecked]}>
        {item.checked ? <Text style={styles.checkmark}>✓</Text> : null}
      </View>
      <View style={styles.textColumn}>
        <Text style={[styles.name, item.checked && styles.nameChecked]}>
          {item.name}
          {item.quantity ? <Text style={styles.quantity}> · {item.quantity}</Text> : null}
        </Text>
        {item.checked ? (
          <Text style={styles.checkedMeta}>
            {item.checkedByName ? `${item.checkedByName} · ` : ''}
            {formatCheckedAt(item.checkedAt)}
          </Text>
        ) : null}
      </View>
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
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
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
  name: {
    fontSize: 16,
  },
  nameChecked: {
    textDecorationLine: 'line-through',
    color: '#999',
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
    fontSize: 14,
  },
  checkedMeta: {
    fontSize: 12,
    color: '#AAA',
    marginTop: 2,
  },
});
