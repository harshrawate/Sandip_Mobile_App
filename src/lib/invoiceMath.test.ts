import { computeTotals, fromPaise, toPaise, isMoney } from "./invoiceMath";

describe("invoiceMath", () => {
  it("2 x 500.00 @18 -> 1180.00", () => {
    const t = computeTotals([{ quantity: 2, unitPaise: 50000n, rateHundredths: 1800n }], 0n);
    expect([fromPaise(t.subtotal), fromPaise(t.tax), fromPaise(t.total)]).toEqual(["1000.00", "180.00", "1180.00"]);
  });
  it("1 x 0.05 @50% -> tax 0.03 (half up) and per-line sum", () => {
    const l = { quantity: 1, unitPaise: 5n, rateHundredths: 5000n };
    expect(fromPaise(computeTotals([l], 0n).tax)).toBe("0.03");
    expect(fromPaise(computeTotals([l, l, l], 0n).tax)).toBe("0.09");
  });
  it("discount applies after tax on the pre-discount subtotal", () => {
    const t = computeTotals([{ quantity: 1, unitPaise: 100000n, rateHundredths: 1800n }], 5000n);
    expect(fromPaise(t.tax)).toBe("180.00");
    expect(fromPaise(t.total)).toBe("1130.00");
  });
  it("parses and formats exactly", () => {
    expect(toPaise("10.5")).toBe(1050n);
    expect(toPaise("10.005")).toBeNull();
    expect(toPaise("abc")).toBeNull();
    expect(fromPaise(5n)).toBe("0.05");
    expect(fromPaise(-150n)).toBe("-1.50");
  });
  it("huge digit string stays exact", () => {
    expect(toPaise("99999999999999999999.99")).toBe(9999999999999999999999n);
  });
  it("isMoney", () => {
    for (const ok of ["0", "10", "10.5", "10.55", " 7 "]) expect(isMoney(ok)).toBe(true);
    for (const bad of ["", "₹10", "1,000", "1 000", "10.555", "-1", ".5", "1.", "abc"]) expect(isMoney(bad)).toBe(false);
  });
});
