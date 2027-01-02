// @vitest-environment jsdom
import { waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUserIdAction, updateProfileAction } from "@features/user/actions";
import { useCurrentUserId } from "@features/user/hooks/useCurrentUserId";
import { useProfileHandlers } from "@features/user/hooks/useProfileHandlers";
import { useAuthSync } from "@/hooks/useAuthSync";
import { describeForm, expectSubmitErrors } from "../helpers/formHandlers";
import { renderInOrg, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { UUID } from "../helpers/schema";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@features/user/actions", () => ({
  getCurrentUserIdAction: vi.fn(),
  updateProfileAction: vi.fn(),
}));

describeForm({
  name: "useProfileHandlers",
  initial: { userId: UUID, name: "이전" },
  useHook: (callbacks) =>
    useProfileHandlers({ initialData: { userId: UUID, name: "이전" }, ...callbacks }),
  field: "name",
  enterValid: (h) => h.handleChangeField("name", "별명"),
  enterInvalid: (h) => h.handleChangeField("name", ""),
  action: updateProfileAction,
  args: [{ userId: UUID, name: "별명" }],
  successMessage: "프로필이 업데이트되었습니다",
});

it("이름이 없으면 프로필을 저장할 수 없다", async () => {
  await expectSubmitErrors(() => useProfileHandlers({ initialData: { userId: UUID } }), ["name"]);
});

describe("useCurrentUserId", () => {
  resetQueryCacheAfterEach();

  it("불러오기 전에는 null이고, 불러오면 사용자 id를 반환한다", async () => {
    vi.mocked(getCurrentUserIdAction).mockResolvedValue("me");
    const { result } = renderInOrg(useCurrentUserId);
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe("me"));
  });
});

describe("useAuthSync", () => {
  resetQueryCacheAfterEach();

  const channel = { onmessage: vi.fn<(event: unknown) => void>(), close: vi.fn() };
  const open = vi.fn();

  beforeEach(() => {
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        constructor(name: string) {
          open(name);
          return channel;
        }
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "/");
  });

  const receive = (path: string, event: string) => {
    window.history.replaceState(null, "", path);
    const view = renderInOrg(useAuthSync);
    channel.onmessage({ data: { event } });
    return view;
  };

  it("다른 탭에서 로그아웃하면 로그인 화면으로 보내고, 떠나면 채널을 닫는다", () => {
    const { unmount } = receive("/org/band/season", "SIGNED_OUT");
    expect(open).toHaveBeenCalledWith("auth");
    expect(router.push.mock.calls).toEqual([["/login"]]);
    unmount();
    expect(channel.close).toHaveBeenCalledOnce();
  });

  it("다른 탭에서 로그인하면 로그인 화면에 있을 때만 홈으로 보낸다", () => {
    receive("/org/band/season", "SIGNED_IN");
    expect(router.push).not.toHaveBeenCalled();
    receive("/login", "SIGNED_IN");
    expect(router.push.mock.calls).toEqual([["/"]]);
  });

  it.each([
    ["앱 내부 경로", "%2Finvite%2Faccept%3Fid%3D1", "/invite/accept?id=1"],
    ["외부 주소", "%2F%2Fevil.test", "/"],
  ])("로그인 화면의 next가 %s면 %s → %s로 보낸다", (_name, next, expected) => {
    receive(`/login?next=${next}`, "SIGNED_IN");
    expect(router.push.mock.calls).toEqual([[expected]]);
  });
});
