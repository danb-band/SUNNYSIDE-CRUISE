// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { hardDeleteOrgAction, updateOrgAction } from "@features/org/actions";
import { useHardDeleteOrg } from "@features/org/mutations/useDeleteOrg";
import { useUpdateOrg } from "@features/org/mutations/useUpdateOrg";
import { orgKeys } from "@features/org/queries/keys";
import {
  client,
  describeMutations,
  mutate,
  ORG,
  resetQueryCacheAfterEach,
} from "../helpers/queryCache";

vi.mock("@features/org/actions", () => ({
  updateOrgAction: vi.fn(),
  hardDeleteOrgAction: vi.fn(),
}));

const updated = { id: ORG, slug: "band", name: "개명" } as never;
const update = () => mutate(useUpdateOrg, { orgId: ORG, data: { name: "개명" } });

describeMutations([
  {
    name: "useUpdateOrg",
    run: update,
    action: updateOrgAction,
    args: [ORG, { name: "개명" }],
    returns: updated,
    effects: { "org band": "updated" },
  },
  {
    // 삭제한 뒤에는 밴드 화면을 떠나므로 캐시를 정리하지 않는다.
    name: "useHardDeleteOrg",
    run: () => mutate(useHardDeleteOrg, ORG),
    action: hardDeleteOrgAction,
    args: [ORG],
    effects: {},
  },
]);

resetQueryCacheAfterEach();

it("useUpdateOrg는 캐시를 서버가 돌려준 밴드로 바꾼다", async () => {
  vi.mocked(updateOrgAction).mockResolvedValue(updated);
  await update();
  expect(client.getQueryData(orgKeys.bySlug("band"))).toBe(updated);
});
