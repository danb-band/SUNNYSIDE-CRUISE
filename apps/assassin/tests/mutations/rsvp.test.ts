// @vitest-environment jsdom
import type { QueryClient } from "@tanstack/react-query";
import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "@features/rsvp/actions";
import { rsvpKeys } from "@features/rsvp/queries/keys";
import { useToggleRsvp } from "@features/rsvp/mutations/useToggleRsvp";
import { describeMutations, filledQueryClient, ORG, renderInOrg } from "../helpers/cache";

vi.mock("@features/rsvp/actions");

const myStatus = rsvpKeys.byUser(ORG, "event");
const action = vi.mocked(actions.toggleRsvpAction);

describeMutations([
  {
    name: "useToggleRsvp",
    useHook: () => useToggleRsvp("event"),
    action: actions.toggleRsvpAction,
    args: ["event", ORG],
    changes: {
      updated: [[myStatus, "ATTENDING"]],
      invalidated: [myStatus, rsvpKeys.byEvent(ORG, "event")],
    },
  },
]);

describe("useToggleRsvp의 낙관적 업데이트", () => {
  beforeEach(() => void vi.resetAllMocks());
  afterEach(cleanup);

  const start = (queryClient: QueryClient) => {
    const { result } = renderInOrg(() => useToggleRsvp("event"), queryClient);
    act(() => result.current.mutate());
    return result;
  };

  it.each([
    [null, "ATTENDING"],
    ["NOT_ATTENDING", "ATTENDING"],
    ["ATTENDING", "NOT_ATTENDING"],
  ])("응답 전에 %s를 %s로 바꾸고, 실패하면 되돌린다", async (previous, next) => {
    const { promise, reject } = Promise.withResolvers<never>();
    action.mockReturnValue(promise);
    const queryClient = filledQueryClient();
    queryClient.setQueryData(myStatus, previous);

    const result = start(queryClient);
    await waitFor(() => expect(queryClient.getQueryData(myStatus)).toBe(next));

    act(() => reject(new Error("fail")));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData(myStatus)).toBe(previous);
  });

  it("진행 중이던 조회가 늦게 끝나도 바꾼 상태를 덮어쓰지 않는다", async () => {
    action.mockReturnValue(new Promise(() => {}));
    const stale = Promise.withResolvers<string>();
    const queryClient = filledQueryClient();
    const fetching = queryClient.fetchQuery({ queryKey: myStatus, queryFn: () => stale.promise });

    start(queryClient);
    await waitFor(() => expect(queryClient.getQueryData(myStatus)).toBe("ATTENDING"));
    stale.resolve("NOT_ATTENDING");
    await fetching.catch(() => {});

    expect(queryClient.getQueryData(myStatus)).toBe("ATTENDING");
  });

  // 이전 상태가 undefined면 되돌리지 않는다.
  it("[현재 동작] 내 상태를 조회하기 전에 실패하면 참석으로 남는다", async () => {
    action.mockRejectedValue(new Error("fail"));
    const queryClient = filledQueryClient();
    queryClient.removeQueries({ queryKey: myStatus });

    const result = start(queryClient);
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData(myStatus)).toBe("ATTENDING");
  });
});
