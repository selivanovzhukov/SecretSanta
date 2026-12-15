"use client";

import { useCallback, useEffect, useState } from "react";
import { MessageCircle, RefreshCw, Send } from "lucide-react";
import { getDictionary } from "@/lib/i18n";

type ChatThread = "as_santa" | "as_recipient";

interface ChatMessage {
  id: string;
  senderRole: "santa" | "recipient";
  content: string;
  createdAt: number;
  isMine: boolean;
}

export function AnonymousChat({
  slug,
  readOnly = false,
  initialThread,
}: {
  slug: string;
  readOnly?: boolean;
  initialThread?: ChatThread;
}) {
  const t = getDictionary("uk");
  const [thread, setThread] = useState<ChatThread>(initialThread ?? "as_santa");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialThread) {
      setThread(initialThread);
    }
  }, [initialThread]);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/events/${slug}/chat?thread=${thread}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не вдалося завантажити чат");
      } else {
        setMessages(data.messages || []);
      }
    } catch {
      setError("Помилка з'єднання");
    } finally {
      setLoading(false);
    }
  }, [slug, thread]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/events/${slug}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thread, content: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не вдалося надіслати");
      } else {
        setMessages((prev) => [...prev, data.message]);
        setContent("");
      }
    } catch {
      setError("Помилка з'єднання");
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      id="chat"
      className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-rose-600" />
          <h2 className="text-lg font-bold text-slate-900">{t.chat.title}</h2>
        </div>
        <button
          type="button"
          onClick={loadMessages}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Оновити</span>
        </button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setThread("as_santa")}
          className={`rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
            thread === "as_santa"
              ? "bg-white text-rose-700 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.chat.tabAsSanta}
        </button>
        <button
          type="button"
          onClick={() => setThread("as_recipient")}
          className={`rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
            thread === "as_recipient"
              ? "bg-white text-emerald-700 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {t.chat.tabAsRecipient}
        </button>
      </div>

      <p className="mt-3 text-xs text-slate-500">
        {thread === "as_santa" ? t.chat.asSantaHint : t.chat.asRecipientHint}
      </p>

      <div className="mt-3 max-h-64 space-y-2.5 overflow-y-auto rounded-xl bg-slate-50 p-3">
        {messages.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">{t.chat.empty}</p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.isMine ? "items-end" : "items-start"}`}
            >
              <span className="mb-0.5 text-[11px] font-medium text-slate-400">
                {m.isMine
                  ? t.chat.roleYou
                  : m.senderRole === "santa"
                  ? t.chat.roleSanta
                  : t.chat.roleRecipient}
              </span>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap ${
                  m.isMine
                    ? "bg-rose-600 text-white"
                    : "border border-slate-200 bg-white text-slate-800"
                }`}
              >
                {m.content}
              </div>
            </div>
          ))
        )}
      </div>

      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

      {readOnly ? (
        <p className="mt-3 text-xs text-slate-500">
          Подію завершено — чат доступний лише для перегляду.
        </p>
      ) : (
        <form onSubmit={handleSend} className="mt-3 flex gap-2">
          <input
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={t.chat.placeholder}
            maxLength={1000}
            className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !content.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{t.chat.send}</span>
          </button>
        </form>
      )}
    </section>
  );
}
