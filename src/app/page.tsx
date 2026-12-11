"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Gift, Sparkles } from "lucide-react";
import { getDictionary } from "@/lib/i18n";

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
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не вдалося створити подію");
        setSubmitting(false);
        return;
      }

      router.push(`/event/${data.slug}/admin?token=${encodeURIComponent(data.adminToken)}`);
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

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-900">{t.home.createTitle}</h2>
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
