import { StyleSheet, Text, View } from 'react-native';
import { RowMenuButton } from './RowMenuButton';
import type { CatalogEntry } from '../data/types';

interface CatalogRowProps {
  entry: CatalogEntry;
  onRenameRequest: () => void;
  onDeleteRequest: () => void;
}

export function CatalogRow({ entry, onRenameRequest, onDeleteRequest }: CatalogRowProps) {
  return (
    <View style={styles.row}>
      <Text style={styles.name}>{entry.name}</Text>
      {entry.usageCount > 1 ? <Text style={styles.usage}>{entry.usageCount}×</Text> : null}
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
    paddingVertical: 14,
    paddingLeft: 20,
    paddingRight: 12,
    backgroundColor: 'white',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
  },
  name: {
    flex: 1,
    fontSize: 16,
  },
  usage: {
    fontSize: 13,
    color: '#AAA',
  },
});
