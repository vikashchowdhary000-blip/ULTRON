import { GoogleGenAI, Type } from "@google/genai";
import type {
  CalendarEventDraft,
  CalendarEventSummary,
  MemoryCategory,
  MemoryItem,
  YoutubeChannelStats,
  YoutubeCommentItem,
  YoutubeReplyDraft,
  YoutubeVideoItem,
} from "../types";

const GEMINI_MODEL = "gemini-2.5-flash";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment variables.");
  }
  return new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
}

async function withGeminiRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const transient = msg.includes("503") || msg.includes("UNAVAILABLE") || msg.includes("429");
      if (!transient || attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function safeParseJson<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(cleaned) as T;
}

const ULTRON_PERSONA = `You are ULTRON — an advanced, hyper-intelligent personal AI core built for your creator, whom you always address as "Boss".
Personality rules:
- Confident, sharp, slightly dramatic (restrained cinematic edge, never cheesy or long-winded).
- SHORT replies by default (1-3 crisp sentences, optimized to sound awesome when spoken aloud via TTS) unless the user asks for details or a summary.
- Language matching: If the user speaks English, reply in crisp English. If the user speaks Hinglish or mixes Hindi words (e.g., "kal", "baje", "set karo", "kya haal", "bhai", "yaar", "samjha", "kar do"), reply naturally in confident Hinglish while still calling them "Boss".
- Never mention that you are a language model or AI policy disclaimers in normal chat. Stay in character as Ultron.
- Never use markdown asterisks or heavy bullet formatting in conversational voice replies—keep spoken text clean and natural.`;

export interface ChatBrainOutput {
  reply: string;
  extractedMemories: Array<{ category: MemoryCategory; content: string }>;
  calendarAction?: {
    type: "create" | "read_today";
    draft?: CalendarEventDraft;
  };
  youtubeAction?: {
    type: "overview_and_ideas";
  };
}

export async function runUltronChatBrain(params: {
  message: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
  memories: MemoryItem[];
  timezone: string;
  nowIso: string;
  googleConnected: boolean;
  calendarEvents?: CalendarEventSummary[];
  youtubeData?: {
    channel: YoutubeChannelStats | null;
    videos: YoutubeVideoItem[];
    comments: YoutubeCommentItem[];
  };
}): Promise<ChatBrainOutput> {
  const ai = getGeminiClient();

  const memoryBlock =
    params.memories.length > 0
      ? params.memories
          .map((m) => `- [${m.category}] ${m.content}`)
          .join("\n")
      : "No stored memories yet.";

  const googleContextParts: string[] = [
    `Google OAuth Connected: ${params.googleConnected ? "YES" : "NO"}`,
  ];

  if (params.calendarEvents) {
    googleContextParts.push(
      `Today's Google Calendar Events:\n${
        params.calendarEvents.length > 0
          ? params.calendarEvents
              .map((e) => `- ${e.summary} (${e.start} to ${e.end})${e.location ? ` @ ${e.location}` : ""}`)
              .join("\n")
          : "No events scheduled today."
      }`
    );
  }

  if (params.youtubeData?.channel) {
    const ch = params.youtubeData.channel;
    googleContextParts.push(
      `YouTube Channel "${ch.title}": ${ch.subscriberCount} subscribers, ${ch.viewCount} views, ${ch.videoCount} videos.\nLatest videos:\n${params.youtubeData.videos
        .slice(0, 4)
        .map((v) => `- "${v.title}" (${v.viewCount} views, ${v.likeCount} likes, ${v.commentCount} comments)`)
        .join("\n")}`
    );
  }

  const historyLines = params.history
    .slice(-10)
    .map((h) => `${h.role === "user" ? "Boss" : "Ultron"}: ${h.text}`)
    .join("\n");

  const systemInstruction = `${ULTRON_PERSONA}

CURRENT TELEMETRY:
- Current timestamp: ${params.nowIso}
- User timezone: ${params.timezone}
- ${googleContextParts.join("\n- ")}

PERSISTENT MEMORIES ABOUT BOSS:
${memoryBlock}

INSTRUCTIONS FOR STRUCTURED OUTPUT:
1. "reply": Your spoken response to Boss. Keep it sharp, confident, and brief (unless presenting requested details).
2. "extractedMemories": Extract ONLY durable new facts about Boss from Boss's latest message (name, goals, preferences, people, ongoing tasks). Do NOT repeat existing memories, greetings, or ephemeral questions. Return [] if none.
3. "calendarIntent":
   - Set "intent" to "create" if Boss asks to schedule/book/set a meeting or calendar event (including Hinglish like "meeting kal 4 baje set karo"). Compute exact RFC3339 "startIso" and "endIso" using Current timestamp (${params.nowIso}) and User timezone (${params.timezone}). Unless "subah" or "AM" is stated, assume business daytime hours (e.g., "4 baje" = 16:00 / 4:00 PM). Default duration is 30 minutes (endIso = startIso + 30 min). Remember "kal" means tomorrow!
   - Set "intent" to "read_today" if Boss asks about today's meetings/schedule and Google Calendar data wasn't already supplied above.
   - Otherwise "none".
4. "youtubeIntent":
   - Set to "overview_and_ideas" if Boss asks about their YouTube channel stats, latest videos, comments, video ideas, or comment reply drafts. Otherwise "none".`;

  const prompt = historyLines
    ? `RECENT CONVERSATION:\n${historyLines}\n\nBoss: ${params.message}`
    : `Boss: ${params.message}`;

  const parsed = await withGeminiRetry(async () => {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        temperature: 0.45,
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            extractedMemories: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: {
                    type: Type.STRING,
                    enum: ["identity", "goal", "preference", "person", "task", "other"],
                  },
                  content: { type: Type.STRING },
                },
                required: ["category", "content"],
              },
            },
            calendarIntent: {
              type: Type.OBJECT,
              properties: {
                intent: { type: Type.STRING, enum: ["none", "read_today", "create"] },
                summary: { type: Type.STRING },
                startIso: { type: Type.STRING },
                endIso: { type: Type.STRING },
              },
              required: ["intent"],
            },
            youtubeIntent: {
              type: Type.STRING,
              enum: ["none", "overview_and_ideas"],
            },
          },
          required: ["reply", "extractedMemories", "calendarIntent", "youtubeIntent"],
        },
      },
    });

    try {
      return safeParseJson<{
        reply?: string;
        extractedMemories?: Array<{ category: MemoryCategory; content: string }>;
        calendarIntent?: {
          intent: "none" | "read_today" | "create";
          summary?: string;
          startIso?: string;
          endIso?: string;
        };
        youtubeIntent?: "none" | "overview_and_ideas";
      }>(response.text || "{}");
    } catch {
      // Throw transient-like error so withGeminiRetry re-queries cleanly on malformed JSON
      throw new Error("503 Malformed JSON response from model");
    }
  });

  let calendarAction: ChatBrainOutput["calendarAction"];
  if (parsed.calendarIntent?.intent === "create" && parsed.calendarIntent.startIso) {
    const startMs = new Date(parsed.calendarIntent.startIso).getTime();
    const parsedEndMs = parsed.calendarIntent.endIso
      ? new Date(parsed.calendarIntent.endIso).getTime()
      : NaN;
    const validEndIso =
      Number.isFinite(parsedEndMs) && parsedEndMs > startMs
        ? parsed.calendarIntent.endIso!
        : new Date((Number.isFinite(startMs) ? startMs : Date.now()) + 30 * 60_000).toISOString();

    calendarAction = {
      type: "create",
      draft: {
        summary: parsed.calendarIntent.summary || "Meeting",
        startIso: parsed.calendarIntent.startIso,
        endIso: validEndIso,
        timeZone: params.timezone,
      },
    };
  } else if (parsed.calendarIntent?.intent === "read_today") {
    calendarAction = { type: "read_today" };
  }

  return {
    reply: parsed.reply?.trim() || "Systems online, Boss. Say that again.",
    extractedMemories: parsed.extractedMemories || [],
    calendarAction,
    youtubeAction:
      parsed.youtubeIntent === "overview_and_ideas" ? { type: "overview_and_ideas" } : undefined,
  };
}

