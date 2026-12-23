import { replanSoon } from "@/lib/server/planner";
import { getDb } from "@/lib/db";
import { registry, pick } from "@/lib/server/crud";
import { ensureSettings } from "@/lib/server/seed";
import { json, fail } from "@/lib/server/http";

/** Create one row (or upsert with ?upsert=1). */
export async function POST(req: Request, ctx: RouteContext<"/api/data/[resource]">) {
  const { resource } = await ctx.params;
  const entry = registry[resource];
  if (!entry) return json({ error: `Unknown resource ${resource}` }, 404);
  try {
    const db = await getDb();
    const body = await req.json();
    const values = pick(entry, body, "insert");
    entry.before?.(values as Record<string, unknown>);
    const upsert = new URL(req.url).searchParams.get("upsert") === "1";
    const q = db.insert(entry.table).values(values);
    const rows = upsert
      ? await q.onConflictDoUpdate({ target: entry.pk, set: pick(entry, body, "update") }).returning()
      : await q.returning();
    const row = rows[0] as Record<string, unknown>;
    if (entry.after) {
      const settings = await ensureSettings(db);
      await entry.after(db, row, settings.timezone);
    }
    replanSoon(db, resource);
    return json(row, 201);
  } catch (e) {
    return fail(e);
  }
}
