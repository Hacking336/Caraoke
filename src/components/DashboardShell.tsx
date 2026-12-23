"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { BrandMark } from "./Brand";
import { LiveBadge, Spinner } from "./ui";
import { api, errorMessage } from "@/lib/client";
import { useToast } from "./Toast";

type NavItem = { href: string; label: string; icon: string };

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: "dashboard" },
  { href: "/admin/now-playing", label: "Now Playing", icon: "music" },
  { href: "/admin/queue", label: "Song Queue", icon: "list" },
  { href: "/admin/songs", label: "Song Library", icon: "library" },
  { href: "/admin/customers", label: "Customers", icon: "users" },
  { href: "/admin/requests", label: "Song Requests", icon: "message" },
  { href: "/admin/reports", label: "Reports", icon: "chart" },
  { href: "/admin/inventory", label: "Inventory", icon: "box" },
  { href: "/admin/subscriptions", label: "Subscriptions and Payments", icon: "creditCard" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
  { href: "/admin/users", label: "Users", icon: "shield" },
];

const CUSTOMER_NAV: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: "home" },
  { href: "/dashboard/sing", label: "Now Singing", icon: "mic" },
  { href: "/dashboard/search", label: "Search Songs", icon: "search" },
  { href: "/dashboard/queue", label: "My Queue", icon: "list" },
  { href: "/dashboard/favorites", label: "Favorites", icon: "heart" },
  { href: "/dashboard/playlists", label: "My Playlist", icon: "playlist" },
  { href: "/dashboard/history", label: "History", icon: "history" },
  { href: "/dashboard/requests", label: "Song Requests", icon: "message" },
  { href: "/dashboard/settings", label: "Settings", icon: "settings" },
  { href: "/dashboard/profile", label: "My Profile", icon: "user" },
];

export function DashboardShell({
  variant,
  user,
  children,
}: {
  variant: "admin" | "customer";
  user: { id: number; name: string; email: string; role: string };
  children: ReactNode;
}) {
  const nav = variant === "admin" ? ADMIN_NAV : CUSTOMER_NAV;
  const pathname = usePathname();
  const isStage = variant === "customer" && pathname.startsWith("/dashboard/sing");
  const router = useRouter();
  const { toast } = useToast();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("caraoke.sidebar.collapsed") === "1") setCollapsed(true);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("caraoke.sidebar.collapsed", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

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

  const isActive = (href: string) => {
    if (href === "/admin" || href === "/dashboard") return pathname === href;
    return pathname === href || pathname.startsWith(href + "/");
  };
  const activeItem = [...nav].sort((a, b) => b.href.length - a.href.length).find((item) => isActive(item.href));
  const initials = user.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  return (
    <div className="min-h-screen lg:flex">
      {mobileOpen && (
        <div className={`fixed inset-0 z-40 bg-black/70 backdrop-blur-sm ${isStage ? "" : "lg:hidden"}`} onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}

      <aside
        className={
          isStage
            ? `fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col border-r border-violet-400/10 bg-[#090817]/95 backdrop-blur-xl transition-transform duration-200 ${
                mobileOpen ? "translate-x-0" : "-translate-x-full"
              }`
            : `fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col border-r border-violet-400/10 bg-[#090817]/95 backdrop-blur-xl transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
                mobileOpen ? "translate-x-0" : "-translate-x-full"
              } ${collapsed ? "lg:w-[78px]" : "lg:w-[258px]"}`
        }
      >
        <div className={`flex h-16 items-center gap-2.5 border-b border-violet-400/10 px-4 ${collapsed ? "lg:justify-center lg:px-2" : ""}`}>
          <BrandMark size={36} />
          <div className={`min-w-0 flex-1 leading-none ${collapsed ? "lg:hidden" : ""}`}>
            <p className="brand-text text-[1.1rem] font-black tracking-tight">Caraoke</p>
            <p className="mt-0.5 text-[0.56rem] font-semibold uppercase tracking-[0.2em] text-[#8d86b8]">
              {variant === "admin" ? "Admin Console" : "Singing Studio"}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn hidden lg:inline-flex"
            onClick={toggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={16} />
          </button>
          <button type="button" className="icon-btn lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <Icon name="x" size={16} />
          </button>
        </div>

        <nav className="scrollbar-thin flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
          {nav.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.83rem] font-semibold no-underline transition-all ${
                  active
                    ? "bg-gradient-to-r from-violet-600/35 to-fuchsia-600/15 text-white shadow-[inset_0_0_0_1px_rgba(168,85,247,.38),0_8px_22px_-14px_rgba(168,85,247,.9)]"
                    : "text-[#a9a2d0] hover:bg-white/[0.045] hover:text-white"
                } ${collapsed ? "lg:justify-center lg:px-2" : ""}`}
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${active ? "bg-violet-500/30 text-pink-200" : "text-[#918ac0] group-hover:text-violet-200"}`}>
                  <Icon name={item.icon} size={17} />
                </span>
                <span className={`truncate ${collapsed ? "lg:hidden" : ""}`}>{item.label}</span>
                {active && <span className={`ml-auto h-1.5 w-1.5 rounded-full bg-pink-400 ${collapsed ? "lg:hidden" : ""}`} />}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-violet-400/10 p-3">
          <div className={`flex items-center gap-2.5 rounded-xl bg-white/[0.035] p-2.5 ${collapsed ? "lg:justify-center lg:bg-transparent lg:p-0" : ""}`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-pink-500 text-xs font-bold text-white">
              {initials || "U"}
            </span>
            <div className={`min-w-0 flex-1 ${collapsed ? "lg:hidden" : ""}`}>
              <p className="truncate text-xs font-bold text-white">{user.name}</p>
              <p className="truncate text-[0.65rem] text-[#918ac0]">{variant === "admin" ? "Administrator" : "Customer"}</p>
            </div>
            <button type="button" className="icon-btn" onClick={logout} disabled={loggingOut} title="Sign out" aria-label="Sign out">
              {loggingOut ? <Spinner size={15} /> : <Icon name="logout" size={16} />}
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {isStage ? (
          <div className="flex items-center gap-2 px-2 pt-2 sm:px-4">
            <button type="button" className="icon-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu" title="Open menu">
              <Icon name="menu" size={18} />
            </button>
            <span className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-pink-300">Karaoke stage</span>
          </div>
        ) : (
          <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-violet-400/10 bg-[#070613]/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
            <button type="button" className="icon-btn lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Icon name="menu" size={18} />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-white">{activeItem?.label ?? (variant === "admin" ? "Admin" : "Home")}</p>
              <p className="truncate text-[0.68rem] text-[#8d86b8]">
                {variant === "admin" ? "Caraoke business console" : "Sing. Connect. Shine."}
              </p>
            </div>
            <div className="hidden sm:block">
              <LiveBadge />
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-pink-500 text-xs font-bold text-white sm:hidden">
              {initials || "U"}
            </span>
          </header>
        )}
        <main className={isStage ? "min-w-0 flex-1 px-2 pb-3 pt-2 sm:px-4 sm:pb-4" : "min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8"}>{children}</main>
      </div>
    </div>
  );
}
