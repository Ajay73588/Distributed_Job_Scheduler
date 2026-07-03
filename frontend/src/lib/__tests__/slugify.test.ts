import { describe, expect, it } from "vitest";
import { slugify } from "../slugify";

describe("slugify", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("Acme Inc")).toBe("acme-inc");
  });

  it("collapses multiple separators into one hyphen", () => {
    expect(slugify("Acme   & Co!!")).toBe("acme-co");
  });

  it("strips leading and trailing hyphens", () => {
    expect(slugify("  --Acme--  ")).toBe("acme");
  });

  it("handles already-slug-like input unchanged", () => {
    expect(slugify("already-a-slug")).toBe("already-a-slug");
  });
});
