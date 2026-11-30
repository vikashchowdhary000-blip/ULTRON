import { NextResponse, type NextRequest } from "next/server";
import {
  createCalendarEvent,
  getTodaysCalendarEvents,
  GoogleApiError,
} from "@/lib/server/google-apis";
import { getGoogleSession, sessionToAuthStatus } from "@/lib/server/oauth";
import type { CalendarEventDraft } from "@/lib/types";

export async function GET(request: NextRequest) {
  try {
    const session = await getGoogleSession();
    if (!session) {
      return NextResponse.json({ error: "Google account not connected." }, { status: 401 });
    }

    const status = sessionToAuthStatus(session);
    if (!status.hasCalendarRead) {
      return NextResponse.json({ error: "Calendar read scope not granted." }, { status: 403 });
    }

    const timezone = request.nextUrl.searchParams.get("tz") || "Asia/Kolkata";
    const events = await getTodaysCalendarEvents(session.accessToken, timezone);
    return NextResponse.json({ events }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const status = err instanceof GoogleApiError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Failed to fetch calendar events.";
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getGoogleSession();
    if (!session) {
      return NextResponse.json({ error: "Google account not connected." }, { status: 401 });
    }

    const status = sessionToAuthStatus(session);
    if (!status.hasCalendarWrite) {
      return NextResponse.json(
        {
          error: "Calendar write scope required. Grant write access first.",
          needsUpgrade: true,
        },
        { status: 403 }
      );
    }

    const body = (await request.json()) as CalendarEventDraft;
    if (!body.summary || !body.startIso || !body.endIso) {
      return NextResponse.json(
        { error: "summary, startIso, and endIso are required." },
        { status: 400 }
      );
    }

    const event = await createCalendarEvent(session.accessToken, body);
    return NextResponse.json({ event });
  } catch (err) {
    const status = err instanceof GoogleApiError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Failed to create calendar event.";
    return NextResponse.json({ error: message }, { status });
  }
}
