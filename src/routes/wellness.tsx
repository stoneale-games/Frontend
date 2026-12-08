import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft } from "lucide-react";
import { BreathingExercise } from "@/components/wellness/BreathingExercise.tsx";
import { MoodCheckIn } from "@/components/wellness/MoodCheckIn.tsx";
import { StellarWalletPanel } from "@/components/wallet/StellarWalletPanel.tsx";

export const Route = createFileRoute('/wellness')({
    component: WellnessPage,
})

// Public page: no account needed, just Freighter on testnet
function WellnessPage() {
    return (
        <main className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
            <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
                <ArrowLeft className="h-4 w-4" /> Home
            </Link>
            <header className="space-y-2">
                <h1 className="text-3xl font-bold">Daily wellness</h1>
                <p className="text-muted-foreground">
                    Take a minute for yourself and earn <strong>STONE</strong> on Stellar testnet. Each activity pays
                    once a day, and milestones unlock soulbound badges.
                </p>
            </header>

            <div className="grid gap-6 md:grid-cols-2">
                <BreathingExercise />
                <MoodCheckIn />
            </div>

            <section className="space-y-2">
                <h2 className="text-xl font-semibold">Your Stellar wallet</h2>
                <StellarWalletPanel />
            </section>

            <footer className="text-xs text-muted-foreground">
                How it works: you sign a claim in Freighter, our server verifies the signature and calls the{" "}
                <a className="underline" href="https://github.com/stoneale-games/stoneale-contracts" target="_blank" rel="noreferrer">
                    stone-rewards
                </a>{" "}
                Soroban contract, which mints STONE to you. Testnet only, no real value.
            </footer>
        </main>
    )
}
