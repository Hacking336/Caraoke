import { all, run } from "./db";
import { DEFAULT_SETTINGS, type SettingsMap } from "./settings-defaults";

export { DEFAULT_SETTINGS };
export type { SettingsMap };

export function getSettings(): SettingsMap {
  const rows = all<{ key: string; value: string }>("SELECT key, value FROM settings");
  const map: SettingsMap = { ...DEFAULT_SETTINGS };
  for (const row of rows) map[row.key] = row.value;
  return map;
}

export function saveSettings(updates: SettingsMap): void {
  for (const [key, value] of Object.entries(updates)) {
    run(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      key,
      value
    );
  }
}

export function getIntegrationConfig() {
  const s = getSettings();
  return {
    audio: {
      provider_name: s.audio_provider_name,
      api_url: s.audio_provider_api_url,
      api_key_set: Boolean(s.audio_provider_api_key),
      status: s.audio_provider_status,
    },
    lyrics: {
      provider_name: s.lyrics_provider_name,
      api_url: s.lyrics_provider_api_url,
      api_key_set: Boolean(s.lyrics_provider_api_key),
      status: s.lyrics_provider_status,
    },
  };
}
