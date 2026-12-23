import { get } from "@/lib/db";
import { handleError, json } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

/** Convert the stored artwork (bytea hex string from Supabase, or bytes) into a byte array. */
function toBytes(blob: unknown): Uint8Array<ArrayBuffer> | null {
  if (blob instanceof Uint8Array) {
    const out = new Uint8Array(blob.byteLength);
    out.set(blob);
    return out;
  }
  if (typeof blob === "string") {
    // Postgres bytea arrives from Supabase as a hex string like \x89504e47...
    const hex = blob.startsWith("\\x") ? blob.slice(2) : blob;
    const buf = Buffer.from(hex, "hex");
    const out = new Uint8Array(buf.byteLength);
    out.set(buf);
    return out;
  }
  if (blob instanceof ArrayBuffer) return new Uint8Array(blob);
  return null;
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const row = await get<{ artwork_blob: unknown; artwork_mime: string | null }>(
      "SELECT artwork_blob, artwork_mime FROM songs WHERE id = ?",
      Number(id)
    );
    if (!row || !row.artwork_blob) return json({ error: "No artwork" }, 404);
    const bytes = toBytes(row.artwork_blob);
    if (!bytes) return json({ error: "No artwork" }, 404);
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
