import { describe, expect, it } from "vitest";

import { normalizeTagName, TAG_LIMITS, tagNameSchema } from "./names";

describe("normalizeTagName", () => {
  it("lowercases, drops a leading # and joins words with hyphens", () => {
    expect(normalizeTagName("  #Quick Win ")).toBe("quick-win");
    expect(normalizeTagName("##SEO")).toBe("seo");
    expect(normalizeTagName("code   review")).toBe("code-review");
    expect(normalizeTagName(" # ")).toBe("");
  });
});

describe("tagNameSchema", () => {
  it("needs a name within the limit", () => {
    expect(tagNameSchema.parse("Email")).toBe("email");
    expect(tagNameSchema.safeParse("#").error?.issues[0]?.message).toBe(
      "Give the tag a name.",
    );
    expect(
      tagNameSchema.safeParse("x".repeat(TAG_LIMITS.name + 1)).success,
    ).toBe(false);
  });
});
