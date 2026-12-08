import { beforeEach, describe, expect, it } from "vitest";
import * as api from "../../api/claim.ts";
import { ACTIVITIES, achievementId, buildClaimMessage, loadMoodHistory, moodStreak, saveMood, utcDay } from "./wellness.ts";

const ADDRESS = "GCSUYOCLLHG54Z7ASZHPHJRLCI73QISIKCSX4C4S2PUPV7OQIJPQGENR";

describe("claim protocol stays in sync with api/claim.ts", () => {
    it("builds identical messages", () => {
        for (const activity of ["breathe", "mood"] as const) {
            expect(buildClaimMessage(ADDRESS, activity, "2026-12-05")).toBe(
                api.buildClaimMessage(ADDRESS, activity, "2026-12-05"),
            );
        }
    });

    it("uses identical achievement ids and rewards", () => {
        expect(achievementId("breathe", "2026-12-05")).toBe(api.achievementId("breathe", "2026-12-05"));
        expect(ACTIVITIES.breathe.reward).toBe(api.REWARDS.breathe);
        expect(ACTIVITIES.mood.reward).toBe(api.REWARDS.mood);
    });

    it("achievement ids are valid Soroban symbols", () => {
        for (const activity of ["breathe", "mood"] as const) {
            expect(achievementId(activity)).toMatch(/^[a-zA-Z0-9_]{1,32}$/);
        }
        expect(achievementId("breathe", "2026-12-05")).toBe("breathe_20261205");
    });
});

describe("utcDay", () => {
    it("formats as UTC date", () => {
        expect(utcDay(new Date("2026-12-05T23:59:59Z"))).toBe("2026-12-05");
    });
});

describe("mood history (local only)", () => {
    beforeEach(() => {
        const store = new Map<string, string>();
        globalThis.localStorage = {
            getItem: (k: string) => store.get(k) ?? null,
            setItem: (k: string, v: string) => void store.set(k, v),
            removeItem: (k: string) => void store.delete(k),
            clear: () => store.clear(),
            key: () => null,
            length: 0,
        } as Storage;
    });

    it("replaces today's entry instead of duplicating", () => {
        saveMood(2, "2026-12-05");
        const history = saveMood(4, "2026-12-05");
        expect(history).toEqual([{ day: "2026-12-05", mood: 4 }]);
        expect(loadMoodHistory()).toEqual(history);
    });

    it("keeps only the last 30 days, sorted", () => {
        for (let d = 1; d <= 31; d++) saveMood(3, `2026-01-${String(d).padStart(2, "0")}`);
        const history = saveMood(5, "2026-02-01");
        expect(history).toHaveLength(30);
        expect(history[0].day).toBe("2026-01-03");
        expect(history.at(-1)).toEqual({ day: "2026-02-01", mood: 5 });
    });

    it("survives corrupted storage", () => {
        localStorage.setItem("stoneale-mood-history", "{not json");
        expect(loadMoodHistory()).toEqual([]);
    });
});

describe("moodStreak", () => {
    const entries = (...days: string[]) => days.map((day) => ({ day, mood: 3 }));

    it("counts consecutive days ending today", () => {
        expect(moodStreak(entries("2026-12-03", "2026-12-04", "2026-12-05"), "2026-12-05")).toBe(3);
    });

    it("still counts a streak ending yesterday (today not checked in yet)", () => {
        expect(moodStreak(entries("2026-12-03", "2026-12-04"), "2026-12-05")).toBe(2);
    });

    it("breaks on a gap and crosses month boundaries", () => {
        expect(moodStreak(entries("2026-11-28", "2026-11-30", "2026-12-01"), "2026-12-01")).toBe(2);
        expect(moodStreak(entries(), "2026-12-01")).toBe(0);
    });
});
