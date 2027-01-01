import { cacheTag } from "next/cache";
import { expect, it, vi } from "vitest";
import { cacheTagProfiles, revalidateProfile } from "@libs/cache/profile";
import { invalidatedTags } from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");

it("프로필을 바꾸면 무효화하는 태그를 사용자마다 한 번씩 단다", () => {
  cacheTagProfiles(["a", "b", "a"]);
  revalidateProfile("a");
  revalidateProfile("b");
  expect(vi.mocked(cacheTag).mock.calls).toEqual([invalidatedTags()]);
});
