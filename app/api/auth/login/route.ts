import { cookies } from "next/headers";
import { createSession, safeEqual, SESSION_COOKIE } from "@/lib/server/auth";
import { json } from "@/lib/server/http";

const attempts = new Map<string, { n: number; until: number }>();

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  const a = attempts.get(ip);
  if (a && a.until > Date.now()) return json({ error: "Too many attempts. Wait a minute and try again." }, 429);
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  const expected = process.env.APP_PASSWORD;
  if (expected && (!password || !safeEqual(password, expected))) {
    const n = (a?.n ?? 0) + 1;
    attempts.set(ip, { n, until: n >= 5 ? Date.now() + 60000 : 0 });
    return json({ error: "That passcode doesn't match." }, 401);
  }
  attempts.delete(ip);
  (await cookies()).set(SESSION_COOKIE, await createSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  });
  return json({ ok: true });
}
