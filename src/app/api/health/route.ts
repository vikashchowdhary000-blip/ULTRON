import { connection, NextResponse } from "next/server";
import type { ServiceHealth } from "@/lib/types";

export async function GET() {
  await connection();

  const health: ServiceHealth = {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    elevenlabs: Boolean(
      process.env.ELEVENLABS_API_KEY?.trim() && process.env.ELEVENLABS_VOICE_ID?.trim()
    ),
    googleOAuth: Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
    ),
    authSecret: Boolean(
      process.env.AUTH_SECRET?.trim() && process.env.AUTH_SECRET.trim().length >= 16
    ),
  };

  return NextResponse.json(health, { headers: { "Cache-Control": "no-store" } });
}
