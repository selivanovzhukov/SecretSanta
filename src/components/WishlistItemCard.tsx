"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Pencil,
  Trash2,
  X,
  Check,
  Gift,
} from "lucide-react";
import { formatPriceDisplay } from "@/lib/budget-utils";

export interface WishlistItemClient {
  id: string;
  url: string | null;
  title: string;
  imageUrl: string | null;
  priceAmount: number | null;
  priceCurrency: string | null;
  priceText: string | null;
  comment: string;
  createdAt: number;
  updatedAt: number;
  attachedEventIds?: string[];
}

interface WishlistItemCardProps {
  item: WishlistItemClient;
  variant?: "default" | "recipient";
  overBudget?: boolean;
  onEdit?: (
    itemId: string,
    patch: { title: string; priceText: string; comment: string }
  ) => Promise<void>;
  onRemove?: (itemId: string) => Promise<void>;
  removeLabel?: string;
  footer?: React.ReactNode;
}

function getHostname(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function WishlistItemCard({
  item,
  variant = "default",
  overBudget = false,
  onEdit,
  onRemove,
  removeLabel = "Прибрати",
  footer,
}: WishlistItemCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  const [draftTitle, setDraftTitle] = useState(item.title);
  const [draftPrice, setDraftPrice] = useState(
    item.priceText ||
      formatPriceDisplay(item.priceAmount, item.priceCurrency) ||
      ""
  );
  const [draftComment, setDraftComment] = useState(item.comment || "");

  const priceDisplay = formatPriceDisplay(
    item.priceAmount,
    item.priceCurrency,
    item.priceText
  );
  const hostname = getHostname(item.url);

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!onEdit || !draftTitle.trim() || saving) return;
    setSaving(true);
    try {
      await onEdit(item.id, {
        title: draftTitle.trim(),
        priceText: draftPrice.trim(),
        comment: draftComment.trim(),
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveClick() {
    if (!onRemove || removing) return;
    setRemoving(true);
    try {
      await onRemove(item.id);
    } finally {
      setRemoving(false);
    }
  }

  const isRecipient = variant === "recipient";

  if (editing && !isRecipient) {
    return (
      <form
        onSubmit={handleSaveEdit}
        className="rounded-2xl border border-rose-200 bg-rose-50/40 p-3.5 space-y-2.5"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-600">
            Назва товару / побажання
          </label>
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            maxLength={180}
            required
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-rose-500 focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-600">
              Ціна (необов&apos;язково)
            </label>
            <input
              type="text"
              value={draftPrice}
              onChange={(e) => setDraftPrice(e.target.value)}
              placeholder="Напр. 450 грн"
              maxLength={60}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-rose-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">
              Коментар (розмір, колір…)
            </label>
            <input
              type="text"
              value={draftComment}
              onChange={(e) => setDraftComment(e.target.value)}
              placeholder="Напр. розмір M, чорний"
              maxLength={500}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-rose-500 focus:outline-none"
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>Скасувати</span>
          </button>
          <button
            type="submit"
            disabled={saving || !draftTitle.trim()}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Зберегти</span>
          </button>
        </div>
      </form>
    );
  }

  return (
    <div
      className={
        isRecipient
          ? "rounded-xl bg-white/15 p-3 text-white backdrop-blur-xs"
          : "rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
      }
    >
      <div className="flex items-start gap-3">
        {item.imageUrl && !imgFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-14 w-14 shrink-0 rounded-xl object-cover bg-white border border-black/5"
          />
        ) : (
          <div
            className={
              isRecipient
                ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-rose-100"
                : "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100/80 text-rose-600"
            }
          >
            <Gift className="h-5 w-5" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              {item.url ? (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={
                    isRecipient
                      ? "inline-flex items-start gap-1 text-sm font-bold text-white underline decoration-white/40 underline-offset-2 hover:decoration-white"
                      : "inline-flex items-start gap-1 text-sm font-bold text-slate-900 hover:text-rose-600"
                  }
                >
                  <span className="line-clamp-2 break-words">{item.title}</span>
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-75" />
                </a>
              ) : (
                <p
                  className={
                    isRecipient
                      ? "text-sm font-bold text-white break-words"
                      : "text-sm font-bold text-slate-900 break-words"
                  }
                >
                  {item.title}
                </p>
              )}

              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {priceDisplay && (
                  <span
                    className={
                      isRecipient
                        ? "rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold text-white"
                        : "rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800"
                    }
                  >
                    {priceDisplay}
                  </span>
                )}
                {overBudget && !isRecipient && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    <AlertTriangle className="h-3 w-3" />
                    <span>Дорожче за бюджет</span>
                  </span>
                )}
                {hostname && (
                  <span
                    className={
                      isRecipient
                        ? "text-[11px] text-rose-100/90"
                        : "text-[11px] text-slate-500"
                    }
                  >
                    {hostname}
                  </span>
                )}
              </div>
            </div>

            {!isRecipient && (onEdit || onRemove) && (
              <div className="flex shrink-0 items-center gap-1">
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftTitle(item.title);
                      setDraftPrice(
                        item.priceText ||
                          formatPriceDisplay(
                            item.priceAmount,
                            item.priceCurrency
                          ) ||
                          ""
                      );
                      setDraftComment(item.comment || "");
                      setEditing(true);
                    }}
                    title="Редагувати"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-800 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                {onRemove && (
                  <button
                    type="button"
                    onClick={handleRemoveClick}
                    disabled={removing}
                    title={removeLabel}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-rose-600 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {item.comment && (
            <p
              className={
                isRecipient
                  ? "mt-1.5 text-xs text-rose-50/95 break-words"
                  : "mt-1.5 text-xs text-slate-600 break-words"
              }
            >
              💬 {item.comment}
            </p>
          )}
        </div>
      </div>

      {footer && <div className="mt-2.5 pt-2.5 border-t border-slate-200/80">{footer}</div>}
    </div>
  );
}
