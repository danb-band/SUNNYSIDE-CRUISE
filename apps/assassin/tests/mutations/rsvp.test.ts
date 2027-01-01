// @vitest-environment jsdom
import { act, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getUserRsvpStatusAction, toggleRsvpAction } from "@features/rsvp/actions";
import { useToggleRsvp } from "@features/rsvp/mutations/useToggleRsvp";
import { rsvpKeys } from "@features/rsvp/queries/keys";
import { useUserRsvpStatus } from "@features/rsvp/queries/useUserRsvpStatus";
import {
  client,
  describeMutations,
  mutate,
  ORG,
  renderInOrg,
  resetQueryCacheAfterEach,
} from "../helpers/queryCache";

vi.mock("@features/rsvp/actions", () => ({
  getUserRsvpStatusAction: vi.fn(),
  toggleRsvpAction: vi.fn(),
}));

const useToggle = () => useToggleRsvp("event-1");
const key = rsvpKeys.byUser(ORG, "event-1");
const status = () => client.getQueryData(key);

describeMutations([
  {
    name: "useToggleRsvp",
    run: () => mutate(useToggle, undefined),
    action: toggleRsvpAction,
    args: ["event-1", ORG],
    returns: { status: "ATTENDING" },
    effects: { "attendees of event-1": "invalidated", "rsvp of event-1": "updated + invalidated" },
  },
]);

describe("useToggleRsvp의 낙관적 업데이트", () => {
  resetQueryCacheAfterEach();

  /** 서버 응답을 기다리는 상태로 만들고, 응답을 끝내는 함수를 반환한다. */
  async function startToggle() {
    const response = Promise.withResolvers<{ status: "ATTENDING" | null }>();
    vi.mocked(toggleRsvpAction).mockReturnValue(response.promise);
    const { result } = renderInOrg(useToggle);
    act(() => result.current.mutate());
    await waitFor(() => expect(toggleRsvpAction).toHaveBeenCalled());

    return {
      fail: async () => {
        response.reject(new Error("fail"));
        await waitFor(() => expect(result.current.isError).toBe(true));
      },
    };
  }

  it.each([null, "NOT_ATTENDING"])(
    "%s에서 누르면 바로 참석으로 바꾸고, 실패하면 되돌린다",
    async (previous) => {
      client.setQueryData(key, previous);
      const { fail } = await startToggle();
      expect(status()).toBe("ATTENDING");
      await fail();
      expect(status()).toBe(previous);
    },
  );

  // 서버는 참석을 취소하면 응답을 지운다(null).
  it("참석에서 누르면 바로 응답 없음으로 바꾸고, 실패하면 되돌린다", async () => {
    client.setQueryData(key, "ATTENDING");
    const { fail } = await startToggle();
    expect(status()).toBeNull();
    await fail();
    expect(status()).toBe("ATTENDING");
  });

  it("참석 여부를 불러오기 전에 눌렀다가 실패하면 비운다", async () => {
    const { fail } = await startToggle();
    expect(status()).toBe("ATTENDING");
    await fail();
    expect(status()).toBeUndefined();
  });

  it("첫 조회 중에 눌렀다가 실패하면 참석 여부를 다시 조회한다", async () => {
    vi.mocked(getUserRsvpStatusAction).mockReturnValueOnce(new Promise(() => {}));
    vi.mocked(getUserRsvpStatusAction).mockResolvedValue("NOT_ATTENDING");
    renderInOrg(() => useUserRsvpStatus("event-1"));
    const { fail } = await startToggle();
    await fail();
    await waitFor(() => expect(status()).toBe("NOT_ATTENDING"));
  });

  it("진행 중이던 조회 결과가 먼저 바꾼 값을 덮어쓰지 않는다", async () => {
    const query = Promise.withResolvers<null>();
    client.setQueryData(key, null);
    const fetching = client.fetchQuery({
      queryKey: key,
      queryFn: () => query.promise,
      staleTime: 0,
    });
    fetching.catch(() => {});
    await startToggle();

    query.resolve(null);
    await act(() => query.promise);
    expect(status()).toBe("ATTENDING");
  });
});
