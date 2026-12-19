import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTags } from '../hooks/useTags';
import { useRowSizes } from '../hooks/useRowSizes';
import { RowMenuButton } from './RowMenuButton';
import { PromptDialog } from './PromptDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { StoreIcon } from './StoreIcon';
import type { TagKind } from '../config/tags';
import type { ScopeTag } from '../data/types';

const TEXTS: Record<
  TagKind,
  {
    intro: string;
    empty: string;
    add: string;
    createTitle: string;
    placeholder: string;
    renameTitle: string;
    deleteTitle: string;
    deleteMessage: (name: string) => string;
  }
> = {
  categories: {
    intro:
      'Ha a lista fölött bekapcsolod a „Kategóriák” kapcsolót, a tételek ebben a sorrendben csoportosulnak. Rakd őket abba a sorrendbe, ahogy a boltban haladsz.',
    empty: 'Még nincs egyetlen kategória sem.',
    add: '+ Új kategória',
    createTitle: 'Új kategória',
    placeholder: 'pl. Bio bolt, Gyógyszer',
    renameTitle: 'Kategória átnevezése',
    deleteTitle: 'Kategória törlése',
    deleteMessage: (name) => `Biztosan törlöd: „${name}”? A benne lévő tételek az Egyéb alá kerülnek.`,
  },
  stores: {
    intro:
      'A lista fölötti szűrősáv ebben a sorrendben mutatja a boltokat. Tedd előre azokat, ahová a legtöbbet jársz.',
    empty: 'Még nincs egyetlen bolt sem.',
    add: '+ Új bolt',
    createTitle: 'Új bolt',
    placeholder: 'pl. Príma, piac',
    renameTitle: 'Bolt átnevezése',
    deleteTitle: 'Bolt törlése',
    deleteMessage: (name) => `Biztosan törlöd: „${name}”? Az ide sorolt tételek a „Bárhol” alá kerülnek.`,
  },
};

/**
 * The categories or shops of one scope (null = personal), in their hand-set
 * order: for categories the walk through the shop, for shops their place in
 * the list's shop filter.
 *
 * Reordered with ▲▼ buttons rather than by dragging, for the same reason the
 * rows have a ⋮ instead of a long press: what a row can do should be visible
 * on it.
 */
export function TagList({ kind, groupId }: { kind: TagKind; groupId: string | null }) {
  const { tags, loading, createTag, renameTag, deleteTag, moveTag } = useTags(kind, groupId);
  const sizes = useRowSizes();
  const texts = TEXTS[kind];
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<ScopeTag | null>(null);
  const [deleting, setDeleting] = useState<ScopeTag | null>(null);

  const move = (tag: ScopeTag, direction: -1 | 1) => {
    moveTag(tag.id, direction).catch(() => undefined);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.intro}>{texts.intro}</Text>

        {!loading && tags.length === 0 ? <Text style={styles.emptyText}>{texts.empty}</Text> : null}

        {tags.map((tag, index) => (
          <View key={tag.id} style={[styles.row, sizes.row(11)]}>
            {kind === 'stores' ? <StoreIcon store={tag} size={26} /> : null}
            <Text style={[styles.name, sizes.text(16)]}>{tag.name}</Text>
            <Pressable
              onPress={() => move(tag, -1)}
              disabled={index === 0}
              hitSlop={6}
              style={styles.moveButton}
              accessibilityRole="button"
              accessibilityLabel={`${tag.name} feljebb`}
            >
              <Ionicons name="chevron-up" size={20} color={index === 0 ? '#DDD' : '#4A90D9'} />
            </Pressable>
            <Pressable
              onPress={() => move(tag, 1)}
              disabled={index === tags.length - 1}
              hitSlop={6}
              style={styles.moveButton}
              accessibilityRole="button"
              accessibilityLabel={`${tag.name} lejjebb`}
            >
              <Ionicons
                name="chevron-down"
                size={20}
                color={index === tags.length - 1 ? '#DDD' : '#4A90D9'}
              />
            </Pressable>
            <RowMenuButton
              items={[
                {
                  key: 'rename',
                  icon: 'create-outline',
                  label: 'Átnevezés',
                  onPress: () => setRenaming(tag),
                },
                {
                  key: 'delete',
                  icon: 'trash-outline',
                  label: 'Törlés',
                  onPress: () => setDeleting(tag),
                  destructive: true,
                },
              ]}
            />
          </View>
        ))}

        <Pressable style={styles.addButton} onPress={() => setCreating(true)}>
          <Text style={styles.addButtonLabel}>{texts.add}</Text>
        </Pressable>
      </ScrollView>

      <PromptDialog
        visible={creating}
        title={texts.createTitle}
        placeholder={texts.placeholder}
        confirmLabel="Létrehozás"
        capitalize
        onCancel={() => setCreating(false)}
        onConfirm={async (name) => {
          await createTag(name);
          setCreating(false);
        }}
      />

      <PromptDialog
        visible={!!renaming}
        title={texts.renameTitle}
        initialValue={renaming?.name ?? ''}
        capitalize
        onCancel={() => setRenaming(null)}
        onConfirm={async (name) => {
          if (renaming) await renameTag(renaming.id, name);
          setRenaming(null);
        }}
      />

      <ConfirmDialog
        visible={!!deleting}
        title={texts.deleteTitle}
        message={texts.deleteMessage(deleting?.name ?? '')}
        confirmLabel="Törlés"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) deleteTag(deleting.id).catch(() => undefined);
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
    paddingLeft: 20,
    paddingRight: 12,
    backgroundColor: 'white',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
  },
  name: {
    flex: 1,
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
