import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCategories } from '../hooks/useCategories';
import { RowMenuButton } from './RowMenuButton';
import { PromptDialog } from './PromptDialog';
import { ConfirmDialog } from './ConfirmDialog';
import type { Category } from '../data/types';

/**
 * The categories of one scope (null = personal), in the order the list shows
 * them, which is meant to be the walk through the shop.
 *
 * Reordered with ▲▼ buttons rather than by dragging, for the same reason the
 * rows have a ⋮ instead of a long press: what a row can do should be visible
 * on it.
 */
export function CategoryList({ groupId }: { groupId: string | null }) {
  const { categories, loading, createCategory, renameCategory, deleteCategory, moveCategory } =
    useCategories(groupId);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  const move = (category: Category, direction: -1 | 1) => {
    moveCategory(category.id, direction).catch(() => undefined);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.intro}>
          A lista ebben a sorrendben csoportosítja a tételeket. Rakd őket abba a sorrendbe, ahogy a
          boltban haladsz.
        </Text>

        {!loading && categories.length === 0 ? (
          <Text style={styles.emptyText}>Még nincs egyetlen kategória sem.</Text>
        ) : null}

        {categories.map((category, index) => (
          <View key={category.id} style={styles.row}>
            <Text style={styles.name}>{category.name}</Text>
            <Pressable
              onPress={() => move(category, -1)}
              disabled={index === 0}
              hitSlop={6}
              style={styles.moveButton}
              accessibilityRole="button"
              accessibilityLabel={`${category.name} feljebb`}
            >
              <Ionicons name="chevron-up" size={20} color={index === 0 ? '#DDD' : '#4A90D9'} />
            </Pressable>
            <Pressable
              onPress={() => move(category, 1)}
              disabled={index === categories.length - 1}
              hitSlop={6}
              style={styles.moveButton}
              accessibilityRole="button"
              accessibilityLabel={`${category.name} lejjebb`}
            >
              <Ionicons
                name="chevron-down"
                size={20}
                color={index === categories.length - 1 ? '#DDD' : '#4A90D9'}
              />
            </Pressable>
            <RowMenuButton
              items={[
                {
                  key: 'rename',
                  icon: 'create-outline',
                  label: 'Átnevezés',
                  onPress: () => setRenaming(category),
                },
                {
                  key: 'delete',
                  icon: 'trash-outline',
                  label: 'Törlés',
                  onPress: () => setDeleting(category),
                  destructive: true,
                },
              ]}
            />
          </View>
        ))}

        <Pressable style={styles.addButton} onPress={() => setCreating(true)}>
          <Text style={styles.addButtonLabel}>+ Új kategória</Text>
        </Pressable>
      </ScrollView>

      <PromptDialog
        visible={creating}
        title="Új kategória"
        placeholder="pl. Bio bolt, Gyógyszer"
        confirmLabel="Létrehozás"
        capitalize
        onCancel={() => setCreating(false)}
        onConfirm={async (name) => {
          await createCategory(name);
          setCreating(false);
        }}
      />

      <PromptDialog
        visible={!!renaming}
        title="Kategória átnevezése"
        initialValue={renaming?.name ?? ''}
        capitalize
        onCancel={() => setRenaming(null)}
        onConfirm={async (name) => {
          if (renaming) await renameCategory(renaming.id, name);
          setRenaming(null);
        }}
      />

      <ConfirmDialog
        visible={!!deleting}
        title="Kategória törlése"
        message={`Biztosan törlöd: „${deleting?.name}”? A benne lévő tételek az Egyéb alá kerülnek.`}
        confirmLabel="Törlés"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) deleteCategory(deleting.id).catch(() => undefined);
          setDeleting(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  intro: {
    fontSize: 13,
    color: '#888',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
  },
  emptyText: {
    color: '#888',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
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
  moveButton: {
    padding: 4,
  },
  addButton: {
    marginTop: 16,
    marginHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#4A90D9',
    alignItems: 'center',
  },
  addButtonLabel: {
    color: '#4A90D9',
    fontSize: 15,
    fontWeight: '600',
  },
});
