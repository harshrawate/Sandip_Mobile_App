import { discountPercent, formatINR, normalizePhone, todayIST } from "./format";

describe("formatINR", () => {
  it("formats with en-IN grouping", () => {
    expect(formatINR("12999.00").replace(/\s/g, "")).toBe("₹12,999");
    expect(formatINR(1234567).replace(/\s/g, "")).toBe("₹12,34,567");
    expect(formatINR("1180", 2).replace(/\s/g, "")).toBe("₹1,180.00");
  });
});

describe("discountPercent", () => {
  it("rounds and guards", () => {
    expect(discountPercent("800", "1000")).toBe(20);
    expect(discountPercent("1000", "1000")).toBe(0);
    expect(discountPercent("1000", null)).toBe(0);
    expect(discountPercent("100", "0")).toBe(0);
    expect(discountPercent("667", "1000")).toBe(33);
  });
});

describe("normalizePhone", () => {
  it.each([
    ["9876543210", "9876543210"],
    ["+91 98765 43210", "9876543210"],
    ["+919876543210", "9876543210"],
    ["0091 98765-43210", "9876543210"],
    ["098765 43210", "9876543210"],
    ["919876543210", "9876543210"],
    ["(98765) 43210", "9876543210"],
  ])("accepts %s", (i, o) => expect(normalizePhone(i)).toBe(o));

  it.each([
    "", "12345", "5876543210", "+449876543210", "004498765432100", "91987654321", "9198765432100",
    "+91 9876543", "९८७६५४३२१०", "98765４3210", "abcdefghij",
  ])("rejects %j", (i) => expect(normalizePhone(i)).toBeNull());

  it("bare 91 prefix only stripped when 12 digits", () => {
    expect(normalizePhone("9188888888")).toBe("9188888888"); // 10 digits, valid as-is
    expect(normalizePhone("91888888888")).toBeNull(); // 11 digits
  });
});

describe("todayIST", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  it("is still the same day at 18:29:59 UTC", () => {
    jest.setSystemTime(new Date("2026-12-19T18:29:59Z"));
    expect(todayIST()).toBe("2026-12-19");
  });
  it("rolls over at 18:30:00 UTC", () => {
    jest.setSystemTime(new Date("2026-12-19T18:30:00Z"));
    expect(todayIST()).toBe("2026-12-20");
  });
  it("rolls over the year", () => {
    jest.setSystemTime(new Date("2026-12-31T20:00:00Z"));
    expect(todayIST()).toBe("2027-01-01");
  });
});
