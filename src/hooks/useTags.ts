import { useEffect, useMemo, useState } from 'react';
import { useRepository } from '../data/useRepository';
import { useNetworkStatus } from './useNetworkStatus';
import { normalizeName } from '../services/normalize';
import { TAG_KINDS, type TagKind } from '../config/tags';
import type { ScopeTag } from '../data/types';

/**
 * A scope's tags of one kind (null = personal), live and in their hand-set
 * order, with the edits the lists and the catalog screen make to them.
 *
 * Pass `enabled: false` while the scope is still unknown — a shared list's
 * group arrives a moment after the list — so the personal set does not flash
 * up first and get swapped for the group's.
 */
export function useTags(kind: TagKind, groupId: string | null, enabled = true) {
  const repo = useRepository();
  const { isConnected } = useNetworkStatus();
  const [tags, setTags] = useState<ScopeTag[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled) {
      setTags([]);
      setLoading(true);
      return;
    }
    setLoading(true);
    return repo.subscribeTags(kind, groupId, (next) => {
      setTags(next);
      setLoading(false);
    });
  }, [repo, kind, groupId, enabled]);

  // Tried again on reconnecting: in the cloud the defaults are only written
  // once the server has confirmed the scope never had them.
  useEffect(() => {
    if (!enabled) return;
    repo.ensureDefaultTags(kind, groupId).catch(() => undefined);
  }, [repo, kind, groupId, enabled, isConnected]);

  const byId = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);

  const nameTaken = (name: string, exceptId?: string) =>
    tags.some((t) => t.id !== exceptId && normalizeName(t.name) === normalizeName(name));

  const createTag = async (name: string): Promise<ScopeTag> => {
    if (nameTaken(name)) throw new Error(TAG_KINDS[kind].duplicateName);
    const order = tags.reduce((max, t) => Math.max(max, t.order), -1) + 1;
    return repo.createTag(kind, groupId, name, order);
  };

  const renameTag = async (tagId: string, name: string): Promise<void> => {
    if (nameTaken(name, tagId)) throw new Error(TAG_KINDS[kind].duplicateName);
    await repo.renameTag(kind, groupId, tagId, name);
  };

  const deleteTag = (tagId: string) => repo.deleteTag(kind, groupId, tagId);

  /**
   * Swaps a tag with its neighbour. Every order is rewritten as its position,
   * not just the two swapped: two members reordering at once can leave equal
   * orders behind, and a swap of equal values would do nothing.
   */
  const moveTag = (tagId: string, direction: -1 | 1) => {
    const index = tags.findIndex((t) => t.id === tagId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= tags.length) return Promise.resolve();
    const next = [...tags];
    [next[index], next[target]] = [next[target], next[index]];
    const orders = next
      .map((t, position) => ({ id: t.id, order: position }))
      .filter(({ id, order }) => byId.get(id)?.order !== order);
    return repo.setTagOrders(kind, groupId, orders);
  };

  return { tags, byId, loading, createTag, renameTag, deleteTag, moveTag };
}
