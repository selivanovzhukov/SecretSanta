export interface ExclusionPair {
  santaId: string;
  recipientId: string;
}

export interface DrawAssignment {
  santaId: string;
  recipientId: string;
}

export type DrawResult =
  | { ok: true; assignments: DrawAssignment[] }
  | { ok: false; error: string };

function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates a valid Secret Santa derangement respecting directed exclusions.
 * Uses randomized backtracking with Minimum Remaining Values (MRV) heuristic
 * so constrained participants are assigned first.
 */
export function generateDraw(
  participantIds: string[],
  exclusions: ExclusionPair[],
  rng: () => number = Math.random
): DrawResult {
  const uniqueIds = Array.from(new Set(participantIds));
  if (uniqueIds.length < 3) {
    return {
      ok: false,
      error: "Для жеребкування потрібно щонайменше 3 учасники.",
    };
  }

  const blocked = new Map<string, Set<string>>();
  for (const id of uniqueIds) {
    blocked.set(id, new Set([id])); // Cannot draw oneself
  }
  for (const ex of exclusions) {
    blocked.get(ex.santaId)?.add(ex.recipientId);
  }

  // Build randomized candidate lists for each santa
  const candidatesMap = new Map<string, string[]>();
  for (const santaId of uniqueIds) {
    const blockedSet = blocked.get(santaId)!;
    const allowed = uniqueIds.filter((id) => !blockedSet.has(id));
    if (allowed.length === 0) {
      return {
        ok: false,
        error:
          "Неможливо провести жеребкування: один із учасників не має жодного доступного отримувача через виключення.",
      };
    }
    candidatesMap.set(santaId, shuffle(allowed, rng));
  }

  // Order santas by fewest candidates first (MRV), breaking ties randomly
  const orderedSantas = shuffle(uniqueIds, rng).sort(
    (a, b) => candidatesMap.get(a)!.length - candidatesMap.get(b)!.length
  );

  const usedRecipients = new Set<string>();
  const chosen = new Map<string, string>();

  function backtrack(index: number): boolean {
    if (index === orderedSantas.length) {
      return true;
    }

    const santaId = orderedSantas[index];
    const candidates = candidatesMap.get(santaId)!;

    for (const recipientId of candidates) {
      if (usedRecipients.has(recipientId)) continue;

      usedRecipients.add(recipientId);
      chosen.set(santaId, recipientId);

      if (backtrack(index + 1)) {
        return true;
      }

      chosen.delete(santaId);
      usedRecipients.delete(recipientId);
    }

    return false;
  }

  if (!backtrack(0)) {
    return {
      ok: false,
      error:
        "Неможливо знайти валідне розподілення з поточними виключеннями. Спробуйте зменшити кількість обмежень.",
    };
  }

  const assignments: DrawAssignment[] = uniqueIds.map((santaId) => ({
    santaId,
    recipientId: chosen.get(santaId)!,
  }));

  return { ok: true, assignments };
}
