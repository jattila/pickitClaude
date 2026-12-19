import { useEffect, useState } from 'react';
import { useRepository } from '../data/useRepository';
import { reportError } from '../services/sentry';
import { DEFAULT_LIST_VIEW } from '../utils/itemOrder';
import type { ListView } from '../data/types';

/**
 * How this person looks at a list: grouped by category, or in their own order.
 *
 * Reads as the default until the answer arrives, and the list must not wait
 * for it: with no connection, the first answer about a document this phone has
 * never seen takes Firestore several seconds, and the items are there already.
 */
export function useListView(listId: string | null) {
  const repo = useRepository();
  const [view, setView] = useState<ListView>(DEFAULT_LIST_VIEW);

  useEffect(() => {
    setView(DEFAULT_LIST_VIEW);
    if (!listId) return;
    let cancelled = false;
    const unsubscribe = repo.subscribeListView(listId, (next) => {
      if (!cancelled) setView(next);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [repo, listId]);

  // Shown at once rather than when the listener reports back: a dropped row
  // would otherwise jump back to its old place for a moment first.
  const change = (patch: Partial<ListView>) => {
    if (!listId) return;
    setView((current) => ({ ...current, ...patch }));
    repo.setListView(listId, patch).catch((error) => reportError(error, 'list-view:save'));
  };

  return {
    byCategory: view.byCategory,
    order: view.order,
    setByCategory: (byCategory: boolean) => change({ byCategory }),
    setOrder: (order: string[]) => change({ order }),
  };
}
