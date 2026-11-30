import { NextResponse } from "next/server";
import { generateMorningBrief } from "@/lib/server/gemini";
import { getTodaysCalendarEvents, getYouTubeOverview } from "@/lib/server/google-apis";
import { getGoogleSession, sessionToAuthStatus } from "@/lib/server/oauth";
import type { MemoryItem } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      watchlist?: string[];
      memories?: MemoryItem[];
      timezone?: string;
    };

    const watchlist =
      Array.isArray(body.watchlist) && body.watchlist.length > 0
        ? body.watchlist.slice(0, 12)
        : ["NVDA", "AAPL", "TSLA", "RELIANCE.NS", "TCS.NS"];
    const memories = Array.isArray(body.memories) ? body.memories : [];
    const timezone = body.timezone || "Asia/Kolkata";

    const session = await getGoogleSession();
    const authStatus = sessionToAuthStatus(session);

    let calendarSummary = "Google Calendar not connected.";
    let youtubeSummary = "YouTube not connected.";

    if (session) {
      const [eventsResult, ytResult] = await Promise.allSettled([
        authStatus.hasCalendarRead
          ? getTodaysCalendarEvents(session.accessToken, timezone)
          : Promise.resolve(null),
        authStatus.hasYoutubeRead
          ? getYouTubeOverview(session.accessToken)
          : Promise.resolve(null),
      ]);

      if (eventsResult.status === "fulfilled" && eventsResult.value) {
        const evs = eventsResult.value;
        if (evs.length === 0) {
          calendarSummary = "Your calendar is clear today — zero meetings booked.";
        } else {
          calendarSummary = `You have ${evs.length} event${evs.length > 1 ? "s" : ""} today: ${evs
            .slice(0, 4)
            .map((e) => {
              const t = e.start.includes("T")
                ? new Date(e.start).toLocaleTimeString("en-IN", {
                    hour: "numeric",
                    minute: "2-digit",
                    timeZone: timezone,
                  })
                : "All day";
              return `${e.summary} (${t})`;
            })
            .join(", ")}.`;
        }
      } else if (eventsResult.status === "rejected") {
        calendarSummary = "Unable to reach Google Calendar right now.";
      }

      if (ytResult.status === "fulfilled" && ytResult.value?.channel) {
        const ch = ytResult.value.channel;
        const latest = ytResult.value.videos[0];
        youtubeSummary = `YouTube "${ch.title}": ${Number(
          ch.subscriberCount
        ).toLocaleString()} subs, ${Number(ch.viewCount).toLocaleString()} total views${
          latest
            ? `. Latest upload "${latest.title}" has ${Number(
                latest.viewCount
              ).toLocaleString()} views.`
            : "."
        }`;
      } else if (ytResult.status === "rejected") {
        youtubeSummary = "Unable to fetch YouTube stats right now.";
      }
    }

    const brief = await generateMorningBrief({
      watchlist,
      calendarSummary,
      youtubeSummary,
      memories,
      timezone,
      nowIso: new Date().toISOString(),
    });

    return NextResponse.json({
      disclaimer: "General info, not investment advice",
      calendarSummary,
      youtubeSummary,
      marketBrief: brief.marketBrief,
      spokenBrief: brief.spokenBrief,
      sources: brief.sources,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate Morning Brief.";
    const status = message.includes("GEMINI_API_KEY") ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
