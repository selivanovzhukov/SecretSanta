"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  Eye,
  EyeOff,
  Gift,
  Heart,
  KeyRound,
  LogOut,
  MapPin,
  Settings,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { AnonymousChat } from "@/components/AnonymousChat";
import { EventWishlistManager } from "@/components/EventWishlistManager";
import {
  WishlistItemCard,
  type WishlistItemClient,
} from "@/components/WishlistItemCard";
import { getDictionary } from "@/lib/i18n";
import { getLocalCreatedEvent, loadMyEvents } from "@/lib/my-events";
import { detectPlatform } from "@/lib/platform";

interface PublicEvent {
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

interface PublicParticipant {
  id: string;
  name: string;
  hasPin: boolean;
  hasTelegram?: boolean;
  hasWishlist: boolean;
}

interface MeResponse {
  me: {
    id: string;
    name: string;
    wishlist: string;
    hasTelegram?: boolean;
    wishlistItems?: WishlistItemClient[];
  };
  recipient: {
    id: string;
    name: string;
    wishlist: string;
    wishlistItems?: WishlistItemClient[];
  } | null;
  authMethod?: "pin" | "telegram";
}

function getTgLogoutStorageKey(slug: string) {
  return `secretsanta:tg-logged-out:${slug}`;
}

function getPinSessionStorageKey(slug: string) {
  return `secretsanta:pin-session-active:${slug}`;
}

function isTgAutoLoginSuppressed(slug: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(getTgLogoutStorageKey(slug)) === "1";
  } catch {
    return false;
  }
}

function setTgAutoLoginSuppressed(slug: string, suppressed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const key = getTgLogoutStorageKey(slug);
    if (suppressed) {
      window.sessionStorage.setItem(key, "1");
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors in restricted webviews
  }
}

function isPinSessionActive(slug: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(getPinSessionStorageKey(slug)) === "1";
  } catch {
    return false;
  }
}

function setPinSessionActive(slug: string, active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const key = getPinSessionStorageKey(slug);
    if (active) {
      window.sessionStorage.setItem(key, "1");
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors in restricted webviews
  }
}

