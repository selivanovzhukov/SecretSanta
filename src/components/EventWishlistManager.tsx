"use client";

import { useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Link2,
  Loader2,
  Plus,
} from "lucide-react";
import { formatPriceDisplay, isPriceOverBudget } from "@/lib/budget-utils";
import {
  WishlistItemCard,
  type WishlistItemClient,
} from "@/components/WishlistItemCard";

interface EventWishlistManagerProps {
  slug: string;
  eventBudget: string;
  readOnly?: boolean;
  hasTelegram?: boolean;
  items: WishlistItemClient[];
  onItemsChange: (items: WishlistItemClient[]) => void;
}

export function EventWishlistManager({
  slug,
  eventBudget,
  readOnly = false,
  hasTelegram = false,
  items,
  onItemsChange,
}: EventWishlistManagerProps) {
  const [inputValue, setInputValue] = useState("");
  const [comment, setComment] = useState("");
  const [priceText, setPriceText] = useState("");
  const [showExtraFields, setShowExtraFields] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  const [pickerOpen, setPickerOpen] = useState(false);
  const [loadingGeneral, setLoadingGeneral] = useState(false);
  const [generalItems, setGeneralItems] = useState<WishlistItemClient[]>([]);
  const [attachingId, setAttachingId] = useState<string | null>(null);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || adding || readOnly) return;

    setAdding(true);
    setError("");
    try {
      const isUrl = /^https?:\/\//i.test(trimmed);
      const res = await fetch(`/api/events/${slug}/me/wishlist/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isUrl
            ? {
                url: trimmed,
                comment: comment.trim(),
                priceText: priceText.trim(),
              }
            : {
                title: trimmed,
                comment: comment.trim(),
                priceText: priceText.trim(),
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не вдалося додати позицію");
        return;
      }
      if (Array.isArray(data.items)) {
        onItemsChange(data.items);
      }
      setInputValue("");
      setComment("");
      setPriceText("");
      setShowExtraFields(false);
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
    const res = await fetch(`/api/events/${slug}/me/wishlist/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (res.ok && Array.isArray(data.items)) {
      onItemsChange(data.items);
    }
  }

  async function handleRemove(itemId: string) {
    const res = await fetch(`/api/events/${slug}/me/wishlist/items/${itemId}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (res.ok && Array.isArray(data.items)) {
      onItemsChange(data.items);
      if (pickerOpen) {
        loadGeneralItems();
      }
    }
  }

  async function loadGeneralItems() {
    setLoadingGeneral(true);
    try {
      const res = await fetch(`/api/events/${slug}/me/wishlist/items`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.generalItems)) {
        setGeneralItems(data.generalItems);
      }
    } finally {
      setLoadingGeneral(false);
    }
  }

  async function handleTogglePicker() {
    const next = !pickerOpen;
    setPickerOpen(next);
    if (next) {
      await loadGeneralItems();
    }
  }

  async function handleAttachGeneralItem(itemId: string) {
    if (attachingId) return;
    setAttachingId(itemId);
    try {
      const res = await fetch(`/api/events/${slug}/me/wishlist/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.items)) {
        onItemsChange(data.items);
        setGeneralItems((prev) => prev.filter((i) => i.id !== itemId));
      }
    } finally {
      setAttachingId(null);
    }
  }

  return (
    <div className="space-y-3">
      {/* Existing product cards */}
      {items.length > 0 && (
        <div className="space-y-2.5">
          {items.map((item) => (
            <WishlistItemCard
              key={item.id}
              item={item}
              overBudget={isPriceOverBudget(
                { amount: item.priceAmount, currency: item.priceCurrency },
                eventBudget
              )}
              onEdit={readOnly ? undefined : handleEdit}
              onRemove={readOnly ? undefined : handleRemove}
              removeLabel="Прибрати з цієї події"
            />
          ))}
        </div>
      )}

      {/* Quick-add form */}
      {!readOnly && (
        <div className="space-y-2.5">
          <form onSubmit={handleAdd} className="space-y-2">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="Посилання на товар або назва бажання…"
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

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowExtraFields((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                {showExtraFields ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                <span>Додати ціну або коментар</span>
              </button>

              {hasTelegram && (
                <button
                  type="button"
                  onClick={handleTogglePicker}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  <BookmarkPlus className="h-3.5 w-3.5 text-rose-600" />
                  <span>Із загального списку</span>
                </button>
              )}
            </div>

            {showExtraFields && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={priceText}
                  onChange={(e) => setPriceText(e.target.value)}
                  placeholder="Ціна (необов'язково, напр. 450 грн)"
                  maxLength={60}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-rose-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Коментар (розмір, колір…)"
                  maxLength={500}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-rose-500 focus:outline-none"
                />
              </div>
            )}

            {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
          </form>

          {/* Picker from General Wishlist */}
          {pickerOpen && hasTelegram && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-700">
                  Ваш загальний вішліст
                </p>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  Закрити
                </button>
              </div>

              {loadingGeneral ? (
                <div className="flex items-center gap-2 py-2 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Завантаження…</span>
                </div>
              ) : generalItems.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Усі збережені позиції вже додані до цієї події або загальний список
                  поки порожній. Надішліть посилання боту, щоб поповнити його!
                </p>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {generalItems.map((gItem) => {
                    const price = formatPriceDisplay(
                      gItem.priceAmount,
                      gItem.priceCurrency,
                      gItem.priceText
                    );
                    const over = isPriceOverBudget(
                      { amount: gItem.priceAmount, currency: gItem.priceCurrency },
                      eventBudget
                    );
                    return (
                      <div
                        key={gItem.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {gItem.title}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            {price && (
                              <span className="text-[11px] font-medium text-emerald-700">
                                {price}
                              </span>
                            )}
                            {over && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-amber-700">
                                <AlertTriangle className="h-3 w-3" />
                                <span>дорожче за бюджет</span>
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAttachGeneralItem(gItem.id)}
                          disabled={attachingId === gItem.id}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                        >
                          {attachingId === gItem.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Plus className="h-3 w-3" />
                          )}
                          <span>Додати</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {hasTelegram && (
            <p className="text-xs text-slate-500">
              💡 Порада: ви можете просто надіслати посилання на товар боту в чат —
              він сам підтягне назву й ціну.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
