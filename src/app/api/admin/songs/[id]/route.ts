import { requireAdmin } from "@/lib/auth";
import { get, run, SONG_COLUMNS } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import type { SongRow } from "@/lib/queue";
import { parseArtwork, validateLyrics } from "@/lib/songs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    await requireAdmin();
    const { id } = await ctx.params;
    const song = await get<SongRow>(`SELECT ${SONG_COLUMNS} FROM songs s WHERE s.id = ?`, Number(id));
    if (!song) throw new ApiError(404, "Song not found.");
    const lyric = await get<{ provider: string; is_synced: number; timing_json: string; updated_at: string }>(
      "SELECT provider, is_synced, timing_json, updated_at FROM song_lyrics WHERE song_id = ? ORDER BY id DESC LIMIT 1",
      song.id
    );
    return json({ song, lyrics: lyric ?? null });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    await requireAdmin();
    const { id } = await ctx.params;
    const songId = Number(id);
    const song = await get<SongRow>(`SELECT ${SONG_COLUMNS} FROM songs s WHERE s.id = ?`, songId);
    if (!song) throw new ApiError(404, "Song not found.");
    const body = await readJson(req);
    const now = new Date().toISOString();

    // Quick activation toggle
    if (body.action === "toggle_active") {
      const next = song.is_active ? 0 : 1;
      await run("UPDATE songs SET is_active = ? WHERE id = ?", next, songId);
      await logActivity({ type: next ? "song_activated" : "song_deactivated", message: `"${song.title}" ${next ? "activated" : "deactivated"}` });
      return json({ ok: true, is_active: next, message: `"${song.title}" ${next ? "is now active" : "was deactivated"}.` });
    }

    const updates: string[] = [];
    const params: unknown[] = [];
    const title = body.title !== undefined ? str(body.title, 120) : song.title;
    const artist = body.artist !== undefined ? str(body.artist, 120) : song.artist;
    if (!title || !artist) throw new ApiError(400, "Song title and artist are required.");
    if (body.title !== undefined) { updates.push("title = ?"); params.push(title); }
    if (body.artist !== undefined) { updates.push("artist = ?"); params.push(artist); }
    if (body.album !== undefined) { updates.push("album = ?"); params.push(str(body.album, 120) || null); }
    if (body.genre !== undefined) {
      const genre = str(body.genre, 40);
      if (!genre) throw new ApiError(400, "Genre is required.");
      updates.push("genre = ?"); params.push(genre);
    }
    if (body.language !== undefined) {
      const language = str(body.language, 40);
      if (!language) throw new ApiError(400, "Language is required.");
      updates.push("language = ?"); params.push(language);
    }
    if (body.duration_seconds !== undefined) {
      const duration = Math.round(num(body.duration_seconds, 0));
      if (duration < 5 || duration > 3600) throw new ApiError(400, "Duration must be between 5 and 3600 seconds.");
      updates.push("duration_seconds = ?"); params.push(duration);
    }

    const audioUrl = body.audio_url !== undefined ? str(body.audio_url, 500) || null : song.audio_url;
    const guideUrl = body.guide_audio_url !== undefined ? str(body.guide_audio_url, 500) || null : song.guide_audio_url;
    let audioStatus = body.audio_status !== undefined ? str(body.audio_status, 20) : song.audio_status;
    if (!["demo", "licensed", "unavailable"].includes(audioStatus)) audioStatus = "unavailable";
    if (audioStatus !== "unavailable" && !audioUrl) throw new ApiError(400, "A playable audio URL is required when audio status is demo or licensed.");
    if (!audioUrl) audioStatus = "unavailable";
    if (guideUrl && !audioUrl) throw new ApiError(400, "Set the main audio URL before adding a guide track.");
    if (body.audio_url !== undefined || body.audio_status !== undefined) {
      updates.push("audio_url = ?", "audio_status = ?");
      params.push(audioUrl, audioStatus);
      if (audioStatus === "demo") updates.push("is_demo = 1");
      else if (body.audio_status !== undefined) updates.push("is_demo = 0");
      if (body.audio_source === undefined) {
        updates.push("audio_source = ?");
        params.push(audioStatus === "demo" ? "Original demo recording (Caraoke)" : audioStatus === "licensed" ? "Licensed karaoke audio" : "Awaiting licensed karaoke audio");
      }
    }
    if (body.guide_audio_url !== undefined) { updates.push("guide_audio_url = ?"); params.push(guideUrl); }
    if (body.audio_source !== undefined) { updates.push("audio_source = ?"); params.push(str(body.audio_source, 200) || null); }

    if (body.artwork_data) {
      const artwork = parseArtwork(body.artwork_data);
      if (!artwork) throw new ApiError(400, "Artwork must be a PNG, JPG, WEBP or GIF image.");
      updates.push("artwork_blob = ?", "artwork_mime = ?", "artwork_url = NULL");
      params.push(artwork.blob, artwork.mime);
    } else if (body.remove_artwork) {
      updates.push("artwork_blob = NULL", "artwork_mime = NULL", "artwork_url = NULL");
    } else if (body.artwork_url !== undefined) {
      updates.push("artwork_url = ?", "artwork_blob = NULL", "artwork_mime = NULL");
      params.push(str(body.artwork_url, 500) || null);
    }

    if (body.is_active !== undefined) { updates.push("is_active = ?"); params.push(body.is_active ? 1 : 0); }

    let timingJson: string | null | undefined;
    if (body.lyrics_timing !== undefined) {
      timingJson = validateLyrics(body.lyrics_timing);
    }
    if (body.lyrics_source !== undefined) {
      updates.push("lyrics_source = ?");
      params.push(str(body.lyrics_source, 120) || null);
    }

    if (updates.length > 0) {
      params.push(songId);
      await run(`UPDATE songs SET ${updates.join(", ")} WHERE id = ?`, ...params);
    }
    if (timingJson !== undefined) {
      await run("DELETE FROM song_lyrics WHERE song_id = ?", songId);
      if (timingJson) {
        const provider = str(body.lyrics_source, 120) || str(body.lyrics_provider, 80) || "Admin uploaded timing";
        await run("INSERT INTO song_lyrics (song_id, provider, is_synced, timing_json, updated_at) VALUES (?, ?, 1, ?, ?)", songId, provider, timingJson, now);
      }
    }
    await logActivity({ type: "song_updated", message: `Song updated: ${title} by ${artist}` });
    return json({ ok: true, message: `"${title}" was updated.` });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    await requireAdmin();
    const { id } = await ctx.params;
    const songId = Number(id);
    const song = await get<SongRow>(`SELECT ${SONG_COLUMNS} FROM songs s WHERE s.id = ?`, songId);
    if (!song) throw new ApiError(404, "Song not found.");
    const refsRow = await get<{ c: number }>(
      `SELECT (SELECT COUNT(*) FROM play_history WHERE song_id = ?) + (SELECT COUNT(*) FROM song_queue WHERE song_id = ? AND status IN ('pending','playing')) AS c`,
      songId,
      songId
    );
    const refs = Number(refsRow?.c ?? 0);
    if (refs > 0) {
      await run("UPDATE songs SET is_active = 0 WHERE id = ?", songId);
      await logActivity({ type: "song_deactivated", message: `"${song.title}" deactivated (play history kept)` });
      return json({ ok: true, deactivated: true, message: `"${song.title}" has play history, so it was deactivated instead of deleted.` });
    }
    await run("DELETE FROM songs WHERE id = ?", songId);
    await logActivity({ type: "song_deleted", message: `Song deleted: ${song.title} by ${song.artist}` });
    return json({ ok: true, deactivated: false, message: `"${song.title}" was deleted from the library.` });
  } catch (err) {
    return handleError(err);
  }
}
