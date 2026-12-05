import { onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { catalogCollectionForList, findCatalogEntry, newCatalogRef, rememberedTags } from './catalogPath';
import { recordPendingChange } from '../digest/pendingChanges';

export const onItemUpdated = onDocumentUpdated('lists/{listId}/items/{itemId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  const { listId, itemId } = event.params as { listId: string; itemId: string };
  const db = getFirestore();
  const listRef = db.collection('lists').doc(listId);
  const now = Date.now();

  const updates: FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData> = { lastActivityAt: now };

  // checked toggled — move the item between the active/bought counters.
  if (before.checked !== after.checked) {
    if (after.checked) {
      updates.activeItemCount = FieldValue.increment(-1);
      updates.boughtItemCount = FieldValue.increment(1);
    } else {
      updates.activeItemCount = FieldValue.increment(1);
      updates.boughtItemCount = FieldValue.increment(-1);
    }
  }
  await listRef.update(updates);

  // A rename carries the product's catalog entry across to the new name; a
  // category or shop picked for the item becomes the one the product is
  // offered with next time. "None" chosen here is deliberate, so it is
  // remembered too.
  const renamed = before.name !== after.name;
  const recategorized = (before.categoryId ?? null) !== (after.categoryId ?? null);
  const storeChanged = (before.storeId ?? null) !== (after.storeId ?? null);
  if (renamed || recategorized || storeChanged) {
    const listSnap = await listRef.get();
    if (listSnap.exists) {
      const catalog = catalogCollectionForList(listSnap.data()!);
      if (renamed) {
        await renameInCatalog(catalog, before, after, itemId, now);
      } else {
        // Left alone if the product was taken out of the catalog: bringing it
        // back with nothing in it but a category would help no one.
        const entry = await findCatalogEntry(catalog, after.name, after.normalizedName);
        if (entry) {
          await entry.ref.update({
            ...(recategorized ? { categoryId: after.categoryId ?? null } : {}),
            ...(storeChanged ? { storeId: after.storeId ?? null } : {}),
          });
        }
      }
    }
  }

  // Only a fresh check counts toward the digest — restoring an item to the list
  // is a correction, not something worth waking other members up for.
  if (!before.checked && after.checked) {
    const listSnap = await listRef.get();
    if (listSnap.exists) {
      await recordPendingChange(
        listSnap.data()!,
        listId,
        after.checkedBy,
        'checked',
        after.name,
        after.checkedByName
      );
    }
  }
});

/**
 * A rename says the old name was wrong, so its entry does not stay behind as a
 * suggestion: it becomes the new name's, or gives way to the entry the new
 * name already has.
 */
async function renameInCatalog(
  catalog: FirebaseFirestore.CollectionReference,
  before: FirebaseFirestore.DocumentData,
  after: FirebaseFirestore.DocumentData,
  itemId: string,
  now: number
) {
  const remembered = rememberedTags(after);
  const [oldEntry, newEntry] = await Promise.all([
    findCatalogEntry(catalog, before.name, before.normalizedName),
    findCatalogEntry(catalog, after.name, after.normalizedName),
  ]);
  if (newEntry) {
    if (oldEntry && oldEntry.id !== newEntry.id) await oldEntry.ref.delete();
    await newEntry.ref.update({ name: after.name, lastUsedAt: now, ...remembered });
  } else if (oldEntry) {
    await oldEntry.ref.update({
      name: after.name,
      normalizedName: after.normalizedName,
      lastUsedAt: now,
      ...remembered,
    });
  } else {
    await (await newCatalogRef(catalog, itemId)).set({
      name: after.name,
      normalizedName: after.normalizedName,
      usageCount: 1,
      lastUsedAt: now,
      createdAt: now,
      ...remembered,
    });
  }
}
