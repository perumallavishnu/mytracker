import { desc, eq, inArray } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { json, fail } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    const rows = await db.select().from(s.notifications).orderBy(desc(s.notifications.createdAt)).limit(40);
    return json(rows);
  } catch (e) {
    return fail(e);
  }
}

/** Mark read: { ids: string[] } or { all: true }. Delete: { clear: true }. */
export async function PATCH(req: Request) {
  try {
    const db = await getDb();
    const body = (await req.json()) as { ids?: string[]; all?: boolean; clear?: boolean };
    if (body.clear) await db.delete(s.notifications);
    else if (body.all) await db.update(s.notifications).set({ read: true }).where(eq(s.notifications.read, false));
    else if (body.ids?.length) await db.update(s.notifications).set({ read: true }).where(inArray(s.notifications.id, body.ids));
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
