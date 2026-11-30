"use client";

import {
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lightbulb,
  MessageSquareReply,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";
import type { ChatActionCard, GoogleAuthStatus } from "@/lib/types";

interface ChatActionCardViewProps {
  card: ChatActionCard;
  authStatus: GoogleAuthStatus | null;
  onConfirmCalendarEvent?: (
    draft: Extract<ChatActionCard, { type: "calendar_pending" }>["draft"]
  ) => Promise<void>;
  onPostYoutubeReply?: (commentId: string, text: string) => Promise<boolean>;
}

export function ChatActionCardView({
  card,
  authStatus,
  onConfirmCalendarEvent,
  onPostYoutubeReply,
}: ChatActionCardViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editedReplies, setEditedReplies] = useState<Record<string, string>>({});
  const [postedComments, setPostedComments] = useState<Record<string, boolean>>({});
  const [localError, setLocalError] = useState<string | null>(null);

  if (card.type === "calendar_created") {
    return (
      <div className="mt-3 rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium text-emerald-300">
            <CalendarCheck className="h-4 w-4" />
            <span>Calendar Event Locked</span>
          </div>
          {card.event.htmlLink && (
            <a
              href={card.event.htmlLink}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-[#00f0ff] hover:underline"
            >
              <span>Open</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
        <p className="mt-1.5 font-medium text-white">{card.event.summary}</p>
        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
          {new Date(card.event.start).toLocaleString()}
        </p>
      </div>
    );
  }

  if (card.type === "calendar_pending") {
    const canWrite = Boolean(authStatus?.connected && authStatus?.hasCalendarWrite);
    return (
      <div className="mt-3 rounded-xl border border-[#00f0ff]/35 bg-[#00f0ff]/5 p-3 text-xs">
        <div className="flex items-center gap-2 font-medium text-[#00f0ff]">
          <CalendarClock className="h-4 w-4" />
          <span>Pending Calendar Event</span>
        </div>
        <p className="mt-1.5 text-sm font-medium text-white">{card.draft.summary}</p>
        <p className="mt-0.5 font-mono text-[11px] text-slate-300">
          {new Date(card.draft.startIso).toLocaleString()} →{" "}
          {new Date(card.draft.endIso).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>

        {localError && <p className="mt-1.5 text-[#ff3046]">{localError}</p>}

        <div className="mt-3 flex flex-wrap gap-2">
          {!authStatus?.connected ? (
            <a
              href="/api/auth/google?upgrade=calendar&returnTo=/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#00f0ff]/50 bg-[#00f0ff]/15 px-3 py-1.5 font-medium text-[#00f0ff] hover:bg-[#00f0ff]/25"
            >
              Connect Google Calendar
            </a>
          ) : !canWrite ? (
            <a
              href="/api/auth/google?upgrade=calendar&returnTo=/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#00f0ff]/50 bg-[#00f0ff]/15 px-3 py-1.5 font-medium text-[#00f0ff] hover:bg-[#00f0ff]/25"
            >
              Grant Calendar Write Access
            </a>
          ) : (
            <button
              type="button"
              disabled={busyId === "cal" || card.confirmed}
              onClick={async () => {
                if (!onConfirmCalendarEvent) return;
                setBusyId("cal");
                setLocalError(null);
                try {
                  await onConfirmCalendarEvent(card.draft);
                } catch (e) {
                  setLocalError(e instanceof Error ? e.message : "Failed to create event");
                } finally {
                  setBusyId(null);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{busyId === "cal" ? "Creating..." : "Approve & Create Event"}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  if (card.type === "calendar_list") {
    return (
      <div className="mt-3 rounded-xl border border-white/15 bg-black/40 p-3 text-xs">
        <div className="flex items-center gap-2 font-medium text-[#00f0ff]">
          <CalendarCheck className="h-4 w-4" />
          <span>Today&apos;s Calendar ({card.events.length})</span>
        </div>
        {card.events.length === 0 ? (
          <p className="mt-2 text-slate-400">No events scheduled for today.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {card.events.map((ev) => (
              <li
                key={ev.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.03] px-2.5 py-1.5"
              >
                <span className="font-medium text-slate-100">{ev.summary}</span>
                <span className="shrink-0 font-mono text-[11px] text-[#00f0ff]">
                  {ev.start.includes("T")
                    ? new Date(ev.start).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "All day"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  if (card.type === "meeting_summary") {
    return (
      <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-950/15 p-3.5 text-xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium text-amber-300">
            <FileText className="h-4 w-4" />
            <span>{card.title}</span>
          </div>
          <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 font-mono text-[10px] text-amber-200">
            SAVED TO MEMORY
          </span>
        </div>
        <p className="text-slate-200 leading-relaxed">{card.summary}</p>
        {card.keyDecisions.length > 0 && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Key Decisions
            </p>
            <ul className="mt-1 list-disc pl-4 space-y-0.5 text-slate-300">
              {card.keyDecisions.map((d, idx) => (
                <li key={idx}>{d}</li>
              ))}
            </ul>
          </div>
        )}
        {card.actionItems.length > 0 && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#00f0ff]">
              Action Items
            </p>
            <ul className="mt-1 space-y-1">
              {card.actionItems.map((item, idx) => (
                <li key={idx} className="flex items-start gap-1.5 text-slate-200">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00f0ff]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  if (card.type === "morning_brief") {
    return (
      <div className="mt-3 rounded-xl border border-[#ff3046]/40 bg-gradient-to-br from-[#16060b]/90 via-black/80 to-[#04141a]/80 p-4 text-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display text-xs tracking-wider text-white">
            <TrendingUp className="h-4 w-4 text-[#ff3046]" />
            <span>MORNING BRIEF</span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] text-amber-300">
            <ShieldAlert className="h-3 w-3" />
            {card.disclaimer}
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#00f0ff]">
              Calendar Pulse
            </p>
            <p className="mt-1 text-slate-200 leading-relaxed">{card.calendarSummary}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#ff3046]">
              YouTube Telemetry
            </p>
            <p className="mt-1 text-slate-200 leading-relaxed">{card.youtubeSummary}</p>
          </div>
        </div>

        <div className="rounded-lg border border-white/10 bg-black/50 p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Watchlist Market &amp; News Brief (Google Search Grounded)
          </p>
          <div className="mt-1.5 whitespace-pre-wrap text-slate-100 leading-relaxed">
            {card.marketBrief}
          </div>
        </div>

        {card.sources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {card.sources.map((src, idx) => (
              <a
                key={idx}
                href={src.uri}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-[#00f0ff] hover:border-[#00f0ff]/40"
              >
                <span className="max-w-[160px] truncate">{src.title}</span>
                <ExternalLink className="h-2.5 w-2.5 shrink-0" />
              </a>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (card.type === "youtube_suggestions") {
    const canReply = Boolean(authStatus?.connected && authStatus?.hasYoutubeWrite);
    return (
      <div className="mt-3 rounded-xl border border-[#ff3046]/35 bg-black/50 p-3.5 text-xs space-y-3">
        <div className="flex items-center gap-2 font-medium text-[#ff3046]">
          <Sparkles className="h-4 w-4" />
          <span>YouTube Strategy &amp; Draft Replies (Approval Required)</span>
        </div>

        {card.ideas.length > 0 && (
          <div>
            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#00f0ff]">
              <Lightbulb className="h-3.5 w-3.5" /> Video Ideas
            </p>
            <ul className="mt-1 space-y-1 text-slate-200 list-disc pl-4">
              {card.ideas.map((idea, idx) => (
                <li key={idx}>{idea}</li>
              ))}
            </ul>
          </div>
        )}

        {card.titles.length > 0 && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Title Hooks
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {card.titles.map((t, idx) => (
                <span
                  key={idx}
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-slate-100"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
        )}

        {card.replyDrafts.length > 0 && (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              <MessageSquareReply className="h-3.5 w-3.5" /> Comment Reply Drafts
            </p>
            {localError && <p className="text-[#ff3046]">{localError}</p>}
            {card.replyDrafts.map((draft) => {
              const currentText = editedReplies[draft.commentId] ?? draft.suggestedReply;
              const isPosted = postedComments[draft.commentId] || draft.posted;
              return (
                <div
                  key={draft.commentId}
                  className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5 space-y-2"
                >
                  <p className="text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-200">{draft.authorName}:</span>{" "}
                    {draft.originalComment}
                  </p>
                  <textarea
                    rows={2}
                    value={currentText}
                    disabled={isPosted}
                    onChange={(e) =>
                      setEditedReplies((prev) => ({
                        ...prev,
                        [draft.commentId]: e.target.value,
                      }))
                    }
                    className="w-full rounded-md border border-white/10 bg-black/60 p-2 text-xs text-white focus:border-[#00f0ff]/60 focus:outline-none"
                  />
                  <div className="flex items-center justify-end">
                    {isPosted ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Reply Posted
                      </span>
                    ) : !canReply ? (
                      <a
                        href="/api/auth/google?upgrade=youtube&returnTo=/"
                        className="rounded-md border border-[#00f0ff]/40 bg-[#00f0ff]/10 px-2.5 py-1 text-[11px] text-[#00f0ff] hover:bg-[#00f0ff]/20"
                      >
                        Grant Reply Permission to Post
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === draft.commentId}
                        onClick={async () => {
                          if (!onPostYoutubeReply) return;
                          setBusyId(draft.commentId);
                          setLocalError(null);
                          try {
                            const ok = await onPostYoutubeReply(draft.commentId, currentText);
                            if (ok) {
                              setPostedComments((prev) => ({ ...prev, [draft.commentId]: true }));
                            }
                          } catch (e) {
                            setLocalError(
                              e instanceof Error ? e.message : "Failed to post reply"
                            );
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="rounded-md border border-[#ff3046]/50 bg-[#ff3046]/20 px-3 py-1 text-[11px] font-medium text-white hover:bg-[#ff3046]/35 disabled:opacity-50"
                      >
                        {busyId === draft.commentId ? "Posting..." : "Approve & Post"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return null;
}
