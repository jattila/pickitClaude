import {
  onSnapshot,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QuerySnapshot,
} from '@react-native-firebase/firestore';
import { breadcrumb, reportError, reportStalledWatch } from './sentry';

/**
 * How long a listener may stay silent before it counts as stuck. Offline it
 * answers from the device's cache almost at once, and Firestore gives up on an
 * unreachable server after about ten seconds — so past this, nothing is coming.
 */
const STALL_AFTER_MS = 15_000;

/**
 * Wraps the snapshot and error callbacks with what we want to know when a
 * screen shows the wrong thing: when the first answer arrived and whether it
 * came from the cache, and whether one arrived at all.
 *
 * `label` names the kind of data (`items`, `user-profile`), never an id, so
 * reports from different lists and users group together.
 */
function instrument<S extends { metadata: { fromCache: boolean } } | null>(
  label: string,
  describe: (snap: NonNullable<S>) => Record<string, unknown>
) {
  const startedAt = Date.now();
  let answered = false;
  const stallTimer = setTimeout(() => {
    if (!answered) reportStalledWatch(label, Date.now() - startedAt);
  }, STALL_AFTER_MS);

  const firstAnswer = (data: Record<string, unknown>) => {
    if (answered) return;
    answered = true;
    clearTimeout(stallTimer);
    breadcrumb('firestore', `${label}: first snapshot`, { ms: Date.now() - startedAt, ...data });
  };

  return {
    onSnapshot(snap: S) {
      firstAnswer(snap ? { fromCache: snap.metadata.fromCache, ...describe(snap as NonNullable<S>) } : { snapshot: null });
    },
    onError(error: unknown) {
      firstAnswer({ error: true });
      reportError(error, `watch:${label}`);
    },
    stop() {
      answered = true;
      clearTimeout(stallTimer);
    },
  };
}

/**
 * onSnapshot wrappers that survive losing access to what they're watching.
 *
 * Signing out (or being suspended from a group) revokes permission while the
 * listeners are still attached. React Native Firebase then invokes the
 * callback with a null snapshot, so reading `.docs` off it throws and takes
 * the screen down. Both paths — a null snapshot and a real error — are
 * funnelled into the caller's fallback value instead.
 */
export function watchQuery<T>(
  label: string,
  query: Query<DocumentData>,
  toValue: (snap: QuerySnapshot<DocumentData>) => T,
  onChange: (value: T) => void,
  fallback: T
): () => void {
  const watch = instrument<QuerySnapshot<DocumentData> | null>(label, (snap) => ({ size: snap.size }));
  const unsubscribe = onSnapshot(
    query,
    (snap) => {
      watch.onSnapshot(snap);
      onChange(snap ? toValue(snap) : fallback);
    },
    (error) => {
      watch.onError(error);
      onChange(fallback);
    }
  );
  return () => {
    watch.stop();
    unsubscribe();
  };
}

export function watchDoc<T>(
  label: string,
  ref: DocumentReference<DocumentData>,
  toValue: (snap: DocumentSnapshot<DocumentData>) => T,
  onChange: (value: T) => void,
  fallback: T
): () => void {
  const watch = instrument<DocumentSnapshot<DocumentData> | null>(label, (snap) => ({ exists: snap.exists() }));
  const unsubscribe = onSnapshot(
    ref,
    (snap) => {
      watch.onSnapshot(snap);
      onChange(snap ? toValue(snap) : fallback);
    },
    (error) => {
      watch.onError(error);
      onChange(fallback);
    }
  );
  return () => {
    watch.stop();
    unsubscribe();
  };
}
