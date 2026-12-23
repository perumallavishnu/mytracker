import { replanSoon } from "@/lib/server/planner";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { registry, pick } from "@/lib/server/crud";
import { ensureSettings } from "@/lib/server/seed";
import { json, fail } from "@/lib/server/http";

const key = (entry: (typeof registry)[string], id: string) => (entry.pk.columnType === "PgInteger" ? Number(id) : id);

export async function PATCH(req: Request, ctx: RouteContext<"/api/data/[resource]/[id]">) {
  const { resource, id } = await ctx.params;
  const entry = registry[resource];
  if (!entry) return json({ error: `Unknown resource ${resource}` }, 404);
  try {
    const db = await getDb();
    const patch = pick(entry, await req.json(), "update") as Record<string, unknown>;
    entry.before?.(patch);
    const rows = await db.update(entry.table).set(patch).where(eq(entry.pk, key(entry, id))).returning();
    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return json({ error: "Not found" }, 404);
    if (entry.after) await entry.after(db, row, (await ensureSettings(db)).timezone);
    replanSoon(db, resource);
    return json(row);
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/data/[resource]/[id]">) {
  const { resource, id } = await ctx.params;
  const entry = registry[resource];
  if (!entry || resource === "settings") return json({ error: "Not allowed" }, 404);
  try {
    const db = await getDb();
    await db.delete(entry.table).where(eq(entry.pk, key(entry, id)));
    replanSoon(db, resource);
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
