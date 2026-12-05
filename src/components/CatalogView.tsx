import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useCatalogEntries } from '../hooks/useCatalogEntries';
import { CatalogRow } from './CatalogRow';
import { PromptDialog } from './PromptDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { TagList } from './TagList';
import type { CatalogEntry } from '../data/types';

type CatalogTab = 'products' | 'categories' | 'stores';

/**
 * The catalog editor for one scope: null = personal, otherwise that group's.
 * Products, categories and shops sit side by side here because all three are
 * what the scope remembers, and all are edited by the same people.
 */
export function CatalogView({ groupId }: { groupId: string | null }) {
  const [tab, setTab] = useState<CatalogTab>('products');

  return (
    <View style={styles.container}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {(
          [
            { key: 'products', label: 'Termékek' },
            { key: 'categories', label: 'Kategóriák' },
            { key: 'stores', label: 'Boltok' },
          ] as const
        ).map(({ key, label }) => (
          <Pressable
            key={key}
            onPress={() => setTab(key)}
            style={[styles.tab, tab === key && styles.tabActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
          >
            <Text style={[styles.tabLabel, tab === key && styles.tabLabelActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'products' ? <ProductList groupId={groupId} /> : <TagList kind={tab} groupId={groupId} />}
    </View>
  );
}

function ProductList({ groupId }: { groupId: string | null }) {
  const { entries, loading, renameEntry, deleteEntry } = useCatalogEntries(groupId);
  const [renamingEntry, setRenamingEntry] = useState<CatalogEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<CatalogEntry | null>(null);

  return (
    <View style={styles.container}>
      {!loading && entries.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>Még nincs egyetlen termék sem a katalógusban.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {entries.map((entry) => (
            <CatalogRow
              key={entry.id}
              entry={entry}
              onRenameRequest={() => setRenamingEntry(entry)}
              onDeleteRequest={() => setDeletingEntry(entry)}
            />
          ))}
        </ScrollView>
      )}

      <PromptDialog
        visible={!!renamingEntry}
        title="Termék átnevezése"
        initialValue={renamingEntry?.name ?? ''}
        onConfirm={async (name) => {
          if (renamingEntry) await renameEntry(renamingEntry.id, name);
          setRenamingEntry(null);
        }}
        onCancel={() => setRenamingEntry(null)}
      />

      <ConfirmDialog
        visible={!!deletingEntry}
        title="Termék törlése a katalógusból"
        message={`Biztosan törlöd: "${deletingEntry?.name}"? Ez csak az ajánlásokból veszi ki — a listákon már szereplő tételeket nem érinti.`}
        confirmLabel="Törlés"
        destructive
        onCancel={() => setDeletingEntry(null)}
        onConfirm={() => {
          if (deletingEntry) deleteEntry(deletingEntry.id);
          setDeletingEntry(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  tabs: {
    flexDirection: 'row',
    margin: 12,
    marginBottom: 4,
    padding: 3,
    borderRadius: 9,
    backgroundColor: '#E4E4E8',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 7,
  },
  tabActive: {
    backgroundColor: 'white',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  tabLabel: {
    fontSize: 14,
    color: '#666',
  },
  tabLabelActive: {
    color: '#222',
    fontWeight: '600',
  },
  scrollContent: {
    paddingBottom: 16,
  },
  emptyState: {
    flex: 1,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: '#888',
  },
});
