// @vitest-environment jsdom
import { expect, vi } from "vitest";
import * as actions from "@features/user/actions";
import { useCurrentUserProfile } from "@features/user/queries/useCurrentUserProfile";
import { useProfilesBySong } from "@features/user/queries/useProfilesBySong";
import { describeQueries, ORG } from "../helpers/cache";

vi.mock("@features/user/actions");

describeQueries([
  {
    name: "useCurrentUserProfile",
    useHook: () => useCurrentUserProfile(),
    action: actions.getCurrentUserProfileAction,
    // queryFn으로 그대로 넘겨서 TanStack Query의 context가 인자로 전달된다. action은 받지 않는다.
    args: [expect.anything()],
    key: ["user", "profile"],
  },
  {
    name: "useProfilesBySong",
    useHook: () => useProfilesBySong("song"),
    action: actions.getProfilesBySongAction,
    args: ["song", ORG],
    key: ["user", "profilesBySong", { orgId: ORG, songId: "song" }],
  },
]);
