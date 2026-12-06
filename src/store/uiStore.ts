import { create } from 'zustand';
import type { Ionicons } from '@expo/vector-icons';

/** One entry in a row's ⋮ menu. */
export interface RowMenuItem {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

/** Where the ⋮ button sits on screen, in window coordinates. */
export interface RowMenuAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface UiState {
  menuOpen: boolean;
  openMenu: () => void;
  closeMenu: () => void;
  /**
   * Bumped when data moves underneath the app without a listener seeing it —
   * today only the guest-to-account migration. Hooks that resolve something
   * once (which list is "mine") depend on it, so they re-read instead of
   * showing the answer from before the move.
   */
  dataRevision: number;
  bumpDataRevision: () => void;
  /**
   * One-off things the home screen has to say about where the data went.
   *
   * They live here rather than on the screen because the event happens
   * elsewhere — a migration finishing in a root hook, a sign-in completing on
   * another route — and the home screen is simply where the person will be
   * looking when they land. Each is cleared as soon as it has been shown.
   */
  justMigratedNotice: boolean;
  setJustMigratedNotice: (value: boolean) => void;
  /** Signed in to an existing account while this phone still holds a guest list. */
  localListKeptNotice: boolean;
  setLocalListKeptNotice: (value: boolean) => void;
  /**
   * Set after joining a circle, naming the list that just became the active one.
   * Joining silently repoints where every item you type lands; a message is the
   * difference between that being a feature and being a trap.
   */
  joinedListNotice: string | null;
  setJoinedListNotice: (name: string | null) => void;
  /**
   * The catalog behind the suggestions on the screen the person was last typing
   * into — null for their own, a group id for a shared list's. "Katalógus" opens
   * this one. The route can't answer it: the active shopping list lives at `/`
   * whether it is private or shared, so only the screen showing it knows.
   */
  catalogGroupId: string | null;
  setCatalogGroupId: (groupId: string | null) => void;
  /** The open ⋮ menu of a row, drawn by RowMenuHost; null while closed. */
  rowMenu: { anchor: RowMenuAnchor; items: RowMenuItem[] } | null;
  openRowMenu: (anchor: RowMenuAnchor, items: RowMenuItem[]) => void;
  closeRowMenu: () => void;
  /**
   * The operation the app is waiting on the server for, drawn by BusyOverlay;
   * null while idle. Set through withBusy, not directly. The id tells one
   * operation from the next, so the overlay can restart its slow-network timer.
   */
  busy: { id: number; label: string } | null;
  setBusy: (busy: { id: number; label: string } | null) => void;
  /**
   * The shops each list is narrowed down to, by list id: store ids, plus
   * NO_STORE_KEY for the items with none. A list missing here shows
   * everything. Kept here rather than in the screen so it survives leaving the
   * list and coming back, but not a restart: it is about the shops you are
   * going to now.
   */
  storeFilters: Record<string, string[]>;
  setStoreFilter: (listId: string, keys: string[]) => void;
}

/** Drives the global hamburger-menu overlay mounted once in the root layout. */
export const useUiStore = create<UiState>((set) => ({
  menuOpen: false,
  openMenu: () => set({ menuOpen: true }),
  closeMenu: () => set({ menuOpen: false }),
  dataRevision: 0,
  bumpDataRevision: () => set((state) => ({ dataRevision: state.dataRevision + 1 })),
  justMigratedNotice: false,
  // Announcing a migration cancels the other message: signing in on a phone
  // whose account turns out to be brand new sets both, and "your phone list
  // stayed put" directly contradicts "your phone list moved to the cloud".
  setJustMigratedNotice: (value) =>
    set(value ? { justMigratedNotice: true, localListKeptNotice: false } : { justMigratedNotice: false }),
  localListKeptNotice: false,
  setLocalListKeptNotice: (value) => set({ localListKeptNotice: value }),
  joinedListNotice: null,
  setJoinedListNotice: (name) => set({ joinedListNotice: name }),
  catalogGroupId: null,
  setCatalogGroupId: (groupId) => set({ catalogGroupId: groupId }),
  rowMenu: null,
  openRowMenu: (anchor, items) => set({ rowMenu: { anchor, items } }),
  closeRowMenu: () => set({ rowMenu: null }),
  busy: null,
  setBusy: (busy) => set({ busy }),
  storeFilters: {},
  setStoreFilter: (listId, keys) =>
    set((state) => {
      const next = { ...state.storeFilters };
      if (keys.length > 0) next[listId] = keys;
      else delete next[listId];
      return { storeFilters: next };
    }),
}));
