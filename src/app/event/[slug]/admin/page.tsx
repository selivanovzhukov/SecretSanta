"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  Flag,
  Link2,
  RotateCcw,
  Settings,
  ShieldAlert,
  Shuffle,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { ConfirmModal } from "@/components/ConfirmModal";
import { CopyButton } from "@/components/CopyButton";
import { getDictionary } from "@/lib/i18n";
import {
  removeLocalCreatedEvent,
  saveLocalCreatedEvent,
} from "@/lib/my-events";

interface AdminEvent {
  id: string;
  slug: string;
  title: string;
  description: string;
  budget: string;
  eventDate: string;
  location: string;
  allowSelfRegister: boolean;
  enableWishlist: boolean;
  enableChat: boolean;
  showReportToParticipants: boolean;
  status: "OPEN" | "DRAWN" | "COMPLETED";
}

interface ReportRow {
  santaId: string;
  santaName: string;
  recipientId: string;
  recipientName: string;
}

interface AdminParticipant {
  id: string;
  name: string;
  hasPin: boolean;
  hasWishlist: boolean;
}

interface Exclusion {
  id: string;
  santaId: string;
  recipientId: string;
}

export default function AdminPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = params.slug;
  const token = searchParams.get("token") || "";
  const tgNotified = searchParams.get("tgNotified") === "1";
  const t = getDictionary("uk");

  const [event, setEvent] = useState<AdminEvent | null>(null);
  const [participants, setParticipants] = useState<AdminParticipant[]>([]);
  const [exclusions, setExclusions] = useState<Exclusion[]>([]);
  const [report, setReport] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [unauthorized, setUnauthorized] = useState(false);

  // Add participant
  const [newName, setNewName] = useState("");
  const [addError, setAddError] = useState("");

  // Exclusions
  const [exSanta, setExSanta] = useState("");
  const [exRecipient, setExRecipient] = useState("");
  const [exMutual, setExMutual] = useState(true);
  const [exError, setExError] = useState("");

  // Draw, Complete & Delete
  const [drawError, setDrawError] = useState("");
  const [drawBusy, setDrawBusy] = useState(false);
  const [confirmRedraw, setConfirmRedraw] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [completeBusy, setCompleteBusy] = useState(false);
  const [showReportToParticipants, setShowReportToParticipants] =
    useState(false);
  const [togglingReport, setTogglingReport] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Settings
  const [title, setTitle] = useState("");
  const [budget, setBudget] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [allowSelfRegister, setAllowSelfRegister] = useState(true);
  const [enableWishlist, setEnableWishlist] = useState(true);
  const [enableChat, setEnableChat] = useState(true);
  const [savedSettings, setSavedSettings] = useState(false);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const shareUrl = `${origin}/event/${slug}`;
  const adminUrl = `${origin}/event/${slug}/admin?token=${encodeURIComponent(token)}`;
  const tgAppBase = process.env.NEXT_PUBLIC_TELEGRAM_APP_URL?.trim() || "";
  const tgMiniAppUrl = tgAppBase ? `${tgAppBase}?startapp=${slug}` : "";
  const tgShareIntentUrl = tgMiniAppUrl
    ? `https://t.me/share/url?url=${encodeURIComponent(tgMiniAppUrl)}&text=${encodeURIComponent(
        `Приєднуйся до Таємного Санти: ${event?.title || ""}`
      )}`
    : "";

  const loadData = useCallback(async () => {
    if (!token) {
      setUnauthorized(true);
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`/api/events/${slug}`, {
        headers: { "x-admin-token": token },
      });
      if (!res.ok) {
        setUnauthorized(true);
        setLoading(false);
        return;
      }
      const data = await res.json();
      if (!data.exclusions) {
        setUnauthorized(true);
        setLoading(false);
        return;
      }

      setEvent(data.event);
      setParticipants(data.participants || []);
      setExclusions(data.exclusions || []);
      setReport(data.report || []);
      setShowReportToParticipants(Boolean(data.event.showReportToParticipants));

      saveLocalCreatedEvent({
        slug,
        title: data.event.title,
        status: data.event.status,
        eventDate: data.event.eventDate,
        adminToken: token,
      });

      setTitle(data.event.title);
      setBudget(data.event.budget);
      setEventDate(data.event.eventDate);
      setLocation(data.event.location);
      setDescription(data.event.description);
      setAllowSelfRegister(data.event.allowSelfRegister);
      setEnableWishlist(data.event.enableWishlist);
      setEnableChat(data.event.enableChat);
    } finally {
      setLoading(false);
    }
  }, [slug, token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAddParticipant(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setAddError("");
    const res = await fetch(`/api/events/${slug}/participants`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify({ name: newName.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAddError(data.error || "Помилка додавання");
    } else {
      setNewName("");
      await loadData();
    }
  }

  async function handleDeleteParticipant(id: string) {
    await fetch(`/api/events/${slug}/participants/${id}`, {
      method: "DELETE",
      headers: { "x-admin-token": token },
    });
    await loadData();
  }

  async function handleAddExclusion(e: React.FormEvent) {
    e.preventDefault();
    setExError("");
    const res = await fetch(`/api/events/${slug}/exclusions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify({
        santaId: exSanta,
        recipientId: exRecipient,
        mutual: exMutual,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setExError(data.error || "Помилка додавання виключення");
    } else {
      setExSanta("");
      setExRecipient("");
      await loadData();
    }
  }

  async function handleDeleteExclusion(id: string) {
    await fetch(`/api/events/${slug}/exclusions?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "x-admin-token": token },
    });
    await loadData();
  }

  async function handleRunDraw() {
    setDrawBusy(true);
    setDrawError("");
    try {
      const res = await fetch(`/api/events/${slug}/draw`, {
        method: "POST",
        headers: { "x-admin-token": token },
      });
      const data = await res.json();
      if (!res.ok) {
        setDrawError(data.error || "Не вдалося провести жеребкування");
      } else {
        await loadData();
      }
    } finally {
      setDrawBusy(false);
    }
  }

  async function handleResetDraw() {
    setConfirmRedraw(false);
    setDrawBusy(true);
    setDrawError("");
    try {
      const res = await fetch(`/api/events/${slug}/draw`, {
        method: "DELETE",
        headers: { "x-admin-token": token },
      });
      const data = await res.json();
      if (!res.ok) {
        setDrawError(data.error || "Не вдалося скинути жеребкування");
      } else {
        await loadData();
      }
    } finally {
      setDrawBusy(false);
    }
  }

  async function handleCompleteEvent() {
    setConfirmComplete(false);
    setCompleteBusy(true);
    setDrawError("");
    try {
      const res = await fetch(`/api/events/${slug}/complete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": token,
        },
        body: JSON.stringify({
          showReportToParticipants,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDrawError(data.error || "Не вдалося завершити подію");
      } else {
        await loadData();
      }
    } finally {
      setCompleteBusy(false);
    }
  }

  async function handleToggleReportVisibility(nextValue: boolean) {
    setTogglingReport(true);
    setShowReportToParticipants(nextValue);
    try {
      const res = await fetch(`/api/events/${slug}/admin`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": token,
        },
        body: JSON.stringify({ showReportToParticipants: nextValue }),
      });
      if (!res.ok) {
        setShowReportToParticipants(!nextValue);
      } else {
        await loadData();
      }
    } catch {
      setShowReportToParticipants(!nextValue);
    } finally {
      setTogglingReport(false);
    }
  }

  async function handleDeleteEvent() {
    setConfirmDelete(false);
    setDeleteBusy(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/events/${slug}/admin`, {
        method: "DELETE",
        headers: { "x-admin-token": token },
      });
      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error || "Не вдалося видалити подію");
        setDeleteBusy(false);
      } else {
        removeLocalCreatedEvent(slug);
        router.push("/");
      }
    } catch {
      setDeleteError("Помилка з'єднання");
      setDeleteBusy(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavedSettings(false);
    const res = await fetch(`/api/events/${slug}/admin`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify({
        title,
        budget,
        eventDate,
        location,
        description,
        allowSelfRegister,
        enableWishlist,
        enableChat,
      }),
    });
    if (res.ok) {
      setSavedSettings(true);
      setTimeout(() => setSavedSettings(false), 2500);
      await loadData();
    }
  }

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Завантаження панелі організатора...
      </div>
    );
  }

  if (unauthorized || !event) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-white p-8 text-center shadow-xs">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-600" />
        <h1 className="mt-3 text-xl font-bold text-slate-900">
          Доступ заборонено
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Потрібне дійсне секретне посилання організатора з токеном доступу.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Link
            href={`/event/${slug}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t.admin.backToEvent}</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            {t.nav.home}
          </Link>
        </div>
      </div>
    );
  }

  const nameById = new Map(participants.map((p) => [p.id, p.name]));

  return (
    <main className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-rose-600">
            {t.admin.title}
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900">{event.title}</h1>
        </div>
        <Link
          href={`/event/${slug}`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t.admin.backToEvent}</span>
        </Link>
      </div>

      {/* Links */}
      {tgNotified && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-medium text-sky-900">
          Посилання на подію та кнопку входу в панель організатора надіслано вам у чат бота в Telegram!
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <Link2 className="h-5 w-5 text-rose-600" />
          <h2 className="text-lg font-bold text-slate-900">{t.admin.linksTitle}</h2>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-600">
            {t.admin.shareLinkLabel}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
            />
            <CopyButton text={shareUrl} />
          </div>
        </div>

        {tgMiniAppUrl && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-sky-700">
              Посилання для Telegram Mini App
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                readOnly
                value={tgMiniAppUrl}
                className="min-w-[180px] flex-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900"
              />
              <CopyButton text={tgMiniAppUrl} />
              <a
                href={tgShareIntentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700"
              >
                Поділитися в Telegram
              </a>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-amber-700">
            {t.admin.adminLinkLabel}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={adminUrl}
              className="flex-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
            />
            <CopyButton text={adminUrl} />
          </div>
        </div>
      </section>

      {/* Draw Control */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shuffle className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">
              {t.admin.drawSectionTitle}
            </h2>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              event.status === "COMPLETED"
                ? "bg-indigo-100 text-indigo-800"
                : event.status === "DRAWN"
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {event.status === "COMPLETED"
              ? t.event.statusCompleted
              : event.status === "DRAWN"
              ? t.event.statusDrawn
              : t.event.statusOpen}
          </span>
        </div>

        {event.status === "OPEN" ? (
          <div className="mt-4 space-y-3">
            {participants.length < 3 && (
              <p className="text-xs text-amber-700">{t.admin.minParticipantsHint}</p>
            )}
            {drawError && (
              <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {drawError}
              </p>
            )}
            <button
              type="button"
              disabled={drawBusy || participants.length < 3}
              onClick={handleRunDraw}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <Shuffle className="h-4 w-4" />
              <span>{t.admin.drawButton}</span>
            </button>
          </div>
        ) : event.status === "DRAWN" ? (
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>Пари сформовані! Учасники вже можуть переглядати результати.</span>
            </div>
            {drawError && (
              <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {drawError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={completeBusy || drawBusy}
                onClick={() => setConfirmComplete(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>{t.admin.completeButton}</span>
              </button>
              <button
                type="button"
                disabled={drawBusy || completeBusy}
                onClick={() => setConfirmRedraw(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.admin.redrawButton}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-2 text-sm font-medium text-indigo-700">
            <CheckCircle2 className="h-4 w-4" />
            <span>Подію завершено! Перегляньте підсумковий звіт нижче.</span>
          </div>
        )}
      </section>

      {/* Event Report (only when COMPLETED) */}
      {event.status === "COMPLETED" && (
        <section className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">
              {t.admin.reportTitle}
            </h2>
          </div>

          <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5 space-y-1.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                checked={showReportToParticipants}
                disabled={togglingReport}
                onChange={(e) =>
                  handleToggleReportVisibility(e.target.checked)
                }
                className="h-4 w-4 rounded accent-indigo-600"
              />
              <span>{t.admin.showReportToParticipantsLabel}</span>
            </label>
            <p className="text-xs text-slate-600 pl-6.5">
              {showReportToParticipants
                ? t.admin.reportVisibleHint
                : t.admin.reportHiddenHint}
            </p>
          </div>

          {report.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/60">
              {report.map((row) => (
                <div
                  key={`${row.santaId}-${row.recipientId}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                >
                  <span className="font-semibold text-slate-900">
                    {row.santaName}
                  </span>
                  <ArrowRight className="h-4 w-4 text-indigo-500 shrink-0" />
                  <span className="font-semibold text-rose-700">
                    {row.recipientName}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Participants */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-rose-600" />
          <h2 className="text-lg font-bold text-slate-900">
            {t.event.participantsTitle} ({participants.length})
          </h2>
        </div>

        {event.status === "OPEN" && (
          <form onSubmit={handleAddParticipant} className="mt-4 flex gap-2">
            <input
              type="text"
              maxLength={60}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t.admin.addParticipantPlaceholder}
              className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-rose-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>{t.admin.addParticipantButton}</span>
            </button>
          </form>
        )}
        {addError && <p className="mt-2 text-xs text-rose-600">{addError}</p>}

        <div className="mt-4 divide-y divide-slate-100">
          {participants.length === 0 ? (
            <p className="py-4 text-sm text-slate-400">{t.event.noParticipants}</p>
          ) : (
            participants.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 py-2.5 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{p.name}</span>
                  {p.hasPin && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                      PIN
                    </span>
                  )}
                  {event.enableWishlist && p.hasWishlist && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-700">
                      Вішліст
                    </span>
                  )}
                </div>
                {event.status === "OPEN" && (
                  <button
                    type="button"
                    onClick={() => handleDeleteParticipant(p.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    aria-label="Видалити учасника"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Exclusions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Ban className="h-5 w-5 text-rose-600" />
          <h2 className="text-lg font-bold text-slate-900">
            {t.admin.exclusionsTitle}
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">{t.admin.exclusionsHint}</p>

        {event.status === "OPEN" && participants.length >= 2 && (
          <form onSubmit={handleAddExclusion} className="mt-4 space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={exSanta}
                onChange={(e) => setExSanta(e.target.value)}
                required
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">{t.admin.santaLabel}...</option>
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={exRecipient}
                onChange={(e) => setExRecipient(e.target.value)}
                required
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">{t.admin.recipientLabel}...</option>
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={exMutual}
                  onChange={(e) => setExMutual(e.target.checked)}
                  className="h-4 w-4 rounded accent-rose-600"
                />
                <span>{t.admin.mutualLabel}</span>
              </label>
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                {t.admin.addExclusion}
              </button>
            </div>
            {exError && <p className="text-xs text-rose-600">{exError}</p>}
          </form>
        )}

        {exclusions.length > 0 && (
          <div className="mt-4 space-y-2">
            {exclusions.map((ex) => (
              <div
                key={ex.id}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2 text-xs text-slate-700"
              >
                <span>
                  <strong>{nameById.get(ex.santaId) || "?"}</strong> ✕{" "}
                  <strong>{nameById.get(ex.recipientId) || "?"}</strong>
                </span>
                {event.status === "OPEN" && (
                  <button
                    type="button"
                    onClick={() => handleDeleteExclusion(ex.id)}
                    className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Event Settings */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Settings className="h-5 w-5 text-slate-600" />
          <h2 className="text-lg font-bold text-slate-900">
            {t.admin.eventSettingsTitle}
          </h2>
        </div>

        <form onSubmit={handleSaveSettings} className="mt-4 space-y-3">
          <input
            type="text"
            required
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t.home.eventTitlePlaceholder}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              maxLength={100}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder={t.home.budgetPlaceholder}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
            <input
              type="text"
              maxLength={100}
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              placeholder={t.home.datePlaceholder}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
          </div>
          <input
            type="text"
            maxLength={120}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder={t.home.locationPlaceholder}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
          <textarea
            rows={2}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.home.descriptionPlaceholder}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
          />
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={allowSelfRegister}
                onChange={(e) => setAllowSelfRegister(e.target.checked)}
                className="h-4 w-4 rounded accent-rose-600"
              />
              <span>{t.home.allowSelfRegisterLabel}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={enableWishlist}
                onChange={(e) => setEnableWishlist(e.target.checked)}
                className="h-4 w-4 rounded accent-rose-600"
              />
              <span>{t.home.enableWishlistLabel}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={enableChat}
                onChange={(e) => setEnableChat(e.target.checked)}
                className="h-4 w-4 rounded accent-rose-600"
              />
              <span>{t.home.enableChatLabel}</span>
            </label>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              {t.admin.saveSettings}
            </button>
            {savedSettings && (
              <span className="text-xs font-semibold text-emerald-600">
                {t.event.savedWishlist}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* Danger Zone */}
      <section className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-rose-600" />
          <h2 className="text-lg font-bold text-rose-900">
            {t.admin.dangerZoneTitle}
          </h2>
        </div>
        <p className="text-xs text-rose-800/80">{t.admin.deleteEventHint}</p>
        {deleteError && (
          <p className="rounded-xl bg-rose-100 px-3.5 py-2 text-xs font-medium text-rose-700">
            {deleteError}
          </p>
        )}
        <button
          type="button"
          disabled={deleteBusy}
          onClick={() => setConfirmDelete(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>{t.admin.deleteEventButton}</span>
        </button>
      </section>

      <ConfirmModal
        open={confirmRedraw}
        title={t.admin.redrawButton}
        message={t.admin.redrawWarning}
        danger
        confirmLabel="Скинути"
        onConfirm={handleResetDraw}
        onCancel={() => setConfirmRedraw(false)}
      />

      <ConfirmModal
        open={confirmComplete}
        title={t.admin.completeConfirmTitle}
        message={t.admin.completeConfirmMessage}
        confirmLabel={t.admin.completeConfirmButton}
        onConfirm={handleCompleteEvent}
        onCancel={() => setConfirmComplete(false)}
      />

      <ConfirmModal
        open={confirmDelete}
        title={t.admin.deleteConfirmTitle}
        message={t.admin.deleteConfirmMessage}
        danger
        confirmLabel={t.admin.deleteConfirmButton}
        onConfirm={handleDeleteEvent}
        onCancel={() => setConfirmDelete(false)}
      />
    </main>
  );
}
