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
    name: "[현재 동작: 이름이 담긴 파트, 댓글, 참석자는 갱신하지 않음] useUpdateProfile",
    run: update,
    action: updateProfileAction,
    args: [payload],
    returns: updated,
    effects: { "my profile": "updated" },
  },
]);

resetQueryCacheAfterEach();

it("useUpdateProfile은 캐시를 서버가 돌려준 프로필로 바꾼다", async () => {
  vi.mocked(updateProfileAction).mockResolvedValue(updated);
  await update();
  expect(client.getQueryData(userKeys.profile())).toBe(updated);
});
