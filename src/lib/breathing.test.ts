import { describe, expect, it } from "vitest";
import { CYCLES, PHASES, PHASE_SECONDS, breathingStep } from "./breathing.ts";

describe("breathingStep", () => {
    it("walks through inhale, hold, exhale, hold", () => {
        expect(breathingStep(0).phase.label).toBe("Breathe in");
        expect(breathingStep(PHASE_SECONDS).phase.label).toBe("Hold");
        expect(breathingStep(PHASE_SECONDS * 2).phase.label).toBe("Breathe out");
        expect(breathingStep(PHASE_SECONDS * 3).phaseIndex).toBe(3);
        expect(breathingStep(PHASE_SECONDS * 4).phase.label).toBe("Breathe in");
    });

    it("counts cycles and finishes after all cycles", () => {
        const cycleLength = PHASES.length * PHASE_SECONDS;
        expect(breathingStep(0).cycle).toBe(1);
        expect(breathingStep(cycleLength).cycle).toBe(2);
        expect(breathingStep(cycleLength * CYCLES - 1).done).toBe(false);
        expect(breathingStep(cycleLength * CYCLES).done).toBe(true);
        expect(breathingStep(cycleLength * CYCLES + 99).cycle).toBe(CYCLES);
    });
});
