// src/lib/wellness.ts - wellness activities that pay STONE on Stellar testnet
// The claim message format MUST match api/claim.ts (enforced by wellness.test.ts).

export type WellnessActivity = "breathe" | "mood";

export const ACTIVITIES: Record<WellnessActivity, { label: string; reward: string }> = {
    breathe: { label: "Box breathing", reward: "5" },
    mood: { label: "Mood check-in", reward: "2" },
};

/** UTC calendar day, e.g. "2026-12-05". One claim per activity per day. */
export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);

/** On-chain achievement id (Soroban Symbol, max 32 chars): "breathe_20261205". */
export const achievementId = (activity: WellnessActivity, day = utcDay()) =>
    `${activity}_${day.replaceAll("-", "")}`;

/** The text the player signs in Freighter (SEP-53) to claim a reward. */
export const buildClaimMessage = (address: string, activity: WellnessActivity, day = utcDay()) =>
    ["Stoneale wellness claim", `Activity: ${activity}`, `Date: ${day}`, `Address: ${address}`].join("\n");

// Mood history stays in the browser only. It never goes on-chain or to our server.
export type MoodEntry = { day: string; mood: number };
const MOOD_KEY = "stoneale-mood-history";

export const MOODS = [
    { value: 1, emoji: "😞", label: "Rough" },
    { value: 2, emoji: "😕", label: "Low" },
    { value: 3, emoji: "😐", label: "Okay" },
    { value: 4, emoji: "🙂", label: "Good" },
    { value: 5, emoji: "😄", label: "Great" },
] as const;

export function loadMoodHistory(): MoodEntry[] {
    try {
        const parsed = JSON.parse(localStorage.getItem(MOOD_KEY) ?? "[]");
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

/** Record today's mood (replacing any earlier entry for today); keeps the last 30 days. */
export function saveMood(mood: number, day = utcDay()): MoodEntry[] {
    const history = [...loadMoodHistory().filter((e) => e.day !== day), { day, mood }]
        .sort((a, b) => a.day.localeCompare(b.day))
        .slice(-30);
    try {
        localStorage.setItem(MOOD_KEY, JSON.stringify(history));
    } catch {
        // storage unavailable (private mode): history just isn't kept
    }
    return history;
}

/** Consecutive days with a check-in, ending today or yesterday. */
export function moodStreak(history: MoodEntry[], today = utcDay()): number {
    const days = new Set(history.map((e) => e.day));
    const cursor = new Date(`${today}T00:00:00Z`);
    if (!days.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
    let streak = 0;
    while (days.has(utcDay(cursor))) {
        streak++;
        cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    return streak;
}

export type ClaimResult = {
    txHash: string;
    achievement: string;
    amount: string;
    badges: { type: number; name: string }[];
};

/** Thrown by claimReward; `code` lets the UI react (e.g. prompt for a trustline). */
export class ClaimError extends Error {
    readonly code: string;
    constructor(message: string, code: string) {
        super(message);
        this.code = code;
    }
}

/** Sends a signed claim to the serverless function, which pays STONE via the stone-rewards contract. */
export async function claimReward(
    address: string,
    activity: WellnessActivity,
    sign: (message: string) => Promise<string>,
): Promise<ClaimResult> {
    const message = buildClaimMessage(address, activity);
    const signature = await sign(message);
    const res = await fetch("/api/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, activity, message, signature }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new ClaimError(body.error ?? `Claim failed (${res.status})`, body.code ?? "unknown");
    }
    return body as ClaimResult;
}
