"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Heart,
  Link2,
  Loader2,
  Plus,
} from "lucide-react";
import { isPriceOverBudget } from "@/lib/budget-utils";
import {
  WishlistItemCard,
  type WishlistItemClient,
} from "@/components/WishlistItemCard";

interface ActiveEventLite {
  eventId: string;
  slug: string;
  title: string;
  budget: string;
  status: "OPEN" | "DRAWN" | "COMPLETED";
  participantId: string;
}

interface GeneralWishlistSectionProps {
  tgInitData: string;
}

export function GeneralWishlistSection({
  tgInitData,
}: GeneralWishlistSectionProps) {
  const [items, setItems] = useState<WishlistItemClient[]>([]);
  const [activeEvents, setActiveEvents] = useState<ActiveEventLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [inputValue, setInputValue] = useState("");
  const [comment, setComment] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/wishlist", {
          headers: { "x-telegram-init-data": tgInitData },
        });
        const data = await res.json();
        if (!cancelled && res.ok) {
          setItems(Array.isArray(data.items) ? data.items : []);
          setActiveEvents(
            Array.isArray(data.activeEvents) ? data.activeEvents : []
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [tgInitData]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || adding) return;

    setAdding(true);
    setError("");
    try {
      const isUrl = /^https?:\/\//i.test(trimmed);
      const res = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initData: tgInitData,
          ...(isUrl ? { url: trimmed } : { title: trimmed }),
          comment: comment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не вдалося зберегти позицію");
        return;
      }
      if (Array.isArray(data.items)) {
        setItems(data.items);
      }
      setInputValue("");
      setComment("");
    } catch {
      setError("Помилка мережі. Спробуйте ще раз.");
    } finally {
      setAdding(false);
    }
  }

  async function handleEdit(
    itemId: string,
    patch: { title: string; priceText: string; comment: string }
  ) {
    const res = await fetch(`/api/wishlist/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData: tgInitData, ...patch }),
    });
    const data = await res.json();
    if (res.ok && data.item) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? { ...data.item, attachedEventIds: it.attachedEventIds }
            : it
        )
      );
    }
  }

  async function handleDelete(itemId: string) {
    const res = await fetch(`/api/wishlist/${itemId}`, {
      method: "DELETE",
      headers: { "x-telegram-init-data": tgInitData },
    });
    if (res.ok) {
      setItems((prev) => prev.filter((it) => it.id !== itemId));
    }
  }

  async function handleToggleEvent(itemId: string, eventId: string) {
    const key = `${itemId}:${eventId}`;
    if (togglingKey) return;
    setTogglingKey(key);
    try {
      const res = await fetch(`/api/wishlist/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initData: tgInitData,
          toggleEventId: eventId,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setItems((prev) =>
          prev.map((it) => {
            if (it.id !== itemId) return it;
            const current = new Set(it.attachedEventIds ?? []);
            if (data.attached) {
              current.add(eventId);
            } else {
              current.delete(eventId);
            }
            return { ...it, attachedEventIds: [...current] };
          })
        );
      }
    } finally {
      setTogglingKey(null);
    }
  }

  return (
    <section
      id="wishlist"
      className="scroll-mt-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Heart className="h-5 w-5 text-rose-600" />
          <h2 className="text-lg font-bold text-slate-900">
            Мій загальний вішліст
          </h2>
        </div>
        {items.length > 0 && (
          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
            {items.length}
          </span>
        )}
      </div>

      <p className="text-xs text-slate-500">
        Надсилайте посилання на товари або побажання прямо в чат бота — вони
        з&apos;являться тут, і ви зможете вмикати їх для потрібних подій.
      </p>

      <form onSubmit={handleAdd} className="space-y-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Посилання на товар або побажання…"
              maxLength={500}
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={adding || !inputValue.trim()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
          >
            {adding ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Додати</span>
          </button>
        </div>
        {inputValue.trim() && (
          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Коментар (необов'язково: розмір, колір…)"
            maxLength={500}
            className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-rose-500 focus:outline-none"
          />
        )}
        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
      </form>

      {loading ? (
        <div className="flex items-center gap-2 py-3 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Завантаження вішліста…</span>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center text-xs text-slate-500">
          Поки що немає збережених товарів. Додайте посилання вище або надішліть
          його боту!
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const attached = new Set(item.attachedEventIds ?? []);
            return (
              <WishlistItemCard
                key={item.id}
                item={item}
                onEdit={handleEdit}
                onRemove={handleDelete}
                removeLabel="Видалити назавжди"
                footer={
                  activeEvents.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-medium text-slate-500">
                        У подіях:
                      </span>
                      {activeEvents.map((ev) => {
                        const isAttached = attached.has(ev.eventId);
                        const over = isPriceOverBudget(
                          {
                            amount: item.priceAmount,
                            currency: item.priceCurrency,
                          },
                          ev.budget
                        );
                        const isBusy = togglingKey === `${item.id}:${ev.eventId}`;
                        return (
                          <button
                            key={ev.eventId}
                            type="button"
                            disabled={Boolean(togglingKey)}
                            onClick={() =>
                              handleToggleEvent(item.id, ev.eventId)
                            }
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-60 ${
                              isAttached
                                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : isAttached ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <Plus className="h-3 w-3" />
                            )}
                            <span className="max-w-[140px] truncate">
                              {ev.title}
                            </span>
                            {ev.budget && (
                              <span
                                className={
                                  isAttached
                                    ? "text-emerald-100"
                                    : "text-slate-400"
                                }
                              >
                                ({ev.budget})
                              </span>
                            )}
                            {over && (
                              <AlertTriangle
                                className={`h-3 w-3 ${
                                  isAttached
                                    ? "text-amber-200"
                                    : "text-amber-500"
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : undefined
                }
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
