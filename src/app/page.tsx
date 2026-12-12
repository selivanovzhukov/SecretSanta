"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar, Gift, Settings, Sparkles } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import { detectPlatform } from "@/lib/platform";

interface CreatedEventItem {
  slug: string;
  title: string;
  status?: "OPEN" | "DRAWN";
  eventDate?: string;
  adminToken?: string | null;
  createdAt?: number;
}

interface ParticipatingEventItem {
  slug: string;
  title: string;
  status: "OPEN" | "DRAWN";
  eventDate?: string;
  participantName?: string;
}

const LOCAL_EVENTS_KEY = "ss_created_events_v1";

function readLocalCreatedEvents(): CreatedEventItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalCreatedEvent(item: CreatedEventItem) {
  if (typeof window === "undefined") return;
  try {
    const existing = readLocalCreatedEvents().filter(
      (e) => e.slug !== item.slug
    );
    const next = [item, ...existing].slice(0, 20);
    window.localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export default function HomePage() {
  const t = getDictionary("uk");
  const router = useRouter();

  const [title, setTitle] = useState("");
  const [organizerName, setOrganizerName] = useState("");
  const [budget, setBudget] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [allowSelfRegister, setAllowSelfRegister] = useState(true);
  const [enableWishlist, setEnableWishlist] = useState(true);
  const [enableChat, setEnableChat] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [tgInitData, setTgInitData] = useState<string | null>(null);
  const [createdEvents, setCreatedEvents] = useState<CreatedEventItem[]>([]);
  const [participatingEvents, setParticipatingEvents] = useState<
    ParticipatingEventItem[]
  >([]);

  useEffect(() => {
    const localItems = readLocalCreatedEvents();
    if (localItems.length > 0) {
      setCreatedEvents(localItems);
    }

    const platform = detectPlatform();
    if (platform.kind === "telegram" && platform.initData) {
      setTgInitData(platform.initData);
      fetch("/api/events/mine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: platform.initData }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data) return;
          const serverCreated: CreatedEventItem[] = data.createdEvents || [];
          const seen = new Set(serverCreated.map((e) => e.slug));
          const merged = [
            ...serverCreated,
            ...localItems.filter((e) => !seen.has(e.slug)),
          ];
          setCreatedEvents(merged);

          const createdSlugs = new Set(merged.map((e) => e.slug));
          const serverPart: ParticipatingEventItem[] = (
            data.participatingEvents || []
          ).filter((p: ParticipatingEventItem) => !createdSlugs.has(p.slug));
          setParticipatingEvents(serverPart);
        })
        .catch(() => {
          // Non-fatal: keep local list
        });
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || submitting) return;

    setSubmitting(true);
    setError("");

    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          organizerName: organizerName.trim(),
          budget: budget.trim(),
          eventDate: eventDate.trim(),
          location: location.trim(),
          description: description.trim(),
          allowSelfRegister,
          enableWishlist,
          enableChat,
          ...(tgInitData ? { initData: tgInitData } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не вдалося створити подію");
        setSubmitting(false);
        return;
      }

      saveLocalCreatedEvent({
        slug: data.slug,
        title: title.trim(),
        status: "OPEN",
        eventDate: eventDate.trim(),
        adminToken: data.adminToken,
        createdAt: Date.now(),
      });

      const notifiedParam = data.telegramNotified ? "&tgNotified=1" : "";
      router.push(
        `/event/${data.slug}/admin?token=${encodeURIComponent(
          data.adminToken
        )}${notifiedParam}`
      );
    } catch {
      setError("Помилка мережі. Спробуйте ще раз.");
      setSubmitting(false);
    }
  }

  return (
    <main className="space-y-6">
      <header className="text-center">
        <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-md">
          <Gift className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900">
          {t.app.name}
        </h1>
        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          {t.app.tagline}
        </p>
      </header>

      {(createdEvents.length > 0 || participatingEvents.length > 0) && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 space-y-4">
          {createdEvents.length > 0 && (
            <div>
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-rose-600" />
                <h2 className="text-lg font-bold text-slate-900">
                  Мої створені події
                </h2>
              </div>
              <div className="mt-3 space-y-2.5">
                {createdEvents.map((ev) => (
                  <div
                    key={ev.slug}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-slate-900">
                        {ev.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {ev.status && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              ev.status === "DRAWN"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {ev.status === "DRAWN"
                              ? t.event.statusDrawn
                              : t.event.statusOpen}
                          </span>
                        )}
                        {ev.eventDate && (
                          <span className="text-xs text-slate-500">
                            {ev.eventDate}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {ev.adminToken && (
                        <Link
                          href={`/event/${ev.slug}/admin?token=${encodeURIComponent(
                            ev.adminToken
                          )}`}
                          className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          <Settings className="h-3.5 w-3.5" />
                          <span>Адмінка</span>
                        </Link>
                      )}
                      <Link
                        href={`/event/${ev.slug}`}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Подія
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {participatingEvents.length > 0 && (
            <div className={createdEvents.length > 0 ? "border-t border-slate-100 pt-4" : ""}>
              <h3 className="text-sm font-bold text-slate-700">
                Події, в яких я беру участь
              </h3>
              <div className="mt-2.5 space-y-2">
                {participatingEvents.map((ev) => (
                  <Link
                    key={ev.slug}
                    href={`/event/${ev.slug}`}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 hover:border-rose-300"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {ev.title}
                      </p>
                      {ev.participantName && (
                        <p className="text-xs text-slate-500">
                          Учасник: {ev.participantName}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        ev.status === "DRAWN"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {ev.status === "DRAWN"
                        ? t.event.statusDrawn
                        : t.event.statusOpen}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-900">
            {t.home.createTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-500">{t.home.createSubtitle}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t.home.eventTitleLabel}
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.home.eventTitlePlaceholder}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t.home.organizerNameLabel}
            </label>
            <input
              type="text"
              maxLength={60}
              value={organizerName}
              onChange={(e) => setOrganizerName(e.target.value)}
              placeholder={t.home.organizerNamePlaceholder}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                {t.home.budgetLabel}
              </label>
              <input
                type="text"
                maxLength={100}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder={t.home.budgetPlaceholder}
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                {t.home.dateLabel}
              </label>
              <input
                type="text"
                maxLength={100}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                placeholder={t.home.datePlaceholder}
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t.home.locationLabel}
            </label>
            <input
              type="text"
              maxLength={120}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={t.home.locationPlaceholder}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              {t.home.descriptionLabel}
            </label>
            <textarea
              rows={3}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.home.descriptionPlaceholder}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2.5">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <input
                type="checkbox"
                checked={allowSelfRegister}
                onChange={(e) => setAllowSelfRegister(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-rose-600"
              />
              <span className="text-sm text-slate-700">
                {t.home.allowSelfRegisterLabel}
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <input
                type="checkbox"
                checked={enableWishlist}
                onChange={(e) => setEnableWishlist(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-rose-600"
              />
              <span className="text-sm text-slate-700">
                {t.home.enableWishlistLabel}
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <input
                type="checkbox"
                checked={enableChat}
                onChange={(e) => setEnableChat(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-rose-600"
              />
              <span className="text-sm text-slate-700">
                {t.home.enableChatLabel}
              </span>
            </label>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            <span>{submitting ? t.home.creating : t.home.submitCreate}</span>
          </button>
        </form>
      </section>
    </main>
  );
}
