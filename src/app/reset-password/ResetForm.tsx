"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

export function ResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
        This reset link is missing its token. Please request a new link from the{" "}
        <Link href="/forgot-password" className="font-semibold underline">forgot password page</Link>.
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
          <Icon name="check" size={18} className="mt-0.5 shrink-0 text-emerald-300" />
          <span>Your password was changed. All previous sessions were signed out for your security.</span>
        </div>
        <Link href="/login" className="btn btn-primary btn-lg w-full">
          <Icon name="lock" size={16} /> Sign in with the new password
        </Link>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return setError("Password must contain letters and numbers.");
    if (password !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    try {
      await api("/api/auth/reset-password", { method: "POST", body: { token, password } });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100" role="alert">
          <Icon name="alert" size={17} className="mt-0.5 shrink-0 text-rose-300" />
          <span>{error}</span>
        </div>
      )}
      <label className="block">
        <span className="label">New password</span>
        <input className="input" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      <label className="block">
        <span className="label">Confirm new password</span>
        <input className="input" type="password" autoComplete="new-password" placeholder="Repeat the new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </label>
      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>
        {busy ? <Spinner size={16} /> : <Icon name="check" size={16} />}
        {busy ? "Saving…" : "Set new password"}
      </button>
    </form>
  );
}
