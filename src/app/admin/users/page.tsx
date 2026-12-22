"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { ConfirmDialog, EmptyState, ErrorBlock, LoadingBlock, PageHeader, StatusBadge } from "@/components/ui";
import { api, errorMessage, useDebounced, usePoll } from "@/lib/client";
import { formatDateOnly } from "@/lib/format-extra";

type UserRow = { id: number; name: string; email: string; role: string; status: string; created_at: string; sessions: number };

export default function AdminUsersPage() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const debouncedQ = useDebounced(q, 300);
  const params = new URLSearchParams();
  if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
  if (role !== "all") params.set("role", role);
  if (status !== "all") params.set("status", status);
  const { data, error, loading, refresh } = usePoll<{ users: UserRow[] }>(`/api/admin/users?${params.toString()}`, 8000);
  const me = usePoll<{ user: { id: number } | null }>("/api/auth/me", 60000);
  const [confirm, setConfirm] = useState<UserRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState<number | null>(null);

  const users = data?.users ?? [];
  const myId = me.data?.user?.id ?? null;

  const changeRole = async (user: UserRow, nextRole: string) => {
    if (nextRole === user.role) return;
    setRowBusy(user.id);
    try {
      const res = await api<{ message?: string }>(`/api/admin/users/${user.id}`, { method: "PATCH", body: { role: nextRole } });
      toast(res.message ?? "Role updated.", "success");
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setRowBusy(null);
    }
  };

  const toggleStatus = async () => {
    if (!confirm) return;
    const next = confirm.status === "active" ? "inactive" : "active";
    setBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/admin/users/${confirm.id}`, { method: "PATCH", body: { status: next } });
      toast(res.message ?? "Account updated.", "success");
      setConfirm(null);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users"
        subtitle="All registered accounts. Roles are enforced on the server; at least one active admin always remains."
        actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}><Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8d86b8]" />
          <input className="input input-sm w-56 pl-9 sm:w-72" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
        </div>
        <select className="input input-sm w-auto" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filter by role">
          <option value="all">All roles</option>
          <option value="admin">Admins</option>
          <option value="customer">Customers</option>
        </select>
        <select className="input input-sm w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <span className="ml-auto text-xs text-[#8d86b8]">{users.length} account{users.length === 1 ? "" : "s"}</span>
      </div>

      <section className="panel overflow-hidden">
        {error && !data ? (
          <div className="p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
        ) : loading && !data ? (
          <LoadingBlock label="Loading accounts…" />
        ) : users.length === 0 ? (
          <div className="p-5"><EmptyState icon="shield" title="No accounts found" text="Try another search or filter." /></div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>Account</th><th>Role</th><th>Status</th><th>Active sessions</th><th>Joined</th><th className="text-right">Actions</th></tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = myId === u.id;
                  const working = rowBusy === u.id;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${u.role === "admin" ? "bg-gradient-to-br from-violet-500 to-fuchsia-500" : "bg-gradient-to-br from-sky-500/70 to-violet-500/70"}`}>
                            {u.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-white">{u.name} {isSelf && <span className="badge badge-purple ml-1">You</span>}</p>
                            <p className="truncate text-[11px] text-[#8d86b8]">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <select
                          className="input input-sm w-auto"
                          value={u.role}
                          disabled={isSelf || working}
                          title={isSelf ? "You cannot change your own role" : "Change role"}
                          onChange={(e) => changeRole(u, e.target.value)}
                        >
                          <option value="customer">Customer</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td><StatusBadge status={u.status} /></td>
                      <td className="text-center text-sm font-bold">{u.sessions}</td>
                      <td className="whitespace-nowrap text-xs text-[#9a93c4]">{formatDateOnly(u.created_at)}</td>
                      <td>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            className={`btn btn-sm ${u.status === "active" ? "btn-danger" : "btn-success"}`}
                            disabled={isSelf || working}
                            title={isSelf ? "You cannot deactivate your own account" : undefined}
                            onClick={() => setConfirm(u)}
                          >
                            <Icon name={u.status === "active" ? "ban" : "check"} size={13} /> {u.status === "active" ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.status === "active" ? "Deactivate this account?" : "Activate this account?"}
        message={
          confirm?.status === "active" ? (
            <><b className="text-white">{confirm.name}</b> ({confirm.email}) will be signed out immediately and cannot sign in until reactivated. Admin accounts cannot be deactivated if it would leave no active admin.</>
          ) : (
            <><b className="text-white">{confirm?.name}</b> will be able to sign in again.</>
          )
        }
        confirmLabel={busy ? "Saving…" : confirm?.status === "active" ? "Deactivate account" : "Activate account"}
        tone={confirm?.status === "active" ? "danger" : "primary"}
        busy={busy}
        onConfirm={toggleStatus}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
