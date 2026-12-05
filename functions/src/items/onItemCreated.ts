import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { catalogCollectionForList, findCatalogEntry, newCatalogRef } from './catalogPath';
import { recordPendingChange } from '../digest/pendingChanges';

export const onItemCreated = onDocumentCreated('lists/{listId}/items/{itemId}', async (event) => {
  const snap = event.data;
  if (!snap) return;
  const item = snap.data();
  const { listId, itemId } = event.params as { listId: string; itemId: string };
  const db = getFirestore();

  const listRef = db.collection('lists').doc(listId);
  const listSnap = await listRef.get();
  if (!listSnap.exists) return;
  const list = listSnap.data()!;

  const now = Date.now();

  // Upsert the catalog entry for this exact name (see catalogPath).
  //
  // The category is remembered only when the item has one: adding a product
  // without picking a section is not a statement that it has none.
  const catalog = catalogCollectionForList(list);
  const entry = await findCatalogEntry(catalog, item.name, item.normalizedName);
  const category = typeof item.categoryId === 'string' ? { categoryId: item.categoryId } : {};
  if (entry) {
    await entry.ref.update({
      name: item.name,
      usageCount: FieldValue.increment(1),
      lastUsedAt: now,
      ...category,
    });
  } else {
    await (await newCatalogRef(catalog, itemId)).set({
      name: item.name,
      normalizedName: item.normalizedName,
      usageCount: 1,
      lastUsedAt: now,
      createdAt: now,
      ...category,
    });
  }

  // Maintain the list's denormalized counters (unchecked by default on create).
  const counterField = item.checked === true ? 'boughtItemCount' : 'activeItemCount';
  await listRef.update({
    lastActivityAt: now,
    [counterField]: FieldValue.increment(1),
  });

  await recordPendingChange(list, listId, item.addedBy, 'added', item.name);
});
