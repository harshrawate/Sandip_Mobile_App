import { ApiError, errorMessage } from "./errors";

describe("errors", () => {
  it("ApiError carries status, message, detail", () => {
    const e = new ApiError(422, "Bad", { field: "x" });
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(ApiError);
    expect([e.status, e.message, e.detail]).toEqual([422, "Bad", { field: "x" }]);
    expect(e.name).toBe("ApiError");
  });
  it("errorMessage uses server message for ApiError, fallback otherwise", () => {
    expect(errorMessage(new ApiError(409, "Taken"))).toBe("Taken");
    expect(errorMessage(new Error("boom"), "Nope")).toBe("Nope");
    expect(errorMessage("x")).toBe("Something went wrong");
  });
});
