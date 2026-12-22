import { get } from "@/lib/db";
import { handleError, json } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const row = get<{ artwork_blob: Uint8Array | null; artwork_mime: string | null }>(
      "SELECT artwork_blob, artwork_mime FROM songs WHERE id = ?",
      Number(id)
    );
    if (!row || !row.artwork_blob) return json({ error: "No artwork" }, 404);
    const bytes = row.artwork_blob instanceof Uint8Array ? row.artwork_blob.slice() : new Uint8Array(row.artwork_blob as ArrayBuffer);
    return new Response(bytes, {
      status: 200,
      headers: {
        "content-type": row.artwork_mime || "image/png",
        "cache-control": "public, max-age=3600",
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
