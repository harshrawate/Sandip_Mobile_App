import { toAppRoute } from "./links";

describe("toAppRoute", () => {
  test.each([
    ["/c/mobiles", "/category/mobiles"],
    ["/p/some-slug", "/product/some-slug"],
    ["/search?q=vivo", "/shop?q=vivo"],
    ["/", "/"],
    ["/category/phones", "/category/phones"],
    ["/shop?featured=1", "/shop?featured=1"],
    ["/nope/at/all", "/shop"],
    ["/admin/offers", "/shop"],
  ])("%s -> %s", (input, out) => expect(toAppRoute(input)).toBe(out));

  test.each([null, undefined, "", "javascript:alert(1)", "data:text/html,x", "//evil.com", "/a\\b", "https://example.com/c/x"])("%s is not an internal route", (v) =>
    expect(toAppRoute(v)).toBeNull(),
  );
});