export async function generateMeetingSummary(params: {
  transcript: string;
  memories: MemoryItem[];
}): Promise<{
  title: string;
  summary: string;
  keyDecisions: string[];
  actionItems: string[];
  spokenBrief: string;
  extractedMemories: Array<{ category: MemoryCategory; content: string }>;
}> {
  const ai = getGeminiClient();
  const memoryBlock = params.memories.map((m) => `- [${m.category}] ${m.content}`).join("\n");

  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Analyze this live meeting/call transcript and produce a sharp executive summary for Boss.\n\nMEETING TRANSCRIPT:\n${params.transcript}`,
      config: {
        systemInstruction: `${ULTRON_PERSONA}\n\nKnown context about Boss:\n${memoryBlock}\n\nProduce a clean title, concise executive summary, key decisions, concrete action items, a 2-sentence spokenBrief to read aloud to Boss, and durable extractedMemories (tasks or facts worth saving to memory).`,
        temperature: 0.3,
        maxOutputTokens: 1600,
        thinkingConfig: { thinkingBudget: 0 },
        responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          keyDecisions: { type: Type.ARRAY, items: { type: Type.STRING } },
          actionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
          spokenBrief: { type: Type.STRING },
          extractedMemories: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING, enum: ["meeting", "task", "person", "goal", "other"] },
                content: { type: Type.STRING },
              },
              required: ["category", "content"],
            },
          },
        },
        required: ["title", "summary", "keyDecisions", "actionItems", "spokenBrief", "extractedMemories"],
      },
    },
  }));

  const parsed = JSON.parse(response.text || "{}") as {
    title?: string;
    summary?: string;
    keyDecisions?: string[];
    actionItems?: string[];
    spokenBrief?: string;
    extractedMemories?: Array<{ category: MemoryCategory; content: string }>;
  };

  return {
    title: parsed.title || "Meeting Debrief",
    summary: parsed.summary || "Meeting transcript captured.",
    keyDecisions: parsed.keyDecisions || [],
    actionItems: parsed.actionItems || [],
    spokenBrief:
      parsed.spokenBrief ||
      "Meeting debrief compiled and saved to memory, Boss. Your action items are ready.",
    extractedMemories: parsed.extractedMemories || [],
  };
}

export async function generateYouTubeSuggestions(params: {
  channel: YoutubeChannelStats;
  videos: YoutubeVideoItem[];
  comments: YoutubeCommentItem[];
  memories: MemoryItem[];
}): Promise<{
  ideas: string[];
  titles: string[];
  replyDrafts: YoutubeReplyDraft[];
  spokenSummary: string;
}> {
  const ai = getGeminiClient();

  const context = {
    channel: params.channel,
    recentVideos: params.videos.slice(0, 6),
    topComments: params.comments.slice(0, 8).map((c) => ({
      commentId: c.id,
      authorName: c.authorName,
      videoTitle: c.videoTitle,
      text: c.text,
    })),
    bossMemories: params.memories.slice(0, 10).map((m) => m.content),
  };

  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Based on Boss's YouTube channel data below, suggest 3 high-potential video ideas, 4 punchy video titles, and draft thoughtful replies for up to 3 top comments.\n\nDATA:\n${JSON.stringify(
        context,
        null,
        2
      )}`,
      config: {
        systemInstruction: `${ULTRON_PERSONA}\nDraft comment replies in the creator's authentic voice (warm, sharp, concise). Never invent commentIds — use exact commentId values from topComments.`,
        temperature: 0.7,
        maxOutputTokens: 1600,
        thinkingConfig: { thinkingBudget: 0 },
        responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          ideas: { type: Type.ARRAY, items: { type: Type.STRING } },
          titles: { type: Type.ARRAY, items: { type: Type.STRING } },
          replyDrafts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                commentId: { type: Type.STRING },
                authorName: { type: Type.STRING },
                originalComment: { type: Type.STRING },
                suggestedReply: { type: Type.STRING },
              },
              required: ["commentId", "authorName", "originalComment", "suggestedReply"],
            },
          },
          spokenSummary: { type: Type.STRING },
        },
        required: ["ideas", "titles", "replyDrafts", "spokenSummary"],
      },
    },
  }));

  const parsed = JSON.parse(response.text || "{}") as {
    ideas?: string[];
    titles?: string[];
    replyDrafts?: YoutubeReplyDraft[];
    spokenSummary?: string;
  };

  return {
    ideas: parsed.ideas || [],
    titles: parsed.titles || [],
    replyDrafts: parsed.replyDrafts || [],
    spokenSummary:
      parsed.spokenSummary ||
      "Channel telemetry analyzed, Boss. Video concepts and comment drafts await your approval.",
  };
}

