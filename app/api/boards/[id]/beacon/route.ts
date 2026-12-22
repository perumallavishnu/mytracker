import { and, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";

/** Last-chance save from navigator.sendBeacon when the tab closes. */
export async function POST(req: Request, ctx: RouteContext<"/api/boards/[id]/beacon">) {
  const { id } = await ctx.params;
  try {
    const { doc, version } = JSON.parse(await req.text()) as { doc: { items: unknown[] }; version: number };
    const db = await getDb();
    await db.update(s.boards).set({ doc, version: version + 1, updatedAt: new Date().toISOString() }).where(and(eq(s.boards.id, id), eq(s.boards.version, version)));
  } catch {}
  return new Response(null, { status: 204 });
}
