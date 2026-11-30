import { NextResponse } from "next/server";
import { generateMeetingSummary } from "@/lib/server/gemini";
import type { MemoryItem } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      transcript?: string;
      memories?: MemoryItem[];
    };

    const transcript = (body.transcript || "").trim();
    if (transcript.length < 15) {
      return NextResponse.json(
        { error: "Transcript is too short to summarize. Capture a few more words first, Boss." },
        { status: 400 }
      );
    }

    const memories = Array.isArray(body.memories) ? body.memories : [];
    const result = await generateMeetingSummary({ transcript, memories });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to summarize meeting.";
    const status = message.includes("GEMINI_API_KEY") ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
