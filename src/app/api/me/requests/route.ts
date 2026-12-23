import { requireUser } from "@/lib/auth";
import { all, get, insertReturningId } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";

export async function GET() {
  try {
    const user = await requireUser();
    const requests = await all<{ id: number; title: string; artist: string; notes: string | null; status: string; created_at: string; reviewed_at: string | null }>(
      "SELECT id, title, artist, notes, status, created_at, reviewed_at FROM song_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
      user.id
    );
    return json({ requests });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(req);
    const title = str(body.title, 120);
    const artist = str(body.artist, 120);
    const notes = str(body.notes, 300);
    if (!title || !artist) throw new ApiError(400, "Song title and artist are required.");
    const pendingRow = await get<{ c: number }>("SELECT COUNT(*) AS c FROM song_requests WHERE user_id = ? AND status = 'pending'", user.id);
    const pending = Number(pendingRow?.c ?? 0);
    if (pending >= 5) throw new ApiError(409, "You already have 5 pending requests. Please wait for staff to review them.");
    const dup = await get<{ id: number }>(
      "SELECT id FROM song_requests WHERE user_id = ? AND lower(title) = lower(?) AND lower(artist) = lower(?) AND status IN ('pending','approved')",
      user.id,
      title,
      artist
    );
    if (dup) throw new ApiError(409, "You already requested this song.");
    const id = await insertReturningId(
      "INSERT INTO song_requests (user_id, title, artist, notes, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)",
      user.id,
      title,
      artist,
      notes || null,
      new Date().toISOString()
    );
    await logActivity({ type: "song_request_created", message: `Song request from ${user.name}: "${title}" by ${artist}`, userId: user.id });
    return json({ ok: true, id, message: `Request for "${title}" by ${artist} submitted. Status: Pending.` }, 201);
  } catch (err) {
    return handleError(err);
  }
}
