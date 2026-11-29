import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useUiStore } from '../store/uiStore';
import { useNetworkStatus } from '../hooks/useNetworkStatus';

/** How long before the overlay offers a way out on a slow connection. */
const SLOW_AFTER_MS = 10_000;

/**
 * Blocks the screen while the app waits on the server (see withBusy), mounted
 * once in the root layout so it covers the header and the tab bar as well.
 *
 * Not a Modal: it usually appears just as a confirmation dialog closes, and on
 * iOS a Modal will not present while another one is still closing.
 *
 * It must never be able to lock the app for good. A Firestore write does not
 * return while offline, and a function call can wait for over a minute, so on
 * a slow or lost connection it offers to close. Closing hides only the
 * overlay; the operation carries on, and reports its own error if it fails.
 */
export function BusyOverlay() {
  const busy = useUiStore((state) => state.busy);
  const setBusy = useUiStore((state) => state.setBusy);
  const { isConnected } = useNetworkStatus();
  const [slowFor, setSlowFor] = useState<number | null>(null);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlowFor(busy.id), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [busy]);

  // Swallowed rather than passed on: going back would leave the screen the
  // operation is about to report to.
  useEffect(() => {
    if (!busy) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [busy]);

  if (!busy) return null;

  const stuck = !isConnected || slowFor === busy.id;

  return (
    <View style={styles.backdrop} accessibilityViewIsModal>
      <View style={styles.card} accessibilityLiveRegion="polite">
        <ActivityIndicator size="large" color="#4A90D9" />
        <Text style={styles.label}>{busy.label}</Text>
        {stuck ? (
          <>
            <Text style={styles.hint}>
              {isConnected
                ? 'Lassú a kapcsolat. Ha bezárod, a művelet a háttérben folytatódik.'
                : 'Nincs internetkapcsolat. Ha bezárod, a művelet folytatódik, amint újra lesz.'}
            </Text>
            <Pressable onPress={() => setBusy(null)} hitSlop={8} style={styles.close}>
              <Text style={styles.closeLabel}>Bezárás</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  card: {
    minWidth: 200,
    maxWidth: 300,
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 14,
    paddingVertical: 24,
    paddingHorizontal: 24,
  },
  label: {
    marginTop: 14,
    fontSize: 15,
    color: '#333',
    textAlign: 'center',
  },
  hint: {
    marginTop: 12,
    fontSize: 13,
    color: '#666',
    textAlign: 'center',
  },
  close: {
    marginTop: 14,
  },
  closeLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#4A90D9',
  },
});
