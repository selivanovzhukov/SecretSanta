"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Calendar,
  ChevronDown,
  Gift,
  Plus,
  Settings,
} from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import { WhatsNewButton } from "@/components/WhatsNewButton";
import {
  type CreatedEventItem,
  type ParticipatingEventItem,
  MY_EVENTS_UPDATED_EVENT,
  loadMyEvents,
  readLocalCreatedEvents,
} from "@/lib/my-events";

export function AppNavbar() {
  const t = getDictionary("uk");
  const pathname = usePathname();
  const router = useRouter();

  const [menuOpen, setMenuOpen] = useState(false);
  const [createdEvents, setCreatedEvents] = useState<CreatedEventItem[]>([]);
  const [participatingEvents, setParticipatingEvents] = useState<
    ParticipatingEventItem[]
  >([]);
  const menuRef = useRef<HTMLDivElement>(null);

  const refreshEvents = useCallback(async () => {
    const local = readLocalCreatedEvents();
    if (local.length > 0) {
      setCreatedEvents((prev) => (prev.length === 0 ? local : prev));
    }
    const data = await loadMyEvents();
    setCreatedEvents(data.createdEvents);
    setParticipatingEvents(data.participatingEvents);
  }, []);

  useEffect(() => {
    refreshEvents();
  }, [refreshEvents, pathname]);

  useEffect(() => {
    const onUpdated = () => {
      refreshEvents();
    };
    window.addEventListener(MY_EVENTS_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener(MY_EVENTS_UPDATED_EVENT, onUpdated);
    };
  }, [refreshEvents]);

  // Close menu on route change
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Close menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;

    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  function handleNewEventClick(e: React.MouseEvent) {
    setMenuOpen(false);
    if (pathname === "/") {
      e.preventDefault();
      const el = document.getElementById("create-event");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        const firstInput = el.querySelector("input");
        if (firstInput instanceof HTMLInputElement) {
          setTimeout(() => firstInput.focus({ preventScroll: true }), 300);
        }
      }
    } else {
      e.preventDefault();
      router.push("/#create-event");
    }
  }

  const totalEvents = createdEvents.length + participatingEvents.length;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-[#fdf8f4]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link
          href="/"
          className="flex min-w-0 items-center gap-2 font-extrabold tracking-tight text-slate-900 hover:opacity-85"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
            <Gift className="h-4 w-4" />
          </span>
          <span className="truncate text-sm sm:text-base">{t.app.name}</span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <WhatsNewButton />

          {/* My Events dropdown */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => {
                const next = !menuOpen;
                setMenuOpen(next);
                if (next) {
                  refreshEvents();
                }
              }}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer sm:px-3 ${
                menuOpen
                  ? "border-rose-300 bg-rose-50 text-rose-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Calendar className="h-3.5 w-3.5 text-rose-600 shrink-0" />
              <span>{t.nav.myEvents}</span>
              {totalEvents > 0 && (
                <span className="rounded-full bg-rose-100 px-1.5 py-0.2 text-[10px] font-bold text-rose-700">
                  {totalEvents}
                </span>
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                  menuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-[calc(100vw-2rem)] max-w-xs rounded-2xl border border-slate-200 bg-white p-3 shadow-xl sm:w-80"
              >
                <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-0.5">
                  {createdEvents.length > 0 && (
                    <div>
                      <p className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {t.nav.createdSection}
                      </p>
                      <div className="mt-1.5 space-y-1.5">
                        {createdEvents.map((ev) => {
                          const isCurrentEvent =
                            pathname === `/event/${ev.slug}` ||
                            pathname === `/event/${ev.slug}/admin`;
                          return (
                            <div
                              key={ev.slug}
                              className={`rounded-xl border p-2.5 ${
                                isCurrentEvent
                                  ? "border-rose-200 bg-rose-50/50"
                                  : "border-slate-100 bg-slate-50/70"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-xs font-bold text-slate-900">
                                  {ev.title}
                                </p>
                                {ev.status && (
                                  <span
                                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                      ev.status === "COMPLETED"
                                        ? "bg-indigo-100 text-indigo-800"
                                        : ev.status === "DRAWN"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-amber-100 text-amber-800"
                                    }`}
                                  >
                                    {ev.status === "COMPLETED"
                                      ? t.event.statusCompleted
                                      : ev.status === "DRAWN"
                                      ? t.event.statusDrawn
                                      : t.event.statusOpen}
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 flex items-center gap-1.5">
                                {ev.adminToken && (
                                  <Link
                                    href={`/event/${ev.slug}/admin?token=${encodeURIComponent(
                                      ev.adminToken
                                    )}`}
                                    onClick={() => setMenuOpen(false)}
                                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                                  >
                                    <Settings className="h-3 w-3" />
                                    <span>{t.nav.adminPanel}</span>
                                  </Link>
                                )}
                                <Link
                                  href={`/event/${ev.slug}`}
                                  onClick={() => setMenuOpen(false)}
                                  className="inline-flex flex-1 items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  {t.nav.eventPage}
                                </Link>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {participatingEvents.length > 0 && (
                    <div
                      className={
                        createdEvents.length > 0
                          ? "border-t border-slate-100 pt-2.5"
                          : ""
                      }
                    >
                      <p className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {t.nav.participatingSection}
                      </p>
                      <div className="mt-1.5 space-y-1">
                        {participatingEvents.map((ev) => {
                          const isCurrent = pathname === `/event/${ev.slug}`;
                          return (
                            <Link
                              key={ev.slug}
                              href={`/event/${ev.slug}`}
                              onClick={() => setMenuOpen(false)}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 transition ${
                                isCurrent
                                  ? "border-rose-200 bg-rose-50/50"
                                  : "border-slate-100 bg-white hover:border-rose-200"
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-slate-900">
                                  {ev.title}
                                </p>
                                {ev.participantName && (
                                  <p className="truncate text-[11px] text-slate-500">
                                    {ev.participantName}
                                  </p>
                                )}
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                  ev.status === "COMPLETED"
                                    ? "bg-indigo-100 text-indigo-800"
                                    : ev.status === "DRAWN"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {ev.status === "COMPLETED"
                                  ? t.event.statusCompleted
                                  : ev.status === "DRAWN"
                                  ? t.event.statusDrawn
                                  : t.event.statusOpen}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {totalEvents === 0 && (
                    <p className="px-2 py-3 text-center text-xs text-slate-500">
                      {t.nav.noEventsYet}
                    </p>
                  )}
                </div>

                <div className="mt-3 border-t border-slate-100 pt-2.5">
                  <Link
                    href="/#create-event"
                    onClick={handleNewEventClick}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t.nav.createFirstEvent}</span>
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Create New Event quick button */}
          <Link
            href="/#create-event"
            onClick={handleNewEventClick}
            className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 sm:px-3"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{t.nav.newEvent}</span>
            <span className="sm:hidden">{t.nav.newEventShort}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
