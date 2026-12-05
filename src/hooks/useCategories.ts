import { useEffect, useMemo, useState } from 'react';
import { useRepository } from '../data/useRepository';
import { useNetworkStatus } from './useNetworkStatus';
import { normalizeName } from '../services/normalize';
import type { Category } from '../data/types';

const DUPLICATE_NAME = 'Már van ilyen nevű kategória.';

/**
 * A scope's categories (null = personal), live and in shop order, with the
 * edits the lists and the catalog screen make to them.
 *
 * Pass `enabled: false` while the scope is still unknown — a shared list's
 * group arrives a moment after the list — so the personal set does not flash
 * up first and get swapped for the group's.
 */
export function useCategories(groupId: string | null, enabled = true) {
  const repo = useRepository();
  const { isConnected } = useNetworkStatus();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled) {
      setCategories([]);
      setLoading(true);
      return;
    }
    setLoading(true);
    return repo.subscribeCategories(groupId, (next) => {
      setCategories(next);
      setLoading(false);
    });
  }, [repo, groupId, enabled]);

  // Tried again on reconnecting: in the cloud the defaults are only written
  // once the server has confirmed the scope never had them.
  useEffect(() => {
    if (!enabled) return;
    repo.ensureDefaultCategories(groupId).catch(() => undefined);
  }, [repo, groupId, enabled, isConnected]);

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const nameTaken = (name: string, exceptId?: string) =>
    categories.some((c) => c.id !== exceptId && normalizeName(c.name) === normalizeName(name));

  const createCategory = async (name: string): Promise<Category> => {
    if (nameTaken(name)) throw new Error(DUPLICATE_NAME);
    const order = categories.reduce((max, c) => Math.max(max, c.order), -1) + 1;
    return repo.createCategory(groupId, name, order);
  };

  const renameCategory = async (categoryId: string, name: string): Promise<void> => {
    if (nameTaken(name, categoryId)) throw new Error(DUPLICATE_NAME);
    await repo.renameCategory(groupId, categoryId, name);
  };

  const deleteCategory = (categoryId: string) => repo.deleteCategory(groupId, categoryId);

  /**
   * Swaps a category with its neighbour. Every order is rewritten as its
   * position, not just the two swapped: two members reordering at once can
   * leave equal orders behind, and a swap of equal values would do nothing.
   */
  const moveCategory = (categoryId: string, direction: -1 | 1) => {
    const index = categories.findIndex((c) => c.id === categoryId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= categories.length) return Promise.resolve();
    const next = [...categories];
    [next[index], next[target]] = [next[target], next[index]];
    const orders = next
      .map((c, position) => ({ id: c.id, order: position }))
      .filter(({ id, order }) => byId.get(id)?.order !== order);
    return repo.setCategoryOrders(groupId, orders);
  };

  return { categories, byId, loading, createCategory, renameCategory, deleteCategory, moveCategory };
}
