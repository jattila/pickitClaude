import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  measure,
  scrollTo,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** How close to the edge of the scroll area the finger makes it scroll, and how fast at most. */
const EDGE = 72;
const MAX_SPEED = 900; // points a second
const SHIFT_MS = 160;
/** Longer than SHIFT_MS, so the rows making way have arrived when the dragged one does. */
const SETTLE_MS = 190;

/** What a row needs to take part: its handle, and the same moves for screen readers. */
export interface RowReorder {
  /** Missing when the row is the only one. */
  handle?: ReactNode;
  /** Missing on the first row. */
  onMoveUp?: () => void;
  /** Missing on the last row. */
  onMoveDown?: () => void;
}

interface Slot {
  y: number;
  height: number;
}

/** A drag under way: which row, and where every row stood when it began. */
interface Drag {
  round: number;
  from: number;
  slots: Slot[];
}

interface ReorderableRowsProps<T extends { id: string }> {
  items: T[];
  /** The scroll area the rows are direct children of. */
  scrollRef: AnimatedRef<Animated.ScrollView>;
  scrollOffset: SharedValue<number>;
  renderItem: (item: T, reorder: RowReorder) => ReactNode;
  /** `visibleIds` is the order on screen when the drag began. */
  onMove: (id: string, visibleIds: string[], toIndex: number) => void;
  /** The row to report the position of, for scrolling to it. */
  targetId: string | null;
  onTargetLayout: (event: LayoutChangeEvent) => void;
}

/**
 * Rows that can be dragged into another order by their ≡ handle.
 *
 * The rows stay in the ordinary layout and only their drawing is shifted while
 * one is dragged, so rows of any height work, and what follows the list is
 * never displaced. Rendered without a wrapper: the rows have to be direct
 * children of the scroll area, because their layout positions are read as
 * positions in its content, here and by the scroll-to-new-item logic.
 */
