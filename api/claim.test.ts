import { afterEach, describe, expect, it } from "vitest";
import { Keypair, hash } from "@stellar/stellar-sdk";
import { GET, POST, buildClaimMessage, validateClaim, verifyStellarMessage } from "./claim.ts";

const DAY = "2026-12-05";

/** Sign like Freighter v4+ (SEP-53). */
const sep53 = (kp: Keypair, message: string) =>
    kp.sign(hash(Buffer.from(`Stellar Signed Message:\n${message}`))).toString("base64");

const claimBody = (kp: Keypair, activity: "breathe" | "mood" = "breathe", day = DAY) => {
    const message = buildClaimMessage(kp.publicKey(), activity, day);
    return { address: kp.publicKey(), activity, message, signature: sep53(kp, message) };
};

describe("verifyStellarMessage", () => {
    const kp = Keypair.random();

    it("accepts SEP-53 signatures", () => {
        expect(verifyStellarMessage(kp.publicKey(), "hello", sep53(kp, "hello"))).toBe(true);
    });

    it("accepts legacy sha256(message) signatures", () => {
        const legacy = kp.sign(hash(Buffer.from("hello"))).toString("base64");
        expect(verifyStellarMessage(kp.publicKey(), "hello", legacy)).toBe(true);
    });

    it("rejects other keys, tampered messages and garbage", () => {
        const other = Keypair.random();
        expect(verifyStellarMessage(kp.publicKey(), "hello", sep53(other, "hello"))).toBe(false);
        expect(verifyStellarMessage(kp.publicKey(), "hello!", sep53(kp, "hello"))).toBe(false);
        expect(verifyStellarMessage(kp.publicKey(), "hello", "not-base64-sig")).toBe(false);
        expect(verifyStellarMessage(kp.publicKey(), "hello", "")).toBe(false);
    });
});

describe("validateClaim", () => {
    const kp = Keypair.random();

    it("accepts a correctly signed claim for today", () => {
        expect(validateClaim(claimBody(kp, "mood"), DAY)).toEqual({ address: kp.publicKey(), activity: "mood" });
    });

    it("rejects claims for another day (no pre-signing future claims)", () => {
        expect(() => validateClaim(claimBody(kp, "breathe", "2026-12-06"), DAY)).toThrow(/today/);
    });

    it("rejects a claim signed by someone else for this address", () => {
        const body = claimBody(kp);
        body.signature = sep53(Keypair.random(), body.message);
        expect(() => validateClaim(body, DAY)).toThrow(/Signature/);
    });

    it("rejects bad input", () => {
        expect(() => validateClaim(null, DAY)).toThrow(/address/);
        expect(() => validateClaim({ ...claimBody(kp), address: "0xabc" }, DAY)).toThrow(/address/);
        expect(() => validateClaim({ ...claimBody(kp), activity: "sleep" }, DAY)).toThrow(/activity/);
        expect(() => validateClaim({ ...claimBody(kp), message: "pay me" }, DAY)).toThrow(/message/);
    });

    it("binds the activity into the signed message", () => {
        const body = claimBody(kp, "mood");
        expect(() => validateClaim({ ...body, activity: "breathe" }, DAY)).toThrow(/message/);
    });
});

describe("HTTP handlers", () => {
    afterEach(() => {
        delete process.env.STELLAR_REPORTER_SECRET;
    });

    it("GET reports whether rewards are configured", async () => {
        expect(await (GET()).json()).toMatchObject({ ok: true, configured: false, network: "testnet" });
        process.env.STELLAR_REPORTER_SECRET = Keypair.random().secret();
        expect(await (GET()).json()).toMatchObject({ configured: true });
    });

    it("POST returns 503 when the reporter key is missing", async () => {
        const res = await POST(new Request("http://x/api/claim", { method: "POST", body: "{}" }));
        expect(res.status).toBe(503);
        expect(await res.json()).toMatchObject({ code: "not_configured" });
    });

    it("POST rejects invalid claims before touching the network", async () => {
        process.env.STELLAR_REPORTER_SECRET = Keypair.random().secret();
        const res = await POST(new Request("http://x/api/claim", { method: "POST", body: "not json" }));
        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ code: "bad_address" });
    });
});
