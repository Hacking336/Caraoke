"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

const DEMO_ACCOUNTS = [
  { role: "Admin demo", email: "admin@caraoke.ph", password: "Admin123!", tone: "border-violet-400/30 bg-violet-500/10 text-violet-200" },
  { role: "Customer demo", email: "maria@caraoke.ph", password: "Customer123!", tone: "border-pink-400/30 bg-pink-500/10 text-pink-200" },
];

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ redirect: string }>("/api/auth/login", { method: "POST", body: { email, password } });
      router.push(res.redirect);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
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
        <span className="label">Email address</span>
        <input className="input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label className="block">
        <span className="label">Password</span>
        <div className="relative">
          <input
            className="input pr-11"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#9a93c4] hover:text-white"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            <Icon name="eye" size={17} />
          </button>
        </div>
      </label>
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-xs font-semibold text-violet-300 hover:text-violet-200">
          Forgot password?
        </Link>
      </div>
      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>
        {busy ? <Spinner size={16} /> : <Icon name="lock" size={16} />}
        {busy ? "Signing in…" : "Sign in"}
      </button>

      <div className="divider pt-4">
        <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[#8d86b8]">Demo accounts (sample data)</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.email}
              type="button"
              onClick={() => {
                setEmail(acc.email);
                setPassword(acc.password);
                setError(null);
              }}
              className={`rounded-xl border px-3 py-2.5 text-left transition hover:brightness-125 ${acc.tone}`}
            >
              <span className="block text-xs font-bold">{acc.role}</span>
              <span className="mt-0.5 block truncate text-[0.68rem] opacity-80">{acc.email}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[0.68rem] leading-relaxed text-[#8d86b8]">
          Click a card to fill the form. Admin password: Admin123! · Customer password: Customer123!
        </p>
      </div>
    </form>
  );
}
