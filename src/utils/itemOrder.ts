import type { ListView, ShoppingItem } from '../data/types';

/** What a list looks like to someone who has never touched the switch. */
export const DEFAULT_LIST_VIEW: ListView = { byCategory: false, order: [] };

type Ordered = Pick<ShoppingItem, 'id' | 'createdAt'>;

/**
 * The order the items were added in, the way a list on paper reads. The id
 * only breaks ties, so two items added in the same millisecond (a migration,
 * say) still keep one order on every phone.
 */
export function byAdded(a: Ordered, b: Ordered): number {
  return (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id);
}

/**
 * How an item is written down in a hand-set order. Not the id alone: that is
 * the product's slug, so milk deleted and added again a week later gets the
 * same one, and would jump back to where the old milk stood instead of going
 * to the end like anything else new.
 */
export function itemOrderKey(item: Ordered): string {
  return `${item.id}@${item.createdAt ?? 0}`;
}

/**
 * Items in someone's hand-set order. Those it does not mention were added
 * since it was last changed, and follow at the end in the order they came.
 */
export function sortByManualOrder<T extends Ordered>(items: T[], order: string[]): T[] {
  const rank = new Map(order.map((key, index) => [key, index]));
  const rankOf = (item: T) => rank.get(itemOrderKey(item)) ?? order.length;
  return [...items].sort((a, b) => rankOf(a) - rankOf(b) || byAdded(a, b));
}

/**
 * The whole list's order after one item has been moved among those on screen.
 *
 * `visibleIds` is what was on screen, in order, the moved item included, and
 * `toIndex` is its new place among them. The shop filter and the bought items
 * can hide rows in between, so the item goes right behind the visible one it
 * was dropped under, and whatever is hidden keeps its place.
 *
 * Returns every item the list has now, and nothing else, so what has been
 * deleted since drops out of the saved order by itself.
 */
export function moveInOrder(
  allItems: Ordered[],
  order: string[],
  movedId: string,
  visibleIds: string[],
  toIndex: number
): string[] {
  const sorted = sortByManualOrder(allItems, order);
  const moved = sorted.find((item) => item.id === movedId);
  if (!moved) return sorted.map(itemOrderKey);

  const rest = sorted.filter((item) => item.id !== movedId);
  const neighbours = visibleIds.filter((id) => id !== movedId);
  const indexInRest = (id: string) => rest.findIndex((item) => item.id === id);

  // The nearest neighbour still on the list: others can delete things while
  // the row is being dragged.
  const above = neighbours.slice(0, toIndex).reverse().map(indexInRest).find((index) => index >= 0);
  const below = neighbours.slice(toIndex).map(indexInRest).find((index) => index >= 0);
  const at = above !== undefined ? above + 1 : (below ?? rest.length);

  rest.splice(at, 0, moved);
  return rest.map(itemOrderKey);
}
