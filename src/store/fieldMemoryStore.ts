import { db } from './db';
import type { FieldMemory } from '@/types';
import { normalizeFieldLabel } from '@/utils/fieldNormalizer';

export const fieldMemoryStore = {
  async save(label: string, value: string, source: string): Promise<void> {
    const fieldIdentifier = normalizeFieldLabel(label);
    const existing = await db.fieldMemories
      .where('fieldIdentifier')
      .equals(fieldIdentifier)
      .first();

    if (existing) {
      await db.fieldMemories.update(existing.id!, {
        value,
        source,
        lastUpdated: Date.now(),
      });
    } else {
      await db.fieldMemories.add({
        fieldIdentifier,
        value,
        source,
        lastUpdated: Date.now(),
      });
    }
  },

  async lookup(label: string): Promise<string | null> {
    const fieldIdentifier = normalizeFieldLabel(label);
    const memory = await db.fieldMemories
      .where('fieldIdentifier')
      .equals(fieldIdentifier)
      .first();
    return memory?.value ?? null;
  },

  async getAll(): Promise<FieldMemory[]> {
    return db.fieldMemories.orderBy('lastUpdated').reverse().toArray();
  },

  async delete(id: number): Promise<void> {
    await db.fieldMemories.delete(id);
  },

  async clearAll(): Promise<void> {
    await db.fieldMemories.clear();
  },

  async getCount(): Promise<number> {
    return db.fieldMemories.count();
  },

  async update(id: number, value: string): Promise<void> {
    await db.fieldMemories.update(id, {
      value,
      lastUpdated: Date.now(),
    });
  },
};
