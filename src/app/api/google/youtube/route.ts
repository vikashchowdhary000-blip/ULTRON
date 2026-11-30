import { NextResponse } from "next/server";
import { getYouTubeOverview, GoogleApiError } from "@/lib/server/google-apis";
import { getGoogleSession, sessionToAuthStatus } from "@/lib/server/oauth";

export async function GET() {
  try {
    const session = await getGoogleSession();
    if (!session) {
      return NextResponse.json({ error: "Google account not connected." }, { status: 401 });
    }

    const status = sessionToAuthStatus(session);
    if (!status.hasYoutubeRead) {
      return NextResponse.json({ error: "YouTube read scope not granted." }, { status: 403 });
    }

    const overview = await getYouTubeOverview(session.accessToken);
    return NextResponse.json(overview, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const status = err instanceof GoogleApiError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Failed to load YouTube overview.";
    return NextResponse.json({ error: message }, { status });
  }
}
