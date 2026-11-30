import { NextResponse } from "next/server";

const FREE_TIER_FALLBACK_VOICE_ID = "CwhRBWXzGAHq8TQ4Fs17"; // Roger - Resonant premade voice

async function callElevenLabsStream(apiKey: string, voiceId: string, text: string) {
  const elevenUrl = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    voiceId
  )}/stream?optimize_streaming_latency=3&output_format=mp3_44100_128`;

  return fetch(elevenUrl, {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify({
      text,
      model_id: "eleven_flash_v2_5",
      voice_settings: {
        stability: 0.48,
        similarity_boost: 0.8,
        style: 0.25,
        use_speaker_boost: true,
      },
    }),
  });
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
    const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim();

    if (!apiKey || !voiceId) {
      return NextResponse.json(
        { error: "ELEVENLABS_API_KEY or ELEVENLABS_VOICE_ID is not configured." },
        { status: 503 }
      );
    }

    const body = (await request.json()) as { text?: string };
    const text = (body.text || "").trim();
    if (!text) {
      return NextResponse.json({ error: "Text is required for TTS." }, { status: 400 });
    }

    const clippedText = text.slice(0, 1500);
    let upstream = await callElevenLabsStream(apiKey, voiceId, clippedText);
    let usedFallback = false;

    // Free ElevenLabs plans cannot use Community Library voices via API (returns 402);
    // fall back automatically to a resonant premade voice so streaming audio still works.
    if (upstream.status === 402 && voiceId !== FREE_TIER_FALLBACK_VOICE_ID) {
      upstream = await callElevenLabsStream(apiKey, FREE_TIER_FALLBACK_VOICE_ID, clippedText);
      usedFallback = true;
    }

    if (!upstream.ok || !upstream.body) {
      const errDetail = await upstream.text().catch(() => "");
      return NextResponse.json(
        {
          error: `ElevenLabs TTS failed (${upstream.status}): ${errDetail.slice(0, 200)}`,
        },
        { status: upstream.status || 502 }
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "X-Audio-Stream": usedFallback ? "elevenlabs-premade-fallback" : "elevenlabs",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "TTS streaming error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
