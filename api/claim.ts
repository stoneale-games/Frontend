// Vercel serverless function: POST /api/claim
//
// Pays STONE on Stellar testnet for a wellness activity. The player proves they own
// the address by signing a claim message in Freighter (SEP-53); the server then calls
// stone-rewards.award as the reporter and mints wellness badges as a badge minter.
//
// The contract enforces one claim per achievement ("breathe_20261205") and a daily cap,
// so replays and abuse are bounded on-chain. Testnet only: the server cannot prove the
// activity was actually completed (see the "session attestation" issue).
//
// Env: STELLAR_REPORTER_SECRET (required), STELLAR_RPC_URL, STELLAR_HORIZON_URL,
//      STONE_REWARDS_CONTRACT_ID, WELLNESS_BADGES_CONTRACT_ID, STONE_ASSET_ISSUER.
import {
    Address,
    BASE_FEE,
    Contract,
    Keypair,
    Networks,
    StrKey,
    TransactionBuilder,
    hash,
    nativeToScVal,
    rpc,
    scValToNative,
    xdr,
} from "@stellar/stellar-sdk";

type Activity = "breathe" | "mood";

// Keep in sync with src/lib/wellness.ts (enforced by src/lib/wellness.test.ts)
export const REWARDS: Record<Activity, string> = { breathe: "5", mood: "2" };
export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);
export const achievementId = (activity: Activity, day = utcDay()) => `${activity}_${day.replaceAll("-", "")}`;
export const buildClaimMessage = (address: string, activity: Activity, day = utcDay()) =>
    ["Stoneale wellness claim", `Activity: ${activity}`, `Date: ${day}`, `Address: ${address}`].join("\n");

export const BADGES = {
    firstBreath: { type: 2, name: "First Breath" },
    calmWeek: { type: 4, name: "Calm Week" },
} as const;

const env = (key: string, fallback = "") => process.env[key] || fallback;
const config = () => ({
    rpcUrl: env("STELLAR_RPC_URL", "https://soroban-testnet.stellar.org"),
    horizonUrl: env("STELLAR_HORIZON_URL", "https://horizon-testnet.stellar.org"),
    passphrase: Networks.TESTNET,
    rewardsId: env("STONE_REWARDS_CONTRACT_ID", "CB5CGHND7BPEJZBUKN4AO3UHNHXGG2U2OJ6ASWERKMMW54KIUKXOC6QC"),
    badgesId: env("WELLNESS_BADGES_CONTRACT_ID", "CBXEHWTFJDNWZNZESWLE67EODOBKSJG333F6ECPARPBXAV476J26RCOZ"),
    stoneIssuer: env("STONE_ASSET_ISSUER", "GCPX2276HEZKHLIPMC553SLBB3UJCQ377IU2DRICTSLFNDCXBOCWL5UI"),
    reporterSecret: env("STELLAR_REPORTER_SECRET"),
});

const CONTRACT_ERRORS: Record<string, string> = { "1": "InvalidAmount", "2": "AlreadyClaimed", "3": "DailyCapExceeded" };

class HttpError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, message: string, code: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** SEP-53: ed25519 over sha256("Stellar Signed Message:\n" + message). Also accepts sha256(message) (older Freighter). */
export function verifyStellarMessage(address: string, message: string, signatureB64: string): boolean {
    let sig: Buffer;
    try {
        sig = Buffer.from(signatureB64, "base64");
    } catch {
        return false;
    }
    if (sig.length !== 64) return false;
    const key = Keypair.fromPublicKey(address);
    return (
        key.verify(hash(Buffer.from(`Stellar Signed Message:\n${message}`)), sig) ||
        key.verify(hash(Buffer.from(message)), sig)
    );
}

/** Validates the request body; returns the activity or throws HttpError. */
export function validateClaim(body: unknown, today = utcDay()): { address: string; activity: Activity } {
    const { address, activity, message, signature } = (body ?? {}) as Record<string, unknown>;
    if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) {
        throw new HttpError(400, "Invalid Stellar address", "bad_address");
    }
    if (activity !== "breathe" && activity !== "mood") {
        throw new HttpError(400, "Unknown activity", "bad_activity");
    }
    if (message !== buildClaimMessage(address, activity, today)) {
        throw new HttpError(400, "Claim message doesn't match today's claim", "bad_message");
    }
    if (typeof signature !== "string" || !verifyStellarMessage(address, message, signature)) {
        throw new HttpError(401, "Signature check failed. Sign the claim with the same Freighter account", "bad_signature");
    }
    return { address, activity };
}

function scvSymbol(value: string) {
    return xdr.ScVal.scvSymbol(value);
}

async function simulateRead<T>(server: rpc.Server, contractId: string, method: string, args: xdr.ScVal[], source: string) {
    const account = await server.getAccount(source);
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
        .addOperation(new Contract(contractId).call(method, ...args))
        .setTimeout(30)
        .build();
    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
    return scValToNative(sim.result!.retval) as T;
}

