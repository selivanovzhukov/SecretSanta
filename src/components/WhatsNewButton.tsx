"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Sparkles, X } from "lucide-react";
import {
  CHANGELOG_ENTRIES,
  LATEST_CHANGELOG_ID,
} from "@/lib/changelog";

const STORAGE_KEY = "secretsanta:last_seen_changelog";

function readLastSeenId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeLastSeenId(id: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function WhatsNewButton() {
  const [open, setOpen] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);

  useEffect(() => {
    if (!LATEST_CHANGELOG_ID) return;
    const lastSeen = readLastSeenId();
    if (lastSeen !== LATEST_CHANGELOG_ID) {
      setHasUnread(true);
      // Slight delay so initial page paint feels smooth
      const timer = setTimeout(() => {
        setOpen(true);
      }, 450);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        handleClose();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleOpen() {
    setOpen(true);
    if (LATEST_CHANGELOG_ID) {
      writeLastSeenId(LATEST_CHANGELOG_ID);
      setHasUnread(false);
    }
  }

  function handleClose() {
    setOpen(false);
    if (LATEST_CHANGELOG_ID) {
      writeLastSeenId(LATEST_CHANGELOG_ID);
      setHasUnread(false);
    }
  }

  if (CHANGELOG_ENTRIES.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title="Що нового"
        aria-label="Що нового"
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
      >
        <Sparkles className="h-4 w-4" />
        {hasUnread && (
          <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
          </span>
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
            onClick={handleClose}
            role="dialog"
            aria-modal="true"
            aria-labelledby="changelog-modal-title"
          >
            <div
              className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-gradient-to-r from-rose-50 to-amber-50/70 px-5 py-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div>
                    <h2
                      id="changelog-modal-title"
                      className="text-base font-extrabold text-slate-900"
                    >
                      Що нового
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Останні оновлення Таємного Санти
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Закрити"
                  className="rounded-xl p-1.5 text-slate-500 hover:bg-white/80 hover:text-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
                {CHANGELOG_ENTRIES.map((entry, idx) => (
                  <article
                    key={entry.id}
                    className={
                      idx > 0 ? "border-t border-slate-100 pt-4" : undefined
                    }
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        {entry.date}
                      </span>
                      {entry.badge && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                          {entry.badge}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-sm font-bold text-slate-900">
                      {entry.title}
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-600">
                      {entry.items.map((item, itemIdx) => (
                        <li key={itemIdx} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>

              <div className="shrink-0 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 cursor-pointer"
                >
                  Зрозуміло
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
