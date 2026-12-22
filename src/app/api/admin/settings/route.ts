import { requireAdmin } from "@/lib/auth";
import { ApiError, handleError, json, readJson } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { DEFAULT_SETTINGS, getIntegrationConfig, getSettings, saveSettings, type SettingsMap } from "@/lib/settings";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const INT_FIELDS: Record<string, [number, number]> = {
  max_room_capacity: [1, 50],
  default_hourly_rate: [1, 100000],
  reservation_min_hours: [1, 12],
  reservation_max_advance_days: [1, 90],
  reservation_cancel_hours: [0, 48],
  reservation_grace_minutes: [0, 120],
  queue_max_per_session: [1, 30],
};
const BOOL_FIELDS = ["reservation_requires_approval", "auto_advance_queue", "allow_customer_skip", "demo_mode"];
const SECRET_FIELDS = ["audio_provider_api_key", "lyrics_provider_api_key"];

export async function GET() {
  try {
    await requireAdmin();
    const settings = getSettings();
    const safe: SettingsMap = { ...settings };
    for (const key of SECRET_FIELDS) safe[key] = "";
    return json({ settings: safe, integrations: getIntegrationConfig() });
  } catch (err) {
    return handleError(err);
  }
}

export async function PUT(req: Request) {
  try {
    await requireAdmin();
    const body = await readJson(req);
    const updates: SettingsMap = {};
    const allowed = Object.keys(DEFAULT_SETTINGS);

    for (const key of allowed) {
      if (!(key in body)) continue;
      const raw = body[key];
      const value = raw === undefined || raw === null ? "" : String(raw).trim();
      if (INT_FIELDS[key]) {
        const n = Number(value);
        const [min, max] = INT_FIELDS[key];
        if (!Number.isFinite(n) || n < min || n > max) throw new ApiError(400, `${key.replace(/_/g, " ")} must be between ${min} and ${max}.`);
        updates[key] = String(Math.round(n));
      } else if (key === "operating_open" || key === "operating_close") {
        if (!TIME_RE.test(value)) throw new ApiError(400, "Operating hours must use HH:MM format.");
        updates[key] = value;
      } else if (BOOL_FIELDS.includes(key)) {
        if (!["true", "false"].includes(value)) throw new ApiError(400, `Invalid value for ${key.replace(/_/g, " ")}.`);
        updates[key] = value;
      } else if (SECRET_FIELDS.includes(key)) {
        if (value.length > 500) throw new ApiError(400, "API key is too long.");
        updates[key] = value;
      } else {
        if (value.length > 400) throw new ApiError(400, `${key.replace(/_/g, " ")} is too long.`);
        updates[key] = value;
      }
    }
    if (updates.business_name !== undefined && updates.business_name.length < 2) throw new ApiError(400, "Business name is required.");

    saveSettings(updates);
    // Provider status reflects configuration only. No external provider is polled or claimed active.
    const current = getSettings();
    const audioConfigured = Boolean(current.audio_provider_api_url && current.audio_provider_api_key);
    const lyricsConfigured = Boolean(current.lyrics_provider_api_url && current.lyrics_provider_api_key);
    saveSettings({
      audio_provider_status: audioConfigured ? "configured" : "not_configured",
      lyrics_provider_status: lyricsConfigured ? "configured" : "not_configured",
    });
    logActivity({ type: "settings_updated", message: "Business settings updated" });
    const safe = getSettings();
    for (const key of SECRET_FIELDS) safe[key] = "";
    return json({
      ok: true,
      message: "Settings saved.",
      settings: safe,
      integrations: getIntegrationConfig(),
    });
  } catch (err) {
    return handleError(err);
  }
}