/** Simulate, assemble, sign as reporter, submit and wait. Maps contract errors to names. */
async function invoke(server: rpc.Server, reporter: Keypair, contractId: string, method: string, args: xdr.ScVal[]) {
    const account = await server.getAccount(reporter.publicKey());
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
        .addOperation(new Contract(contractId).call(method, ...args))
        .setTimeout(60)
        .build();
    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
        const code = /Error\(Contract, #(\d+)\)/.exec(sim.error)?.[1];
        const name = code ? CONTRACT_ERRORS[code] ?? `ContractError${code}` : "SimulationFailed";
        throw new HttpError(name === "AlreadyClaimed" ? 409 : 422, name, name);
    }
    const prepared = rpc.assembleTransaction(tx, sim).build();
    prepared.sign(reporter);
    const sent = await server.sendTransaction(prepared);
    if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
        throw new HttpError(502, `Transaction rejected (${sent.status})`, "send_failed");
    }
    const result = await server.pollTransaction(sent.hash, { attempts: 20 });
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
        throw new HttpError(502, `Transaction ${result.status}`, "tx_failed");
    }
    return sent.hash;
}

async function hasStoneTrustline(horizonUrl: string, address: string, issuer: string) {
    const res = await fetch(`${horizonUrl}/accounts/${address}`);
    if (res.status === 404) throw new HttpError(400, "Account not funded yet. Fund it with testnet XLM first", "unfunded");
    if (!res.ok) throw new HttpError(502, "Horizon unavailable", "horizon");
    const account: { balances: { asset_code?: string; asset_issuer?: string }[] } = await res.json();
    return account.balances.some((b) => b.asset_code === "STONE" && b.asset_issuer === issuer);
}

/** Days in a row (ending today) with any wellness claim, checked on-chain. Stops at 7. */
async function claimStreak(server: rpc.Server, rewardsId: string, player: string, source: string) {
    let streak = 0;
    const day = new Date();
    for (let i = 0; i < 7; i++) {
        const d = utcDay(day);
        let claimed = false;
        for (const activity of ["breathe", "mood"] as Activity[]) {
            claimed ||= await simulateRead<boolean>(server, rewardsId, "is_claimed",
                [new Address(player).toScVal(), scvSymbol(achievementId(activity, d))], source);
            if (claimed) break;
        }
        if (!claimed) break;
        streak++;
        day.setUTCDate(day.getUTCDate() - 1);
    }
    return streak;
}

export async function POST(request: Request): Promise<Response> {
    const cfg = config();
    if (!cfg.reporterSecret) {
        return json(503, { error: "Rewards are not configured on this deployment", code: "not_configured" });
    }
    try {
        const { address, activity } = validateClaim(await request.json().catch(() => null));
        if (!(await hasStoneTrustline(cfg.horizonUrl, address, cfg.stoneIssuer))) {
            throw new HttpError(400, "Enable STONE rewards (add the trustline) first", "no_trustline");
        }

        const server = new rpc.Server(cfg.rpcUrl);
        const reporter = Keypair.fromSecret(cfg.reporterSecret);
        const player = new Address(address).toScVal();
        const achievement = achievementId(activity);
        const amount = REWARDS[activity];

        const txHash = await invoke(server, reporter, cfg.rewardsId, "award", [
            player,
            scvSymbol(achievement),
            nativeToScVal(BigInt(Math.round(Number(amount) * 1e7)), { type: "i128" }),
        ]);

        // Milestone badges. Best effort: a badge failure never undoes the STONE award.
        const badges: { type: number; name: string }[] = [];
        const tryBadge = async (badge: { type: number; name: string }, earned: () => Promise<boolean>) => {
            try {
                const owned = await simulateRead<boolean>(server, cfg.badgesId, "has_badge",
                    [player, nativeToScVal(badge.type, { type: "u32" })], reporter.publicKey());
                if (owned || !(await earned())) return;
                await invoke(server, reporter, cfg.badgesId, "mint", [
                    new Address(reporter.publicKey()).toScVal(), player, nativeToScVal(badge.type, { type: "u32" }),
                ]);
                badges.push(badge);
            } catch (err) {
                console.error(`badge ${badge.name} not minted:`, err);
            }
        };
        if (activity === "breathe") await tryBadge(BADGES.firstBreath, async () => true);
        await tryBadge(BADGES.calmWeek, async () =>
            (await claimStreak(server, cfg.rewardsId, address, reporter.publicKey())) >= 7);

        return json(200, { txHash, achievement, amount, badges });
    } catch (err) {
        if (err instanceof HttpError) return json(err.status, { error: err.message, code: err.code });
        console.error("claim failed:", err);
        return json(500, { error: "Unexpected error. Please try again", code: "internal" });
    }
}

export function GET(): Response {
    const cfg = config();
    return json(200, { ok: true, configured: Boolean(cfg.reporterSecret), network: "testnet", rewardsContract: cfg.rewardsId });
}
