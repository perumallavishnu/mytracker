import { eq } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";

export async function GET(_req: Request, ctx: RouteContext<"/api/assets/[id]">) {
  const { id } = await ctx.params;
  const db = await getDb();
  const [row] = await db.select().from(s.assets).where(eq(s.assets.id, id));
  if (!row) return new Response("Not found", { status: 404 });
  const body = row.data instanceof Uint8Array ? row.data : Buffer.from(row.data as unknown as string, "hex");
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      ...(row.mime === "image/svg+xml" ? { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } : {}),
    },
  });
}
