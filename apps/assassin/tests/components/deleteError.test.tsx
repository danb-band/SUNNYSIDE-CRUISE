// @vitest-environment jsdom
import { DndContext } from "@dnd-kit/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { type ReactElement, Suspense } from "react";
import { describe, expect, it, type Mock, vi } from "vitest";
import { hardDeleteCalendarEventAction } from "@features/calendar/actions";
import { calendarEventKeys } from "@features/calendar/queries/keys";
import type { CalendarEvent } from "@features/calendar/schema";
import { softDeleteCommentAction } from "@features/comment/actions";
import type { Comment } from "@features/comment/schema";
import { softDeletePlayerAction } from "@features/player/actions";
import type { Player } from "@features/player/schema";
import { hardDeleteSeasonAction } from "@features/season/actions";
import type { Season } from "@features/season/schema";
import { softDeleteSongAction } from "@features/song/actions";
import type { Song } from "@features/song/schema";
import { CalendarPageClient } from "@/components/calendar/CalendarPageClient";
import { CommentItem } from "@/components/comment/CommentItem";
import { OrgProvider } from "@/components/org/OrgProvider";
import { PlayerItem } from "@/components/player/PlayerItem";
import { SeasonColumn } from "@/components/season/SeasonColumn";
import { SongDetailContent } from "@/components/song/SongDetailContent";
import { client, ORG, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { mockRealtime } from "../helpers/realtime";

vi.mock("@libs/supabase/client");
vi.mock("next/navigation", () => {
  // 렌더할 때마다 새 객체를 주면 캘린더의 effect가 끝없이 반복된다.
  const searchParams = new URLSearchParams("date=2026-03-10");
  return {
    useRouter: () => ({ replace: vi.fn() }),
    useSearchParams: () => searchParams,
    usePathname: () => "/org/band/calendar",
  };
});
vi.mock("@/components/navigation/AppNav", () => ({ AppNav: () => null }));
vi.mock("@/components/calendar/EventSongList", () => ({ EventSongList: () => null }));
vi.mock("@/components/calendar/EventSongAddForm", () => ({ EventSongAddForm: () => null }));
vi.mock("@/components/song/LikeButton", () => ({ LikeButton: () => null }));
vi.mock("@features/calendar/actions", () => ({ hardDeleteCalendarEventAction: vi.fn() }));
vi.mock("@features/comment/actions", () => ({ softDeleteCommentAction: vi.fn() }));
vi.mock("@features/player/actions", () => ({ softDeletePlayerAction: vi.fn() }));
vi.mock("@features/season/actions", () => ({ hardDeleteSeasonAction: vi.fn() }));
vi.mock("@features/song/actions", () => ({
  softDeleteSongAction: vi.fn(),
  getSongsBySeasonAction: async () => [],
}));
vi.mock("@features/rsvp/actions", () => ({
  getRsvpsByEventAction: async () => [],
  getMyRsvpAction: async () => null,
}));

const ERROR = /삭제하지 못했습니다. 다시 시도해주세요/;
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const openDialog = () => {
  const icon = document.querySelector("button .lucide-trash-2, button .lucide-trash2");
  return click(icon!.closest("button")!);
};
const inDialog = () => within(screen.getByRole("dialog"));

const event = {
  id: "event-1",
  title: "합주",
  location: "합주실",
  startDate: new Date("2026-03-10T10:00:00+09:00"),
  endDate: new Date("2026-03-10T11:00:00+09:00"),
} as CalendarEvent;

const cases: [name: string, action: unknown, ui: ReactElement][] = [
  [
    "댓글",
    softDeleteCommentAction,
    <CommentItem
      key="comment"
      comment={{ id: "1", songId: "1", content: "", profile: { name: "나" } } as Comment}
      isOwner
    />,
  ],
  [
    "곡",
    softDeleteSongAction,
    <SongDetailContent
      key="song"
      song={{ id: "1", seasonId: "1", name: "곡", youtubeUrl: "" } as Song}
      onClose={vi.fn()}
    />,
  ],
  [
    "파트",
    softDeletePlayerAction,
    <PlayerItem
      key="player"
      player={{ id: "1", songId: "1", userId: "1", instrument: "BASS" } as Player}
    />,
  ],
  [
    "시즌",
    hardDeleteSeasonAction,
    <DndContext key="season">
      <SeasonColumn season={{ id: "1", name: "시즌" } as Season} />
    </DndContext>,
  ],
  ["일정", hardDeleteCalendarEventAction, <CalendarPageClient key="event" today="2026-03-10" />],
];

describe.each(cases)("%s 삭제에 실패하면", (name, action, ui) => {
  resetQueryCacheAfterEach();

  it("확인 창에 오류를 보여주고, 다시 열면 지운다", async () => {
    mockRealtime();
    client.setQueryData(calendarEventKeys.lists(ORG, 2026, 3), [event]);
    (action as Mock).mockRejectedValue(new Error("fail"));
    await act(async () => {
      render(
        <QueryClientProvider client={client}>
          <OrgProvider orgId={ORG} role="OWNER">
            <Suspense fallback={null}>{ui}</Suspense>
          </OrgProvider>
        </QueryClientProvider>,
      );
    });

    await openDialog();
    expect(inDialog().queryByText(ERROR)).toBeNull();
    await click(inDialog().getByText("삭제"));
    expect(await inDialog().findByText(ERROR)).toBeTruthy();

    await click(inDialog().getByText("취소"));
    await openDialog();
    expect(inDialog().queryByText(ERROR)).toBeNull();

    (action as Mock).mockResolvedValue({ id: "1", seasonId: "1", songId: "1" });
    await click(inDialog().getByText("삭제"));
    // 시즌은 목록에서 빠지면서 창도 함께 사라진다.
    if (name !== "시즌") await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
