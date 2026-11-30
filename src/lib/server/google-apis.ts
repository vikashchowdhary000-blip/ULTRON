import type {
  CalendarEventDraft,
  CalendarEventSummary,
  YoutubeChannelStats,
  YoutubeCommentItem,
  YoutubeVideoItem,
} from "../types";

export class GoogleApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = "GoogleApiError";
    this.status = status;
  }
}

async function googleFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    let msg = `Google API error (${res.status})`;
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed.error?.message) msg = parsed.error.message;
    } catch {
      if (errText) msg = `${msg}: ${errText.slice(0, 180)}`;
    }
    throw new GoogleApiError(msg, res.status);
  }

  return (await res.json()) as T;
}

/**
 * Computes RFC3339 start and end of today in the given IANA timezone.
 */
function getDayBoundsIso(timeZone: string, referenceDate = new Date()): {
  timeMin: string;
  timeMax: string;
} {
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const dateStr = fmt.format(referenceDate); // YYYY-MM-DD

    // Find timezone offset at noon UTC for that date
    const offsetFmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    });
    const parts = offsetFmt.formatToParts(referenceDate);
    const tzPart = parts.find((p) => p.type === "timeZoneName")?.value || "GMT+00:00";
    const match = tzPart.match(/GMT([+-]\d{2}:\d{2})/);
    const offset = match ? match[1] : "+00:00";

    return {
      timeMin: `${dateStr}T00:00:00${offset}`,
      timeMax: `${dateStr}T23:59:59${offset}`,
    };
  } catch {
    const start = new Date(referenceDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(referenceDate);
    end.setHours(23, 59, 59, 999);
    return {
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
    };
  }
}

