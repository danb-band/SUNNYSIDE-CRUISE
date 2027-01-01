import { expect, it, vi } from "vitest";
import UserService from "@features/user/service";
import * as actions from "@features/user/actions";
import {
  describeActions,
  expectNoServiceCall,
  resetActionMocks,
  signIn,
  USER,
} from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@features/user/service");

// 행위자는 입력의 userId가 아니라 세션 사용자여야 한다.
const payload = { userId: "forged", name: "별명" };

describeActions(UserService, [
  {
    name: "getCurrentUserProfileAction",
    run: () => actions.getCurrentUserProfileAction(),
    calls: ["getProfile", USER.id],
  },
  {
    name: "getProfilesBySongAction",
    run: () => actions.getProfilesBySongAction("song", "org"),
    calls: ["getProfilesBySong", "song", "org", USER.id],
  },
  {
    name: "updateProfileAction",
    run: () => actions.updateProfileAction(payload),
    calls: ["updateProfile", payload, USER.id],
    tags: [`profile-${USER.id}`],
  },
]);

it("getCurrentUserIdAction은 세션 사용자의 id를 반환하고, 로그인하지 않으면 실패한다", async () => {
  resetActionMocks();
  expect(await actions.getCurrentUserIdAction()).toBe(USER.id);
  signIn(null);
  await expect(actions.getCurrentUserIdAction()).rejects.toThrow("Unauthorized");
  expectNoServiceCall(UserService);
});
