// @vitest-environment jsdom
import { act, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getCalendarEventsByMonthAction } from "@features/calendar/actions";
import { calendarEventKeys } from "@features/calendar/queries/keys";
import { useCalendarEvents } from "@features/calendar/queries/useCalendarEvents";
import {
  getCommentsBySongAction,
  getCommentsBySongPaginatedAction,
} from "@features/comment/actions";
import { commentKeys } from "@features/comment/queries/keys";
import { useCommentsBySong } from "@features/comment/queries/useCommentsBySong";
import { useInfiniteCommentsBySong } from "@features/comment/queries/useInfiniteCommentsBySong";
import { getSongsByEventAction } from "@features/eventSong/actions";
import { eventSongKeys } from "@features/eventSong/queries/keys";
import { useSongsByEvent } from "@features/eventSong/queries/useSongsByEvent";
import { getOrgBySlugAction } from "@features/org/actions";
import { orgKeys } from "@features/org/queries/keys";
import { useOrgBySlug } from "@features/org/queries/useOrgBySlug";
import { getPlayerAction, getPlayersBySongAction } from "@features/player/actions";
import { playerKeys } from "@features/player/queries/keys";
import { usePlayer } from "@features/player/queries/usePlayer";
import { usePlayersBySong } from "@features/player/queries/usePlayersBySong";
import { getRsvpAttendeesAction, getUserRsvpStatusAction } from "@features/rsvp/actions";
import { rsvpKeys } from "@features/rsvp/queries/keys";
import { useRsvpByEvent } from "@features/rsvp/queries/useRsvpByEvent";
import { useUserRsvpStatus } from "@features/rsvp/queries/useUserRsvpStatus";
import { getSeasonAction, getSeasonsAction } from "@features/season/actions";
import { seasonKeys } from "@features/season/queries/keys";
import { useSeason } from "@features/season/queries/useSeason";
import { useSeasons } from "@features/season/queries/useSeasons";
import { getSongAction, getSongsBySeasonAction } from "@features/song/actions";
import { songKeys } from "@features/song/queries/keys";
import { useSong } from "@features/song/queries/useSong";
import { useSongsBySeason } from "@features/song/queries/useSongsBySeason";
import { getSongLikedByUserAction } from "@features/songLike/actions";
import { songLikeKeys } from "@features/songLike/queries/keys";
import { useSongLiked } from "@features/songLike/queries/useSongLiked";
import { getCurrentUserProfileAction, getProfilesBySongAction } from "@features/user/actions";
import { userKeys } from "@features/user/queries/keys";
import { useCurrentUserProfile } from "@features/user/queries/useCurrentUserProfile";
import { useProfilesBySong } from "@features/user/queries/useProfilesBySong";
import { client, ORG, renderInOrg, resetQueryCacheAfterEach } from "../helpers/queryCache";

vi.mock("@features/calendar/actions", () => ({ getCalendarEventsByMonthAction: vi.fn() }));
vi.mock("@features/comment/actions", () => ({
  getCommentsBySongAction: vi.fn(),
  getCommentsBySongPaginatedAction: vi.fn(),
}));
vi.mock("@features/eventSong/actions", () => ({ getSongsByEventAction: vi.fn() }));
vi.mock("@features/org/actions", () => ({ getOrgBySlugAction: vi.fn() }));
vi.mock("@features/player/actions", () => ({
  getPlayerAction: vi.fn(),
  getPlayersBySongAction: vi.fn(),
}));
vi.mock("@features/rsvp/actions", () => ({
  getRsvpAttendeesAction: vi.fn(),
  getUserRsvpStatusAction: vi.fn(),
}));
vi.mock("@features/season/actions", () => ({
  getSeasonAction: vi.fn(),
  getSeasonsAction: vi.fn(),
}));
vi.mock("@features/song/actions", () => ({
  getSongAction: vi.fn(),
  getSongsBySeasonAction: vi.fn(),
}));
vi.mock("@features/songLike/actions", () => ({ getSongLikedByUserAction: vi.fn() }));
vi.mock("@features/user/actions", () => ({
  getCurrentUserProfileAction: vi.fn(),
  getProfilesBySongAction: vi.fn(),
}));