export default function EventPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const t = getDictionary("uk");

  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [participants, setParticipants] = useState<PublicParticipant[]>([]);
  const [report, setReport] = useState<ReportRow[]>([]);
  const [meData, setMeData] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Login modal/panel state
  const [selectedParticipant, setSelectedParticipant] =
    useState<PublicParticipant | null>(null);
  const [pin, setPin] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  // Self-register state
  const [joinName, setJoinName] = useState("");
  const [joinPin, setJoinPin] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joinBusy, setJoinBusy] = useState(false);

  // Logged-in state
  const [revealed, setRevealed] = useState(false);
  const [wishlist, setWishlist] = useState("");
  const [savingWishlist, setSavingWishlist] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [deepLinkChat, setDeepLinkChat] = useState<
    "as_santa" | "as_recipient" | undefined
  >(undefined);
  const [deepLinkFocus, setDeepLinkFocus] = useState<"wishlist" | null>(null);
  const deepLinkScrolledRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const chatParam = sp.get("chat");
    if (chatParam === "as_santa" || chatParam === "as_recipient") {
      setDeepLinkChat(chatParam);
    }
    if (sp.get("focus") === "wishlist") {
      setDeepLinkFocus("wishlist");
    }
  }, []);

  useEffect(() => {
    if (deepLinkScrolledRef.current || !meData || !event) return;
    const targetId =
      deepLinkChat &&
      event.enableChat &&
      (event.status === "DRAWN" || event.status === "COMPLETED")
        ? "chat"
        : deepLinkFocus === "wishlist" && meData.recipient
        ? "recipient-wishlist"
        : null;
    if (!targetId) return;

    deepLinkScrolledRef.current = true;
    requestAnimationFrame(() => {
      document
        .getElementById(targetId)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [deepLinkChat, deepLinkFocus, meData, event]);

  // Telegram Mini App state
  const [tgInitData, setTgInitData] = useState<string | null>(null);
  const [tgUser, setTgUser] = useState<{ id: string; displayName: string } | null>(
    null
  );
  const [tgLinkedParticipantId, setTgLinkedParticipantId] = useState<
    string | null
  >(null);
  const [adminAccess, setAdminAccess] = useState<{
    token: string;
    organizerParticipantId: string | null;
    isTelegramCreator: boolean;
  } | null>(null);

  const loadData = useCallback(
    async (options?: { allowTelegramAutoLogin?: boolean }) => {
      try {
        const eventRes = await fetch(`/api/events/${slug}`);
        if (eventRes.status === 404) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const eventJson = await eventRes.json();
        setEvent(eventJson.event);
        setParticipants(eventJson.participants || []);
        setReport(eventJson.report || []);

        const meRes = await fetch(`/api/events/${slug}/me`);
        let activeMe: MeResponse | null = null;
        if (meRes.ok) {
          const meJson: MeResponse = await meRes.json();
          if (meJson.authMethod === "pin" && !isPinSessionActive(slug)) {
            // App/tab was closed and reopened: expire stale PIN session
            await fetch(`/api/events/${slug}/logout`, { method: "POST" });
          } else {
            activeMe = meJson;
          }
        }

        if (activeMe) {
          setMeData(activeMe);
          setWishlist(activeMe.me.wishlist);
        } else {
          setMeData(null);
          // Attempt silent Telegram Mini App auto-login (or probe-only if user explicitly logged out)
          const platform = detectPlatform();
          if (platform.kind === "telegram" && platform.initData) {
            setTgInitData(platform.initData);
            const shouldAutoLogin =
              (options?.allowTelegramAutoLogin ?? true) &&
              !isTgAutoLoginSuppressed(slug);

            const tgRes = await fetch(`/api/events/${slug}/auth/telegram`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                initData: platform.initData,
                probeOnly: !shouldAutoLogin,
              }),
            });
            if (tgRes.ok) {
              const tgJson = await tgRes.json();
              if (tgJson.telegramUser) {
                setTgUser(tgJson.telegramUser);
              }
              if (tgJson.matched) {
                setTgLinkedParticipantId(tgJson.participantId ?? null);
                if (shouldAutoLogin) {
                  const retryMe = await fetch(`/api/events/${slug}/me`);
                  if (retryMe.ok) {
                    const meJson: MeResponse = await retryMe.json();
                    setMeData(meJson);
                    setWishlist(meJson.me.wishlist);
                  }
                }
              } else {
                setTgLinkedParticipantId(null);
                if (tgJson.telegramUser) {
                  setJoinName(
                    (prev) => prev || tgJson.telegramUser.displayName
                  );
                }
              }
            }
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [slug]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const localEv = getLocalCreatedEvent(slug);
    const platform = detectPlatform();
    const isTg = platform.kind === "telegram" && Boolean(platform.initData);

    if (localEv?.adminToken) {
      setAdminAccess({
        token: localEv.adminToken,
        organizerParticipantId: localEv.organizerParticipantId ?? null,
        isTelegramCreator: false,
      });
    }

    if (isTg) {
      loadMyEvents().then((data) => {
        const match = data.createdEvents.find((e) => e.slug === slug);
        if (match?.adminToken) {
          setAdminAccess({
            token: match.adminToken,
            organizerParticipantId:
              match.organizerParticipantId ??
              localEv?.organizerParticipantId ??
              null,
            isTelegramCreator: true,
          });
        }
      });
    }
  }, [slug]);

  async function handlePinLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedParticipant || authBusy) return;
    setAuthBusy(true);
    setAuthError("");

    try {
      const res = await fetch(`/api/events/${slug}/auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participantId: selectedParticipant.id,
          pin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Помилка входу");
      } else {
        setPinSessionActive(slug, true);
        setSelectedParticipant(null);
        setPin("");
        await loadData();
      }
    } catch {
      setAuthError("Помилка з'єднання");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleTelegramLogin() {
    if (!tgInitData || authBusy) return;
    setAuthBusy(true);
    setAuthError("");

    try {
      const res = await fetch(`/api/events/${slug}/auth/telegram`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: tgInitData }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Помилка входу через Telegram");
      } else {
        setPinSessionActive(slug, false);
        setTgAutoLoginSuppressed(slug, false);
        setSelectedParticipant(null);
        setPin("");
        await loadData();
      }
    } catch {
      setAuthError("Помилка з'єднання");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleTelegramClaim(participant: PublicParticipant) {
    if (!tgInitData || authBusy) return;
    setAuthBusy(true);
    setAuthError("");

    try {
      const res = await fetch(`/api/events/${slug}/auth/telegram`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initData: tgInitData,
          participantId: participant.id,
          ...(participant.hasPin ? { pin } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Помилка входу через Telegram");
      } else {
        setPinSessionActive(slug, false);
        setTgAutoLoginSuppressed(slug, false);
        setSelectedParticipant(null);
        setPin("");
        await loadData();
      }
    } catch {
      setAuthError("Помилка з'єднання");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSelfJoin(e: React.FormEvent) {
    e.preventDefault();
    const useTelegramJoin = Boolean(tgInitData && !tgLinkedParticipantId);
    if (!joinName.trim() || joinBusy) return;
    if (!useTelegramJoin && !joinPin.trim()) return;
    setJoinBusy(true);
    setJoinError("");

    try {
      const res = useTelegramJoin
        ? await fetch(`/api/events/${slug}/auth/telegram`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              initData: tgInitData,
              name: joinName.trim(),
            }),
          })
        : await fetch(`/api/events/${slug}/participants`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: joinName.trim(),
              pin: joinPin.trim(),
            }),
          });
      const data = await res.json();
      if (!res.ok) {
        setJoinError(data.error || "Не вдалося приєднатися");
      } else {
        if (useTelegramJoin) {
          setPinSessionActive(slug, false);
          setTgAutoLoginSuppressed(slug, false);
        } else {
          setPinSessionActive(slug, true);
        }
        setJoinName("");
        setJoinPin("");
        await loadData();
      }
    } catch {
      setJoinError("Помилка з'єднання");
    } finally {
      setJoinBusy(false);
    }
  }

  async function handleSaveWishlist(e: React.FormEvent) {
    e.preventDefault();
    if (savingWishlist) return;
    setSavingWishlist(true);
    setSavedNotice(false);
    try {
      const res = await fetch(`/api/events/${slug}/me/wishlist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wishlist }),
      });
      if (res.ok) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2500);
      }
    } finally {
      setSavingWishlist(false);
    }
  }

  async function handleLogout() {
    await fetch(`/api/events/${slug}/logout`, { method: "POST" });
    setPinSessionActive(slug, false);
    setTgAutoLoginSuppressed(slug, true);
    setMeData(null);
    setRevealed(false);
    setSelectedParticipant(null);
    setPin("");
    setAuthError("");
    await loadData({ allowTelegramAutoLogin: false });
  }

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Завантаження події...
      </div>
    );
  }

  if (notFound || !event) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <h1 className="text-xl font-bold text-slate-900">Подію не знайдено</h1>
        <p className="mt-2 text-sm text-slate-500">
          Перевірте правильність посилання або зверніться до організатора.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center justify-center rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
        >
          {t.nav.home}
        </Link>
      </div>
    );
  }

  return (
    <main className="space-y-6">
      {/* Event Header */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-600 text-white">
              <Gift className="h-5 w-5" />
            </div>
            <h1 className="min-w-0 break-words text-xl font-extrabold text-slate-900 sm:text-2xl">
              {event.title}
            </h1>
          </div>

          {meData && (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[90px] truncate sm:max-w-none">
                {meData.me.name}
              </span>
              <span>· {t.event.logoutButton}</span>
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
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

          {(() => {
            const canShowAdminButton = Boolean(
              adminAccess &&
                (meData
                  ? adminAccess.organizerParticipantId
                    ? meData.me.id === adminAccess.organizerParticipantId
                    : adminAccess.isTelegramCreator &&
                      meData.authMethod === "telegram"
                  : !adminAccess.organizerParticipantId)
            );
            if (!canShowAdminButton || !adminAccess) return null;
            return (
              <Link
                href={`/event/${slug}/admin?token=${encodeURIComponent(
                  adminAccess.token
                )}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>{t.nav.adminPanel}</span>
              </Link>
            );
          })()}
        </div>

        {(event.budget || event.eventDate || event.location) && (
          <div className="mt-4 grid gap-2.5 border-t border-slate-100 pt-4 text-sm text-slate-600 sm:grid-cols-3">
            {event.budget && (
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-rose-500 shrink-0" />
                <span>
                  <strong className="text-slate-800">{t.event.budget}:</strong>{" "}
                  {event.budget}
                </span>
              </div>
            )}
            {event.eventDate && (
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-rose-500 shrink-0" />
                <span>
                  <strong className="text-slate-800">{t.event.date}:</strong>{" "}
                  {event.eventDate}
                </span>
              </div>
            )}
            {event.location && (
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-rose-500 shrink-0" />
                <span>
                  <strong className="text-slate-800">{t.event.location}:</strong>{" "}
                  {event.location}
                </span>
              </div>
            )}
          </div>
        )}

        {event.description && (
          <p className="mt-3 rounded-xl bg-slate-50 p-3.5 text-sm whitespace-pre-wrap text-slate-700">
            {event.description}
          </p>
        )}
      </section>

      {/* Completed Event Report / Notice */}
      {event.status === "COMPLETED" &&
        (report.length > 0 ? (
          <section className="rounded-3xl border border-indigo-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-indigo-600" />
              <h2 className="text-lg font-bold text-slate-900">
                {t.event.reportTitle}
              </h2>
            </div>
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/60">
              {report.map((row) => (
                <div
                  key={`${row.santaId}-${row.recipientId}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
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
          </section>
        ) : (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5 text-sm font-medium text-indigo-900">
            {t.event.completedNotice}
          </div>
        ))}

      {/* Logged-in Participant View */}
      {meData ? (
        <>
          {event.status === "OPEN" ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
              <p className="font-semibold">
                {event.enableWishlist
                  ? t.event.waitingForDraw
                  : t.event.waitingForDrawNoWishlist}
              </p>
            </div>
          ) : (
            meData.recipient && (
              <section
                id="recipient-wishlist"
                className="scroll-mt-4 rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-600 to-rose-700 p-6 text-white shadow-md"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-rose-100">
                    <Sparkles className="h-5 w-5" />
                    <span className="text-sm font-semibold">
                      {t.event.yourRecipientTitle}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevealed((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
                  >
                    {revealed ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        <span>{t.event.hideButton}</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        <span>{t.event.revealButton}</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="mt-4">
                  {revealed ? (
                    <p className="text-3xl font-extrabold tracking-tight">
                      {meData.recipient.name}
                    </p>
                  ) : (
                    <p className="text-lg font-medium text-rose-100">
                      Натисніть «{t.event.revealButton}», коли поруч нікого немає 👀
                    </p>
                  )}
                </div>

                {revealed && event.enableWishlist && (
                  <div className="mt-5 rounded-2xl bg-white/10 p-4 backdrop-blur-xs space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-rose-100">
                      {t.event.recipientWishlistTitle}
                    </h3>
                    {(meData.recipient.wishlistItems?.length ?? 0) > 0 && (
                      <div className="space-y-2">
                        {meData.recipient.wishlistItems!.map((item) => (
                          <WishlistItemCard
                            key={item.id}
                            item={item}
                            variant="recipient"
                          />
                        ))}
                      </div>
                    )}
                    {meData.recipient.wishlist.trim() ? (
                      <p className="text-sm whitespace-pre-wrap text-white">
                        {meData.recipient.wishlist}
                      </p>
                    ) : (meData.recipient.wishlistItems?.length ?? 0) === 0 ? (
                      <p className="text-sm text-white/90">
                        {event.enableChat
                          ? t.event.recipientWishlistEmpty
                          : t.event.recipientWishlistEmptyNoChat}
                      </p>
                    ) : null}
                  </div>
                )}
              </section>
            )
          )}

          {/* My Wishlist */}
          {event.enableWishlist && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <Heart className="h-5 w-5 text-rose-600" />
                <h2 className="text-lg font-bold text-slate-900">
                  {t.event.myWishlistTitle}
                </h2>
              </div>

              <EventWishlistManager
                slug={slug}
                eventBudget={event.budget}
                readOnly={event.status === "COMPLETED"}
                hasTelegram={Boolean(meData.me.hasTelegram)}
                items={meData.me.wishlistItems ?? []}
                onItemsChange={(nextItems) => {
                  setMeData((prev) =>
                    prev
                      ? {
                          ...prev,
                          me: { ...prev.me, wishlistItems: nextItems },
                        }
                      : prev
                  );
                }}
              />

              <form
                onSubmit={handleSaveWishlist}
                className="border-t border-slate-100 pt-4 space-y-3"
              >
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Загальні побажання та підказки для Санти
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={wishlist}
                  onChange={(e) => setWishlist(e.target.value)}
                  disabled={event.status === "COMPLETED"}
                  placeholder={t.event.myWishlistPlaceholder}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:outline-none disabled:bg-slate-50"
                />
                {event.status !== "COMPLETED" && (
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={savingWishlist}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      {t.event.saveWishlist}
                    </button>
                    {savedNotice && (
                      <span className="text-sm font-semibold text-emerald-600">
                        {t.event.savedWishlist}
                      </span>
                    )}
                  </div>
                )}
              </form>
            </section>
          )}

          {/* Anonymous Chat */}
          {(event.status === "DRAWN" || event.status === "COMPLETED") &&
            event.enableChat && (
              <AnonymousChat
                slug={slug}
                readOnly={event.status === "COMPLETED"}
                initialThread={deepLinkChat}
              />
            )}
        </>
      ) : (
        /* Login / Select Participant View */
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-rose-600" />
              <h2 className="text-lg font-bold text-slate-900">
                {t.event.selectYourself}
              </h2>
            </div>

            {participants.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                {t.event.noParticipants}
              </p>
            ) : (
              <div className="mt-4 space-y-2">
                {participants.map((p) => {
                  const isSelected = selectedParticipant?.id === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`overflow-hidden rounded-xl border transition ${
                        isSelected
                          ? "border-rose-400 bg-rose-50/70"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setSelectedParticipant(null);
                          } else {
                            setSelectedParticipant(p);
                          }
                          setPin("");
                          setAuthError("");
                        }}
                        className="flex w-full items-center justify-between p-3.5 text-left cursor-pointer"
                      >
                        <span className="font-semibold text-slate-900">
                          {p.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            p.hasTelegram
                              ? "bg-sky-100 text-sky-700"
                              : p.hasPin
                              ? "bg-slate-100 text-slate-600"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {p.hasTelegram
                            ? "Telegram"
                            : p.hasPin
                            ? t.event.pinSetLabel
                            : t.event.pinNotSetLabel}
                        </span>
                      </button>

                      {isSelected && (() => {
                        const isMyTelegramProfile = Boolean(
                          tgInitData && tgLinkedParticipantId === p.id
                        );
                        const canLinkTelegram = Boolean(
                          tgInitData && !tgLinkedParticipantId && !p.hasTelegram
                        );
                        const isTelegramOnlyOtherProfile = Boolean(
                          p.hasTelegram && !p.hasPin && !isMyTelegramProfile
                        );

                        return (
                          <form
                            onSubmit={(e) => {
                              if (isTelegramOnlyOtherProfile) {
                                e.preventDefault();
                                return;
                              }
                              if (isMyTelegramProfile) {
                                e.preventDefault();
                                handleTelegramLogin();
                              } else if (canLinkTelegram) {
                                e.preventDefault();
                                handleTelegramClaim(p);
                              } else {
                                handlePinLogin(e);
                              }
                            }}
                            className="border-t border-rose-200/80 px-3.5 pb-4 pt-3"
                          >
                            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                              <KeyRound className="h-3.5 w-3.5 text-rose-600" />
                              <span>
                                {t.event.enterPinTitle} {p.name}
                              </span>
                            </div>
                            {isMyTelegramProfile ? (
                              <div className="mt-2 space-y-3">
                                <p className="text-xs text-slate-600">
                                  Цей профіль прив&apos;язаний до вашого Telegram-акаунту ({tgUser?.displayName || "Telegram"}).
                                </p>
                                <button
                                  type="submit"
                                  disabled={authBusy}
                                  className="w-full rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                                >
                                  Увійти через Telegram
                                </button>
                              </div>
                            ) : isTelegramOnlyOtherProfile ? (
                              <p className="mt-2 rounded-xl bg-sky-50 px-3 py-2.5 text-xs text-sky-900">
                                Цей профіль прив&apos;язаний до Telegram. Увійти в нього можна лише через відповідний Telegram-акаунт у Telegram Mini App.
                              </p>
                            ) : canLinkTelegram && !p.hasPin ? (
                              <div className="mt-2 space-y-3">
                                <p className="text-xs text-slate-600">
                                  Прив&apos;яжіть цей профіль до вашого Telegram-акаунту ({tgUser?.displayName || "Telegram"}), щоб входити автоматично без PIN-коду.
                                </p>
                                <button
                                  type="submit"
                                  disabled={authBusy}
                                  className="w-full rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                                >
                                  Увійти через Telegram
                                </button>
                              </div>
                            ) : (
                              <>
                                <p className="mt-1 text-xs text-slate-600">
                                  {canLinkTelegram && p.hasPin
                                    ? "Введіть ваш PIN-код один раз, щоб прив'язати Telegram-акаунт."
                                    : p.hasPin
                                    ? t.event.enterPinHint
                                    : t.event.createPinHint}
                                </p>

                                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                                  <input
                                    type="password"
                                    inputMode="numeric"
                                    minLength={4}
                                    maxLength={8}
                                    required
                                    autoFocus
                                    value={pin}
                                    onChange={(e) => setPin(e.target.value)}
                                    placeholder={t.event.pinPlaceholder}
                                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
                                  />
                                  <button
                                    type="submit"
                                    disabled={authBusy}
                                    className="rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                                  >
                                    {canLinkTelegram && p.hasPin
                                      ? "Прив'язати Telegram"
                                      : t.event.loginButton}
                                  </button>
                                </div>
                              </>
                            )}
                            {authError && (
                              <p className="mt-2 text-xs font-medium text-rose-600">
                                {authError}
                              </p>
                            )}
                          </form>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {event.allowSelfRegister && event.status === "OPEN" && (() => {
            const canSelfRegisterViaTelegram = Boolean(
              tgInitData && !tgLinkedParticipantId
            );
            return (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-emerald-600" />
                  <h2 className="text-lg font-bold text-slate-900">
                    {t.event.joinSelfTitle}
                  </h2>
                </div>

                <form onSubmit={handleSelfJoin} className="mt-4 space-y-3">
                  <div
                    className={`grid gap-3 ${
                      canSelfRegisterViaTelegram ? "" : "sm:grid-cols-2"
                    }`}
                  >
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={joinName}
                      onChange={(e) => setJoinName(e.target.value)}
                      placeholder={t.event.joinNamePlaceholder}
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                    {!canSelfRegisterViaTelegram && (
                      <input
                        type="password"
                        inputMode="numeric"
                        required
                        minLength={4}
                        maxLength={8}
                        value={joinPin}
                        onChange={(e) => setJoinPin(e.target.value)}
                        placeholder={t.event.joinPinPlaceholder}
                        className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                      />
                    )}
                  </div>
                  {joinError && (
                    <p className="text-xs font-medium text-rose-600">
                      {joinError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={joinBusy}
                    className={`rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer ${
                      canSelfRegisterViaTelegram
                        ? "bg-sky-600 hover:bg-sky-700"
                        : "bg-emerald-600 hover:bg-emerald-700"
                    }`}
                  >
                    {canSelfRegisterViaTelegram
                      ? "Приєднатися через Telegram"
                      : t.event.joinButton}
                  </button>
                </form>
              </section>
            );
          })()}
        </>
      )}
    </main>
  );
}
