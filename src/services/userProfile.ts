import { doc, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { firestore } from './firebase';
import type { DisplaySizes } from '../config/display';

export const DEFAULT_SETTINGS = {
  recentPurchaseWindowMinutes: 30,
  digestIntervalMinutes: 60,
  digestEnabled: true,
  recentPurchaseWarningEnabled: true,
  /** Immediate push for group changes, sent only while the app isn't open. */
  instantPushEnabled: true,
};

/**
 * Seeds the users/{uid} profile doc, once the email is verified.
 *
 * Written *after* any guest data has been moved up, and in one go: the profile's
 * existence is what tells the app the account is already set up, so a partial
 * write here would make an unfinished migration look finished.
 *
 * `defaultListId` carries over the guest's quick-add list so it stays the one
 * the home screen writes into; `guestDataMigratedAt` records that the one-time
 * move happened, for anyone reading the data later.
 */
export async function createDefaultUserProfile(
  uid: string,
  email: string,
  displayName?: string,
  guestData?: { defaultListId: string | null; migrated: boolean },
  /** Chosen on this phone before there was an account to keep them with. */
  displaySizes?: Partial<DisplaySizes>
): Promise<void> {
  const now = Date.now();
  await setDoc(doc(firestore, 'users', uid), {
    email,
    displayName: displayName?.trim() || email.split('@')[0],
    settings: { ...DEFAULT_SETTINGS, ...displaySizes },
    lastDigestSentAt: now,
    nextDigestDueAt: now + DEFAULT_SETTINGS.digestIntervalMinutes * 60_000,
    defaultListId: guestData?.defaultListId ?? null,
    personalListId: guestData?.defaultListId ?? null,
    guestDataMigratedAt: guestData?.migrated ? now : null,
    createdAt: now,
  });
}

/**
 * Points the profile at the shopping list the home screen writes into.
 *
 * `defaultListId` used to mean "my personal list". It now means "the list I am
 * shopping on", which may be a group's shared one — sharing your list or joining
 * someone else's is exactly the moment that changes, and the home screen has to
 * follow without asking.
 */
export async function setActiveShoppingList(uid: string, listId: string): Promise<void> {
  await setDoc(doc(firestore, 'users', uid), { defaultListId: listId }, { merge: true });
}

/**
 * Keeps the row sizes with the account's other settings.
 *
 * updateDoc, so that it fails rather than creates while there is no profile
 * yet: a document holding nothing but this would not be one (see usePresence).
 */
export async function saveDisplaySizes(uid: string, sizes: Partial<DisplaySizes>): Promise<void> {
  const fields = Object.entries(sizes).map(([setting, size]) => [`settings.${setting}`, size]);
  if (fields.length > 0) await updateDoc(doc(firestore, 'users', uid), Object.fromEntries(fields));
}
