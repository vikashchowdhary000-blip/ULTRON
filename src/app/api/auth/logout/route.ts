import { NextResponse } from "next/server";
import { clearGoogleSessionCookie } from "@/lib/server/oauth";

export async function POST() {
  await clearGoogleSessionCookie();
  return NextResponse.json({ disconnected: true });
}
