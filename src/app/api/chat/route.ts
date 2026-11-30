import { NextResponse } from "next/server";
import {
  generateYouTubeSuggestions,
  runUltronChatBrain,
} from "@/lib/server/gemini";
import {
  createCalendarEvent,
  getTodaysCalendarEvents,
  getYouTubeOverview,
} from "@/lib/server/google-apis";
import { getGoogleSession, sessionToAuthStatus } from "@/lib/server/oauth";
import type { ChatActionCard, MemoryItem } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      message?: string;
      history?: Array<{ role: "user" | "assistant"; text: string }>;
      memories?: MemoryItem[];
      timezone?: string;
    };

    const message = (body.message || "").trim();
    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    const timezone = body.timezone || "Asia/Kolkata";
    const nowIso = new Date().toISOString();
    const memories = Array.isArray(body.memories) ? body.memories : [];
    const history = Array.isArray(body.history) ? body.history : [];

    const session = await getGoogleSession();
    const authStatus = sessionToAuthStatus(session);

    const lower = message.toLowerCase();
    const mentionsCalendar =
      /calendar|meeting|schedule|agenda|event|baje|kal|today|aaj/.test(lower);
    const mentionsYoutube =
      /youtube|channel|video|subscriber|comment|views|title|idea/.test(lower);

    let calendarEvents;
    let youtubeData;

    if (session && authStatus.hasCalendarRead && mentionsCalendar) {
      try {
        calendarEvents = await getTodaysCalendarEvents(session.accessToken, timezone);
      } catch {
        calendarEvents = undefined;
      }
    }

    if (session && authStatus.hasYoutubeRead && mentionsYoutube) {
      try {
        youtubeData = await getYouTubeOverview(session.accessToken);
      } catch {
        youtubeData = undefined;
      }
    }

    const brain = await runUltronChatBrain({
      message,
      history,
      memories,
      timezone,
      nowIso,
      googleConnected: authStatus.connected,
      calendarEvents,
      youtubeData,
    });

    let actionCard: ChatActionCard | undefined;
    let finalReply = brain.reply;

    // Handle Calendar intents
    if (brain.calendarAction?.type === "read_today") {
      if (!session) {
        finalReply = `${brain.reply} Connect your Google account first, Boss, so I can scan your calendar.`;
      } else {
        const events =
          calendarEvents ??
          (await getTodaysCalendarEvents(session.accessToken, timezone).catch(() => []));
        actionCard = { type: "calendar_list", events };
      }
    } else if (brain.calendarAction?.type === "create" && brain.calendarAction.draft) {
      const draft = brain.calendarAction.draft;
      if (!session) {
        actionCard = {
          type: "calendar_pending",
          draft,
          needsUpgrade: true,
        };
        finalReply = `I've queued "${draft.summary}", Boss. Sign in with Google so I can lock it into your calendar.`;
      } else if (!authStatus.hasCalendarWrite) {
        actionCard = {
          type: "calendar_pending",
          draft,
          needsUpgrade: true,
        };
        finalReply = `I've staged "${draft.summary}", Boss. Tap below once to grant Calendar write access and I'll lock it in.`;
      } else {
        const created = await createCalendarEvent(session.accessToken, draft);
        actionCard = {
          type: "calendar_created",
          event: created,
        };
      }
    }

    // Handle YouTube insights + draft suggestions (never auto-posted)
    if (!actionCard && brain.youtubeAction?.type === "overview_and_ideas" && session && youtubeData?.channel) {
      try {
        const suggestions = await generateYouTubeSuggestions({
          channel: youtubeData.channel,
          videos: youtubeData.videos,
          comments: youtubeData.comments,
          memories,
        });
        actionCard = {
          type: "youtube_suggestions",
          ideas: suggestions.ideas,
          titles: suggestions.titles,
          replyDrafts: suggestions.replyDrafts,
        };
      } catch {
        // Keep base brain reply if suggestion generation fails
      }
    }

    return NextResponse.json({
      reply: finalReply,
      extractedMemories: brain.extractedMemories,
      actionCard,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process chat.";
    const status = message.includes("GEMINI_API_KEY") ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
