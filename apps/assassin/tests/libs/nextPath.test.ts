import { describe, expect, it } from "vitest";
import { getSafeNextPath } from "@libs/utils/nextPath";

describe("getSafeNextPath", () => {
  it("앱 내부 경로는 쿼리와 해시까지 그대로 쓴다", () => {
    expect(getSafeNextPath("/invite/accept?id=1#top")).toBe("/invite/accept?id=1#top");
    expect(getSafeNextPath("/")).toBe("/");
  });

  it("값이 없으면 홈으로 보낸다", () => {
    expect(getSafeNextPath(null)).toBe("/");
    expect(getSafeNextPath("")).toBe("/");
  });

  it.each([
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "/\t/evil.test",
    "/.//evil.test",
    "javascript:alert(1)",
    "org/band",
    "//",
  ])("외부로 나갈 수 있는 %j는 홈으로 보낸다", (next) => {
    expect(getSafeNextPath(next)).toBe("/");
  });
});
