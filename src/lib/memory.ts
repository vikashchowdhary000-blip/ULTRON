import type { ChatMessage, MemoryCategory, MemoryItem } from "./types";

const MEMORIES_KEY = "ultron_memories_v1";
const WATCHLIST_KEY = "ultron_watchlist_v1";
const CHAT_HISTORY_KEY = "ultron_chat_history_v1";

export const DEFAULT_WATCHLIST = ["NVDA", "AAPL", "TSLA", "RELIANCE.NS", "TCS.NS"];

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  identity: "Identity",
  goal: "Goals",
  preference: "Preferences",
  person: "People",
  task: "Tasks",
  meeting: "Meetings",
  other: "Notes",
};

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadMemories(): MemoryItem[] {
  if (typeof window === "undefined") return [];
  const items = safeJsonParse<MemoryItem[]>(localStorage.getItem(MEMORIES_KEY), []);
  return Array.isArray(items) ? items : [];
}

export function saveMemories(items: MemoryItem[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(MEMORIES_KEY, JSON.stringify(items));
}

export function addOrDedupeMemories(
  existing: MemoryItem[],
  incoming: Array<{ category: MemoryCategory; content: string; pinned?: boolean }>,
  source: "chat" | "meeting" | "manual"
): { updated: MemoryItem[]; addedContents: string[] } {
  const now = new Date().toISOString();
  const next = [...existing];
  const addedContents: string[] = [];

  for (const item of incoming) {
    const clean = item.content.trim();
    if (!clean || clean.length < 3) continue;

    const normalized = clean.toLowerCase().replace(/[^a-z0-9\s]/g, "");
    const dupIndex = next.findIndex((m) => {
      const mNorm = m.content.toLowerCase().replace(/[^a-z0-9\s]/g, "");
      return mNorm === normalized || (normalized.length > 16 && mNorm.includes(normalized));
    });

    if (dupIndex >= 0) {
      next[dupIndex] = {
        ...next[dupIndex],
        category: item.category || next[dupIndex].category,
        updatedAt: now,
      };
      continue;
    }

    const newItem: MemoryItem = {
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      category: item.category || "other",
      content: clean,
      source,
      pinned: Boolean(item.pinned),
      createdAt: now,
      updatedAt: now,
    };
    next.unshift(newItem);
    addedContents.push(clean);
  }

  saveMemories(next);
  return { updated: next, addedContents };
}

/**
 * Selects the most relevant memories to send with every Gemini request:
 * - Always prioritizes pinned memories + core profile categories (identity, goal, preference)
 * - Ranks remaining items (tasks, people, meetings, other) by keyword overlap with the user query
 */
export function selectRelevantMemories(
  memories: MemoryItem[],
  query: string,
  maxItems = 18
): MemoryItem[] {
  if (memories.length <= maxItems) return memories;

  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((t) => t.length >= 3);

  const coreCategories = new Set<MemoryCategory>(["identity", "goal", "preference"]);

  const scored = memories.map((m) => {
    let score = 0;
    if (m.pinned) score += 100;
    if (coreCategories.has(m.category)) score += 40;
    if (m.category === "task") score += 18;
    if (m.category === "person") score += 15;

    const lower = m.content.toLowerCase();
    for (const token of tokens) {
      if (lower.includes(token)) score += 25;
    }

    // Slight recency boost
    const ageHours = (Date.now() - new Date(m.updatedAt).getTime()) / 3_600_000;
    if (Number.isFinite(ageHours) && ageHours < 48) score += 10;

    return { item: m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxItems).map((s) => s.item);
}

export function loadWatchlist(): string[] {
  if (typeof window === "undefined") return DEFAULT_WATCHLIST;
  const parsed = safeJsonParse<string[]>(localStorage.getItem(WATCHLIST_KEY), DEFAULT_WATCHLIST);
  return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_WATCHLIST;
}

export function saveWatchlist(tickers: string[]): void {
  if (typeof window === "undefined") return;
  const cleaned = Array.from(
    new Set(
      tickers
        .map((t) => t.trim().toUpperCase())
        .filter((t) => t.length > 0 && t.length <= 20)
    )
  );
  localStorage.setItem(WATCHLIST_KEY, JSON.stringify(cleaned));
}

export function loadChatHistory(): ChatMessage[] {
  if (typeof window === "undefined") return [];
  const items = safeJsonParse<ChatMessage[]>(localStorage.getItem(CHAT_HISTORY_KEY), []);
  return Array.isArray(items) ? items : [];
}

export function saveChatHistory(messages: ChatMessage[]): void {
  if (typeof window === "undefined") return;
  // Keep latest 60 messages to preserve localStorage budget
  localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(messages.slice(-60)));
}
