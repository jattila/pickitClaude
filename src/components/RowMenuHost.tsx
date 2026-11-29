import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useUiStore, type RowMenuItem } from '../store/uiStore';

/** Gap between the menu and the screen's edges, and between it and the ⋮. */
const MARGIN = 8;
const GAP = 4;

interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The menu a row's ⋮ opens, mounted once in the root layout.
 *
 * Drawn in the app's own view tree rather than in a Modal, for what comes
 * after a choice: most entries open a dialog. On iOS a Modal will not present
 * while another one is still closing, so a confirmation opened from a Modal
 * menu would silently fail to appear. On Android a Modal is a separate
 * window, which is what kept the keyboard from coming up for the rename
 * prompt (see PromptDialog).
 */
export function RowMenuHost() {
  const rowMenu = useUiStore((state) => state.rowMenu);
  const close = useUiStore((state) => state.closeRowMenu);
  const insets = useSafeAreaInsets();
  const overlayRef = useRef<View>(null);
  // Where this overlay itself sits in the window. The ⋮ reports window
  // coordinates, and on Android the two need not share an origin.
  const [frame, setFrame] = useState<Frame | null>(null);
  // Tied to the menu it was measured for: the entries, and so the height,
  // differ from one row to the next.
  const [measured, setMeasured] = useState<{ menu: object; height: number } | null>(null);
  const cardHeight = rowMenu && measured?.menu === rowMenu ? measured.height : null;

  useEffect(() => {
    if (!rowMenu) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [rowMenu, close]);

  const measureOverlay = () => {
    overlayRef.current?.measureInWindow((x, y, width, height) => setFrame({ x, y, width, height }));
  };

  const choose = (item: RowMenuItem) => {
    close();
    item.onPress();
  };

  let position: { top: number; right: number } | null = null;
  if (rowMenu && frame && cardHeight !== null) {
    const { anchor } = rowMenu;
    const anchorTop = anchor.y - frame.y;
    const anchorBottom = anchorTop + anchor.height;
    const anchorRight = anchor.x - frame.x + anchor.width;
    const below = anchorBottom + GAP;
    // Opens downwards unless that would run into the home indicator or off
    // the screen, as it would for the last rows of a long list.
    const fitsBelow = below + cardHeight <= frame.height - insets.bottom - MARGIN;
    const top = fitsBelow
      ? below
      : Math.max(insets.top + MARGIN, anchorTop - GAP - cardHeight);
    position = { top, right: Math.max(MARGIN, frame.width - anchorRight) };
  }

  return (
    <View
      ref={overlayRef}
      collapsable={false}
      style={StyleSheet.absoluteFill}
      pointerEvents={rowMenu ? 'auto' : 'none'}
      onLayout={measureOverlay}
    >
      {rowMenu ? (
        <>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={close}
            accessibilityLabel="Menü bezárása"
          />
          <View
            accessibilityRole="menu"
            onLayout={(e) => setMeasured({ menu: rowMenu, height: e.nativeEvent.layout.height })}
            // Invisible until measured, so it does not flash in the wrong place.
            style={[styles.card, position ?? styles.unmeasured]}
          >
            {rowMenu.items.map((item) => {
              const color = item.disabled ? '#BBB' : item.destructive ? '#D9534F' : '#333';
              return (
                <Pressable
                  key={item.key}
                  onPress={() => choose(item)}
                  disabled={item.disabled}
                  style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
                  accessibilityRole="menuitem"
                  accessibilityState={{ disabled: !!item.disabled }}
                >
                  <Ionicons name={item.icon} size={20} color={color} />
                  <Text style={[styles.label, { color }]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    minWidth: 190,
    paddingVertical: 6,
    backgroundColor: 'white',
    borderRadius: 10,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
  },
  unmeasured: {
    top: 0,
    right: 0,
    opacity: 0,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  itemPressed: {
    backgroundColor: '#F0F0F0',
  },
  label: {
    fontSize: 15,
  },
});
