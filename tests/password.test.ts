import { describe, it, expect } from "vitest";
import { assessPassword, meetsPasswordPolicy } from "../src/lib/password";

describe("assessPassword", () => {
  it("scores empty and tiny passwords as very weak", () => {
    expect(assessPassword("").score).toBe(0);
    expect(assessPassword("").label).toBe("Too weak");
    expect(assessPassword("abc").score).toBeLessThanOrEqual(1);
    expect(assessPassword("abc").label).toBe("Weak");
  });

  it("rewards length and character variety", () => {
    const fair = assessPassword("abcdefghij");
    expect(fair.checks.length).toBe(true);
    expect(fair.checks.mixedCase).toBe(false);
    expect(fair.score).toBeGreaterThanOrEqual(2);

    const strong = assessPassword("Abcdefghij1!");
    expect(strong.score).toBe(4);
    expect(strong.label).toBe("Strong");
    expect(strong.checks).toMatchObject({
      length: true,
      mixedCase: true,
      digit: true,
      symbol: true,
      notCommon: true,
    });
  });

  it("caps common passwords at fair", () => {
    const a = assessPassword("Password123!");
    expect(a.checks.notCommon).toBe(false);
    expect(a.score).toBeLessThanOrEqual(2);
  });

  it("does not penalise a long unique password for a brand substring", () => {
    const a = assessPassword("DareXAI@2026Strong");
    expect(a.checks.notCommon).toBe(true);
    expect(a.score).toBeGreaterThanOrEqual(3);
    expect(meetsPasswordPolicy("DareXAI@2026Strong")).toBe(true);
  });

  it("lengthLong bonus only at 14+", () => {
    expect(assessPassword("Abcdefghij1!").checks.lengthLong).toBe(false);
    expect(assessPassword("Abcdefghij123!").checks.lengthLong).toBe(true);
  });
});

describe("meetsPasswordPolicy", () => {
  it("requires 10+ chars, 3+ categories, not common", () => {
    expect(meetsPasswordPolicy("Abcdefghij1!")).toBe(true);
    expect(meetsPasswordPolicy("abcdefghij")).toBe(false);
    expect(meetsPasswordPolicy("Ab1!")).toBe(false);
    expect(meetsPasswordPolicy("Password123!")).toBe(false);
    expect(meetsPasswordPolicy("")).toBe(false);
  });
});