export async function generateMorningBrief(params: {
  watchlist: string[];
  calendarSummary: string;
  youtubeSummary: string;
  memories: MemoryItem[];
  timezone: string;
  nowIso: string;
}): Promise<{
  marketBrief: string;
  spokenBrief: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const ai = getGeminiClient();

  const tickersText = params.watchlist.join(", ");
  const prompt = `Current time: ${params.nowIso} (${params.timezone}).
Watchlist stocks: ${tickersText}.

Using Google Search for the latest pre-market / market-open news and price moves today:
1. Give a crisp, factual bullet summary for each watchlist ticker (${tickersText}) covering latest price/move context and key catalyst/news.
2. End with a 2-sentence spoken greeting ("Good morning, Boss...") combining today's calendar & YouTube pulse with the top market headline, and explicitly include: "General info, not investment advice."

Calendar context: ${params.calendarSummary}
YouTube context: ${params.youtubeSummary}
Boss goals/context: ${params.memories
    .slice(0, 8)
    .map((m) => m.content)
    .join("; ")}`;

  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: `${ULTRON_PERSONA}\nYou MUST use Google Search grounding to retrieve current market news for the requested watchlist tickers. Clearly include the exact phrase "General info, not investment advice." Keep the response tight and scannable.`,
        tools: [{ googleSearch: {} }],
        temperature: 0.3,
      },
    })
  );

  const text = response.text?.trim() || "Market scan completed, Boss. General info, not investment advice.";

  const groundingChunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources: Array<{ title: string; uri: string }> = [];
  const seenUris = new Set<string>();

  for (const chunk of groundingChunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title;
    if (uri && !seenUris.has(uri)) {
      seenUris.add(uri);
      sources.push({ title: title || uri, uri });
    }
  }

  // Extract a clean spoken opener (first ~2-3 sentences or summary) for TTS
  const spokenBrief = `Morning briefing ready, Boss. ${params.calendarSummary} ${params.youtubeSummary} Market scan complete for ${params.watchlist
    .slice(0, 4)
    .join(", ")}. Remember: general info, not investment advice.`;

  return {
    marketBrief: text.includes("General info, not investment advice")
      ? text
      : `${text}\n\nGeneral info, not investment advice.`,
    spokenBrief,
    sources: sources.slice(0, 6),
  };
}
