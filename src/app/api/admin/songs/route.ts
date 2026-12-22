import { requireAdmin } from "@/lib/auth";
import { run, transaction } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { GENRES, LANGUAGES, listAdminSongs, parseArtwork, validateLyrics } from "@/lib/songs";

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const url = new URL(req.url);
    const songs = listAdminSongs({
      q: url.searchParams.get("q"),
      genre: url.searchParams.get("genre"),
      language: url.searchParams.get("language"),
      status: url.searchParams.get("status"),
    });
    return json({ songs, genres: GENRES, languages: LANGUAGES });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin();
    const body = await readJson(req);
    const title = str(body.title, 120);
    const artist = str(body.artist, 120);
    const album = str(body.album, 120);
    const genre = str(body.genre, 40);
    const language = str(body.language, 40);
    const duration = Math.round(num(body.duration_seconds, 0));
    if (!title || !artist) throw new ApiError(400, "Song title and artist are required.");
    if (!genre) throw new ApiError(400, "Please choose a genre.");
    if (!language) throw new ApiError(400, "Please choose a language.");
    if (duration < 5 || duration > 3600) throw new ApiError(400, "Duration must be between 5 and 3600 seconds.");

    let audioStatus = str(body.audio_status, 20) || "unavailable";
    if (!["demo", "licensed", "unavailable"].includes(audioStatus)) audioStatus = "unavailable";
    const audioUrl = str(body.audio_url, 500) || null;
    const guideUrl = str(body.guide_audio_url, 500) || null;
    if (audioStatus !== "unavailable" && !audioUrl) throw new ApiError(400, "A playable audio URL is required when audio status is demo or licensed.");
    if (!audioUrl) audioStatus = "unavailable";
    if (guideUrl && !audioUrl) throw new ApiError(400, "Set the main audio URL before adding a guide track.");

    const timingJson = validateLyrics(body.lyrics_timing);
    const lyricsSource = str(body.lyrics_source, 120) || (timingJson ? "Admin uploaded timing" : "");
    const artwork = parseArtwork(body.artwork_data);
    const artworkUrl = str(body.artwork_url, 500) || null;
    const now = new Date().toISOString();
    const audioSource =
      str(body.audio_source, 200) ||
      (audioStatus === "demo" ? "Original demo recording (Caraoke)" : audioStatus === "licensed" ? "Licensed karaoke audio" : "Awaiting licensed karaoke audio");

    const id = transaction(() => {
      const res = run(
        `INSERT INTO songs (title, artist, album, genre, language, duration_seconds, artwork_url, artwork_blob, artwork_mime, audio_url, guide_audio_url, audio_status, audio_source, lyrics_source, is_demo, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        title, artist, album || null, genre, language, duration, artwork ? null : artworkUrl, artwork ? artwork.blob : null, artwork ? artwork.mime : null,
        audioUrl, guideUrl, audioStatus, audioSource, lyricsSource || null, audioStatus === "demo" ? 1 : 0, body.is_active === false ? 0 : 1, now
      );
      if (timingJson) {
        run("INSERT INTO song_lyrics (song_id, provider, is_synced, timing_json, updated_at) VALUES (?, ?, 1, ?, ?)", res.lastId, lyricsSource || "Admin uploaded timing", timingJson, now);
      }
      return res.lastId;
    });
    logActivity({ type: "song_created", message: `Song added to library: ${title} by ${artist}` });
    return json({ ok: true, id, message: `"${title}" was added to the library.` }, 201);
  } catch (err) {
    return handleError(err);
  }
}
