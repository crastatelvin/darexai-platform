import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

/**
 * DEV-ONLY demo login. Hard-disabled in production.
 * Creates (or signs into) a seeded demo workspace through Better Auth so
 * the cookie/session flow exercised locally is the real production flow.
 */
export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Demo login is disabled in production. Use Google or email sign-in." },
      { status: 403 },
    );
  }

  const email = "demo@darexai.local";
  const password = "DemoPass123!demo";
  const name = "Demo Business Owner";

  try {
    const signUpRes = await auth.api.signUpEmail({
      body: { email, password, name },
      asResponse: true,
      headers: request.headers,
    });
    if (signUpRes.ok) return signUpRes;

    // User likely exists already — sign in instead.
    const signInRes = await auth.api.signInEmail({
      body: { email, password },
      asResponse: true,
      headers: request.headers,
    });
    if (signInRes.ok) return signInRes;

    const text = await signInRes.text().catch(() => "");
    logger.warn({ status: signInRes.status, body: text.slice(0, 200) }, "Demo sign-in failed");
    return NextResponse.json({ error: "Demo login failed" }, { status: 401 });
  } catch (err) {
    logger.error({ err }, "Demo login error");
    return NextResponse.json({ error: "Demo login failed" }, { status: 500 });
  }
}
