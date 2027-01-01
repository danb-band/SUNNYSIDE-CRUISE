import { act, cleanup, renderHook } from "@testing-library/react";
import { hashKey, QueryClientProvider, type UseMutationResult } from "@tanstack/react-query";
import { type ReactNode, Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { getQueryClient } from "@libs/react-query/getQueryClient";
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
import { OrgProvider } from "@/components/org/OrgProvider";

// 사용하는 테스트 파일은 jsdom 환경이어야 하고, 호출하는 action을 vi.mock 해야 한다.

/** 훅은 이 밴드의 화면에서 실행된다. */
export const ORG = "org";

export const client = getQueryClient();

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>
    <OrgProvider orgId={ORG} role="MEMBER">
      <Suspense fallback={null}>{children}</Suspense>
    </OrgProvider>
  </QueryClientProvider>
);

export function renderInOrg<T>(useHook: () => T) {
  return renderHook(useHook, { wrapper });
}

export function resetQueryCacheAfterEach() {
  afterEach(() => {
    cleanup();
    client.clear();
    vi.resetAllMocks();
  });
}

const orgCaches = (orgId: string) => ({
  seasons: seasonKeys.lists(orgId),
  "season season-1": seasonKeys.detail(orgId, "season-1"),
  "songs of season-1": songKeys.bySeason(orgId, "season-1"),
  "songs of season-2": songKeys.bySeason(orgId, "season-2"),
  "song song-1": songKeys.detail(orgId, "song-1"),
  "song song-2": songKeys.detail(orgId, "song-2"),
  "like of song-1": songLikeKeys.byUser(orgId, "song-1"),
  "like of song-2": songLikeKeys.byUser(orgId, "song-2"),
  "players of song-1": playerKeys.bySong(orgId, "song-1"),
  "players of song-2": playerKeys.bySong(orgId, "song-2"),
  "player player-1": playerKeys.detail(orgId, "player-1"),
  "comments of song-1": commentKeys.bySong(orgId, "song-1"),
  "comments of song-2": commentKeys.bySong(orgId, "song-2"),
  "profiles of song-1": userKeys.profilesBySong(orgId, "song-1"),
  "events of 2026-3": calendarEventKeys.lists(orgId, 2026, 3),
  "events of 2026-4": calendarEventKeys.lists(orgId, 2026, 4),
  "events of 2027-3": calendarEventKeys.lists(orgId, 2027, 3),
  "attendees of event-1": rsvpKeys.byEvent(orgId, "event-1"),
  "attendees of event-2": rsvpKeys.byEvent(orgId, "event-2"),
  "rsvp of event-1": rsvpKeys.byUser(orgId, "event-1"),
  "rsvp of event-2": rsvpKeys.byUser(orgId, "event-2"),
  "songs of event-1": eventSongKeys.byEvent(orgId, "event-1"),
  "songs of event-2": eventSongKeys.byEvent(orgId, "event-2"),
});

const caches: Record<string, readonly unknown[]> = {
  ...orgCaches(ORG),
  ...Object.fromEntries(
    Object.entries(orgCaches("other")).map(([name, key]) => [`other: ${name}`, key]),
  ),
  "my profile": userKeys.profile(),
  "org band": orgKeys.bySlug("band"),
  "org other-band": orgKeys.bySlug("other-band"),
};

type CacheEffect = "updated" | "invalidated" | "updated + invalidated" | "removed" | "added";
export type CacheEffects = Record<string, CacheEffect>;

/** 모든 도메인의 캐시를 두 밴드 몫으로 채우고, 이후 달라진 캐시를 알려주는 함수를 반환한다. */
export function trackCaches() {
  const seeds = Object.entries(caches).map(([name, queryKey]) => {
    // 대상 행이 있어야 목록을 고치는 mutation의 변경이 드러난다.
    const data = [{ id: "song-1", likeCount: 0, sortOrder: 0 }];
    client.setQueryData(queryKey, data);
    return { name, queryKey, data };
  });

  return (): CacheEffects => {
    const effects: CacheEffects = {};
    for (const { name, queryKey, data } of seeds) {
      const query = client.getQueryCache().find({ queryKey, exact: true });
      const updated = query?.state.data !== data;
      if (!query) effects[name] = "removed";
      else if (query.state.isInvalidated) {
        effects[name] = updated ? "updated + invalidated" : "invalidated";
      } else if (updated) effects[name] = "updated";
    }

    const seeded = new Set(seeds.map(({ queryKey }) => hashKey(queryKey)));
    for (const { queryHash } of client.getQueryCache().getAll()) {
      if (!seeded.has(queryHash)) effects[queryHash] = "added";
    }
    return effects;
  };
}

export async function mutate<V>(useHook: () => UseMutationResult<unknown, Error, V>, variables: V) {
  const { result } = renderInOrg(useHook);
  await act(() => result.current.mutateAsync(variables));
}

interface MutationCase {
  name: string;
  run: () => Promise<unknown>;
  /** 호출해야 하는 action과 인자 */
  action: unknown;
  args: unknown[];
  /** action의 결과 */
  returns?: unknown;
  /** 성공한 뒤 달라져야 하는 캐시 전체. 여기 없는 캐시가 달라지면 실패한다. */
  effects: CacheEffects;
}

export function describeMutations(cases: MutationCase[]) {
  describe.each(cases)("$name", ({ run, action, args, returns, effects }) => {
    resetQueryCacheAfterEach();
    let getEffects: () => CacheEffects;
    beforeEach(() => {
      getEffects = trackCaches();
    });

    it("성공하면 관련 캐시만 갱신한다", async () => {
      (action as Mock).mockResolvedValue(returns);
      await run();
      expect((action as Mock).mock.calls).toEqual([args]);
      expect(getEffects()).toEqual(effects);
    });

    it("실패하면 캐시를 바꾸지 않는다", async () => {
      (action as Mock).mockRejectedValue(new Error("fail"));
      await expect(run()).rejects.toThrow("fail");
      expect(getEffects()).toEqual({});
    });
  });
}
