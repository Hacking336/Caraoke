import { requireUser } from "@/lib/auth";
import { get, insertReturningId } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { getPlaylistsWithSongs } from "@/lib/playlists";

export async function GET() {
  try {
    const user = await requireUser();
    return json({ playlists: await getPlaylistsWithSongs(user.id) });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(req);
    const name = str(body.name, 60);
    if (name.length < 1) throw new ApiError(400, "Playlist name is required.");
    const countRow = await get<{ c: number }>("SELECT COUNT(*) AS c FROM playlists WHERE user_id = ?", user.id);
    const count = Number(countRow?.c ?? 0);
    if (count >= 30) throw new ApiError(409, "You can keep up to 30 playlists.");
    const dup = await get<{ id: number }>("SELECT id FROM playlists WHERE user_id = ? AND lower(name) = lower(?)", user.id, name);
    if (dup) throw new ApiError(409, "You already have a playlist with this name.");
    const now = new Date().toISOString();
    const id = await insertReturningId("INSERT INTO playlists (user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)", user.id, name, now, now);
    return json({ ok: true, id, message: `Playlist "${name}" created.` }, 201);
  } catch (err) {
    return handleError(err);
  }
}
