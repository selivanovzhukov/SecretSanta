"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Calendar,
  Eye,
  EyeOff,
  Gift,
  Heart,
  KeyRound,
  LogOut,
  MapPin,
  Sparkles,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { AnonymousChat } from "@/components/AnonymousChat";
import { getDictionary } from "@/lib/i18n";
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
  status: "OPEN" | "DRAWN";
}

interface PublicParticipant {
  id: string;
  name: string;
  hasPin: boolean;
  hasTelegram?: boolean;
  hasWishlist: boolean;
}

interface MeResponse {
  me: { id: string; name: string; wishlist: string };
  recipient: { id: string; name: string; wishlist: string } | null;
}

export default function EventPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const t = getDictionary("uk");

  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [participants, setParticipants] = useState<PublicParticipant[]>([]);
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

  // Telegram Mini App state
  const [tgInitData, setTgInitData] = useState<string | null>(null);
  const [tgUser, setTgUser] = useState<{ id: string; displayName: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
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

      const meRes = await fetch(`/api/events/${slug}/me`);
      if (meRes.ok) {
        const meJson: MeResponse = await meRes.json();
        setMeData(meJson);
        setWishlist(meJson.me.wishlist);
      } else {
        setMeData(null);
        // Attempt silent Telegram Mini App auto-login if running inside Telegram
        const platform = detectPlatform();
        if (platform.kind === "telegram" && platform.initData) {
          setTgInitData(platform.initData);
          const tgRes = await fetch(`/api/events/${slug}/auth/telegram`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ initData: platform.initData }),
          });
          if (tgRes.ok) {
            const tgJson = await tgRes.json();
            if (tgJson.matched) {
              const retryMe = await fetch(`/api/events/${slug}/me`);
              if (retryMe.ok) {
                const meJson: MeResponse = await retryMe.json();
                setMeData(meJson);
                setWishlist(meJson.me.wishlist);
              }
            } else if (tgJson.telegramUser) {
              setTgUser(tgJson.telegramUser);
              setJoinName((prev) => prev || tgJson.telegramUser.displayName);
            }
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
    if (!joinName.trim() || joinBusy) return;
    if (!tgInitData && !joinPin.trim()) return;
    setJoinBusy(true);
    setJoinError("");

    try {
      const res = tgInitData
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
    setMeData(null);
    setRevealed(false);
    await loadData();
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

        <div className="mt-3">
          <span
            className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              event.status === "DRAWN"
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {event.status === "DRAWN"
              ? t.event.statusDrawn
              : t.event.statusOpen}
          </span>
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
              <section className="rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-600 to-rose-700 p-6 text-white shadow-md">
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
                  <div className="mt-5 rounded-2xl bg-white/10 p-4 backdrop-blur-xs">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-rose-100">
                      {t.event.recipientWishlistTitle}
                    </h3>
                    <p className="mt-1.5 text-sm whitespace-pre-wrap text-white">
                      {meData.recipient.wishlist.trim()
                        ? meData.recipient.wishlist
                        : event.enableChat
                        ? t.event.recipientWishlistEmpty
                        : t.event.recipientWishlistEmptyNoChat}
                    </p>
                  </div>
                )}
              </section>
            )
          )}

          {/* My Wishlist */}
          {event.enableWishlist && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <Heart className="h-5 w-5 text-rose-600" />
                <h2 className="text-lg font-bold text-slate-900">
                  {t.event.myWishlistTitle}
                </h2>
              </div>
              <form onSubmit={handleSaveWishlist} className="mt-3 space-y-3">
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={wishlist}
                  onChange={(e) => setWishlist(e.target.value)}
                  placeholder={t.event.myWishlistPlaceholder}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
                />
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
              </form>
            </section>
          )}

          {/* Anonymous Chat */}
          {event.status === "DRAWN" && event.enableChat && (
            <AnonymousChat slug={slug} />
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

                      {isSelected && (
                        <form
                          onSubmit={(e) => {
                            if (tgInitData && !p.hasTelegram) {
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
                          {tgInitData && !p.hasPin && !p.hasTelegram ? (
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
                                {tgInitData && p.hasPin && !p.hasTelegram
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
                                  {tgInitData && p.hasPin && !p.hasTelegram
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
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {event.allowSelfRegister && event.status === "OPEN" && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-emerald-600" />
                <h2 className="text-lg font-bold text-slate-900">
                  {t.event.joinSelfTitle}
                </h2>
              </div>

              <form onSubmit={handleSelfJoin} className="mt-4 space-y-3">
                <div className={`grid gap-3 ${tgInitData ? "" : "sm:grid-cols-2"}`}>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    placeholder={t.event.joinNamePlaceholder}
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                  {!tgInitData && (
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
                  <p className="text-xs font-medium text-rose-600">{joinError}</p>
                )}
                <button
                  type="submit"
                  disabled={joinBusy}
                  className={`rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer ${
                    tgInitData
                      ? "bg-sky-600 hover:bg-sky-700"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  {tgInitData ? "Приєднатися через Telegram" : t.event.joinButton}
                </button>
              </form>
            </section>
          )}
        </>
      )}
    </main>
  );
}
