// @vitest-environment jsdom
// RLS가 켜진 테이블의 DELETE 이벤트는 old에 기본 키만 담겨 온다. UPDATE의 old도 REPLICA IDENTITY가
// FULL이 아니면 기본 키만 담겨 온다. 그보다 많은 값을 넣은 경우는 훅의 분기만 확인하는 것이다.
import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRealtimeCalendarEventSync } from "@features/calendar/hooks/useRealtimeCalendarEventSync";
import { useRealtimeCommentSync } from "@features/comment/hooks/useRealtimeCommentSync";
import { useRealtimeEventSongSync } from "@features/eventSong/hooks/useRealtimeEventSongSync";
import { useRealtimeOrgSync } from "@features/org/hooks/useRealtimeOrgSync";
import { useRealtimePlayerSync } from "@features/player/hooks/useRealtimePlayerSync";
import { useRealtimeRsvpSync } from "@features/rsvp/hooks/useRealtimeRsvpSync";
import { useRealtimeSeasonSync } from "@features/season/hooks/useRealtimeSeasonSync";
import {
  useRealtimeSongsBySeasonSync,
  useRealtimeSongSync,
} from "@features/song/hooks/useRealtimeSongSync";
import { songKeys } from "@features/song/queries/keys";
import { useRealtimeSongLikeSync } from "@features/songLike/hooks/useRealtimeSongLikeSync";
import { toggleSongLikeAction } from "@features/songLike/actions";
import { useToggleLike } from "@features/songLike/mutations/useToggleLike";
import { songLikeKeys } from "@features/songLike/queries/keys";
import { getCurrentUserIdAction } from "@features/user/actions";
import { client, mutate, ORG, renderInOrg, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { describeRealtimeSync, mockRealtime } from "../helpers/realtime";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("@libs/supabase/client");
vi.mock("@features/songLike/actions", () => ({ toggleSongLikeAction: vi.fn() }));
vi.mock("@features/user/actions", () => ({ getCurrentUserIdAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const allEvents = {
  "events of 2026-3": "invalidated",
  "events of 2026-4": "invalidated",
  "events of 2027-3": "invalidated",
} as const;
const UNKNOWN = "대상을 알 수 없는 삭제면 갱신한다";

describeRealtimeSync({
  name: "useRealtimeCalendarEventSync",
  useHook: useRealtimeCalendarEventSync,
  channel: "realtime:calendar_event",
  table: "calendar_event",
  events: [
    ["우리 밴드의 일정이면 갱신한다", { eventType: "INSERT", new: { orgId: ORG } }, allEvents],
    ["다른 밴드의 일정이면 무시한다", { eventType: "INSERT", new: { orgId: "other" } }, {}],
    ["다른 밴드의 삭제면 무시한다", { eventType: "DELETE", new: {}, old: { orgId: "other" } }, {}],
    [UNKNOWN, { eventType: "DELETE", new: {}, old: { id: "event-1" } }, allEvents],
  ],
});

const seasonEffects = {
  seasons: "invalidated",
  "season season-1": "invalidated",
  "songs of season-1": "invalidated",
  "songs of season-2": "invalidated",
  "song song-1": "invalidated",
  "song song-2": "invalidated",
  "songs of event-1": "invalidated",
  "songs of event-2": "invalidated",
} as const;
describeRealtimeSync({
  name: "useRealtimeSeasonSync",
  useHook: useRealtimeSeasonSync,
  channel: `realtime:season:${ORG}`,
  table: "season",
  events: [
    ["우리 밴드의 시즌이면 갱신한다", { eventType: "UPDATE", new: { orgId: ORG } }, seasonEffects],
    ["다른 밴드의 시즌이면 무시한다", { eventType: "UPDATE", new: { orgId: "other" } }, {}],
    [UNKNOWN, { eventType: "DELETE", new: {}, old: { id: "season-1" } }, seasonEffects],
  ],
});

const songEffects = { "song song-1": "invalidated" } as const;
describeRealtimeSync({
  name: "useRealtimeSongSync",
  useHook: () => useRealtimeSongSync("song-1"),
  channel: `realtime:song:detail:${ORG}:song-1`,
  table: "song",
  events: [
    ["보고 있는 곡이면 갱신한다", { eventType: "UPDATE", new: { id: "song-1" } }, songEffects],
    ["다른 곡이면 무시한다", { eventType: "UPDATE", new: { id: "song-2" } }, {}],
    ["다른 곡의 삭제면 무시한다", { eventType: "DELETE", new: {}, old: { id: "song-2" } }, {}],
  ],
});

const seasonIds = ["season-1", "season-2"];
describeRealtimeSync({
  name: "useRealtimeSongsBySeasonSync",
  useHook: () => useRealtimeSongsBySeasonSync(seasonIds),
  channel: `realtime:song:season:${ORG}`,
  table: "song",
  events: [
    [
      "곡이 속한 시즌만 갱신한다",
      { eventType: "INSERT", new: { seasonId: "season-1" }, old: {} },
      { "songs of season-1": "invalidated" },
    ],
    [
      "이전 시즌을 알면 두 시즌을 모두 갱신한다",
      { eventType: "UPDATE", new: { seasonId: "season-2" }, old: { seasonId: "season-1" } },
      { "songs of season-1": "invalidated", "songs of season-2": "invalidated" },
    ],
    [
      // 로컬 설정 스크립트만 song을 REPLICA IDENTITY FULL로 바꾼다. 마이그레이션만 적용한 DB에서 생긴다.
      "[현재 동작] 이전 시즌을 알 수 없으면 곡이 빠진 시즌은 갱신하지 않는다",
      { eventType: "UPDATE", new: { seasonId: "season-2" }, old: { id: "song-1" } },
      { "songs of season-2": "invalidated" },
    ],
    [
      "화면에 없는 시즌이면 무시한다",
      { eventType: "UPDATE", new: { seasonId: "other" }, old: { seasonId: "other" } },
      {},
    ],
    [
      "대상을 알 수 없는 삭제면 모든 시즌을 갱신한다",
      { eventType: "DELETE", new: {}, old: { id: "song-1" } },
      { "songs of season-1": "invalidated", "songs of season-2": "invalidated" },
    ],
  ],
});

const playerEffects = { "players of song-1": "invalidated" } as const;
describeRealtimeSync({
  name: "useRealtimePlayerSync",
  useHook: () => useRealtimePlayerSync("song-1"),
  channel: `realtime:player:${ORG}:song-1`,
  table: "player",
  events: [
    [
      "보고 있는 곡이면 갱신한다",
      { eventType: "INSERT", new: { songId: "song-1" } },
      playerEffects,
    ],
    ["다른 곡이면 무시한다", { eventType: "INSERT", new: { songId: "song-2" } }, {}],
    [UNKNOWN, { eventType: "DELETE", new: {}, old: { id: "player-1" } }, playerEffects],
  ],
});

const commentEffects = { "comments of song-1": "invalidated" } as const;
describeRealtimeSync({
  name: "useRealtimeCommentSync",
  useHook: () => useRealtimeCommentSync("song-1"),
  channel: `realtime:comment:${ORG}:song-1`,
  table: "comment",
  events: [
    [
      "보고 있는 곡이면 갱신한다",
      { eventType: "INSERT", new: { songId: "song-1" } },
      commentEffects,
    ],
    ["다른 곡이면 무시한다", { eventType: "INSERT", new: { songId: "song-2" } }, {}],
    [UNKNOWN, { eventType: "DELETE", new: {}, old: { id: "comment" } }, commentEffects],
  ],
});

const rsvpEffects = {
  "attendees of event-1": "invalidated",
  "rsvp of event-1": "invalidated",
} as const;
describeRealtimeSync({
  name: "useRealtimeRsvpSync",
  useHook: () => useRealtimeRsvpSync("event-1"),
  channel: "realtime:calendar_event_rsvp:event-1",
  table: "calendar_event_rsvp",
  events: [
    [
      "보고 있는 일정이면 갱신한다",
      { eventType: "INSERT", new: { eventId: "event-1" } },
      rsvpEffects,
    ],
    ["다른 일정이면 무시한다", { eventType: "INSERT", new: { eventId: "event-2" } }, {}],
    [UNKNOWN, { eventType: "DELETE", new: {}, old: { id: "rsvp" } }, rsvpEffects],
  ],
});

const eventSongEffects = { "songs of event-1": "invalidated" } as const;
describeRealtimeSync({
  name: "useRealtimeEventSongSync",
  useHook: () => useRealtimeEventSongSync("event-1"),
  channel: "realtime:calendar_event_song:event-1",
  table: "calendar_event_song",
  events: [
    [
      "보고 있는 일정이면 갱신한다",
      { eventType: "INSERT", new: { eventId: "event-1" } },
      eventSongEffects,
    ],
    ["다른 일정이면 무시한다", { eventType: "INSERT", new: { eventId: "event-2" } }, {}],
    [UNKNOWN, { eventType: "DELETE", new: {}, old: { id: "link" } }, eventSongEffects],
  ],
});
describeRealtimeSync({
  name: "useRealtimeEventSongSync",
  useHook: () => useRealtimeEventSongSync("event-1"),
  channel: `realtime:song:event-song:${ORG}:event-1`,
  table: "song",
  events: [
    [
      "어떤 곡이든 바뀌면 이름이 달라졌을 수 있으므로 갱신한다",
      { eventType: "UPDATE", new: { id: "song-1" } },
      eventSongEffects,
    ],
  ],
});

describe("useRealtimeSongsBySeasonSync의 구독", () => {
  resetQueryCacheAfterEach();

  it("시즌이 없으면 구독하지 않는다", () => {
    const subscribed = mockRealtime();
    const none: string[] = [];
    renderInOrg(() => useRealtimeSongsBySeasonSync(none));
    expect(subscribed).toEqual([]);
  });

  // SeasonBoard가 배열을 렌더마다 새로 만들어 넘긴다.
  it("[현재 동작] 내용이 같아도 새 배열을 받으면 구독을 다시 맺는다", () => {
    const subscribed = mockRealtime();
    const { rerender } = renderInOrg(() => useRealtimeSongsBySeasonSync(["season-1"]));
    const [first] = subscribed;
    rerender();
    expect(subscribed).toHaveLength(1);
    expect(subscribed[0]).not.toBe(first);
  });
});

describe("useRealtimeSongLikeSync", () => {
  resetQueryCacheAfterEach();

  const detail = songKeys.detail(ORG, "song-1");
  const list = songKeys.bySeason(ORG, "season-1");
  const myLike = songLikeKeys.byUser(ORG, "song-1");
  let subscribed: ReturnType<typeof mockRealtime>;
  let view: ReturnType<typeof renderInOrg>;

  beforeEach(async () => {
    subscribed = mockRealtime();
    vi.mocked(getCurrentUserIdAction).mockResolvedValue("me");
    client.setQueryData(detail, { id: "song-1", likeCount: 3 });
    client.setQueryData(list, [
      { id: "song-1", likeCount: 3 },
      { id: "song-2", likeCount: 7 },
    ]);
    client.setQueryData(myLike, "old-like");
    view = renderInOrg(() => useRealtimeSongLikeSync("song-1"));
    expect(subscribed).toEqual([]); // 내가 누구인지 알기 전에는 구독하지 않는다.
    await waitFor(() => expect(subscribed).toHaveLength(1));
  });

  const emit = (...args: Parameters<(typeof subscribed)[0]["emit"]>) =>
    act(() => subscribed[0].emit(...args));
  const state = () => {
    const likeCount = client.getQueryData<{ likeCount: number }>(detail)?.likeCount;
    // 시즌 목록의 좋아요 수도 상세와 같고, 다른 곡의 수는 그대로여야 한다.
    expect(client.getQueryData(list)).toEqual([
      { id: "song-1", likeCount },
      { id: "song-2", likeCount: 7 },
    ]);
    return { likeCount, myLike: client.getQueryData(myLike) };
  };

  it("곡의 좋아요 채널을 구독하고, 화면을 떠나면 해제한다", () => {
    const [channel] = subscribed;
    view.rerender();
    expect(subscribed).toEqual([channel]);
    expect(subscribed[0]).toMatchObject({
      name: `realtime:song_like:${ORG}:song-1`,
      config: { event: "*", schema: "public", table: "song_like" },
    });
    view.unmount();
    expect(subscribed).toEqual([]);
  });

  it("다른 사람이 누르거나 취소하면 좋아요 수만 바꾼다", () => {
    const row = { id: "like", songId: "song-1", userId: "someone" };
    emit({ eventType: "INSERT", new: row, old: {} });
    expect(state()).toEqual({ likeCount: 4, myLike: "old-like" });
    emit({ eventType: "DELETE", new: {}, old: row });
    expect(state()).toEqual({ likeCount: 3, myLike: "old-like" });
  });

  describe("내가 누르거나 취소하면", () => {
    const row = { id: "my-like", songId: "song-1", userId: "me" };
    const liked = () => emit({ eventType: "INSERT", new: row, old: {} });
    const unliked = () => emit({ eventType: "DELETE", new: {}, old: row });
    beforeEach(() => client.setQueryData(myLike, null));

    it("다른 탭의 상태와 좋아요 수를 함께 바꾼다", () => {
      liked();
      expect(state()).toEqual({ likeCount: 4, myLike: "my-like" });
      unliked();
      expect(state()).toEqual({ likeCount: 3, myLike: null });
    });

    it.each([
      ["응답이 먼저 오면", ["응답", "이벤트"]],
      ["이벤트가 먼저 오면", ["이벤트", "응답"]],
    ])("누른 탭에 %s 좋아요 수를 한 번만 바꾼다", async (_name, order) => {
      const toggle = (likeId: string | null) => {
        vi.mocked(toggleSongLikeAction).mockResolvedValue({ likeId });
        return mutate(() => useToggleLike("song-1"), undefined);
      };
      for (const step of order) await (step === "응답" ? toggle("my-like") : liked());
      expect(state()).toEqual({ likeCount: 4, myLike: "my-like" });
      for (const step of order) await (step === "응답" ? toggle(null) : unliked());
      expect(state()).toEqual({ likeCount: 3, myLike: null });
    });
  });

  it("다른 곡이면 무시한다", () => {
    const unliked = { id: "like", songId: "song-2", userId: "someone" };
    emit({ eventType: "DELETE", new: {}, old: unliked });
    emit({ eventType: "INSERT", new: { id: "like", songId: "song-2", userId: "me" }, old: {} });
    expect(state()).toEqual({ likeCount: 3, myLike: "old-like" });
  });

  it("누구의 좋아요인지 알 수 없으면 다시 불러온다", () => {
    emit({ eventType: "DELETE", new: {}, old: { id: "like" } });
    expect(state()).toEqual({ likeCount: 3, myLike: "old-like" });
    expect(client.getQueryState(detail)?.isInvalidated).toBe(true);
    expect(client.getQueryState(list)?.isInvalidated).toBe(true);
    expect(client.getQueryState(myLike)?.isInvalidated).toBe(true);
  });
});

describe("useRealtimeOrgSync", () => {
  resetQueryCacheAfterEach();

  it.each([
    [ORG, `realtime:org:${ORG}`, `id=eq.${ORG}`],
    [undefined, "realtime:org", undefined],
  ])("밴드 %s의 변경을 구독해 화면을 새로 고치고, 떠나면 해제한다", (orgId, name, filter) => {
    const subscribed = mockRealtime();
    const { rerender, unmount } = renderInOrg(() => useRealtimeOrgSync(orgId));
    const [channel] = subscribed;
    expect(channel.name).toBe(name);
    expect(channel.config).toEqual({
      event: "*",
      schema: "public",
      table: "org",
      ...(filter && { filter }),
    });

    rerender();
    expect(subscribed).toEqual([channel]);
    channel.emit({ eventType: "UPDATE" });
    expect(router.refresh).toHaveBeenCalledOnce();
    unmount();
    expect(subscribed).toEqual([]);
  });
});
