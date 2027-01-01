// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { updateProfileAction } from "@features/user/actions";
import { useUpdateProfile } from "@features/user/mutations/useUpdateProfile";
import { userKeys } from "@features/user/queries/keys";
import { client, describeMutations, mutate, resetQueryCacheAfterEach } from "../helpers/queryCache";

vi.mock("@features/user/actions", () => ({ updateProfileAction: vi.fn() }));

const payload = { userId: "user", name: "별명" };
const updated = { id: "user", name: "별명", realName: "실명" };
const update = () => mutate(useUpdateProfile, payload);

describeMutations([
  {
    name: "useUpdateProfile",
    run: update,
    action: updateProfileAction,
    args: [payload],
    returns: updated,
    // 한 사람이 여러 밴드에 속할 수 있으므로 모든 밴드의 댓글을 다시 조회한다.
    effects: {
      "my profile": "updated",
      "comments of song-1": "invalidated",
      "comments of song-2": "invalidated",
      "other: comments of song-1": "invalidated",
      "other: comments of song-2": "invalidated",
    },
  },
]);

resetQueryCacheAfterEach();

it("useUpdateProfile은 캐시를 서버가 돌려준 프로필로 바꾼다", async () => {
  vi.mocked(updateProfileAction).mockResolvedValue(updated);
  await update();
  expect(client.getQueryData(userKeys.profile())).toBe(updated);
});
