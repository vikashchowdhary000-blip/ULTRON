import { NextResponse } from "next/server";
import { getGoogleSession, sessionToAuthStatus } from "@/lib/server/oauth";

export async function GET() {
  try {
    const session = await getGoogleSession();
    return NextResponse.json(sessionToAuthStatus(session), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(sessionToAuthStatus(null), {
      headers: { "Cache-Control": "no-store" },
    });
  }
}
