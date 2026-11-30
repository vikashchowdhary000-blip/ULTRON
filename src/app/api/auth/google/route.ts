import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import {
  buildGoogleAuthUrl,
  getGoogleOAuthConfig,
  getRedirectUri,
  GOOGLE_STATE_COOKIE,
} from "@/lib/server/oauth";

export async function GET(request: NextRequest) {
  const returnTo = request.nextUrl.searchParams.get("returnTo") || "/";
  const safeReturnTo = returnTo.startsWith("/") ? returnTo : "/";

  const { configured } = getGoogleOAuthConfig();
  const hasAuthSecret = Boolean(
    process.env.AUTH_SECRET?.trim() && process.env.AUTH_SECRET.trim().length >= 16
  );

  if (!configured || !hasAuthSecret) {
    const missing: string[] = [];
    if (!process.env.GOOGLE_CLIENT_ID?.trim()) missing.push("GOOGLE_CLIENT_ID");
    if (!process.env.GOOGLE_CLIENT_SECRET?.trim()) missing.push("GOOGLE_CLIENT_SECRET");
    if (!hasAuthSecret) missing.push("AUTH_SECRET");
    const msg = `Missing ${missing.join(", ")} in .env.local`;
    return NextResponse.redirect(
      new URL(`${safeReturnTo}?auth_error=${encodeURIComponent(msg)}`, request.nextUrl.origin)
    );
  }

  const upgradeParam = request.nextUrl.searchParams.get("upgrade");
  const upgrade =
    upgradeParam === "calendar" || upgradeParam === "youtube" ? upgradeParam : null;

  const state = crypto.randomBytes(24).toString("hex");
  const redirectUri = getRedirectUri(request);
  const authUrl = buildGoogleAuthUrl({ redirectUri, state, upgrade });

  const cookieStore = await cookies();
  cookieStore.set(
    GOOGLE_STATE_COOKIE,
    JSON.stringify({ state, returnTo: safeReturnTo }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 10,
    }
  );

  return NextResponse.redirect(authUrl);
}
