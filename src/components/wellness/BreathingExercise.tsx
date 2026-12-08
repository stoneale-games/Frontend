import { useEffect, useRef, useState } from "react";
import { Pause, Play, Wind } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card.tsx";
import { Progress } from "@/components/ui/progress.tsx";
import { useWellnessClaim } from "@/hooks/useWellnessClaim.ts";
import { ACTIVITIES } from "@/lib/wellness.ts";
import { CYCLES, PHASE_SECONDS, TOTAL_SECONDS, breathingStep } from "@/lib/breathing.ts";

export function BreathingExercise() {
    const [elapsed, setElapsed] = useState(0);
    const [running, setRunning] = useState(false);
    const timer = useRef<number | null>(null);
    const { claim, state, connected } = useWellnessClaim("breathe");
    const { phase, cycle, done } = breathingStep(elapsed);

    useEffect(() => {
        if (!running) return;
        timer.current = window.setInterval(() => setElapsed((s) => s + 1), 1000);
        return () => {
            if (timer.current) window.clearInterval(timer.current);
        };
    }, [running]);

    useEffect(() => {
        if (done) setRunning(false);
    }, [done]);

    const reset = () => {
        setElapsed(0);
        setRunning(true);
    };

    return (
        <Card className="w-full">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <Wind className="h-5 w-5" /> {ACTIVITIES.breathe.label}
                    <span className="ml-auto text-sm font-normal text-muted-foreground">
                        +{ACTIVITIES.breathe.reward} STONE
                    </span>
                </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-5">
                <div className="relative flex h-56 w-56 items-center justify-center" aria-live="polite">
                    <div
                        className="absolute h-full w-full rounded-full bg-sky-400/30 dark:bg-sky-500/20"
                        style={{
                            transform: `scale(${running || done ? phase.scale : 0.7})`,
                            transition: `transform ${PHASE_SECONDS}s ease-in-out`,
                        }}
                    />
                    <div className="relative text-center">
                        <p className="text-xl font-semibold">{done ? "Well done 🌿" : running ? phase.label : "Ready?"}</p>
                        {running && <p className="text-sm text-muted-foreground">Cycle {cycle} of {CYCLES}</p>}
                    </div>
                </div>

                <Progress value={(Math.min(elapsed, TOTAL_SECONDS) / TOTAL_SECONDS) * 100} className="w-full" />

                {!done ? (
                    <Button onClick={() => (elapsed === 0 ? reset() : setRunning((r) => !r))} className="gap-2">
                        {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        {running ? "Pause" : elapsed === 0 ? "Start (about 1 minute)" : "Resume"}
                    </Button>
                ) : (
                    <div className="flex flex-col items-center gap-2">
                        <Button onClick={claim} disabled={!connected || state !== "idle"}>
                            {state === "claiming"
                                ? "Approve in Freighter..."
                                : state === "claimed"
                                  ? "Claimed ✓"
                                  : state === "already"
                                    ? "Already claimed today"
                                    : `Claim ${ACTIVITIES.breathe.reward} STONE`}
                        </Button>
                        {!connected && <p className="text-xs text-muted-foreground">Connect Freighter to claim</p>}
                        <Button variant="ghost" size="sm" onClick={reset}>
                            Breathe again
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
