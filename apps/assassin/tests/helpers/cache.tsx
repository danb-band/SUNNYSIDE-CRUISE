import { QueryClient, QueryClientProvider, type QueryKey } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { type ReactNode, Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { OrgProvider } from "@/components/org/OrgProvider";
import { calendarEventKeys } from "@features/calendar/queries/keys";
import { commentKeys } from "@features/comment/queries/keys";
import { eventSongKeys } from "@features/eventSong/queries/keys";
import { orgKeys } from "@features/org/queries/keys";
import { playerKeys } from "@features/player/queries/keys";
import { rsvpKeys } from "@features/rsvp/queries/keys";
import { seasonKeys } from "@features/season/queries/keys";
import { songKeys } from "@features/song/queries/keys";
import { songLikeKeys } from "@features/songLike/queries/keys";
import { userKeys } from "@features/user/queries/keys";

// 사용하는 테스트 파일에서 `// @vitest-environment jsdom`을 지정하고 해당 actions를 vi.mock 해야 한다.

/** 훅을 호출하는 밴드 */
export const ORG = "org";
const OTHER_ORG = "other-org";

/** "org" 밴드 안에서 훅을 렌더링한다. */
export function renderInOrg<T>(useHook: () => T, queryClient = newQueryClient()) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <OrgProvider orgId={ORG} role="MEMBER">
        <Suspense fallback={null}>{children}</Suspense>
      </OrgProvider>
    </QueryClientProvider>
  );
  return { queryClient, ...renderHook(useHook, { wrapper }) };
}

const newQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

interface QueryCase {
  name: string;
  useHook: () => { data: unknown };
  /** vi.mock으로 대체된 Server Action */
  action: unknown;
  args: unknown[];
  key: QueryKey;
}

/** query 훅의 공통 규칙: 정해진 키에 저장하고, 정해진 인자로 action을 한 번 호출한다. */
export function describeQueries(cases: QueryCase[]) {
  describe.each(cases)("$name", ({ useHook, action, args, key }) => {
    beforeEach(() => void vi.resetAllMocks());
    afterEach(cleanup);

    it("올바른 키와 인자로 조회한다", async () => {
      const data: unknown[] = [];
      (action as Mock).mockResolvedValue(data);

      const { result, queryClient } = renderInOrg(useHook);
      await waitFor(() => expect(result.current?.data).toEqual(data));

      expect((action as Mock).mock.calls).toEqual([args]);
      expect(
        queryClient
          .getQueryCache()
          .getAll()
          .map((query) => query.queryKey),
      ).toEqual([key]);
    });
  });
}

/** 조회 결과를 정렬하는 훅이 data를 어떤 순서로 돌려주는지 확인한다. */
export async function queryResult<T>(useHook: () => { data: T }, action: unknown, data: unknown) {
  (action as Mock).mockResolvedValue(data);
  const { result } = renderInOrg(useHook);
  await waitFor(() => expect(result.current?.data).toBeDefined());
  return result.current.data;
}

export const song = (id: string, sortOrder: number, seasonId = "season") => ({
  id,
  seasonId,
  sortOrder,
  likeCount: 3,
});

/** 한 밴드의 모든 query. 훅이 건드리는 대상(song, event 등)과 그렇지 않은 대상(-2)을 함께 둔다. */
const orgEntries = (org: string): [QueryKey, unknown][] => [
  [seasonKeys.lists(org), "seasons"],
  [seasonKeys.detail(org, "season"), "season"],
  [songKeys.bySeason(org, "season"), [song("song", 1), song("song-2", 5)]],
  [songKeys.bySeason(org, "season-2"), [song("song-3", 1, "season-2")]],
  [songKeys.detail(org, "song"), song("song", 1)],
  [songKeys.detail(org, "song-2"), song("song-2", 5)],
  [songLikeKeys.byUser(org, "song"), null],
  [songLikeKeys.byUser(org, "song-2"), null],
  [playerKeys.bySong(org, "song"), "players"],
  [playerKeys.bySong(org, "song-2"), "players"],
  [playerKeys.detail(org, "player"), "player"],
  [commentKeys.bySong(org, "song"), "comments"],
  [commentKeys.bySong(org, "song-2"), "comments"],
  [userKeys.profilesBySong(org, "song"), "profiles"],
  [calendarEventKeys.lists(org, 2026, 3), "events"],
  [calendarEventKeys.lists(org, 2026, 4), "events"],
  [rsvpKeys.byEvent(org, "event"), "attendees"],
  [rsvpKeys.byEvent(org, "event-2"), "attendees"],
  [rsvpKeys.byUser(org, "event"), null],
  [rsvpKeys.byUser(org, "event-2"), null],
  [eventSongKeys.byEvent(org, "event"), "songs"],
  [eventSongKeys.byEvent(org, "event-2"), "songs"],
];