resetQueryCacheAfterEach();

interface QueryCase {
  name: string;
  useHook: () => { data: unknown };
  action: unknown;
  args: unknown[];
  queryKey: readonly unknown[];
}

describe.each<QueryCase>([
  {
    name: "useCalendarEvents",
    useHook: () => useCalendarEvents(2026, 3),
    action: getCalendarEventsByMonthAction,
    args: [2026, 3, ORG],
    queryKey: calendarEventKeys.lists(ORG, 2026, 3),
  },
  {
    name: "useCommentsBySong",
    useHook: () => useCommentsBySong("song"),
    action: getCommentsBySongAction,
    args: ["song", ORG],
    queryKey: commentKeys.bySong(ORG, "song"),
  },
  {
    name: "useSongsByEvent",
    useHook: () => useSongsByEvent("event"),
    action: getSongsByEventAction,
    args: ["event", ORG],
    queryKey: eventSongKeys.byEvent(ORG, "event"),
  },
  {
    name: "useOrgBySlug",
    useHook: () => useOrgBySlug("band"),
    action: getOrgBySlugAction,
    args: ["band"],
    queryKey: orgKeys.bySlug("band"),
  },
  {
    name: "usePlayer",
    useHook: () => usePlayer("player"),
    action: getPlayerAction,
    args: ["player", ORG],
    queryKey: playerKeys.detail(ORG, "player"),
  },
  {
    name: "usePlayersBySong",
    useHook: () => usePlayersBySong("song"),
    action: getPlayersBySongAction,
    args: ["song", ORG],
    queryKey: playerKeys.bySong(ORG, "song"),
  },
  {
    name: "useRsvpByEvent",
    useHook: () => useRsvpByEvent("event"),
    action: getRsvpAttendeesAction,
    args: ["event", ORG],
    queryKey: rsvpKeys.byEvent(ORG, "event"),
  },
  {
    name: "useUserRsvpStatus",
    useHook: () => useUserRsvpStatus("event"),
    action: getUserRsvpStatusAction,
    args: ["event", ORG],
    queryKey: rsvpKeys.byUser(ORG, "event"),
  },
  {
    name: "useSeason",
    useHook: () => useSeason("season"),
    action: getSeasonAction,
    args: ["season", ORG],
    queryKey: seasonKeys.detail(ORG, "season"),
  },
  {
    name: "useSeasons",
    useHook: () => useSeasons(),
    action: getSeasonsAction,
    args: [ORG],
    queryKey: seasonKeys.lists(ORG),
  },
  {
    name: "useSong",
    useHook: () => useSong("song"),
    action: getSongAction,
    args: ["song", ORG],
    queryKey: songKeys.detail(ORG, "song"),
  },
  {
    name: "useSongsBySeason",
    useHook: () => useSongsBySeason("season"),
    action: getSongsBySeasonAction,
    args: ["season", ORG],
    queryKey: songKeys.bySeason(ORG, "season"),
  },
  {
    name: "useSongLiked",
    useHook: () => useSongLiked("song"),
    action: getSongLikedByUserAction,
    args: ["song", ORG],
    queryKey: songLikeKeys.byUser(ORG, "song"),
  },
  {
    name: "useCurrentUserProfile",
    useHook: () => useCurrentUserProfile(),
    action: getCurrentUserProfileAction,
    args: [expect.anything()], // queryFn으로 바로 넘겨 TanStack Query의 context를 받는다.
    queryKey: userKeys.profile(),
  },
  {
    name: "useProfilesBySong",
    useHook: () => useProfilesBySong("song"),
    action: getProfilesBySongAction,
    args: ["song", ORG],
    queryKey: userKeys.profilesBySong(ORG, "song"),
  },
])("$name", ({ useHook, action, args, queryKey }) => {
  it("서버에서 불러와 해당 키에 저장한다", async () => {
    const data = [{ id: "row" }];
    vi.mocked(action as () => Promise<unknown>).mockResolvedValue(data);
    const { result } = renderInOrg(useHook);

    await waitFor(() => expect(result.current?.data).toEqual(data));
    expect(vi.mocked(action as () => void).mock.calls).toEqual([args]);
    expect(client.getQueryData(queryKey)).toBe(data);
  });

  it("서버에서 prefetch한 데이터가 있으면 다시 불러오지 않는다", () => {
    const data = [{ id: "row" }];
    client.setQueryData(queryKey, data);
    expect(renderInOrg(useHook).result.current.data).toEqual(data);
    expect(action).not.toHaveBeenCalled();
  });
});

