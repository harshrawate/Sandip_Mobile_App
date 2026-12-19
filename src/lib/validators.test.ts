import { isMoney } from "./validators";

describe("validators", () => {
  it("isMoney re-exported and strict", () => {
    expect(isMoney("10.50")).toBe(true);
    expect(isMoney("₹10")).toBe(false);
    expect(isMoney("1,000")).toBe(false);
    expect(isMoney("1.005")).toBe(false);
  });
});

import { isIsoDate } from "./validators";
test("isIsoDate accepts real dates only", () => {
  expect(isIsoDate("2026-12-19")).toBe(true);
  expect(isIsoDate("2028-02-29")).toBe(true);
  expect(isIsoDate("2026-02-29")).toBe(false);
  expect(isIsoDate("2026-13-01")).toBe(false);
  expect(isIsoDate("19-12-2026")).toBe(false);
  expect(isIsoDate("")).toBe(false);
});