/** 두 밴드의 모든 query가 채워진 캐시 */
export function filledQueryClient() {
  const queryClient = newQueryClient();
  const entries: [QueryKey, unknown][] = [
    ...orgEntries(ORG),
    ...orgEntries(OTHER_ORG),
    [orgKeys.bySlug("band"), { slug: "band", name: "밴드" }],
    [orgKeys.bySlug("other-band"), { slug: "other-band", name: "다른 밴드" }],
    [userKeys.profile(), { name: "이름" }],
  ];
  entries.forEach(([key, data]) => queryClient.setQueryData(key, data));
  return queryClient;
}

const snapshot = (queryClient: QueryClient) =>
  new Map(
    queryClient
      .getQueryCache()
      .getAll()
      .map(({ queryKey, state }) => [
        JSON.stringify(queryKey),
        { queryKey, data: state.data, isInvalidated: state.isInvalidated },
      ]),
  );

interface CacheChanges {
  /** 다시 조회하도록 표시된 키 */
  invalidated?: QueryKey[];
  /** 값이 바뀌거나 새로 생긴 키와 그 값 */
  updated?: [QueryKey, unknown][];
  removed?: QueryKey[];
}

type Snapshot = ReturnType<typeof snapshot>;

/** 캐시에서 달라진 것이 changes뿐인지 확인한다. 적지 않은 키는 다른 밴드까지 모두 그대로여야 한다. */
function expectOnlyChanges(before: Snapshot, queryClient: QueryClient, changes: CacheChanges) {
  const after = snapshot(queryClient);
  const expected = new Map(before);
  for (const [queryKey, data] of changes.updated ?? []) {
    expected.set(JSON.stringify(queryKey), { queryKey, data, isInvalidated: false });
  }
  for (const queryKey of changes.invalidated ?? []) {
    const entry = expected.get(JSON.stringify(queryKey));
    if (!entry) throw new Error(`Unknown key: ${JSON.stringify(queryKey)}`);
    expected.set(JSON.stringify(queryKey), { ...entry, isInvalidated: true });
  }
  for (const queryKey of changes.removed ?? []) expected.delete(JSON.stringify(queryKey));
  expect(Object.fromEntries(after)).toEqual(Object.fromEntries(expected));
}

type AnyMutation = { mutateAsync: (variables: never) => Promise<unknown> };

interface MutationCase {
  name: string;
  useHook: () => AnyMutation;
  variables?: unknown;
  /** vi.mock으로 대체된 Server Action */
  action: unknown;
  args: unknown[];
  /** action이 반환하는 값 */
  result?: unknown;
  changes: CacheChanges;
}

const mutate = (useHook: () => AnyMutation, queryClient: QueryClient, variables: unknown) => {
  const { result } = renderInOrg(useHook, queryClient);
  return act(() => result.current.mutateAsync(variables as never));
};

/** mutation 훅의 공통 규칙: 성공하면 changes만 바뀌고, 실패하면 아무것도 바뀌지 않는다. */
export function describeMutations(cases: MutationCase[]) {
  describe.each(cases)("$name", ({ useHook, variables, action, args, result, changes }) => {
    beforeEach(() => void vi.resetAllMocks());
    afterEach(cleanup);

    it("성공하면 관련 캐시만 갱신한다", async () => {
      (action as Mock).mockResolvedValue(result);
      const queryClient = filledQueryClient();
      const before = snapshot(queryClient);

      await mutate(useHook, queryClient, variables);

      expect((action as Mock).mock.calls).toEqual([args]);
      expectOnlyChanges(before, queryClient, changes);
    });

    it("실패하면 캐시가 그대로다", async () => {
      (action as Mock).mockRejectedValue(new Error("fail"));
      const queryClient = filledQueryClient();
      const before = snapshot(queryClient);

      await expect(mutate(useHook, queryClient, variables)).rejects.toThrow("fail");

      expectOnlyChanges(before, queryClient, {});
    });
  });
}
