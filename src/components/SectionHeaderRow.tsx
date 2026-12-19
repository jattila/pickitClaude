import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRowSizes } from '../hooks/useRowSizes';

interface SectionHeaderRowProps {
  title: string;
  /** Shown on the right; omitted entirely when there is nothing to act on. */
  actionLabel?: string;
  onAction?: () => void;
  /**
   * A shop section inside the list: lighter and tighter than the headings
   * that divide the screen ("Bevásárlólista", "Megvéve"), so the two levels
   * do not read as the same thing.
   */
  variant?: 'section' | 'category';
}

/**
 * A section title with an optional action on the right — used by the "Megvéve"
 * section to clear what's been bought.
 *
 * Its own component because all three list screens render the same sections,
 * and the alternative was the same header markup copied three times.
 */
export function SectionHeaderRow({ title, actionLabel, onAction, variant = 'section' }: SectionHeaderRowProps) {
  const category = variant === 'category';
  // A category heading belongs with the items under it; the headings that
  // divide the screen keep their size, like the rest of the screen.
  const sizes = useRowSizes();
  return (
    <View style={[styles.row, category && styles.categoryRow]}>
      <Text style={[styles.title, category && [styles.categoryTitle, sizes.text(13)]]}>{title}</Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={styles.action}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 8,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    color: '#888',
    textTransform: 'uppercase',
  },
  categoryRow: {
    paddingTop: 14,
    paddingBottom: 6,
  },
  categoryTitle: {
    fontWeight: '600',
    color: '#4A90D9',
    textTransform: 'none',
  },
  action: {
    fontSize: 14,
    color: '#D9534F',
  },
});
