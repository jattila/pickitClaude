import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RowMenuButton } from './RowMenuButton';
import { useRowSizes } from '../hooks/useRowSizes';
import type { ShoppingList } from '../data/types';

interface ListRowProps {
  list: ShoppingList;
  /**
   * The group's name when this list is shared, null when it is private. Shown
   * rather than implied: a shared list looks exactly like a private one, and
   * the difference decides whether anyone else sees what you write on it.
   */
  sharedWith?: string | null;
  onPress: () => void;
  onRenameRequest: () => void;
  onDeleteRequest: () => void;
  /** Offered only on shared lists — the way back out, without deleting anything. */
  onUnshareRequest?: () => void;
}

export function ListRow({
  list,
  sharedWith,
  onPress,
  onRenameRequest,
  onDeleteRequest,
  onUnshareRequest,
}: ListRowProps) {
  const sizes = useRowSizes();
  return (
    <Pressable style={[styles.row, sizes.row(15)]} onPress={onPress}>
      <View style={styles.textColumn}>
        <Text style={[styles.name, sizes.text(16)]}>{list.name}</Text>
        {sharedWith ? (
          <Text style={[styles.sharedWith, sizes.text(12)]} numberOfLines={1}>
            megosztva · {sharedWith}
          </Text>
        ) : null}
      </View>
      <RowMenuButton
        items={[
          ...(sharedWith && onUnshareRequest
            ? [
                {
                  key: 'unshare',
                  icon: 'lock-closed-outline' as const,
                  label: 'Nem osztom tovább',
                  onPress: onUnshareRequest,
                },
              ]
            : []),
          { key: 'rename', icon: 'create-outline', label: 'Átnevezés', onPress: onRenameRequest },
          {
            key: 'delete',
            icon: 'trash-outline',
            label: 'Törlés',
            onPress: onDeleteRequest,
            destructive: true,
          },
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 20,
    paddingRight: 12,
    backgroundColor: 'white',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
  },
  textColumn: {
    flex: 1,
    paddingRight: 12,
  },
  name: {
    fontWeight: '500',
  },
  sharedWith: {
    color: '#4A90D9',
    marginTop: 2,
  },
});
