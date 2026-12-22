"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ErrorBlock, Field, LoadingBlock, PageHeader, Spinner } from "@/components/ui";
import { api, errorMessage, usePoll } from "@/lib/client";

type Integrations = {
  audio: { provider_name: string; api_url: string; api_key_set: boolean; status: string };
  lyrics: { provider_name: string; api_url: string; api_key_set: boolean; status: string };
};

type SettingsData = { settings: Record<string, string>; integrations: Integrations };

function Section({ title, subtitle, icon, children }: { title: string; subtitle: string; icon: string; children: React.ReactNode }) {
  return (
    <section className="panel">
      <header className="flex items-start gap-3 px-5 pt-5">
        <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300"><Icon name={icon} size={17} /></span>
        <div>
          <h2 className="text-[0.95rem] font-bold text-white">{title}</h2>
          <p className="mt-0.5 text-xs text-[#9a93c4]">{subtitle}</p>
        </div>
      </header>
      <div className="p-5 pt-4">{children}</div>
    </section>
  );
}

export default function AdminSettingsPage() {
  const { toast } = useToast();
  const { data, error, loading, refresh, setData } = usePoll<SettingsData>("/api/admin/settings", 20000);
  const [form, setForm] = useState<Record<string, string>>({});
  const [audioKey, setAudioKey] = useState("");
  const [lyricsKey, setLyricsKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [keyBusy, setKeyBusy] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (data && !loaded) {
      setForm(data.settings);
      setLoaded(true);
    }
  }, [data, loaded]);

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggle = (key: string) => setForm((f) => ({ ...f, [key]: f[key] === "true" ? "false" : "true" }));

  const save = async () => {
    setSaving(true);
    try {
      const payload: Record<string, string> = { ...form };
      delete payload.audio_provider_api_key;
      delete payload.lyrics_provider_api_key;
      if (audioKey.trim()) payload.audio_provider_api_key = audioKey.trim();
      if (lyricsKey.trim()) payload.lyrics_provider_api_key = lyricsKey.trim();
      const res = await api<SettingsData & { message?: string }>("/api/admin/settings", { method: "PUT", body: payload });
      setData({ settings: res.settings, integrations: res.integrations });
      setForm(res.settings);
      setAudioKey("");
      setLyricsKey("");
      toast(res.message ?? "Settings saved.", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const clearKey = async (field: "audio_provider_api_key" | "lyrics_provider_api_key") => {
    setKeyBusy(field);
    try {
      const res = await api<SettingsData & { message?: string }>("/api/admin/settings", { method: "PUT", body: { [field]: "" } });
      setData({ settings: res.settings, integrations: res.integrations });
      setForm(res.settings);
      toast("Saved API key removed.", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setKeyBusy(null);
    }
  };

  if (error && !data) return <ErrorBlock message={error} onRetry={() => refresh()} />;
  if (!data || !loaded) return <div className="panel"><LoadingBlock label="Loading settings…" /></div>;

  const integrations = data.integrations;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Business information, pricing, operating hours, reservation policies, application behavior and content provider configuration."
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}><Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Reload</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving}>{saving ? <Spinner size={14} /> : <Icon name="check" size={14} />} Save settings</button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Section title="Business information" subtitle="Shown on receipts, reports and customer screens" icon="home">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Business name"><input className="input" value={form.business_name ?? ""} onChange={set("business_name")} /></Field>
            <Field label="Tagline"><input className="input" value={form.business_tagline ?? ""} onChange={set("business_tagline")} /></Field>
            <Field label="Address" className="sm:col-span-2"><input className="input" value={form.business_address ?? ""} onChange={set("business_address")} /></Field>
            <Field label="Phone"><input className="input" value={form.business_phone ?? ""} onChange={set("business_phone")} /></Field>
            <Field label="Email"><input className="input" type="email" value={form.business_email ?? ""} onChange={set("business_email")} /></Field>
            <Field label="Currency"><input className="input" value={form.currency ?? "PHP"} onChange={set("currency")} /></Field>
          </div>
        </Section>

        <Section title="Operations & room pricing" subtitle="Hours, capacity and default rates used when creating rooms" icon="clock">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Opening time"><input className="input" type="time" value={form.operating_open ?? "10:00"} onChange={set("operating_open")} /></Field>
            <Field label="Closing time"><input className="input" type="time" value={form.operating_close ?? "02:00"} onChange={set("operating_close")} /></Field>
            <Field label="Max default room capacity" hint="Suggested capacity when creating a room"><input className="input" type="number" min={1} max={50} value={form.max_room_capacity ?? "14"} onChange={set("max_room_capacity")} /></Field>
            <Field label="Default hourly rate (₱)"><input className="input" type="number" min={1} value={form.default_hourly_rate ?? "600"} onChange={set("default_hourly_rate")} /></Field>
            <div className="sm:col-span-2">
              <p className="label">Application mode</p>
              <button type="button" onClick={() => toggle("demo_mode")} className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${form.demo_mode === "true" ? "border-violet-400/40 bg-violet-500/15" : "border-violet-400/10 bg-black/20"}`}>
                <span>
                  <span className="block text-sm font-semibold text-white">Demo mode</span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-[#9a93c4]">Shows sample data labels and returns password reset links on screen because email delivery is not configured.</span>
                </span>
                <Badge tone={form.demo_mode === "true" ? "purple" : "slate"}>{form.demo_mode === "true" ? "On" : "Off"}</Badge>
              </button>
            </div>
          </div>
        </Section>

        <Section title="Reservation policies" subtitle="Rules enforced for admin and customer reservations" icon="calendar">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Minimum booking length (hours)"><input className="input" type="number" min={1} max={12} value={form.reservation_min_hours ?? "1"} onChange={set("reservation_min_hours")} /></Field>
            <Field label="Max advance booking (days)"><input className="input" type="number" min={1} max={90} value={form.reservation_max_advance_days ?? "14"} onChange={set("reservation_max_advance_days")} /></Field>
            <Field label="Customer cancellation window (hours before start)"><input className="input" type="number" min={0} max={48} value={form.reservation_cancel_hours ?? "2"} onChange={set("reservation_cancel_hours")} /></Field>
            <Field label="Check-in grace period (minutes)"><input className="input" type="number" min={0} max={120} value={form.reservation_grace_minutes ?? "15"} onChange={set("reservation_grace_minutes")} /></Field>
            <div className="sm:col-span-2">
              <p className="label">Approval</p>
              <button type="button" onClick={() => toggle("reservation_requires_approval")} className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${form.reservation_requires_approval === "true" ? "border-violet-400/40 bg-violet-500/15" : "border-violet-400/10 bg-black/20"}`}>
                <span>
                  <span className="block text-sm font-semibold text-white">Reservations require admin approval</span>
                  <span className="mt-0.5 block text-[11px] text-[#9a93c4]">When on, customer bookings start as Pending. When off, they are approved automatically.</span>
                </span>
                <Badge tone={form.reservation_requires_approval === "true" ? "purple" : "slate"}>{form.reservation_requires_approval === "true" ? "On" : "Off"}</Badge>
              </button>
            </div>
          </div>
        </Section>

        <Section title="Queue & player behavior" subtitle="Applied by the backend queue and customer player" icon="sliders">
          <div className="space-y-3">
            <Field label="Maximum waiting songs per session"><input className="input" type="number" min={1} max={30} value={form.queue_max_per_session ?? "8"} onChange={set("queue_max_per_session")} /></Field>
            <button type="button" onClick={() => toggle("auto_advance_queue")} className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${form.auto_advance_queue === "true" ? "border-violet-400/40 bg-violet-500/15" : "border-violet-400/10 bg-black/20"}`}>
              <span>
                <span className="block text-sm font-semibold text-white">Auto-advance the queue</span>
                <span className="mt-0.5 block text-[11px] text-[#9a93c4]">When a song ends, the next waiting song starts playing in the customer player.</span>
              </span>
              <Badge tone={form.auto_advance_queue === "true" ? "purple" : "slate"}>{form.auto_advance_queue === "true" ? "On" : "Off"}</Badge>
            </button>
            <button type="button" onClick={() => toggle("allow_customer_skip")} className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${form.allow_customer_skip === "true" ? "border-violet-400/40 bg-violet-500/15" : "border-violet-400/10 bg-black/20"}`}>
              <span>
                <span className="block text-sm font-semibold text-white">Customers can skip their own current song</span>
                <span className="mt-0.5 block text-[11px] text-[#9a93c4]">Admins can always skip or remove songs from the console.</span>
              </span>
              <Badge tone={form.allow_customer_skip === "true" ? "purple" : "slate"}>{form.allow_customer_skip === "true" ? "On" : "Off"}</Badge>
            </button>
          </div>
        </Section>
      </div>

      <Section title="Content provider integration" subtitle="Integration-ready configuration for licensed karaoke audio and lyric providers" icon="library">
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-sky-400/25 bg-sky-400/[0.06] px-4 py-3 text-xs leading-relaxed text-sky-100">
          <Icon name="info" size={16} className="mt-0.5 shrink-0 text-sky-300" />
          <span>
            Caraoke does not bundle any music or lyric provider. Playable demo tracks and timed lyrics are original Caraoke recordings. Songs without licensed audio stay metadata-only and never pretend to play. Saving provider details below stores the configuration only; <b>no provider connection is verified or synced in this build</b>. Connect a provider in code using these settings before promising licensed playback.
          </span>
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="panel-soft space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">Karaoke audio provider</h3>
              {integrations.audio.status === "configured" ? <Badge tone="amber">Configured · not connected</Badge> : <Badge tone="slate">Not configured</Badge>}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Provider name"><input className="input" value={form.audio_provider_name ?? ""} onChange={set("audio_provider_name")} placeholder="e.g. Licensed karaoke catalog" /></Field>
              <Field label="API base URL"><input className="input" value={form.audio_provider_api_url ?? ""} onChange={set("audio_provider_api_url")} placeholder="https://api.provider.example/v1" /></Field>
              <Field label="API key" className="sm:col-span-2" hint={integrations.audio.api_key_set ? "A key is saved and hidden. Type a new value to replace it." : "No key saved yet."}>
                <div className="flex gap-2">
                  <input className="input" type="password" autoComplete="off" value={audioKey} onChange={(e) => setAudioKey(e.target.value)} placeholder={integrations.audio.api_key_set ? "•••••••• saved" : "Paste provider API key"} />
                  {integrations.audio.api_key_set && (
                    <button type="button" className="btn btn-outline btn-sm shrink-0" disabled={keyBusy !== null} onClick={() => clearKey("audio_provider_api_key")}>{keyBusy === "audio_provider_api_key" ? <Spinner size={13} /> : "Remove key"}</button>
                  )}
                </div>
              </Field>
            </div>
          </div>
          <div className="panel-soft space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">Lyrics timing provider</h3>
              {integrations.lyrics.status === "configured" ? <Badge tone="amber">Configured · not connected</Badge> : <Badge tone="slate">Not configured</Badge>}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Provider name"><input className="input" value={form.lyrics_provider_name ?? ""} onChange={set("lyrics_provider_name")} placeholder="e.g. Licensed lyric timing service" /></Field>
              <Field label="API base URL"><input className="input" value={form.lyrics_provider_api_url ?? ""} onChange={set("lyrics_provider_api_url")} placeholder="https://api.provider.example/lyrics" /></Field>
              <Field label="API key" className="sm:col-span-2" hint={integrations.lyrics.api_key_set ? "A key is saved and hidden. Type a new value to replace it." : "No key saved yet."}>
                <div className="flex gap-2">
                  <input className="input" type="password" autoComplete="off" value={lyricsKey} onChange={(e) => setLyricsKey(e.target.value)} placeholder={integrations.lyrics.api_key_set ? "•••••••• saved" : "Paste provider API key"} />
                  {integrations.lyrics.api_key_set && (
                    <button type="button" className="btn btn-outline btn-sm shrink-0" disabled={keyBusy !== null} onClick={() => clearKey("lyrics_provider_api_key")}>{keyBusy === "lyrics_provider_api_key" ? <Spinner size={13} /> : "Remove key"}</button>
                  )}
                </div>
              </Field>
            </div>
          </div>
        </div>
        <div className="mt-4">
          <Field label="Integration notes">
            <textarea className="input" rows={2} value={form.integration_notes ?? ""} onChange={set("integration_notes")} placeholder="License numbers, account manager, import format notes…" />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving ? <Spinner size={14} /> : <Icon name="check" size={14} />} Save all settings</button>
        </div>
      </Section>
    </div>
  );
}
