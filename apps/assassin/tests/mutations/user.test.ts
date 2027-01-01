// @vitest-environment jsdom
import { userKeys } from "@features/user/queries/keys";
import { vi } from "vitest";
import * as actions from "@features/user/actions";
import { useUpdateProfile } from "@features/user/mutations/useUpdateProfile";
import { describeMutations } from "../helpers/cache";

vi.mock("@features/user/actions");

const payload = { userId: "user", name: "새 이름" };
const profile = { id: "user", name: "새 이름" };

// 이름이 함께 나오는 파트, 댓글, 프로필 목록 캐시는 갱신하지 않는다.
describeMutations([
  {
    name: "[현재 동작: 다른 화면의 이름은 그대로] useUpdateProfile",
    useHook: () => useUpdateProfile(),
    variables: payload,
    action: actions.updateProfileAction,
    args: [payload],
    result: profile,
    changes: { updated: [[userKeys.profile(), profile]] },
  },
]);
