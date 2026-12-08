import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useStellarWallet } from "@/store/stellarWalletStore.ts";
import { stellarConfig } from "@/lib/stellar.ts";
import { ClaimError, claimReward, type ClaimResult, type WellnessActivity } from "@/lib/wellness.ts";

export type ClaimState = "idle" | "claiming" | "claimed" | "already";

// Signs a claim in Freighter and asks /api/claim to pay STONE on-chain
export function useWellnessClaim(activity: WellnessActivity, onClaimed?: (result: ClaimResult) => void) {
    const { address, signMsg } = useStellarWallet();
    const [state, setState] = useState<ClaimState>("idle");

    const claim = useCallback(async () => {
        if (!address) {
            toast.error("Connect Freighter first");
            return;
        }
        setState("claiming");
        try {
            const result = await claimReward(address, activity, signMsg);
            setState("claimed");
            toast.success(`+${result.amount} STONE earned!`, {
                description: result.badges.length
                    ? `New badge: ${result.badges.map((b) => b.name).join(", ")} 🏅`
                    : "Paid on Stellar testnet",
                action: {
                    label: "View tx",
                    onClick: () => window.open(`${stellarConfig.explorerUrl}/tx/${result.txHash}`, "_blank", "noreferrer"),
                },
            });
            onClaimed?.(result);
        } catch (err) {
            if (err instanceof ClaimError && err.code === "AlreadyClaimed") {
                setState("already");
                toast.info("Already claimed today. Come back tomorrow 🌙");
                return;
            }
            setState("idle");
            toast.error(err instanceof Error ? err.message : "Claim failed");
        }
    }, [address, activity, signMsg, onClaimed]);

    return { claim, state, connected: Boolean(address) };
}
