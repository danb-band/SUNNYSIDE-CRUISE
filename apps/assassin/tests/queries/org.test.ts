// @vitest-environment jsdom
import { vi } from "vitest";
import * as actions from "@features/org/actions";
import { useOrgBySlug } from "@features/org/queries/useOrgBySlug";
import { describeQueries } from "../helpers/cache";

// 실제 모듈은 import 시점에 RESEND_API_KEY를 요구한다.
vi.mock("@libs/email/sendInviteEmail", () => ({ sendInviteEmail: vi.fn() }));
vi.mock("@features/org/actions");

describeQueries([
  {
    name: "useOrgBySlug",
    useHook: () => useOrgBySlug("band"),
    action: actions.getOrgBySlugAction,
    args: ["band"],
    key: ["org", "slug", "band"],
  },
]);
