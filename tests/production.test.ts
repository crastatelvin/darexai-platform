import { describe, it, expect, beforeEach } from "vitest";
import crypto from "node:crypto";
import { nextBestAction } from "../src/lib/crm-logic";
import { encryptSecret, decryptSecret, hashValue, safeEqual } from "../src/lib/crypto";
import { rateLimit, resetRateLimits } from "../src/lib/rate-limit";
import {
  contactCreateSchema,
  opportunityCreateSchema,
  paginationSchema,
  parseBody,
} from "../src/lib/validation";
import { verifyWebhookSignature } from "../src/lib/whatsapp";
import { keywordClassify, keywordQualify } from "../src/lib/ai";

describe("crm-logic nextBestAction", () => {
  it("maps every stage to its canonical action", () => {
    expect(nextBestAction("QUALIFYING")).toBe("Book detailed solution consultation.");
    expect(nextBestAction("PROPOSAL")).toBe("Send detailed cost quote & RFP response.");
    expect(nextBestAction("NEGOTIATION")).toContain("10% discount");
    expect(nextBestAction("WON")).toContain("Kickstart");
    expect(nextBestAction("LOST")).toContain("post-mortem");
    expect(nextBestAction("NEW")).toBe("Follow up with customer.");
    expect(nextBestAction("WHATEVER")).toBe("Follow up with customer.");
  });
});

describe("crypto", () => {
  it("encrypt/decrypt round-trips and never contains plaintext", () => {
    const enc = encryptSecret("gsk_super-secret-key");
    expect(enc).not.toContain("gsk_super");
    expect(decryptSecret(enc)).toBe("gsk_super-secret-key");
    expect(decryptSecret("garbage")).toBeNull();
  });

  it("hashValue is deterministic sha256 and safeEqual is exact", () => {
    expect(hashValue("abc")).toBe(hashValue("abc"));
    expect(hashValue("abc")).not.toBe(hashValue("abd"));
    expect(safeEqual("a".repeat(64), "a".repeat(64))).toBe(true);
    expect(safeEqual("a".repeat(64), "b".repeat(64))).toBe(false);
    expect(safeEqual("short", "shorter")).toBe(false);
  });
});

describe("rateLimit", () => {
  beforeEach(() => resetRateLimits());

  it("allows up to the limit then blocks", () => {
    const key = "test:ip";
    for (let i = 0; i < 3; i++) {
      expect(rateLimit(key, 3, 60_000).success).toBe(true);
    }
    const blocked = rateLimit(key, 3, 60_000);
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("keeps separate keys independent", () => {
    rateLimit("a", 1, 60_000);
    expect(rateLimit("b", 1, 60_000).success).toBe(true);
  });
});

describe("validation schemas", () => {
  it("rejects empty contact and bad opportunity value", () => {
    expect(parseBody(contactCreateSchema, {}).success).toBe(false);
    expect(
      parseBody(opportunityCreateSchema, {
        title: "Deal",
        value: -5,
        contactId: crypto.randomUUID(),
      }).success,
    ).toBe(false);
    expect(
      parseBody(opportunityCreateSchema, {
        title: "Deal",
        value: 100,
        contactId: crypto.randomUUID(),
      }).success,
    ).toBe(true);
  });

  it("clamps pagination limit to 200", () => {
    const parsed = paginationSchema.safeParse({ page: "2", limit: "9999" });
    expect(parsed.success).toBe(false); // exceeds max -> caller falls back
    const ok = paginationSchema.safeParse({ page: "1", limit: "25" });
    expect(ok.success && ok.data.limit).toBe(25);
  });
});

describe("whatsapp webhook signature", () => {
  const secret = "app-secret-for-tests";
  const body = JSON.stringify({ entry: [] });
  const sig =
    "sha256=" +
    crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");

  it("accepts a valid Meta signature and rejects tampering", () => {
    expect(verifyWebhookSignature(body, sig, secret)).toBe(true);
    expect(verifyWebhookSignature(body + " ", sig, secret)).toBe(false);
    expect(verifyWebhookSignature(body, null, secret)).toBe(false);
    expect(verifyWebhookSignature(body, "sha256=deadbeef", secret)).toBe(false);
  });
});

describe("ai keyword fallbacks", () => {
  it("classifies complaint/sales/support intents", () => {
    expect(keywordClassify("This is broken and keeps failing").intent).toBe("complaint");
    expect(keywordClassify("Send me pricing for enterprise").intent).toBe("sales");
    expect(keywordClassify("Please check my invoice payment").intent).toBe("support");
    expect(keywordClassify("Hello there").intent).toBe("general");
  });

  it("qualifies leads deterministically", () => {
    expect(keywordQualify("enterprise with budget, immediate need").score).toBe(88);
    expect(keywordQualify("student looking for free tier").score).toBe(32);
    expect(keywordQualify("just interested").score).toBe(72);
  });
});
