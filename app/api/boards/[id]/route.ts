import { and, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { json, fail } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: RouteContext<"/api/boards/[id]">) {
  const { id } = await ctx.params;
  const db = await getDb();
  const [row] = await db.select().from(s.boards).where(eq(s.boards.id, id));
  if (!row) return json({ error: "Board not found" }, 404);
  return json(row);
}

/** Save the whole board document. `version` guards against an older tab overwriting a newer save. */
export async function PUT(req: Request, ctx: RouteContext<"/api/boards/[id]">) {
  const { id } = await ctx.params;
  try {
    const { doc, version } = (await req.json()) as { doc: { items: unknown[] }; version: number };
    const db = await getDb();
    const rows = await db
      .update(s.boards)
      .set({ doc, version: version + 1, updatedAt: new Date().toISOString() })
      .where(and(eq(s.boards.id, id), eq(s.boards.version, version)))
      .returning({ version: s.boards.version });
    if (!rows.length) {
      const [cur] = await db.select().from(s.boards).where(eq(s.boards.id, id));
      return json({ error: "conflict", current: cur }, 409);
    }
    return json({ version: rows[0].version });
  } catch (e) {
    return fail(e);
  }
}
