"use client";
import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useAuth, isLibrarian } from "@/lib/auth-context";
import { alertsApi } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: "📊", libOnly: true },
  { href: "/catalogue", label: "Catalogue", icon: "📦", libOnly: false },
  { href: "/loans", label: "Loans", icon: "🔖", libOnly: false },
  { href: "/my-loans", label: "My Loans", icon: "📋", libOnly: false, memberOnly: true },
  { href: "/my-items", label: "My Items", icon: "🔑", libOnly: true },
  { href: "/alerts", label: "Alerts", icon: "🔔", libOnly: true },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, signOut, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [alertCount, setAlertCount] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (user && isLibrarian(user)) {
      alertsApi.count().then((r) => setAlertCount(r.data.count)).catch(() => {});
      const interval = setInterval(() => {
        alertsApi.count().then((r) => setAlertCount(r.data.count)).catch(() => {});
      }, 30000);
      return () => clearInterval(interval);
    }
  }, [user]);

  if (loading || !user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const lib = isLibrarian(user);

  const navItems = NAV_ITEMS.filter((item) => {
    if (item.libOnly && !lib) return false;
    if (item.memberOnly && lib) return false;
    return true;
  });

  const Sidebar = () => (
    <aside className="flex h-full flex-col w-64 bg-[#1a1a2e] border-r border-[#2d2d4e]">
      {/* Logo */}
      <div className="flex items-center gap-3 px-5 py-6 border-b border-[#2d2d4e]">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-600/20 border border-violet-500/30">
          <span className="text-lg">📚</span>
        </div>
        <div>
          <p className="font-bold text-white text-sm leading-none">Asset Lending</p>
          <p className="text-xs text-slate-500 mt-0.5">Library System</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={active ? "nav-link-active" : "nav-link"}
              onClick={() => setSidebarOpen(false)}
            >
              <span className="text-base">{item.icon}</span>
              <span className="flex-1">{item.label}</span>
              {item.href === "/alerts" && alertCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-bold text-white">
                  {alertCount > 99 ? "99+" : alertCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* User info + sign out */}
      <div className="border-t border-[#2d2d4e] p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-600/30 text-sm font-bold text-violet-300">
            {user.full_name[0].toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-200">{user.full_name}</p>
            <p className="text-xs text-slate-500 capitalize">{user.role}</p>
          </div>
        </div>
        <button
          id="signout-btn"
          onClick={() => { signOut(); router.push("/login"); }}
          className="btn-ghost w-full justify-center text-xs py-1.5"
        >
          Sign out
        </button>
      </div>
    </aside>
  );

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Desktop sidebar */}
      <div className="hidden md:flex md:shrink-0">
        <Sidebar />
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setSidebarOpen(false)} />
          <div className="relative flex w-64 flex-col">
            <Sidebar />
          </div>
        </div>
      )}

      {/* Main content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Mobile header */}
        <header className="flex items-center gap-4 border-b border-[#2d2d4e] bg-[#1a1a2e] px-4 py-3 md:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            className="btn-ghost p-2 text-slate-400"
          >
            ☰
          </button>
          <span className="font-semibold text-white">Asset Lending</span>
          {lib && alertCount > 0 && (
            <Link href="/alerts" className="ml-auto">
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-bold text-white">
                {alertCount}
              </span>
            </Link>
          )}
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
