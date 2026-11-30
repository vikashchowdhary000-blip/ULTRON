import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import {
  getGoogleOAuthConfig,
  getGoogleSession,
  getRedirectUri,
  GOOGLE_STATE_COOKIE,
  setGoogleSessionCookie,
} from "@/lib/server/oauth";

export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const stateCookieRaw = cookieStore.get(GOOGLE_STATE_COOKIE)?.value;
  cookieStore.delete(GOOGLE_STATE_COOKIE);

  let expectedState = "";
  let returnTo = "/";
  if (stateCookieRaw) {
    try {
      const parsed = JSON.parse(stateCookieRaw) as { state?: string; returnTo?: string };
      expectedState = parsed.state || "";
      if (parsed.returnTo && parsed.returnTo.startsWith("/")) {
        returnTo = parsed.returnTo;
      }
    } catch {
      // Ignore malformed state cookie
    }
  }

  const origin = request.nextUrl.origin;
  const errorParam = request.nextUrl.searchParams.get("error");
  if (errorParam) {
    return NextResponse.redirect(
      new URL(`${returnTo}?auth_error=${encodeURIComponent(errorParam)}`, origin)
    );
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      new URL(`${returnTo}?auth_error=${encodeURIComponent("Invalid OAuth state")}`, origin)
    );
  }

  const { clientId, clientSecret, configured } = getGoogleOAuthConfig();
  if (!configured) {
    return NextResponse.redirect(
      new URL(`${returnTo}?auth_error=${encodeURIComponent("Google OAuth not configured")}`, origin)
    );
  }

  try {
    const redirectUri = getRedirectUri(request);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      const detail = await tokenRes.text().catch(() => "Token exchange failed");
      return NextResponse.redirect(
        new URL(`${returnTo}?auth_error=${encodeURIComponent(detail.slice(0, 120))}`, origin)
      );
    }

    const tokenData = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };

    const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const userInfo = userInfoRes.ok
      ? ((await userInfoRes.json()) as { email?: string; name?: string; picture?: string })
      : {};

    // Preserve existing refreshToken if incremental auth didn't return a new one
    const existing = await getGoogleSession().catch(() => null);
    const mergedScopes = Array.from(
      new Set([
        ...(existing?.scopes || []),
        ...(tokenData.scope ? tokenData.scope.split(" ") : []),
      ])
    );

    await setGoogleSessionCookie({
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || existing?.refreshToken,
      expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
      scopes: mergedScopes,
      email: userInfo.email || existing?.email,
      name: userInfo.name || existing?.name,
      picture: userInfo.picture || existing?.picture,
    });

    return NextResponse.redirect(new URL(`${returnTo}?auth=connected`, origin));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "OAuth callback failed";
    return NextResponse.redirect(
      new URL(`${returnTo}?auth_error=${encodeURIComponent(msg)}`, origin)
    );
  }
}
