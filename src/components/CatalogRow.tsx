import { StyleSheet, Text, View } from 'react-native';
import { RowMenuButton } from './RowMenuButton';
import { useRowSizes } from '../hooks/useRowSizes';
import type { CatalogEntry } from '../data/types';

interface CatalogRowProps {
  entry: CatalogEntry;
  onRenameRequest: () => void;
  onDeleteRequest: () => void;
}

export function CatalogRow({ entry, onRenameRequest, onDeleteRequest }: CatalogRowProps) {
  const sizes = useRowSizes();
  return (
    <View style={[styles.row, sizes.row(13)]}>
      <Text style={[styles.name, sizes.text(16)]}>{entry.name}</Text>
      {entry.usageCount > 1 ? <Text style={[styles.usage, sizes.text(13)]}>{entry.usageCount}×</Text> : null}
      <RowMenuButton
        items={[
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
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 20,
    paddingRight: 12,
    backgroundColor: 'white',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
  },
  name: {
    flex: 1,
  },
  usage: {
    color: '#AAA',
  },
});
