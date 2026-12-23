import { requireAdmin } from "@/lib/auth";
import { all, get, run } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";

export async function GET() {
  try {
    await requireAdmin();
    const requests = await all<{
      id: number; user_id: number; customer_name: string; customer_email: string; title: string; artist: string; notes: string | null;
      status: string; created_at: string; reviewed_at: string | null; reviewed_by_name: string | null;
    }>(
      `SELECT sr.id, sr.user_id, u.name AS customer_name, u.email AS customer_email, sr.title, sr.artist, sr.notes, sr.status, sr.created_at, sr.reviewed_at,
              rv.name AS reviewed_by_name
       FROM song_requests sr JOIN users u ON u.id = sr.user_id LEFT JOIN users rv ON rv.id = sr.reviewed_by
       ORDER BY CASE sr.status WHEN 'pending' THEN 0 ELSE 1 END, sr.created_at DESC`
    );
    return json({ requests });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const admin = await requireAdmin();
    const url = new URL(req.url);
    const id = num(url.searchParams.get("id"), 0);
    const body = await readJson(req);
    const status = str(body.status, 20);
    if (!["pending", "approved", "rejected", "added"].includes(status)) throw new ApiError(400, "Invalid request status.");
    const request = await get<{ id: number; title: string; artist: string; user_id: number }>(
      "SELECT id, title, artist, user_id FROM song_requests WHERE id = ?",
      id
    );
    if (!request) throw new ApiError(404, "Song request not found.");
    await run(
      "UPDATE song_requests SET status = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?",
      status,
      status === "pending" ? null : new Date().toISOString(),
      status === "pending" ? null : admin.id,
      id
    );
    await logActivity({
      type: "song_request_updated",
      message: `Song request "${request.title}" by ${request.artist} marked as ${status}`,
      userId: request.user_id,
    });
    return json({ ok: true, message: `Request marked as ${status}.` });
  } catch (err) {
    return handleError(err);
  }
}
