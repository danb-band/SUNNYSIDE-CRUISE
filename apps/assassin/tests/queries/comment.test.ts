// @vitest-environment jsdom
import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as actions from "@features/comment/actions";
import { useCommentsBySong } from "@features/comment/queries/useCommentsBySong";
import { useInfiniteCommentsBySong } from "@features/comment/queries/useInfiniteCommentsBySong";
import { describeQueries, ORG, renderInOrg } from "../helpers/cache";

vi.mock("@features/comment/actions");

describeQueries([
  {
    name: "useCommentsBySong",
    useHook: () => useCommentsBySong("song"),
    action: actions.getCommentsBySongAction,
    args: ["song", ORG],
    key: ["comments", "bySong", { orgId: ORG, songId: "song" }],
  },
]);

beforeEach(() => void vi.resetAllMocks());
afterEach(cleanup);

it("useInfiniteCommentsBySong은 20개씩 커서로 이어서 조회하고, 커서가 없으면 끝난다", async () => {
  const action = vi.mocked(actions.getCommentsBySongPaginatedAction);
  action.mockResolvedValueOnce({ comments: [], nextCursor: "cursor" });
  action.mockResolvedValueOnce({ comments: [], nextCursor: null });

  const { result, queryClient } = renderInOrg(() => useInfiniteCommentsBySong("song"));
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));
  await act(() => result.current.fetchNextPage());
  await waitFor(() => expect(result.current.hasNextPage).toBe(false));

  expect(action.mock.calls).toEqual([
    ["song", ORG, 20, undefined],
    ["song", ORG, 20, "cursor"],
  ]);
  expect(result.current.data?.pages).toHaveLength(2);
  expect(
    queryClient.getQueryData(["comments", "bySong", { orgId: ORG, songId: "song" }]),
  ).toBeDefined();
});

// 두 훅이 같은 키를 쓰지만 데이터 모양이 다르다.
it("[현재 동작] useInfiniteCommentsBySong이 먼저 조회하면 useCommentsBySong이 배열 대신 페이지를 받는다", async () => {
  vi.mocked(actions.getCommentsBySongPaginatedAction).mockResolvedValue({
    comments: [],
    nextCursor: null,
  });
  const { result, queryClient } = renderInOrg(() => useInfiniteCommentsBySong("song"));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));

  const list = renderInOrg(() => useCommentsBySong("song"), queryClient);
  expect(list.result.current.data).toHaveProperty("pages");
  expect(actions.getCommentsBySongAction).not.toHaveBeenCalled();
});
