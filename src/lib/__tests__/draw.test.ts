import { describe, expect, it } from "vitest";
import { generateDraw } from "../draw";

describe("generateDraw", () => {
  it("fails with fewer than 3 participants", () => {
    const res = generateDraw(["a", "b"], []);
    expect(res.ok).toBe(false);
  });

  it("produces a valid derangement for 3 participants with no exclusions", () => {
    const ids = ["a", "b", "c"];
    const res = generateDraw(ids, []);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.assignments).toHaveLength(3);
    const recipients = new Set(res.assignments.map((a) => a.recipientId));
    expect(recipients.size).toBe(3);

    for (const a of res.assignments) {
      expect(a.santaId).not.toBe(a.recipientId);
    }
  });

  it("respects directed and mutual exclusions", () => {
    const ids = ["a", "b", "c", "d"];
    const exclusions = [
      { santaId: "a", recipientId: "b" },
      { santaId: "b", recipientId: "a" },
      { santaId: "c", recipientId: "d" },
    ];

    for (let i = 0; i < 25; i++) {
      const res = generateDraw(ids, exclusions);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;

      const map = new Map(res.assignments.map((a) => [a.santaId, a.recipientId]));
      expect(map.get("a")).not.toBe("b");
      expect(map.get("b")).not.toBe("a");
      expect(map.get("c")).not.toBe("d");
      expect(new Set(map.values()).size).toBe(4);
      for (const [s, r] of map.entries()) {
        expect(s).not.toBe(r);
      }
    }
  });

  it("returns error when exclusions make draw impossible", () => {
    const ids = ["a", "b", "c"];
    const exclusions = [
      { santaId: "a", recipientId: "b" },
      { santaId: "a", recipientId: "c" },
    ];
    const res = generateDraw(ids, exclusions);
    expect(res.ok).toBe(false);
  });

  it("returns error when Hall marriage condition is violated", () => {
    // 4 participants: a and b can only give to c, so they collide
    const ids = ["a", "b", "c", "d"];
    const exclusions = [
      { santaId: "a", recipientId: "d" },
      { santaId: "a", recipientId: "b" },
      { santaId: "b", recipientId: "d" },
      { santaId: "b", recipientId: "a" },
    ];
    const res = generateDraw(ids, exclusions);
    expect(res.ok).toBe(false);
  });
});
