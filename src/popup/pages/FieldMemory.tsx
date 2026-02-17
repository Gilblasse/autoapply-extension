import { useState, useEffect } from 'react';
import { fieldMemoryStore } from '@/store/fieldMemoryStore';
import type { FieldMemory } from '@/types';

export function FieldMemoryPage() {
  const [memories, setMemories] = useState<FieldMemory[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  const [count, setCount] = useState(0);

  useEffect(() => {
    loadMemories();
  }, []);

  const loadMemories = async () => {
    const all = await fieldMemoryStore.getAll();
    setMemories(all);
    setCount(all.length);
  };

  const handleEdit = (memory: FieldMemory) => {
    setEditingId(memory.id!);
    setEditValue(memory.value);
  };

  const handleSaveEdit = async (id: number) => {
    await fieldMemoryStore.update(id, editValue);
    setEditingId(null);
    setEditValue('');
    await loadMemories();
  };

  const handleDelete = async (id: number) => {
    await fieldMemoryStore.delete(id);
    await loadMemories();
  };

  const handleClearAll = async () => {
    if (memories.length === 0) return;
    await fieldMemoryStore.clearAll();
    await loadMemories();
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="p-4 space-y-4">
      <div>
        <h2 className="text-base font-semibold mb-1">Field Memory</h2>
        <p className="text-xs text-[var(--color-text-secondary)]">
          When you edit a field during application review, the change is remembered for future applications.
          Manage your saved field values here.
        </p>
      </div>

      {/* Stats */}
      <div className="flex items-center justify-between px-3 py-2 bg-gray-50 rounded-lg border border-[var(--color-border)]">
        <span className="text-sm">
          <span className="font-semibold">{count}</span> remembered fields
        </span>
        <button
          onClick={handleClearAll}
          disabled={count === 0}
          className="text-xs text-red-500 hover:text-red-700 disabled:opacity-50 cursor-pointer"
        >
          Clear All
        </button>
      </div>

      {/* Info */}
      <div className="flex items-start gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700">
        <span>ℹ️</span>
        <span>
          Priority order: Field Memory → EEO Profile → AI-Generated.
          Field memory values take highest priority when filling forms.
        </span>
      </div>

      {/* Memory List */}
      {memories.length === 0 ? (
        <div className="text-center py-8 text-[var(--color-text-secondary)]">
          <div className="text-3xl mb-2">🧠</div>
          <p className="text-sm">No saved field memories yet</p>
          <p className="text-xs mt-1">
            Edit fields during application review and they'll be remembered here
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {memories.map((memory) => (
            <div
              key={memory.id}
              className="p-2.5 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-mono text-[var(--color-primary)] truncate">
                    {memory.fieldIdentifier}
                  </p>
                  {editingId === memory.id ? (
                    <div className="mt-1 flex gap-1">
                      <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        className="flex-1 px-2 py-1 border border-[var(--color-border)] rounded text-xs focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
                        autoFocus
                      />
                      <button
                        onClick={() => handleSaveEdit(memory.id!)}
                        className="px-2 py-1 bg-[var(--color-primary)] text-white rounded text-xs cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="px-2 py-1 bg-gray-100 rounded text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm text-[var(--color-text)] mt-0.5 truncate">
                      {memory.value}
                    </p>
                  )}
                  <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                    From: {memory.source} · Updated: {formatDate(memory.lastUpdated)}
                  </p>
                </div>
                {editingId !== memory.id && (
                  <div className="flex gap-1 shrink-0">
                    <button
                      onClick={() => handleEdit(memory)}
                      className="p-1 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] cursor-pointer"
                    >
                      ✏️
                    </button>
                    <button
                      onClick={() => handleDelete(memory.id!)}
                      className="p-1 text-xs text-[var(--color-text-secondary)] hover:text-red-500 cursor-pointer"
                    >
                      🗑️
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
