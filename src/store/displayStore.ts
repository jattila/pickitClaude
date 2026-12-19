import { create } from 'zustand';
import { DEFAULT_DISPLAY_SIZE, toDisplaySize, type DisplaySize, type DisplaySizes } from '../config/display';
import { getValue, setValue } from '../data/local/localFlags';
import { reportError } from '../services/sentry';
import { saveDisplaySizes } from '../services/userProfile';
import { useAuthStore } from './authStore';

const KEYS: Record<keyof DisplaySizes, string> = {
  textSize: 'displayTextSize',
  rowSpacing: 'displayRowSpacing',
};

/**
 * How the list rows look. Kept on the phone, for guests and so that a start
 * needs neither the network nor the account, and with the account as well, so
 * it follows the person to another phone. Where the two differ the account
 * wins (see useDisplaySync).
 */
export const useDisplayStore = create<DisplaySizes>(() => ({
  textSize: DEFAULT_DISPLAY_SIZE,
  rowSpacing: DEFAULT_DISPLAY_SIZE,
}));

/** What has been chosen on this phone; a setting never touched is missing. */
export async function readSavedDisplaySizes(): Promise<Partial<DisplaySizes>> {
  const [textSize, rowSpacing] = (
    await Promise.all([getValue(KEYS.textSize), getValue(KEYS.rowSpacing)])
  ).map(toDisplaySize);
  return { ...(textSize && { textSize }), ...(rowSpacing && { rowSpacing }) };
}

/** Shown at once; the write only has to be done by the next start. */
function showAndKeep(sizes: Partial<DisplaySizes>): void {
  useDisplayStore.setState(sizes);
  for (const [setting, size] of Object.entries(sizes)) {
    setValue(KEYS[setting as keyof DisplaySizes], size).catch((error) => reportError(error, 'display:save'));
  }
}

/** The person's own choice, in Beállítások. */
export function setDisplaySize(setting: keyof DisplaySizes, size: DisplaySize): void {
  showAndKeep({ [setting]: size });
  const { user, emailVerified } = useAuthStore.getState();
  if (!user || !emailVerified) return;
  // Offline this is queued, and settles only once it has been sent.
  saveDisplaySizes(user.uid, { [setting]: size }).catch((error) => reportError(error, 'display:save-account'));
}

/** What the account says, whether from this phone or another. */
export async function applyAccountDisplaySizes(sizes: Partial<DisplaySizes>): Promise<void> {
  // Otherwise the phone's older copy could be read after this and undo it.
  await loaded;
  const shown = useDisplayStore.getState();
  const changed = Object.entries(sizes).filter(([setting, size]) => shown[setting as keyof DisplaySizes] !== size);
  if (changed.length > 0) showAndKeep(Object.fromEntries(changed));
}

async function load(): Promise<void> {
  const before = useDisplayStore.getState();
  const saved = await readSavedDisplaySizes();
  // Changed while this was being read: that choice is the newer one.
  if (useDisplayStore.getState() === before) useDisplayStore.setState(saved);
}

const loaded = load().catch((error) => reportError(error, 'display:load'));
