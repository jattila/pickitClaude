import { useEffect } from 'react';
import { doc, type DocumentData } from '@react-native-firebase/firestore';
import { firestore } from '../services/firebase';
import { watchDoc } from '../services/firestoreWatch';
import { toDisplaySizes } from '../config/display';
import { applyAccountDisplaySizes } from '../store/displayStore';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';

/**
 * Brings the account's row sizes to this phone: on signing in, and whenever
 * they are changed on another one. Signing out leaves the last ones in place.
 *
 * An account with none saved changes nothing here. Filling it in from the
 * phone is part of setting the account up (see provisioning).
 */
export function useDisplaySync(): void {
  const uid = useAuthStore((state) => state.user?.uid);
  // The rules give an unverified account no access at all.
  const emailVerified = useAuthStore((state) => state.emailVerified);
  // Bumped once the profile is there, as for the presence heartbeat.
  const dataRevision = useUiStore((state) => state.dataRevision);

  useEffect(() => {
    if (!uid || !emailVerified) return;
    return watchDoc(
      'display-sizes',
      doc(firestore, 'users', uid),
      (snap) => toDisplaySizes((snap.data() as DocumentData | undefined)?.settings),
      applyAccountDisplaySizes,
      {}
    );
  }, [uid, emailVerified, dataRevision]);
}
