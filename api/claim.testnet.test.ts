// End-to-end: real claims against Stellar testnet. Opt-in:
//   E2E_REPORTER_SECRET=S... npx vitest run api/claim.testnet.test.ts
import { beforeAll, describe, expect, it } from "vitest";
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder, hash } from "@stellar/stellar-sdk";
import { POST, buildClaimMessage } from "./claim.ts";

const secret = process.env.E2E_REPORTER_SECRET;
const ISSUER = "GCPX2276HEZKHLIPMC553SLBB3UJCQ377IU2DRICTSLFNDCXBOCWL5UI";
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");

const claim = (kp: Keypair, activity: "breathe" | "mood") => {
    const message = buildClaimMessage(kp.publicKey(), activity);
    const signature = kp.sign(hash(Buffer.from(`Stellar Signed Message:\n${message}`))).toString("base64");
    return POST(new Request("http://x/api/claim", {
        method: "POST",
        body: JSON.stringify({ address: kp.publicKey(), activity, message, signature }),
    }));
};

const stoneBalance = async (address: string) =>
    (await horizon.loadAccount(address)).balances.find(
        (b) => "asset_code" in b && b.asset_code === "STONE" && b.asset_issuer === ISSUER,
    )?.balance;

describe.skipIf(!secret)("POST /api/claim on testnet", () => {
    const player = Keypair.random();

    beforeAll(async () => {
        process.env.STELLAR_REPORTER_SECRET = secret;
        await fetch(`https://friendbot.stellar.org/?addr=${player.publicKey()}`);
        const account = await horizon.loadAccount(player.publicKey());
        const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
            .addOperation(Operation.changeTrust({ asset: new Asset("STONE", ISSUER) }))
            .setTimeout(60)
            .build();
        tx.sign(player);
        await horizon.submitTransaction(tx);
    }, 60_000);

    it("pays 5 STONE and the First Breath badge for breathing", async () => {
        const res = await claim(player, "breathe");
        const body = await res.json();
        expect(res.status, JSON.stringify(body)).toBe(200);
        expect(body.amount).toBe("5");
        expect(body.badges).toContainEqual({ type: 2, name: "First Breath" });
        expect(await stoneBalance(player.publicKey())).toBe("5.0000000");
    }, 120_000);

    it("rejects a second claim the same day", async () => {
        const res = await claim(player, "breathe");
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("AlreadyClaimed");
    }, 60_000);

    it("pays 2 STONE for a mood check-in", async () => {
        const res = await claim(player, "mood");
        expect(res.status).toBe(200);
        expect(await stoneBalance(player.publicKey())).toBe("7.0000000");
    }, 120_000);

    it("refuses players without a STONE trustline", async () => {
        const stranger = Keypair.random();
        await fetch(`https://friendbot.stellar.org/?addr=${stranger.publicKey()}`);
        const res = await claim(stranger, "mood");
        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("no_trustline");
    }, 60_000);
});
