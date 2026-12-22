import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "lb_session";

function secret() {
  const s = process.env.AUTH_SECRET || process.env.APP_PASSWORD || "lifeboard-dev-secret";
  return new TextEncoder().encode(s);
}

export const authEnabled = () => Boolean(process.env.APP_PASSWORD);

export async function createSession(): Promise<string> {
  return new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("90d")
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<boolean> {
  if (!authEnabled()) return true;
  if (!token) return false;
  try {
    await jwtVerify(token, secret());
    return true;
  } catch {
    return false;
  }
}

/** Constant-time string compare. */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
