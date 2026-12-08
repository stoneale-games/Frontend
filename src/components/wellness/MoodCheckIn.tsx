import { useState } from "react";
import { Flame, Smile } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx";
import { useWellnessClaim } from "@/hooks/useWellnessClaim.ts";
import { ACTIVITIES, MOODS, loadMoodHistory, moodStreak, saveMood, utcDay } from "@/lib/wellness.ts";

// Daily mood check-in. The mood itself stays in this browser; only "checked in today" goes on-chain.
export function MoodCheckIn() {
    const [history, setHistory] = useState(loadMoodHistory);
    const today = history.find((e) => e.day === utcDay());
    const { claim, state, connected } = useWellnessClaim("mood");
    const streak = moodStreak(history);

    return (
        <Card className="w-full">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <Smile className="h-5 w-5" /> {ACTIVITIES.mood.label}
                    <span className="ml-auto text-sm font-normal text-muted-foreground">
                        +{ACTIVITIES.mood.reward} STONE
                    </span>
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">How are you feeling today?</p>
                <div className="flex justify-between gap-2" role="radiogroup" aria-label="Mood">
                    {MOODS.map((m) => (
                        <button
                            key={m.value}
                            role="radio"
                            aria-checked={today?.mood === m.value}
                            onClick={() => setHistory(saveMood(m.value))}
                            className={`flex flex-1 flex-col items-center rounded-lg border p-2 transition hover:bg-muted ${
                                today?.mood === m.value ? "border-primary bg-muted" : "border-transparent"
                            }`}
                        >
                            <span className="text-3xl">{m.emoji}</span>
                            <span className="text-xs">{m.label}</span>
                        </button>
                    ))}
                </div>

                <div className="flex h-10 items-end gap-1" aria-label="Last 14 days">
                    {history.slice(-14).map((e) => (
                        <div
                            key={e.day}
                            title={`${e.day}: ${MOODS[e.mood - 1]?.label}`}
                            className="flex-1 rounded-sm bg-emerald-400/70"
                            style={{ height: `${e.mood * 20}%` }}
                        />
                    ))}
                </div>
                <p className="flex items-center gap-1 text-sm">
                    <Flame className="h-4 w-4 text-orange-500" /> {streak}-day streak
                    <span className="ml-auto text-xs text-muted-foreground">Your moods never leave this device</span>
                </p>

                <Button
                    className="w-full"
                    onClick={claim}
                    disabled={!today || !connected || state !== "idle"}
                >
                    {state === "claiming"
                        ? "Approve in Freighter..."
                        : state === "claimed"
                          ? "Claimed ✓"
                          : state === "already"
                            ? "Already claimed today"
                            : today
                              ? `Claim ${ACTIVITIES.mood.reward} STONE`
                              : "Pick a mood to check in"}
                </Button>
            </CardContent>
        </Card>
    );
}
