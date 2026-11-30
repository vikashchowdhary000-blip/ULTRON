import { NextResponse } from "next/server";
import { generateYouTubeSuggestions } from "@/lib/server/gemini";
import { getYouTubeOverview, GoogleApiError } from "@/lib/server/google-apis";
import { getGoogleSession, sessionToAuthStatus } from "@/lib/server/oauth";
import type { MemoryItem } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const session = await getGoogleSession();
    if (!session) {
      return NextResponse.json({ error: "Google account not connected." }, { status: 401 });
    }

    const status = sessionToAuthStatus(session);
    if (!status.hasYoutubeRead) {
      return NextResponse.json({ error: "YouTube read scope not granted." }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as { memories?: MemoryItem[] };
    const memories = Array.isArray(body.memories) ? body.memories : [];

    const overview = await getYouTubeOverview(session.accessToken);
    if (!overview.channel) {
      return NextResponse.json(
        { error: "No YouTube channel found on this Google account." },
        { status: 404 }
      );
    }

    const suggestions = await generateYouTubeSuggestions({
      channel: overview.channel,
      videos: overview.videos,
      comments: overview.comments,
      memories,
    });

    return NextResponse.json(suggestions);
  } catch (err) {
    const status = err instanceof GoogleApiError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Failed to generate YouTube ideas.";
    return NextResponse.json({ error: message }, { status });
  }
}
