"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; resetUrl?: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ message: string; resetUrl?: string }>("/api/auth/forgot-password", { method: "POST", body: { email } });
      setResult(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
          <Icon name="check" size={18} className="mt-0.5 shrink-0 text-emerald-300" />
          <span>{result.message}</span>
        </div>
        {result.resetUrl ? (
          <div className="panel-soft space-y-3 p-4">
            <p className="text-xs leading-relaxed text-[#b6b0dc]">
              Email delivery is not configured in this demo build, so the reset link is shown here. Open it to choose a new password. The link expires in 1 hour.
            </p>
            <Link href={result.resetUrl} className="btn btn-primary w-full">
              <Icon name="lock" size={15} /> Open password reset link
            </Link>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-[#8d86b8]">
            Check your inbox for the reset link. If you do not receive it, ask the front desk to verify your account email.
          </p>
        )}
        <button type="button" className="btn btn-outline w-full" onClick={() => setResult(null)}>
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100" role="alert">
          <Icon name="alert" size={17} className="mt-0.5 shrink-0 text-rose-300" />
          <span>{error}</span>
        </div>
      )}
      <label className="block">
        <span className="label">Account email</span>
        <input className="input" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </label>
      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>
        {busy ? <Spinner size={16} /> : <Icon name="mail" size={16} />}
        {busy ? "Creating reset link…" : "Send reset link"}
      </button>
    </form>
  );
}
