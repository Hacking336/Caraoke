"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ErrorBlock, Field, LoadingBlock, PageHeader, Spinner, StatusBadge } from "@/components/ui";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatDateOnly } from "@/lib/format-extra";

type Me = { user: { id: number; name: string; email: string; role: string; created_at: string } | null };
type RoomInfo = { profile: { phone: string | null; tier: string | null } | null; context: { room: { name: string } | null; state: string } };

export default function CustomerSettingsPage() {
  const { toast } = useToast();
  const router = useRouter();
  const me = usePoll<Me>("/api/auth/me", 60000);
  const room = usePoll<RoomInfo>("/api/me/room", 15000);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [loadedProfile, setLoadedProfile] = useState(false);
  useEffect(() => {
    if (me.data?.user && room.data && !loadedProfile) {
      setName(me.data.user.name);
      setPhone(room.data.profile?.phone ?? "");
      setLoadedProfile(true);
    }
  }, [me.data, room.data, loadedProfile]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return toast("Please enter your full name.", "error");
    setProfileBusy(true);
    try {
      const res = await api<{ message?: string }>("/api/auth/me", { method: "PATCH", body: { name: name.trim(), phone: phone.trim() } });
      toast("Profile updated.", "success");
      void res;
      await me.refresh();
      await room.refresh();
      router.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setProfileBusy(false);
    }
  };

  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw.currentPassword || !pw.newPassword) return toast("Fill in your current and new password.", "error");
    if (pw.newPassword.length < 8) return toast("New password must be at least 8 characters.", "error");
    if (pw.newPassword !== pw.confirm) return toast("New passwords do not match.", "error");
    setPwBusy(true);
    try {
      await api("/api/auth/me", { method: "PUT", body: { currentPassword: pw.currentPassword, newPassword: pw.newPassword } });
      toast("Password changed.", "success");
      setPw({ currentPassword: "", newPassword: "", confirm: "" });
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setPwBusy(false);
    }
  };

  const [loggingOut, setLoggingOut] = useState(false);
  const logout = async () => {
    setLoggingOut(true);
    try {
      await api("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
      setLoggingOut(false);
    }
  };

  if ((me.error && !me.data) || (room.error && !room.data)) {
    return <ErrorBlock message={me.error ?? room.error ?? "Failed to load settings"} onRetry={() => { me.refresh(); room.refresh(); }} />;
  }
  if (!me.data || !room.data) {
    return <div className="panel"><LoadingBlock label="Loading your settings…" /></div>;
  }
  const user = me.data.user;
  if (!user) {
    return <ErrorBlock message="Your session has expired. Please sign in again." />;
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" subtitle="Your customer profile, password and account session." />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="panel">
          <header className="flex items-start gap-3 px-5 pt-5">
            <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300"><Icon name="user" size={17} /></span>
            <div>
              <h2 className="text-[0.95rem] font-bold text-white">Customer profile</h2>
              <p className="mt-0.5 text-xs text-[#9a93c4]">Shown on reservations, queue entries and room sessions.</p>
            </div>
          </header>
          <form onSubmit={saveProfile} className="space-y-4 p-5 pt-4" noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Full name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></Field>
              <Field label="Mobile number"><input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+63 917 000 0000" autoComplete="tel" /></Field>
              <Field label="Email address"><input className="input" value={user.email} disabled /></Field>
              <Field label="Member since"><input className="input" value={formatDateOnly(user.created_at)} disabled /></Field>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status="customer" />
              {room.data.profile?.tier && <StatusBadge status={room.data.profile.tier} />}
              {room.data.context.room && <Badge tone="pink"><Icon name="door" size={12} /> {room.data.context.room.name}</Badge>}
            </div>
            <button type="submit" className="btn btn-primary" disabled={profileBusy}>{profileBusy ? <Spinner size={14} /> : <Icon name="check" size={14} />} Save profile</button>
          </form>
        </section>

        <section className="panel">
          <header className="flex items-start gap-3 px-5 pt-5">
            <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-pink-500/15 text-pink-300"><Icon name="lock" size={17} /></span>
            <div>
              <h2 className="text-[0.95rem] font-bold text-white">Change password</h2>
              <p className="mt-0.5 text-xs text-[#9a93c4]">Use at least 8 characters with letters and numbers.</p>
            </div>
          </header>
          <form onSubmit={savePassword} className="space-y-4 p-5 pt-4" noValidate>
            <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required /></Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="New password"><input className="input" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required /></Field>
              <Field label="Confirm new password"><input className="input" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required /></Field>
            </div>
            <button type="submit" className="btn btn-primary" disabled={pwBusy}>{pwBusy ? <Spinner size={14} /> : <Icon name="lock" size={14} />} Update password</button>
          </form>
        </section>
      </div>

      <section className="panel flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="text-[0.95rem] font-bold text-white">Session</h2>
          <p className="mt-0.5 text-xs text-[#9a93c4]">Sign out of Caraoke on this device. Your queue and play history stay saved.</p>
        </div>
        <button type="button" className="btn btn-danger" onClick={logout} disabled={loggingOut}>
          {loggingOut ? <Spinner size={14} /> : <Icon name="logout" size={15} />} Sign out
        </button>
      </section>
    </div>
  );
}