export async function getTodaysCalendarEvents(
  accessToken: string,
  timeZone = "Asia/Kolkata"
): Promise<CalendarEventSummary[]> {
  const { timeMin, timeMax } = getDayBoundsIso(timeZone);
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("timeMin", timeMin);
  url.searchParams.set("timeMax", timeMax);
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("maxResults", "20");

  const data = await googleFetch<{
    items?: Array<{
      id: string;
      summary?: string;
      status?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  }>(url.toString(), accessToken);

  return (data.items || []).map((item) => ({
    id: item.id,
    summary: item.summary || "(Untitled Event)",
    start: item.start?.dateTime || item.start?.date || "",
    end: item.end?.dateTime || item.end?.date || "",
    location: item.location,
    htmlLink: item.htmlLink,
    status: item.status,
  }));
}

export async function createCalendarEvent(
  accessToken: string,
  draft: CalendarEventDraft
): Promise<CalendarEventSummary> {
  const tz = draft.timeZone || "Asia/Kolkata";
  const body = {
    summary: draft.summary,
    description: draft.description || "Scheduled via ULTRON",
    location: draft.location || undefined,
    start: { dateTime: draft.startIso, timeZone: tz },
    end: { dateTime: draft.endIso, timeZone: tz },
  };

  const created = await googleFetch<{
    id: string;
    summary?: string;
    location?: string;
    htmlLink?: string;
    status?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
  }>("https://www.googleapis.com/calendar/v3/calendars/primary/events", accessToken, {
    method: "POST",
    body: JSON.stringify(body),
  });

  return {
    id: created.id,
    summary: created.summary || draft.summary,
    start: created.start?.dateTime || created.start?.date || draft.startIso,
    end: created.end?.dateTime || created.end?.date || draft.endIso,
    location: created.location,
    htmlLink: created.htmlLink,
    status: created.status,
  };
}

export async function getYouTubeOverview(accessToken: string): Promise<{
  channel: YoutubeChannelStats | null;
  videos: YoutubeVideoItem[];
  comments: YoutubeCommentItem[];
}> {
  const channelRes = await googleFetch<{
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
      };
      statistics?: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
      };
      contentDetails?: {
        relatedPlaylists?: { uploads?: string };
      };
    }>;
  }>(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true",
    accessToken
  );

  const ch = channelRes.items?.[0];
  if (!ch) {
    return { channel: null, videos: [], comments: [] };
  }

  const channel: YoutubeChannelStats = {
    id: ch.id,
    title: ch.snippet?.title || "My YouTube Channel",
    customUrl: ch.snippet?.customUrl,
    thumbnail: ch.snippet?.thumbnails?.medium?.url || ch.snippet?.thumbnails?.default?.url,
    subscriberCount: ch.statistics?.subscriberCount || "0",
    viewCount: ch.statistics?.viewCount || "0",
    videoCount: ch.statistics?.videoCount || "0",
  };

  const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads;
  let videoIds: string[] = [];

  if (uploadsPlaylistId) {
    const playlistRes = await googleFetch<{
      items?: Array<{ contentDetails?: { videoId?: string } }>;
    }>(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(
        uploadsPlaylistId
      )}&maxResults=6`,
      accessToken
    );
    videoIds = (playlistRes.items || [])
      .map((i) => i.contentDetails?.videoId)
      .filter((id): id is string => Boolean(id));
  }

  let videos: YoutubeVideoItem[] = [];
  if (videoIds.length > 0) {
    const videosRes = await googleFetch<{
      items?: Array<{
        id: string;
        snippet?: {
          title?: string;
          publishedAt?: string;
          thumbnails?: { medium?: { url?: string } };
        };
        statistics?: {
          viewCount?: string;
          likeCount?: string;
          commentCount?: string;
        };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(
        videoIds.join(",")
      )}`,
      accessToken
    );

    videos = (videosRes.items || []).map((v) => ({
      id: v.id,
      title: v.snippet?.title || "Untitled Video",
      publishedAt: v.snippet?.publishedAt || "",
      thumbnail: v.snippet?.thumbnails?.medium?.url,
      viewCount: v.statistics?.viewCount || "0",
      likeCount: v.statistics?.likeCount || "0",
      commentCount: v.statistics?.commentCount || "0",
    }));
  }

  const videoTitleMap = new Map(videos.map((v) => [v.id, v.title]));
  let comments: YoutubeCommentItem[] = [];

  try {
    const threadsRes = await googleFetch<{
      items?: Array<{
        id: string;
        snippet?: {
          videoId?: string;
          topLevelComment?: {
            id?: string;
            snippet?: {
              authorDisplayName?: string;
              authorProfileImageUrl?: string;
              textDisplay?: string;
              textOriginal?: string;
              likeCount?: number;
              publishedAt?: string;
            };
          };
        };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${encodeURIComponent(
        ch.id
      )}&order=relevance&maxResults=10`,
      accessToken
    );

    comments = (threadsRes.items || []).map((t) => {
      const top = t.snippet?.topLevelComment;
      const vid = t.snippet?.videoId || "";
      return {
        id: top?.id || t.id,
        videoId: vid,
        videoTitle: videoTitleMap.get(vid),
        authorName: top?.snippet?.authorDisplayName || "Viewer",
        authorProfileImageUrl: top?.snippet?.authorProfileImageUrl,
        text: top?.snippet?.textOriginal || top?.snippet?.textDisplay || "",
        likeCount: top?.snippet?.likeCount || 0,
        publishedAt: top?.snippet?.publishedAt || "",
      };
    });
  } catch {
    // Fallback: try fetching comments for the latest video if channel-wide thread query fails
    if (videos[0]) {
      try {
        const vidThreads = await googleFetch<{
          items?: Array<{
            id: string;
            snippet?: {
              topLevelComment?: {
                id?: string;
                snippet?: {
                  authorDisplayName?: string;
                  authorProfileImageUrl?: string;
                  textOriginal?: string;
                  likeCount?: number;
                  publishedAt?: string;
                };
              };
            };
          }>;
        }>(
          `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${encodeURIComponent(
            videos[0].id
          )}&order=relevance&maxResults=8`,
          accessToken
        );
        comments = (vidThreads.items || []).map((t) => {
          const top = t.snippet?.topLevelComment;
          return {
            id: top?.id || t.id,
            videoId: videos[0].id,
            videoTitle: videos[0].title,
            authorName: top?.snippet?.authorDisplayName || "Viewer",
            authorProfileImageUrl: top?.snippet?.authorProfileImageUrl,
            text: top?.snippet?.textOriginal || "",
            likeCount: top?.snippet?.likeCount || 0,
            publishedAt: top?.snippet?.publishedAt || "",
          };
        });
      } catch {
        comments = [];
      }
    }
  }

  return { channel, videos, comments };
}

export async function postYouTubeCommentReply(
  accessToken: string,
  parentId: string,
  textOriginal: string
): Promise<{ id: string; text: string }> {
  const res = await googleFetch<{ id: string; snippet?: { textOriginal?: string } }>(
    "https://www.googleapis.com/youtube/v3/comments?part=snippet",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        snippet: {
          parentId,
          textOriginal,
        },
      }),
    }
  );

  return {
    id: res.id,
    text: res.snippet?.textOriginal || textOriginal,
  };
}
