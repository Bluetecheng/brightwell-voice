import { describe, expect, it } from "vitest";
import { normalizePhone, redactSensitive } from "../src/sanitize";

describe("normalizePhone", () => {
  it.each(["(714) 555-0123", "714.555.0123", "+1 714 555 0123", "1-714-555-0123", "7145550123"])("%s", (raw) => {
    expect(normalizePhone(raw)).toBe("+17145550123");
  });
  it("rejects garbage", () => {
    expect(normalizePhone("12")).toBeNull();
    expect(normalizePhone("+1 714 555")).toBeNull();
    expect(normalizePhone("")).toBeNull();
  });
  it("keeps international numbers", () => expect(normalizePhone("+52 33 1234 5678")).toBe("+523312345678"));
});

describe("redactSensitive", () => {
  it("redacts SSNs, bare 9-digit runs and card-length runs", () => {
    expect(redactSensitive("ssn 123-45-6789 ok")).toBe("ssn [redacted] ok");
    expect(redactSensitive("ssn 123456789")).toBe("ssn [redacted]");
    expect(redactSensitive("card 4111 1111 1111 1111")).toBe("card [redacted]");
  });
  it("keeps phone numbers and short numbers", () => {
    expect(redactSensitive("call 714-555-0123 about 2 cars")).toBe("call 714-555-0123 about 2 cars");
  });
});
