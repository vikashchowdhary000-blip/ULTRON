"use client";

import { Brain, Cpu, Download, LogIn, LogOut, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { GoogleAuthStatus } from "@/lib/types";

interface TopNavProps {
  authStatus?: GoogleAuthStatus | null;
  onRefreshAuth?: () => void;
}

export function TopNav({ authStatus: externalAuth, onRefreshAuth }: TopNavProps) {
  const pathname = usePathname();
  const [localAuth, setLocalAuth] = useState<GoogleAuthStatus | null>(externalAuth ?? null);
  const [canInstall, setCanInstall] = useState(false);

  const auth = externalAuth ?? localAuth;

  useEffect(() => {
    if (externalAuth !== undefined) return;
    fetch("/api/auth/status")
      .then((r) => r.json())
      .then((data: GoogleAuthStatus) => setLocalAuth(data))
      .catch(() => undefined);
  }, [externalAuth]);

  useEffect(() => {
    const check = () => {
      if (typeof window !== "undefined" && window.__ultronInstallPrompt) {
        setCanInstall(true);
      }
    };
    check();
    window.addEventListener("ultron-installable", check);
    return () => window.removeEventListener("ultron-installable", check);
  }, []);

  const handleInstall = async () => {
    const promptEvt = window.__ultronInstallPrompt;
    if (!promptEvt) return;
    await promptEvt.prompt();
    window.__ultronInstallPrompt = null;
    setCanInstall(false);
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setLocalAuth({
      connected: false,
      scopes: [],
      hasCalendarRead: false,
      hasCalendarWrite: false,
      hasYoutubeRead: false,
      hasYoutubeWrite: false,
    });
    onRefreshAuth?.();
  };

  const navItems = [
    { href: "/", label: "Core", icon: Cpu },
    { href: "/memory", label: "Memory", icon: Brain },
    { href: "/hub", label: "Google Hub", icon: Sparkles },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#020306]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="relative flex h-3 w-3 items-center justify-center">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#ff3046] opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#ff3046] shadow-[0_0_12px_#ff3046]" />
          </span>
          <span className="font-display text-sm font-bold tracking-[0.24em] text-white sm:text-base">
            ULTRON
          </span>
          <span className="hidden rounded border border-[#00f0ff]/30 bg-[#00f0ff]/10 px-1.5 py-0.5 font-mono text-[10px] tracking-wider text-[#00f0ff] sm:inline-block">
            v2.5
          </span>
        </Link>

        <nav className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
          {navItems.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? "bg-[#ff3046]/20 text-white border border-[#ff3046]/50 shadow-[0_0_16px_rgba(255,48,70,0.3)]"
                    : "text-slate-400 hover:text-white hover:bg-white/5 border border-transparent"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-[#ff3046]" : ""}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {canInstall && (
            <button
              onClick={handleInstall}
              className="hidden items-center gap-1.5 rounded-full border border-[#00f0ff]/40 bg-[#00f0ff]/10 px-2.5 py-1.5 text-xs font-medium text-[#00f0ff] transition hover:bg-[#00f0ff]/20 sm:flex"
              title="Install ULTRON as an App"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install</span>
            </button>
          )}

          {auth?.connected ? (
            <div className="flex items-center gap-1.5">
              <span
                className="hidden max-w-[140px] truncate rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300 md:inline-block"
                title={auth.email || "Google Connected"}
              >
                {auth.email || "Google Linked"}
              </span>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-[#ff3046]/50 hover:text-white"
                title="Disconnect Google"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <a
              href={`/api/auth/google?returnTo=${encodeURIComponent(pathname || "/")}`}
              className="flex items-center gap-1.5 rounded-full border border-[#00f0ff]/40 bg-[#00f0ff]/10 px-3 py-1.5 text-xs font-medium text-[#00f0ff] shadow-[0_0_15px_rgba(0,240,255,0.18)] transition hover:bg-[#00f0ff]/20"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Google Sign-In</span>
              <span className="sm:hidden">Google</span>
            </a>
          )}
        </div>
      </div>
    </header>
  );
}
