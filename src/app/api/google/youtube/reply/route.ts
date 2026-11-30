import { NextResponse } from "next/server";
import { GoogleApiError, postYouTubeCommentReply } from "@/lib/server/google-apis";
import { getGoogleSession, sessionToAuthStatus } from "@/lib/server/oauth";

export async function POST(request: Request) {
  try {
    const session = await getGoogleSession();
    if (!session) {
      return NextResponse.json({ error: "Google account not connected." }, { status: 401 });
    }

    const status = sessionToAuthStatus(session);
    if (!status.hasYoutubeWrite) {
      return NextResponse.json(
        {
          error: "YouTube write permission required to post comment replies.",
          needsUpgrade: true,
        },
        { status: 403 }
      );
    }

    const body = (await request.json()) as { parentId?: string; text?: string };
    const parentId = (body.parentId || "").trim();
    const text = (body.text || "").trim();

    if (!parentId || !text) {
      return NextResponse.json(
        { error: "parentId and reply text are required." },
        { status: 400 }
      );
    }

    const posted = await postYouTubeCommentReply(session.accessToken, parentId, text);
    return NextResponse.json({ posted });
  } catch (err) {
    const status = err instanceof GoogleApiError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Failed to post YouTube reply.";
    return NextResponse.json({ error: message }, { status });
  }
}
