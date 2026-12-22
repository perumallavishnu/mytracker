import { getDb, schema as s } from "@/lib/db";
import { json, fail } from "@/lib/server/http";

const MAX = 4 * 1024 * 1024;
const TYPES = ["image/webp", "image/jpeg", "image/png", "image/gif", "image/svg+xml"];

/** Upload an image for the vision board. The client resizes to ≤ 1600 px WebP first. */
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "No file" }, 400);
    if (!TYPES.includes(file.type)) return json({ error: "Use a PNG, JPEG, WebP or GIF image." }, 415);
    if (file.size > MAX) return json({ error: "Images must be under 4 MB after compression." }, 413);
    const id = crypto.randomUUID();
    const db = await getDb();
    await db.insert(s.assets).values({
      id,
      mime: file.type,
      size: file.size,
      width: Number(form.get("width")) || null,
      height: Number(form.get("height")) || null,
      data: Buffer.from(await file.arrayBuffer()),
    });
    return json({ id, url: `/api/assets/${id}` }, 201);
  } catch (e) {
    return fail(e);
  }
}
