import { detectPlatform } from "@/lib/platform";

export interface CreatedEventItem {
  slug: string;
  title: string;
  status?: "OPEN" | "DRAWN" | "COMPLETED";
  eventDate?: string;
  adminToken?: string | null;
  organizerParticipantId?: string | null;
  createdAt?: number;
}

export interface ParticipatingEventItem {
  slug: string;
  title: string;
  status: "OPEN" | "DRAWN" | "COMPLETED";
  eventDate?: string;
  participantName?: string;
}

export interface MyEventsData {
  createdEvents: CreatedEventItem[];
  participatingEvents: ParticipatingEventItem[];
}

const LOCAL_EVENTS_KEY = "ss_created_events_v1";
export const MY_EVENTS_UPDATED_EVENT = "ss:my-events-updated";

function notifyEventsUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(MY_EVENTS_UPDATED_EVENT));
}

export function readLocalCreatedEvents(): CreatedEventItem[] {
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

export function saveLocalCreatedEvent(item: CreatedEventItem) {
  if (typeof window === "undefined") return;
  try {
    const existingList = readLocalCreatedEvents();
    const prev = existingList.find((e) => e.slug === item.slug);
    const mergedItem: CreatedEventItem = {
      ...prev,
      ...item,
      adminToken: item.adminToken ?? prev?.adminToken ?? null,
      organizerParticipantId:
        item.organizerParticipantId !== undefined
          ? item.organizerParticipantId
          : prev?.organizerParticipantId ?? null,
      createdAt: item.createdAt ?? prev?.createdAt ?? Date.now(),
    };
    const next = [
      mergedItem,
      ...existingList.filter((e) => e.slug !== item.slug),
    ].slice(0, 20);
    window.localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(next));
    notifyEventsUpdated();
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function removeLocalCreatedEvent(slug: string) {
  if (typeof window === "undefined") return;
  try {
    const existing = readLocalCreatedEvents();
    const next = existing.filter((item) => item?.slug !== slug);
    window.localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(next));
    notifyEventsUpdated();
  } catch {
    // Ignore storage errors
  }
}

export function getLocalCreatedEvent(slug: string): CreatedEventItem | null {
  return readLocalCreatedEvents().find((e) => e.slug === slug) || null;
}

export function getLocalAdminToken(slug: string): string | null {
  const found = getLocalCreatedEvent(slug);
  return found?.adminToken || null;
}

export async function loadMyEvents(): Promise<MyEventsData> {
  const localItems = readLocalCreatedEvents();
  const platform = detectPlatform();

  if (platform.kind === "telegram" && platform.initData) {
    try {
      const res = await fetch("/api/events/mine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: platform.initData }),
      });
      if (res.ok) {
        const data = await res.json();
        const serverCreated: CreatedEventItem[] = data.createdEvents || [];
        const seen = new Set(serverCreated.map((e) => e.slug));
        const mergedCreated = [
          ...serverCreated,
          ...localItems.filter((e) => !seen.has(e.slug)),
        ];

        const createdSlugs = new Set(mergedCreated.map((e) => e.slug));
        const participatingEvents: ParticipatingEventItem[] = (
          data.participatingEvents || []
        ).filter((p: ParticipatingEventItem) => !createdSlugs.has(p.slug));

        return {
          createdEvents: mergedCreated,
          participatingEvents,
        };
      }
    } catch {
      // Non-fatal: fall back to local items
    }
  }

  return {
    createdEvents: localItems,
    participatingEvents: [],
  };
}
