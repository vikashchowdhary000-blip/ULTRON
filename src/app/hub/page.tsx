"use client";

import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Lightbulb,
  LogIn,
  MessageSquareReply,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Video,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { TopNav } from "@/components/TopNav";
import { loadMemories } from "@/lib/memory";
import type {
  CalendarEventSummary,
  GoogleAuthStatus,
  ServiceHealth,
  YoutubeChannelStats,
  YoutubeCommentItem,
  YoutubeReplyDraft,
  YoutubeVideoItem,
} from "@/lib/types";

export default function GoogleHubPage() {
  const [auth, setAuth] = useState<GoogleAuthStatus | null>(null);
  const [health, setHealth] = useState<ServiceHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Calendar state
  const [events, setEvents] = useState<CalendarEventSummary[]>([]);
  const [eventTitle, setEventTitle] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [eventDurationMin, setEventDurationMin] = useState(30);
  const [creatingEvent, setCreatingEvent] = useState(false);

  // YouTube state
  const [channel, setChannel] = useState<YoutubeChannelStats | null>(null);
  const [videos, setVideos] = useState<YoutubeVideoItem[]>([]);
  const [comments, setComments] = useState<YoutubeCommentItem[]>([]);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [titles, setTitles] = useState<string[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<YoutubeReplyDraft[]>([]);
  const [editedReplies, setEditedReplies] = useState<Record<string, string>>({});
  const [postedMap, setPostedMap] = useState<Record<string, boolean>>({});
  const [generatingYt, setGeneratingYt] = useState(false);
  const [postingId, setPostingId] = useState<string | null>(null);

  const loadHubData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [authRes, healthRes] = await Promise.all([
        fetch("/api/auth/status"),
        fetch("/api/health"),
      ]);
      const status = (await authRes.json()) as GoogleAuthStatus;
      if (healthRes.ok) {
        setHealth((await healthRes.json()) as ServiceHealth);
      }
      setAuth(status);

      if (!status.connected) {
        setLoading(false);
        return;
      }

      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const [calRes, ytRes] = await Promise.all([
        fetch(`/api/google/calendar?tz=${encodeURIComponent(tz)}`),
        fetch("/api/google/youtube"),
      ]);

      if (calRes.ok) {
        const calData = (await calRes.json()) as { events: CalendarEventSummary[] };
        setEvents(calData.events || []);
      }

      if (ytRes.ok) {
        const ytData = (await ytRes.json()) as {
          channel: YoutubeChannelStats | null;
          videos: YoutubeVideoItem[];
          comments: YoutubeCommentItem[];
        };
        setChannel(ytData.channel);
        setVideos(ytData.videos || []);
        setComments(ytData.comments || []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load Google Hub");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const authErr = params.get("auth_error");
      if (authErr) {
        setError(`Google OAuth: ${authErr}`);
        window.history.replaceState({}, "", window.location.pathname);
      } else if (params.get("auth") === "connected") {
        window.history.replaceState({}, "", window.location.pathname);
      }
      void loadHubData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadHubData]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim() || !eventStart) return;
    setCreatingEvent(true);
    setError(null);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const startDate = new Date(eventStart);
      const endDate = new Date(startDate.getTime() + eventDurationMin * 60_000);
      const res = await fetch("/api/google/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: eventTitle.trim(),
          startIso: startDate.toISOString(),
          endIso: endDate.toISOString(),
          timeZone: tz,
        }),
      });
      const data = (await res.json()) as { event?: CalendarEventSummary; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to create event");
      setEventTitle("");
      await loadHubData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create event");
    } finally {
      setCreatingEvent(false);
    }
  };

  const handleGenerateYouTubeIdeas = async () => {
    setGeneratingYt(true);
    setError(null);
    try {
      const res = await fetch("/api/google/youtube/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memories: loadMemories() }),
      });
      const data = (await res.json()) as {
        ideas?: string[];
        titles?: string[];
        replyDrafts?: YoutubeReplyDraft[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Failed to generate YouTube strategy");
      setIdeas(data.ideas || []);
      setTitles(data.titles || []);
      setReplyDrafts(data.replyDrafts || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze YouTube channel");
    } finally {
      setGeneratingYt(false);
    }
  };

  const handlePostReply = async (commentId: string, text: string) => {
    setPostingId(commentId);
    setError(null);
    try {
      const res = await fetch("/api/google/youtube/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId: commentId, text }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to post reply");
      setPostedMap((prev) => ({ ...prev, [commentId]: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post reply");
    } finally {
      setPostingId(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <TopNav authStatus={auth} onRefreshAuth={loadHubData} />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-3 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 font-display text-lg tracking-[0.16em] text-white sm:text-xl">
              <Sparkles className="h-5 w-5 text-[#00f0ff]" />
              <span>GOOGLE INTELLIGENCE HUB</span>
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Read-only scopes granted first. Write permissions are requested incrementally only when
              you approve posting or scheduling.
            </p>
          </div>
          <button
            type="button"
            onClick={loadHubData}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-[#ff3046]/50 bg-[#ff3046]/15 px-4 py-2.5 text-xs text-red-100">
            {error}
          </div>
        )}

        {!loading && !auth?.connected ? (
          <section className="rounded-3xl border border-[#00f0ff]/30 bg-black/60 p-8 text-center space-y-4">
            <ShieldCheck className="mx-auto h-10 w-10 text-[#00f0ff]" />
            <h2 className="font-display text-base tracking-wider text-white">
              CONNECT GOOGLE ACCOUNT
            </h2>
            <p className="mx-auto max-w-md text-xs text-slate-400 leading-relaxed">
              Sign in with Google using initial <strong className="text-slate-200">read-only</strong>{" "}
              scopes (<code className="text-[#00f0ff]">youtube.readonly</code> and{" "}
              <code className="text-[#00f0ff]">calendar.readonly</code>) to inspect your channel
              stats, comments, and today&apos;s agenda.
            </p>
            {health && (!health.googleOAuth || !health.authSecret) && (
              <div className="mx-auto max-w-lg rounded-xl border border-amber-500/40 bg-amber-950/25 p-3 text-left text-xs text-amber-200 space-y-1">
                <p className="font-semibold">OAuth Config Required in .env.local:</p>
                {!health.googleOAuth && (
                  <p>
                    • Set <code className="font-mono text-[#00f0ff]">GOOGLE_CLIENT_ID</code> and{" "}
                    <code className="font-mono text-[#00f0ff]">GOOGLE_CLIENT_SECRET</code>
                  </p>
                )}
                {!health.authSecret && (
                  <p>
                    • Set <code className="font-mono text-[#00f0ff]">AUTH_SECRET</code> (32+ chars)
                  </p>
                )}
                <p className="pt-1 text-slate-300">
                  Redirect URI:{" "}
                  <code className="font-mono text-[#00f0ff]">
                    http://localhost:3000/api/auth/google/callback
                  </code>
                </p>
              </div>
            )}
            <a
              href="/api/auth/google?returnTo=/hub"
              className="inline-flex items-center gap-2 rounded-full border border-[#00f0ff]/60 bg-[#00f0ff]/15 px-5 py-2.5 text-sm font-medium text-[#00f0ff] shadow-[0_0_24px_rgba(0,240,255,0.2)] hover:bg-[#00f0ff]/25"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign In with Google (Read-Only)</span>
            </a>
          </section>
        ) : (
          <>
            {/* Scope Status Bar */}
            {auth && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-black/45 px-4 py-3 text-xs">
                <span className="font-mono text-slate-400">Active Scopes:</span>
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
                  Calendar Read
                </span>
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
                  YouTube Read
                </span>
                {auth.hasCalendarWrite ? (
                  <span className="rounded-full border border-[#00f0ff]/40 bg-[#00f0ff]/10 px-2.5 py-0.5 text-[#00f0ff]">
                    Calendar Write
                  </span>
                ) : (
                  <a
                    href="/api/auth/google?upgrade=calendar&returnTo=/hub"
                    className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-slate-300 hover:border-[#00f0ff]/50 hover:text-[#00f0ff]"
                  >
                    + Enable Calendar Write
                  </a>
                )}
                {auth.hasYoutubeWrite ? (
                  <span className="rounded-full border border-[#ff3046]/40 bg-[#ff3046]/10 px-2.5 py-0.5 text-[#ff7383]">
                    YouTube Reply Write
                  </span>
                ) : (
                  <a
                    href="/api/auth/google?upgrade=youtube&returnTo=/hub"
                    className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-slate-300 hover:border-[#ff3046]/50 hover:text-[#ff7383]"
                  >
                    + Enable YouTube Reply Write
                  </a>
                )}
              </div>
            )}

            {/* GOOGLE CALENDAR SECTION */}
            <section className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-black/55 p-4 space-y-3">
                <h2 className="flex items-center gap-2 font-display text-xs tracking-[0.18em] text-[#00f0ff]">
                  <Calendar className="h-4 w-4" />
                  <span>TODAY&apos;S MEETINGS ({events.length})</span>
                </h2>
                {events.length === 0 ? (
                  <p className="text-xs text-slate-400">No meetings scheduled today, Boss.</p>
                ) : (
                  <ul className="space-y-2">
                    {events.map((ev) => (
                      <li
                        key={ev.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
                      >
                        <div>
                          <p className="font-medium text-white">{ev.summary}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                            {ev.start.includes("T")
                              ? `${new Date(ev.start).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })} – ${new Date(ev.end).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}`
                              : "All Day"}
                          </p>
                        </div>
                        {ev.htmlLink && (
                          <a
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#00f0ff] hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/55 p-4 space-y-3">
                <h2 className="font-display text-xs tracking-[0.18em] text-white">
                  CREATE CALENDAR EVENT
                </h2>
                {!auth?.hasCalendarWrite ? (
                  <div className="space-y-3 text-xs text-slate-400">
                    <p>
                      You signed in with read-only scopes first. Grant Calendar write access to let
                      Ultron create meetings on your behalf.
                    </p>
                    <a
                      href="/api/auth/google?upgrade=calendar&returnTo=/hub"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#00f0ff]/50 bg-[#00f0ff]/15 px-4 py-2 font-medium text-[#00f0ff] hover:bg-[#00f0ff]/25"
                    >
                      Grant Calendar Write Access
                    </a>
                  </div>
                ) : (
                  <form onSubmit={handleCreateEvent} className="space-y-3 text-xs">
                    <input
                      type="text"
                      required
                      value={eventTitle}
                      onChange={(e) => setEventTitle(e.target.value)}
                      placeholder="Meeting title (e.g. Product Sync)"
                      className="w-full rounded-xl border border-white/15 bg-black/70 px-3 py-2 text-white placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <input
                        type="datetime-local"
                        required
                        value={eventStart}
                        onChange={(e) => setEventStart(e.target.value)}
                        className="flex-1 rounded-xl border border-white/15 bg-black/70 px-3 py-2 text-white focus:border-[#00f0ff]/60 focus:outline-none"
                      />
                      <select
                        value={eventDurationMin}
                        onChange={(e) => setEventDurationMin(Number(e.target.value))}
                        className="rounded-xl border border-white/15 bg-black/70 px-3 py-2 text-slate-200"
                      >
                        <option value={15}>15 min</option>
                        <option value={30}>30 min</option>
                        <option value={45}>45 min</option>
                        <option value={60}>60 min</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={creatingEvent}
                      className="rounded-xl border border-[#00f0ff]/50 bg-[#00f0ff]/15 px-4 py-2 font-medium text-[#00f0ff] hover:bg-[#00f0ff]/25 disabled:opacity-50"
                    >
                      {creatingEvent ? "Scheduling..." : "Create Event"}
                    </button>
                  </form>
                )}
              </div>
            </section>

            {/* YOUTUBE INTELLIGENCE SECTION */}
            <section className="rounded-2xl border border-[#ff3046]/30 bg-black/55 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-display text-sm tracking-[0.18em] text-white">
                  <Video className="h-5 w-5 text-[#ff3046]" />
                  <span>YOUTUBE STUDIO TELEMETRY</span>
                </h2>
                {channel && (
                  <button
                    type="button"
                    onClick={handleGenerateYouTubeIdeas}
                    disabled={generatingYt}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046]/60 bg-[#ff3046]/20 px-4 py-1.5 text-xs font-medium text-white hover:bg-[#ff3046]/35 disabled:opacity-50"
                  >
                    <Lightbulb className="h-3.5 w-3.5 text-[#ff3046]" />
                    <span>
                      {generatingYt
                        ? "Analyzing Channel..."
                        : "Suggest Video Ideas & Draft Replies"}
                    </span>
                  </button>
                )}
              </div>

              {!channel ? (
                <p className="text-xs text-slate-400">
                  No YouTube channel detected on this Google account.
                </p>
              ) : (
                <>
                  {/* Channel Stats */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <p className="font-mono text-[10px] uppercase text-slate-400">Subscribers</p>
                      <p className="mt-1 font-display text-xl text-white">
                        {Number(channel.subscriberCount).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <p className="font-mono text-[10px] uppercase text-slate-400">Total Views</p>
                      <p className="mt-1 font-display text-xl text-[#00f0ff]">
                        {Number(channel.viewCount).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <p className="font-mono text-[10px] uppercase text-slate-400">Videos</p>
                      <p className="mt-1 font-display text-xl text-[#ff3046]">
                        {Number(channel.videoCount).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* AI Ideas & Draft Replies */}
                  {(ideas.length > 0 || titles.length > 0 || replyDrafts.length > 0) && (
                    <div className="rounded-xl border border-[#00f0ff]/35 bg-[#00f0ff]/5 p-4 space-y-4 text-xs">
                      {ideas.length > 0 && (
                        <div>
                          <p className="font-display text-[11px] tracking-wider text-[#00f0ff]">
                            ULTRON VIDEO IDEAS
                          </p>
                          <ul className="mt-1.5 list-disc pl-4 space-y-1 text-slate-200">
                            {ideas.map((idea, idx) => (
                              <li key={idx}>{idea}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {titles.length > 0 && (
                        <div>
                          <p className="font-display text-[11px] tracking-wider text-slate-300">
                            SUGGESTED TITLES
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            {titles.map((t, idx) => (
                              <span
                                key={idx}
                                className="rounded-lg border border-white/15 bg-black/50 px-3 py-1 text-slate-100"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {replyDrafts.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="flex items-center gap-1.5 font-display text-[11px] tracking-wider text-[#ff7383]">
                            <MessageSquareReply className="h-3.5 w-3.5" />
                            DRAFT COMMENT REPLIES (APPROVE BEFORE POSTING)
                          </p>
                          {replyDrafts.map((d) => {
                            const val = editedReplies[d.commentId] ?? d.suggestedReply;
                            const posted = postedMap[d.commentId];
                            return (
                              <div
                                key={d.commentId}
                                className="rounded-xl border border-white/10 bg-black/60 p-3 space-y-2"
                              >
                                <p className="text-slate-400">
                                  <span className="font-semibold text-white">{d.authorName}:</span>{" "}
                                  {d.originalComment}
                                </p>
                                <textarea
                                  rows={2}
                                  value={val}
                                  disabled={posted}
                                  onChange={(e) =>
                                    setEditedReplies((prev) => ({
                                      ...prev,
                                      [d.commentId]: e.target.value,
                                    }))
                                  }
                                  className="w-full rounded-lg border border-white/15 bg-black p-2 text-xs text-white focus:border-[#00f0ff]/60 focus:outline-none"
                                />
                                <div className="flex justify-end">
                                  {posted ? (
                                    <span className="inline-flex items-center gap-1 text-emerald-400">
                                      <CheckCircle2 className="h-3.5 w-3.5" /> Posted to YouTube
                                    </span>
                                  ) : !auth?.hasYoutubeWrite ? (
                                    <a
                                      href="/api/auth/google?upgrade=youtube&returnTo=/hub"
                                      className="rounded-lg border border-[#00f0ff]/45 bg-[#00f0ff]/15 px-3 py-1 text-[#00f0ff]"
                                    >
                                      Grant YouTube Reply Scope to Post
                                    </a>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={postingId === d.commentId}
                                      onClick={() => handlePostReply(d.commentId, val)}
                                      className="rounded-lg border border-[#ff3046]/60 bg-[#ff3046]/25 px-3 py-1 font-medium text-white hover:bg-[#ff3046]/40 disabled:opacity-50"
                                    >
                                      {postingId === d.commentId ? "Posting..." : "Approve & Post"}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Latest Videos & Top Comments */}
                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className="space-y-2">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                        Latest Videos
                      </p>
                      {videos.map((v) => (
                        <div
                          key={v.id}
                          className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs"
                        >
                          <p className="font-medium text-white">{v.title}</p>
                          <p className="mt-1 font-mono text-[11px] text-slate-400">
                            {Number(v.viewCount).toLocaleString()} views ·{" "}
                            {Number(v.likeCount).toLocaleString()} likes ·{" "}
                            {Number(v.commentCount).toLocaleString()} comments
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                        Top Comments
                      </p>
                      {comments.length === 0 ? (
                        <p className="text-xs text-slate-500">No recent comments found.</p>
                      ) : (
                        comments.slice(0, 6).map((c) => (
                          <div
                            key={c.id}
                            className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                              <span className="font-semibold text-[#00f0ff]">{c.authorName}</span>
                              <span>{c.likeCount} likes</span>
                            </div>
                            <p className="text-slate-200">{c.text}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
