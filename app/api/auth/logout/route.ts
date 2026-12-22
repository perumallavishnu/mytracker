import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/server/auth";
import { json } from "@/lib/server/http";

export async function POST() {
  (await cookies()).delete(SESSION_COOKIE);
  return json({ ok: true });
}
