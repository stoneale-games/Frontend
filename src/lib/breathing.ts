// src/lib/breathing.ts - box breathing timing: inhale, hold, exhale, hold, 4 seconds each

export const PHASES = [
    { label: "Breathe in", scale: 1 },
    { label: "Hold", scale: 1 },
    { label: "Breathe out", scale: 0.55 },
    { label: "Hold", scale: 0.55 },
] as const;
export const PHASE_SECONDS = 4;
export const CYCLES = 4;
export const TOTAL_SECONDS = PHASES.length * PHASE_SECONDS * CYCLES;

/** Phase and cycle for a number of elapsed seconds. */
export function breathingStep(elapsed: number) {
    const phaseIndex = Math.floor(elapsed / PHASE_SECONDS) % PHASES.length;
    const cycle = Math.min(CYCLES, Math.floor(elapsed / (PHASE_SECONDS * PHASES.length)) + 1);
    return { phase: PHASES[phaseIndex], phaseIndex, cycle, done: elapsed >= TOTAL_SECONDS };
}