export function ReorderableRows<T extends { id: string }>({
  items,
  scrollRef,
  scrollOffset,
  renderItem,
  onMove,
  targetId,
  onTargetLayout,
}: ReorderableRowsProps<T>) {
  /**
   * Counts the drags. A row draws itself shifted only for the drag of the
   * round it was rendered in, so moving on to the next round puts every row
   * back in the very render that reorders them.
   *
   * The rows that were shifted are also given a new key, and so a new view.
   * Their old one still has the shift applied on the UI thread, which a render
   * does not undo, and they would flash in the wrong place for a frame.
   */
  const [{ round, versions }, setSettled] = useState<{ round: number; versions: Record<string, number> }>({
    round: 0,
    versions: {},
  });
  // Held still while dragging: others' changes show once the row is dropped.
  const [frozen, setFrozen] = useState<{ id: string; rows: T[] } | null>(null);
  const rows = frozen?.rows ?? items;

  const layouts = useRef(new Map<string, Slot>()).current;
  const dragging = useRef<{ id: string; rows: T[] } | null>(null);
  const latest = useRef({ items, onMove, round });
  latest.current = { items, onMove, round };

  const drag = useSharedValue<Drag | null>(null);
  /** The row whose handle is held, from the touch until it has settled. */
  const heldId = useSharedValue<string | null>(null);
  /** Whether `drag` is about the row held now. */
  const ready = useSharedValue(false);
  const settling = useSharedValue(false);
  const to = useSharedValue(0);
  const translation = useSharedValue(0);
  const finger = useSharedValue(0);
  const fingerStart = useSharedValue(0);
  const scrollStart = useSharedValue(0);
  const viewport = useSharedValue<{ top: number; bottom: number } | null>(null);
  /** Where the edge scrolling has got to; null while the finger is not at an edge. */
  const autoScroll = useSharedValue<number | null>(null);

  const begin = useCallback(
    (id: string) => {
      const { items: current, round: currentRound } = latest.current;
      const from = current.findIndex((item) => item.id === id);
      if (from < 0) return;
      // Stacked up from their heights, only the first one's position being
      // taken as measured: the positions of the rest lag behind when a row
      // above them has just come or gone, and the heights do not.
      const slots: Slot[] = [];
      let y = layouts.get(current[0].id)?.y ?? 0;
      for (const item of current) {
        const height = layouts.get(item.id)?.height;
        if (height === undefined) return;
        slots.push({ y, height });
        y += height;
      }
      dragging.current = { id, rows: current };
      setFrozen(dragging.current);
      settling.value = false;
      autoScroll.value = null;
      to.value = from;
      translation.value = 0;
      drag.value = { round: currentRound, from, slots };
      ready.value = true;
    },
    [autoScroll, drag, layouts, ready, settling, to, translation]
  );

  const finish = useCallback(
    (toIndex: number | null, ofRound?: number) => {
      // The end of a drag already called off must not end the next one.
      if (ofRound !== undefined && ofRound !== latest.current.round) return;
      const done = dragging.current;
      dragging.current = null;
      ready.value = false;
      heldId.value = null;
      if (!done) return;

      const ids = done.rows.map((item) => item.id);
      const from = ids.indexOf(done.id);
      const target = toIndex ?? from;
      const shifted = new Set(ids.slice(Math.min(from, target), Math.max(from, target) + 1));
      const stillThere = latest.current.items.some((item) => item.id === done.id);
      if (target !== from && stillThere) latest.current.onMove(done.id, ids, target);
      setSettled((settled) => ({
        round: settled.round + 1,
        // Only the rows on the list now, so this does not grow for good.
        versions: Object.fromEntries(
          latest.current.items.map(({ id }) => [
            id,
            (settled.versions[id] ?? 0) + (target !== from && shifted.has(id) ? 1 : 0),
          ])
        ),
      }));
      setFrozen(null);
    },
    [heldId, ready]
  );

  // Someone else bought or deleted the row being dragged.
  const lostRow = !!frozen && !items.some((item) => item.id === frozen.id);
  useEffect(() => {
    if (lostRow) finish(null);
  }, [lostRow, finish]);

  /** Puts the dragged row under the finger, and works out which place that is. */
  const follow = useCallback(() => {
    'worklet';
    const current = drag.value;
    if (!current) return;
    const { from, slots } = current;
    const first = slots[0];
    const last = slots[slots.length - 1];
    const own = slots[from];

    // Where the list was just sent, if it was: the scroll events saying so
    // come a frame later, and the row would shake against the list.
    const scrolled = (autoScroll.value ?? scrollOffset.value) - scrollStart.value;
    const travelled = finger.value - fingerStart.value + scrolled;
    const shift = Math.min(last.y + last.height - own.height - own.y, Math.max(first.y - own.y, travelled));
    translation.value = shift;

    // A row makes way once the dragged one's edge has passed its middle.
    const ownTop = own.y + shift;
    const ownBottom = ownTop + own.height;
    let target = from;
    while (target < slots.length - 1 && ownBottom > slots[target + 1].y + slots[target + 1].height / 2) {
      target += 1;
    }
    if (target === from) {
      while (target > 0 && ownTop < slots[target - 1].y + slots[target - 1].height / 2) target -= 1;
    }
    if (to.value !== target) to.value = target;
  }, [autoScroll, drag, finger, fingerStart, scrollOffset, scrollStart, to, translation]);

  // Every frame rather than on every touch event, because at the edge the list
  // keeps moving under a finger that does not.
  const onFrame = useCallback(
    ({ timeSincePreviousFrame }: { timeSincePreviousFrame: number | null }) => {
      'worklet';
      const current = drag.value;
      if (!current || !ready.value || settling.value) return;
      const first = current.slots[0];
      const last = current.slots[current.slots.length - 1];

      if (viewport.value) {
        const { top, bottom } = viewport.value;
        const intoTop = Math.min(EDGE, top + EDGE - finger.value);
        const intoBottom = Math.min(EDGE, finger.value - (bottom - EDGE));
        // No further than the list itself reaches, in either direction.
        const lowest = Math.max(0, first.y - EDGE);
        const highest = last.y + last.height - (bottom - top);
        const at = autoScroll.value ?? scrollOffset.value;
        const step = ((timeSincePreviousFrame ?? 16) / 1000) * MAX_SPEED;
        let next = at;
        if (intoTop > 0 && at > lowest) next = Math.max(lowest, at - step * (intoTop / EDGE));
        else if (intoBottom > 0 && at < highest) next = Math.min(highest, at + step * (intoBottom / EDGE));
        if (next !== at) {
          autoScroll.value = next;
          scrollTo(scrollRef, 0, next, false);
        } else if (autoScroll.value !== null && Math.abs(autoScroll.value - scrollOffset.value) < 1) {
          autoScroll.value = null;
        }
      }

      follow();
    },
    [autoScroll, drag, finger, follow, ready, scrollOffset, scrollRef, settling, viewport]
  );
  const frames = useFrameCallback(onFrame, false);
  const isDragging = frozen !== null;
  useEffect(() => {
    frames.setActive(isDragging);
  }, [frames, isDragging]);

  const makeGesture = useCallback(
    (id: string) =>
      Gesture.Pan()
        // The handle does nothing but drag, so it starts at the first
        // movement, before the scroll area can take the touch for a scroll.
        .minDistance(0)
        .maxPointers(1)
        .onStart((event) => {
          'worklet';
          if (heldId.value !== null) return;
          heldId.value = id;
          finger.value = event.absoluteY;
          fingerStart.value = event.absoluteY;
          scrollStart.value = scrollOffset.value;
          const area = measure(scrollRef);
          viewport.value = area ? { top: area.pageY, bottom: area.pageY + area.height } : null;
          scheduleOnRN(begin, id);
        })
        .onUpdate((event) => {
          'worklet';
          if (heldId.value === id) finger.value = event.absoluteY;
        })
        .onFinalize((_event, success) => {
          'worklet';
          if (heldId.value !== id) return;
          const current = drag.value;
          if (!current || !ready.value) {
            // Let go before the drag got going, or it was called off.
            scheduleOnRN(finish, null);
            return;
          }
          const { from, slots } = current;
          // The finger may have moved since the last frame, and it is where it
          // let go that counts.
          follow();
          // Taken away by the system rather than let go: nothing moves.
          if (!success) to.value = from;
          const target = to.value;
          const rest =
            target > from
              ? slots[target].y + slots[target].height - slots[from].height - slots[from].y
              : slots[target].y - slots[from].y;
          settling.value = true;
          translation.value = withTiming(rest, { duration: SETTLE_MS }, () => {
            'worklet';
            scheduleOnRN(finish, target, current.round);
          });
        }),
    [
      begin,
      drag,
      finger,
      fingerStart,
      finish,
      follow,
      heldId,
      ready,
      scrollOffset,
      scrollRef,
      scrollStart,
      settling,
      to,
      translation,
      viewport,
    ]
  );

  const ids = rows.map((item) => item.id);

  return (
    <>
      {rows.map((item, index) => (
        <Row
          key={`${item.id}:${versions[item.id] ?? 0}`}
          id={item.id}
          index={index}
          round={round}
          drag={drag}
          to={to}
          translation={translation}
          makeGesture={makeGesture}
          draggable={rows.length > 1}
          onLayout={(event) => {
            const { y, height } = event.nativeEvent.layout;
            layouts.set(item.id, { y, height });
            if (item.id === targetId) onTargetLayout(event);
          }}
          render={(handle) =>
            renderItem(item, {
              handle,
              onMoveUp: index > 0 ? () => onMove(item.id, ids, index - 1) : undefined,
              onMoveDown: index < ids.length - 1 ? () => onMove(item.id, ids, index + 1) : undefined,
            })
          }
        />
      ))}
    </>
  );
}

