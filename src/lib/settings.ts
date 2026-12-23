import { all, run } from "./db";
import { DEFAULT_SETTINGS, type SettingsMap } from "./settings-defaults";

export { DEFAULT_SETTINGS };
export type { SettingsMap };

export async function getSettings(): Promise<SettingsMap> {
  const rows = await all<{ key: string; value: string }>("SELECT key, value FROM settings");
  const map: SettingsMap = { ...DEFAULT_SETTINGS };
  for (const row of rows) map[row.key] = row.value;
  return map;
}

export async function saveSettings(updates: SettingsMap): Promise<void> {
  for (const [key, value] of Object.entries(updates)) {
    await run(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
      key,
      value
    );
  }
}

export async function getIntegrationConfig() {
  const s = await getSettings();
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
