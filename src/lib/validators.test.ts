import { isMoney } from "./validators";

describe("validators", () => {
  it("isMoney re-exported and strict", () => {
    expect(isMoney("10.50")).toBe(true);
    expect(isMoney("₹10")).toBe(false);
    expect(isMoney("1,000")).toBe(false);
    expect(isMoney("1.005")).toBe(false);
  });
});
