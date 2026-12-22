"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

export function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) return setError("Please enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError("Please enter a valid email address.");
    if (form.password.length < 8) return setError("Password must be at least 8 characters.");
    if (!/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password)) return setError("Password must contain letters and numbers.");
    if (form.password !== form.confirm) return setError("Passwords do not match.");
    setBusy(true);
    try {
      await api("/api/auth/register", {
        method: "POST",
        body: { name: form.name, email: form.email, phone: form.phone, password: form.password },
      });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const strength = (() => {
    let score = 0;
    if (form.password.length >= 8) score++;
    if (/[A-Z]/.test(form.password) && /[a-z]/.test(form.password)) score++;
    if (/[0-9]/.test(form.password)) score++;
    if (/[^A-Za-z0-9]/.test(form.password)) score++;
    return score;
  })();
  const strengthLabels = ["Too short", "Weak", "Fair", "Good", "Strong"];
  const strengthColors = ["bg-slate-500", "bg-rose-400", "bg-amber-400", "bg-violet-400", "bg-emerald-400"];

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100" role="alert">
          <Icon name="alert" size={17} className="mt-0.5 shrink-0 text-rose-300" />
          <span>{error}</span>
        </div>
      )}
      <label className="block">
        <span className="label">Full name</span>
        <input className="input" placeholder="Juan Dela Cruz" value={form.name} onChange={update("name")} autoComplete="name" required />
      </label>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Email address</span>
          <input className="input" type="email" placeholder="you@example.com" value={form.email} onChange={update("email")} autoComplete="email" required />
        </label>
        <label className="block">
          <span className="label">Mobile number (optional)</span>
          <input className="input" type="tel" placeholder="+63 917 000 0000" value={form.phone} onChange={update("phone")} autoComplete="tel" />
        </label>
      </div>
      <label className="block">
        <span className="label">Password</span>
        <div className="relative">
          <input
            className="input pr-11"
            type={show ? "text" : "password"}
            placeholder="At least 8 characters with letters and numbers"
            value={form.password}
            onChange={update("password")}
            autoComplete="new-password"
            required
          />
          <button
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#9a93c4] hover:text-white"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? "Hide password" : "Show password"}
          >
            <Icon name="eye" size={17} />
          </button>
        </div>
        {form.password && (
          <span className="mt-2 flex items-center gap-2">
            <span className="flex flex-1 gap-1">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`h-1 flex-1 rounded-full ${i < strength ? strengthColors[strength] : "bg-white/10"}`} />
              ))}
            </span>
            <span className="text-[11px] text-[#9a93c4]">{strengthLabels[strength]}</span>
          </span>
        )}
      </label>
      <label className="block">
        <span className="label">Confirm password</span>
        <input className="input" type={show ? "text" : "password"} placeholder="Repeat your password" value={form.confirm} onChange={update("confirm")} autoComplete="new-password" required />
      </label>
      <button type="submit" className="btn btn-pink btn-lg w-full" disabled={busy}>
        {busy ? <Spinner size={16} /> : <Icon name="userPlus" size={16} />}
        {busy ? "Creating account…" : "Create customer account"}
      </button>
      <p className="text-center text-[11px] leading-relaxed text-[#8d86b8]">
        New accounts are created as customers. Staff accounts are managed by an administrator in the admin console.
      </p>
    </form>
  );
}
