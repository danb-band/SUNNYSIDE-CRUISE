// @vitest-environment jsdom
import { orgKeys } from "@features/org/queries/keys";
import { vi } from "vitest";
import * as actions from "@features/org/actions";
import { useHardDeleteOrg } from "@features/org/mutations/useDeleteOrg";
import { useUpdateOrg } from "@features/org/mutations/useUpdateOrg";
import { describeMutations } from "../helpers/cache";

// 실제 모듈은 import 시점에 RESEND_API_KEY를 요구한다.
vi.mock("@libs/email/sendInviteEmail", () => ({ sendInviteEmail: vi.fn() }));
vi.mock("@features/org/actions");

const renamed = { slug: "band", name: "개명" };

describeMutations([
  {
    name: "useUpdateOrg",
    useHook: () => useUpdateOrg(),
    variables: { orgId: "target", data: { name: "개명" } },
    action: actions.updateOrgAction,
    args: ["target", { name: "개명" }],
    result: renamed,
    changes: { updated: [[orgKeys.bySlug("band"), renamed]] },
  },
  {
    name: "[현재 동작: 삭제한 밴드의 캐시가 남음] useHardDeleteOrg",
    useHook: () => useHardDeleteOrg(),
    variables: "target",
    action: actions.hardDeleteOrgAction,
    args: ["target"],

    changes: {},
  },
]);
