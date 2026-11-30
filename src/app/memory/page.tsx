"use client";

import {
  Brain,
  Check,
  Download,
  Edit3,
  Pin,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { TopNav } from "@/components/TopNav";
import {
  addOrDedupeMemories,
  loadMemories,
  loadWatchlist,
  MEMORY_CATEGORY_LABELS,
  saveMemories,
  saveWatchlist,
} from "@/lib/memory";
import type { MemoryCategory, MemoryItem } from "@/lib/types";

const CATEGORIES: Array<{ key: "all" | MemoryCategory; label: string }> = [
  { key: "all", label: "All" },
  { key: "identity", label: "Identity" },
  { key: "goal", label: "Goals" },
  { key: "preference", label: "Preferences" },
  { key: "person", label: "People" },
  { key: "task", label: "Tasks" },
  { key: "meeting", label: "Meetings" },
  { key: "other", label: "Notes" },
];

export default function MemoryPage() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [newTicker, setNewTicker] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | MemoryCategory>("all");

  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState<MemoryCategory>("preference");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editCategory, setEditCategory] = useState<MemoryCategory>("other");

  useEffect(() => {
    const id = window.setTimeout(() => {
      setMemories(loadMemories());
      setWatchlist(loadWatchlist());
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memories
      .filter((m) => (filter === "all" ? true : m.category === filter))
      .filter((m) => (!q ? true : m.content.toLowerCase().includes(q)))
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [memories, filter, search]);

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    const { updated } = addOrDedupeMemories(
      memories,
      [{ category: newCategory, content: newContent.trim(), pinned: false }],
      "manual"
    );
    setMemories(updated);
    setNewContent("");
  };

  const handleSaveEdit = (id: string) => {
    if (!editText.trim()) return;
    const next = memories.map((m) =>
      m.id === id
        ? {
            ...m,
            content: editText.trim(),
            category: editCategory,
            updatedAt: new Date().toISOString(),
          }
        : m
    );
    setMemories(next);
    saveMemories(next);
    setEditingId(null);
  };

  const handleTogglePin = (id: string) => {
    const next = memories.map((m) => (m.id === id ? { ...m, pinned: !m.pinned } : m));
    setMemories(next);
    saveMemories(next);
  };

  const handleDelete = (id: string) => {
    const next = memories.filter((m) => m.id !== id);
    setMemories(next);
    saveMemories(next);
  };

  const handleAddTicker = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTicker.trim().toUpperCase();
    if (!cleaned) return;
    const next = Array.from(new Set([...watchlist, cleaned]));
    setWatchlist(next);
    saveWatchlist(next);
    setNewTicker("");
  };

  const handleRemoveTicker = (ticker: string) => {
    const next = watchlist.filter((t) => t !== ticker);
    setWatchlist(next);
    saveWatchlist(next);
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify({ memories, watchlist }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ultron-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <TopNav />

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-3 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 font-display text-lg tracking-[0.16em] text-white sm:text-xl">
              <Brain className="h-5 w-5 text-[#ff3046]" />
              <span>MEMORY VAULT</span>
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Facts saved automatically from chats &amp; meetings. Relevant memories are injected into
              every Ultron request.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-300 hover:border-[#00f0ff]/40 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>
        </div>

        {/* Stock Watchlist Manager for Morning Brief */}
        <section className="rounded-2xl border border-[#ff3046]/30 bg-black/55 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#ff3046]" />
              <h2 className="font-display text-xs tracking-[0.18em] text-white">
                MORNING BRIEF WATCHLIST
              </h2>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              Used by 1-tap Morning Brief
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {watchlist.map((ticker) => (
              <span
                key={ticker}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#00f0ff]/35 bg-[#00f0ff]/10 px-3 py-1 font-mono text-xs text-[#00f0ff]"
              >
                <span>{ticker}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveTicker(ticker)}
                  className="text-slate-400 hover:text-[#ff3046]"
                  aria-label={`Remove ${ticker}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>

          <form onSubmit={handleAddTicker} className="flex gap-2 pt-1">
            <input
              type="text"
              value={newTicker}
              onChange={(e) => setNewTicker(e.target.value)}
              placeholder="Add ticker (e.g. NVDA, INFY.NS, TATAMOTORS.NS)..."
              className="flex-1 rounded-xl border border-white/15 bg-black/70 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl border border-[#00f0ff]/45 bg-[#00f0ff]/15 px-3.5 py-2 text-xs font-medium text-[#00f0ff] hover:bg-[#00f0ff]/25"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </form>
        </section>

        {/* Add New Memory */}
        <section className="rounded-2xl border border-white/10 bg-black/50 p-4 space-y-3">
          <h2 className="font-display text-xs tracking-[0.18em] text-slate-300">
            ADD MEMORY MANUALLY
          </h2>
          <form onSubmit={handleAddMemory} className="flex flex-col gap-2 sm:flex-row">
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
              className="rounded-xl border border-white/15 bg-black/80 px-3 py-2 text-xs text-slate-200 focus:border-[#00f0ff]/50 focus:outline-none"
            >
              {CATEGORIES.filter((c) => c.key !== "all").map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="e.g., My main YouTube niche is AI & Tech explainers..."
              className="flex-1 rounded-xl border border-white/15 bg-black/80 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#ff3046]/60 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#ff3046]/50 bg-[#ff3046]/20 px-4 py-2 text-xs font-medium text-white hover:bg-[#ff3046]/35"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Store Fact</span>
            </button>
          </form>
        </section>

        {/* Search + Filter */}
        <section className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search memories..."
                className="w-full rounded-xl border border-white/15 bg-black/60 py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-[#00f0ff]/50 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setFilter(cat.key)}
                  className={`rounded-full border px-3 py-1 text-xs transition ${
                    filter === cat.key
                      ? "border-[#ff3046]/60 bg-[#ff3046]/20 text-white"
                      : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-black/40 p-8 text-center text-sm text-slate-400">
              No memories match yet. Chat with Ultron or add facts above — he&apos;ll remember them
              automatically.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((item) => {
                const isEditing = editingId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3.5 transition ${
                      item.pinned
                        ? "border-[#00f0ff]/45 bg-[#00f0ff]/5"
                        : "border-white/10 bg-black/55"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-[#ff3046]/40 bg-[#ff3046]/15 px-2 py-0.5 font-mono text-[10px] uppercase text-[#ff7383]">
                            {MEMORY_CATEGORY_LABELS[item.category]}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            source: {item.source}
                          </span>
                          {item.pinned && (
                            <span className="font-mono text-[10px] text-[#00f0ff]">PINNED</span>
                          )}
                        </div>

                        {isEditing ? (
                          <div className="space-y-2 pt-1">
                            <select
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                              className="rounded-lg border border-white/15 bg-black px-2.5 py-1 text-xs text-slate-200"
                            >
                              {CATEGORIES.filter((c) => c.key !== "all").map((c) => (
                                <option key={c.key} value={c.key}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                            <textarea
                              rows={2}
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              className="w-full rounded-lg border border-white/15 bg-black p-2 text-sm text-white focus:border-[#00f0ff]/60 focus:outline-none"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(item.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1 text-xs text-emerald-200"
                              >
                                <Check className="h-3.5 w-3.5" /> Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-300"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-sm text-slate-100 leading-relaxed">{item.content}</p>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTogglePin(item.id)}
                            title={item.pinned ? "Unpin memory" : "Pin memory (always sent)"}
                            className={`rounded-lg p-1.5 transition ${
                              item.pinned
                                ? "text-[#00f0ff] bg-[#00f0ff]/15"
                                : "text-slate-500 hover:text-white hover:bg-white/5"
                            }`}
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditText(item.content);
                              setEditCategory(item.category);
                            }}
                            title="Edit memory"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            title="Delete memory"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#ff3046]/15 hover:text-[#ff3046]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