interface RowProps {
  id: string;
  index: number;
  round: number;
  drag: SharedValue<Drag | null>;
  to: SharedValue<number>;
  translation: SharedValue<number>;
  makeGesture: (id: string) => ReturnType<typeof Gesture.Pan>;
  draggable: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
  render: (handle: ReactNode) => ReactNode;
}

function Row({ id, index, round, drag, to, translation, makeGesture, draggable, onLayout, render }: RowProps) {
  const gesture = useMemo(() => makeGesture(id), [makeGesture, id]);

  const animatedStyle = useAnimatedStyle(() => {
    const current = drag.value;
    if (!current || current.round !== round) {
      return { transform: [{ translateY: 0 }], zIndex: 0, elevation: 0, shadowOpacity: 0 };
    }
    const { from, slots } = current;
    if (index === from) {
      return {
        transform: [{ translateY: translation.value }],
        zIndex: 1,
        elevation: 6,
        shadowOpacity: 0.18,
      };
    }
    let shift = 0;
    if (index > from && index <= to.value) shift = -slots[from].height;
    else if (index < from && index >= to.value) shift = slots[from].height;
    return {
      transform: [{ translateY: withTiming(shift, { duration: SHIFT_MS }) }],
      zIndex: 0,
      elevation: 0,
      shadowOpacity: 0,
    };
  }, [index, round]);

  return (
    // collapsable: the row must keep the one native view it has, or being
    // lifted above the others would recreate it and cut the touch short.
    <Animated.View collapsable={false} style={[styles.row, animatedStyle]} onLayout={onLayout}>
      {render(
        draggable ? (
          <GestureDetector gesture={gesture}>
            <View
              collapsable={false}
              style={styles.handle}
              // Takes the touch from the row, where a tap means "bought".
              onStartShouldSetResponder={() => true}
              // Dragging is no use with a screen reader; the row itself offers
              // the same moves as actions instead.
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <Ionicons name="reorder-three-outline" size={24} color="#999" />
            </View>
          </GestureDetector>
        ) : undefined
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    // Without a background of its own Android draws no shadow for it.
    backgroundColor: 'white',
    shadowColor: '#000',
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  // Reaches into the row's padding: a thin target is easily missed, and here
  // a miss scrolls the list or ticks the item off.
  handle: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 40,
    height: 44,
    marginVertical: -10,
    marginLeft: -8,
    marginRight: -8,
  },
});
