export type MemoryCategory =
  | "identity"
  | "goal"
  | "preference"
  | "person"
  | "task"
  | "meeting"
  | "other";

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  content: string;
  source: "chat" | "meeting" | "manual";
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
  status?: string;
}

export interface CalendarEventDraft {
  summary: string;
  startIso: string;
  endIso: string;
  description?: string;
  location?: string;
  timeZone?: string;
}

export interface YoutubeChannelStats {
  id: string;
  title: string;
  customUrl?: string;
  thumbnail?: string;
  subscriberCount: string;
  viewCount: string;
  videoCount: string;
}

export interface YoutubeVideoItem {
  id: string;
  title: string;
  publishedAt: string;
  thumbnail?: string;
  viewCount: string;
  likeCount: string;
  commentCount: string;
}

export interface YoutubeCommentItem {
  id: string;
  videoId: string;
  videoTitle?: string;
  authorName: string;
  authorProfileImageUrl?: string;
  text: string;
  likeCount: number;
  publishedAt: string;
}

export interface YoutubeReplyDraft {
  commentId: string;
  authorName: string;
  originalComment: string;
  suggestedReply: string;
  posted?: boolean;
}

export type ChatActionCard =
  | {
      type: "calendar_created";
      event: CalendarEventSummary;
    }
  | {
      type: "calendar_pending";
      draft: CalendarEventDraft;
      needsUpgrade: boolean;
      confirmed?: boolean;
    }
  | {
      type: "calendar_list";
      events: CalendarEventSummary[];
    }
  | {
      type: "youtube_suggestions";
      ideas: string[];
      titles: string[];
      replyDrafts: YoutubeReplyDraft[];
    }
  | {
      type: "meeting_summary";
      title: string;
      summary: string;
      keyDecisions: string[];
      actionItems: string[];
    }
  | {
      type: "morning_brief";
      disclaimer: string;
      calendarSummary: string;
      youtubeSummary: string;
      marketBrief: string;
      sources: Array<{ title: string; uri: string }>;
      generatedAt: string;
    };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  memoriesSaved?: string[];
  actionCard?: ChatActionCard;
}

export interface GoogleAuthStatus {
  connected: boolean;
  email?: string;
  name?: string;
  picture?: string;
  scopes: string[];
  hasCalendarRead: boolean;
  hasCalendarWrite: boolean;
  hasYoutubeRead: boolean;
  hasYoutubeWrite: boolean;
}

export interface ServiceHealth {
  gemini: boolean;
  elevenlabs: boolean;
  googleOAuth: boolean;
  authSecret: boolean;
}
