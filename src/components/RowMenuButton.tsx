import { useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUiStore, type RowMenuItem } from '../store/uiStore';

export type { RowMenuItem };

interface RowMenuButtonProps {
  items: RowMenuItem[];
}

/**
 * The ⋮ at the end of a row. The menu itself is drawn by RowMenuHost, at the
 * root, so it can sit above the whole screen; this only says where to open it.
 */
export function RowMenuButton({ items }: RowMenuButtonProps) {
  const ref = useRef<View>(null);
  const openRowMenu = useUiStore((state) => state.openRowMenu);

  const open = () => {
    ref.current?.measureInWindow((x, y, width, height) => {
      openRowMenu({ x, y, width, height }, items);
    });
  };

  return (
    <View ref={ref} collapsable={false}>
      <Pressable
        onPress={open}
        hitSlop={10}
        style={styles.button}
        accessibilityRole="button"
        accessibilityLabel="További műveletek"
      >
        <Ionicons name="ellipsis-vertical" size={20} color="#999" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
});