describe("useInfiniteCommentsBySong", () => {
  it("20개씩, 이전 페이지의 커서로 다음 페이지를 불러온다", async () => {
    const action = vi.mocked(getCommentsBySongPaginatedAction);
    action.mockResolvedValueOnce({ comments: [], nextCursor: "cursor" });
    action.mockResolvedValueOnce({ comments: [], nextCursor: null });
    const { result } = renderInOrg(() => useInfiniteCommentsBySong("song"));
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
    expect(result.current.data?.pages).toHaveLength(2);
    expect(action.mock.calls).toEqual([
      ["song", ORG, 20, undefined],
      ["song", ORG, 20, "cursor"],
    ]);
  });

  // 데이터 모양이 달라 같은 곡에서 두 훅을 함께 쓰면 안 된다. 지금 화면은 이 훅만 쓴다.
  it("[현재 동작] useCommentsBySong과 같은 키를 쓴다", async () => {
    const page = { comments: [], nextCursor: null };
    vi.mocked(getCommentsBySongPaginatedAction).mockResolvedValue(page);
    const { result } = renderInOrg(() => useInfiniteCommentsBySong("song"));
    await waitFor(() => expect(result.current.data?.pages).toEqual([page]));
    expect(client.getQueryData(commentKeys.bySong(ORG, "song"))).toMatchObject({ pages: [page] });
  });
});

describe("정렬", () => {
  it("usePlayersBySong은 악기 순서로 정렬하고 같은 악기는 기존 순서를 유지한다", () => {
    const players = [
      { id: "1", instrument: "VOCAL" },
      { id: "2", instrument: "KEYBOARD" },
      { id: "3", instrument: "GUITAR" },
      { id: "4", instrument: "BASS" },
      { id: "5", instrument: "GUITAR" },
      { id: "6", instrument: "DRUM" },
    ];
    const original = [...players];
    client.setQueryData(playerKeys.bySong(ORG, "song"), players);
    const { data } = renderInOrg(() => usePlayersBySong("song")).result.current;
    expect(data.map((player) => player.id)).toEqual(["6", "3", "5", "4", "2", "1"]);
    expect(players).toEqual(original); // 캐시의 배열은 바꾸지 않는다.
  });

  it("useCalendarEvents는 시작 시각, 생성 시각 순으로 정렬한다", () => {
    const event = (id: string, startDate: string, createdAt: string) => ({
      id,
      startDate: new Date(startDate),
      createdAt: new Date(createdAt),
    });
    const events = [
      event("late", "2026-03-20", "2026-01-01"),
      event("second", "2026-03-10", "2026-01-03"),
      event("first", "2026-03-10", "2026-01-02"),
    ];
    const original = [...events];
    client.setQueryData(calendarEventKeys.lists(ORG, 2026, 3), events);
    const { data } = renderInOrg(() => useCalendarEvents(2026, 3)).result.current;
    expect(data.map((e) => e.id)).toEqual(["first", "second", "late"]);
    expect(events).toEqual(original);
  });
});
