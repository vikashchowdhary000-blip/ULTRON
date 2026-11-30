import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import type { GoogleAuthStatus } from "../types";
import { decryptPayload, encryptPayload } from "./crypto";

export const GOOGLE_SESSION_COOKIE = "ultron_google_session";
export const GOOGLE_STATE_COOKIE = "ultron_google_oauth_state";

export const READ_ONLY_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/calendar.readonly",
];

export const CALENDAR_WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.events";
export const YOUTUBE_WRITE_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";

export interface GoogleSessionData {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  scopes: string[];
  email?: string;
  name?: string;
  picture?: string;
}

export function getGoogleOAuthConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

export function getRedirectUri(request: NextRequest): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) {
    return `${explicit.replace(/\/+$/, "")}/api/auth/google/callback`;
  }
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}/api/auth/google/callback`;
  }
  return `${request.nextUrl.origin}/api/auth/google/callback`;
}

export function buildGoogleAuthUrl(params: {
  redirectUri: string;
  state: string;
  upgrade?: "calendar" | "youtube" | null;
}): string {
  const { clientId } = getGoogleOAuthConfig();
  const scopes = [...READ_ONLY_SCOPES];
  if (params.upgrade === "calendar") {
    scopes.push(CALENDAR_WRITE_SCOPE);
  } else if (params.upgrade === "youtube") {
    scopes.push(YOUTUBE_WRITE_SCOPE);
  }

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("prompt", params.upgrade ? "consent" : "select_account consent");
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function setGoogleSessionCookie(session: GoogleSessionData): Promise<void> {
  const cookieStore = await cookies();
  const sealed = encryptPayload(session);
  cookieStore.set(GOOGLE_SESSION_COOKIE, sealed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  });
}

export async function clearGoogleSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(GOOGLE_SESSION_COOKIE);
}

async function refreshAccessToken(session: GoogleSessionData): Promise<GoogleSessionData | null> {
  if (!session.refreshToken) return null;
  const { clientId, clientSecret, configured } = getGoogleOAuthConfig();
  if (!configured) return null;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: session.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    access_token: string;
    expires_in?: number;
    scope?: string;
  };

  const updated: GoogleSessionData = {
    ...session,
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    scopes: data.scope ? data.scope.split(" ") : session.scopes,
  };

  try {
    await setGoogleSessionCookie(updated);
  } catch {
    // Ignore cookie write failures in contexts where response headers are immutable
  }

  return updated;
}

export async function getGoogleSession(): Promise<GoogleSessionData | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(GOOGLE_SESSION_COOKIE)?.value;
  if (!raw) return null;

  const session = decryptPayload<GoogleSessionData>(raw);
  if (!session || !session.accessToken) return null;

  // Refresh 90 seconds before expiration
  if (session.expiresAt - 90_000 <= Date.now()) {
    const refreshed = await refreshAccessToken(session);
    return refreshed ?? null;
  }

  return session;
}

export function sessionToAuthStatus(session: GoogleSessionData | null): GoogleAuthStatus {
  if (!session) {
    return {
      connected: false,
      scopes: [],
      hasCalendarRead: false,
      hasCalendarWrite: false,
      hasYoutubeRead: false,
      hasYoutubeWrite: false,
    };
  }

  const scopes = session.scopes || [];
  const hasCalendarWrite =
    scopes.includes(CALENDAR_WRITE_SCOPE) ||
    scopes.includes("https://www.googleapis.com/auth/calendar");
  const hasCalendarRead =
    hasCalendarWrite || scopes.includes("https://www.googleapis.com/auth/calendar.readonly");
  const hasYoutubeWrite = scopes.includes(YOUTUBE_WRITE_SCOPE);
  const hasYoutubeRead =
    hasYoutubeWrite || scopes.includes("https://www.googleapis.com/auth/youtube.readonly");

  return {
    connected: true,
    email: session.email,
    name: session.name,
    picture: session.picture,
    scopes,
    hasCalendarRead,
    hasCalendarWrite,
    hasYoutubeRead,
    hasYoutubeWrite,
  };
}
