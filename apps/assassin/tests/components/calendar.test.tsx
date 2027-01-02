// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCalendarEventAction,
  hardDeleteCalendarEventAction,
  updateCalendarEventAction,
} from "@features/calendar/actions";
import { calendarEventKeys } from "@features/calendar/queries/keys";
import type { CalendarEvent } from "@features/calendar/schema";
import { addSongToEventAction, removeEventSongAction } from "@features/eventSong/actions";
import { eventSongKeys } from "@features/eventSong/queries/keys";
import { getUserRsvpStatusAction, toggleRsvpAction } from "@features/rsvp/actions";
import { rsvpKeys } from "@features/rsvp/queries/keys";
import { seasonKeys } from "@features/season/queries/keys";
import { getSongsBySeasonAction } from "@features/song/actions";
import type { Song } from "@features/song/schema";
import { CalendarPageClient } from "@/components/calendar/CalendarPageClient";
import { client, ORG, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { mockRealtime } from "../helpers/realtime";
import {
  button,
  click,
  delay,
  perform,
  press,
  renderScreen,
  text,
  type,
  unhandledRejection,
} from "../helpers/screen";

const navigation = vi.hoisted(() => ({ replace: vi.fn(), search: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
  useSearchParams: () => navigation.search,
  usePathname: () => "/org/band/calendar",
}));
vi.mock("@libs/supabase/client");
vi.mock("@/components/navigation/AppNav", () => ({ AppNav: () => null }));
vi.mock("@features/season/actions", () => ({}));
vi.mock("@features/song/actions", () => ({ getSongsBySeasonAction: vi.fn(async () => []) }));
vi.mock("@features/calendar/actions", () => ({
  getCalendarEventsByMonthAction: async () => [],
  createCalendarEventAction: vi.fn(),
  updateCalendarEventAction: vi.fn(),
  hardDeleteCalendarEventAction: vi.fn(),
}));
vi.mock("@features/rsvp/actions", () => ({
  getRsvpAttendeesAction: async () => [],
  getUserRsvpStatusAction: vi.fn(async () => null),
  toggleRsvpAction: vi.fn(),
}));
vi.mock("@features/eventSong/actions", () => ({
  getSongsByEventAction: async () => [],
  addSongToEventAction: vi.fn(),
  removeEventSongAction: vi.fn(),
}));

resetQueryCacheAfterEach();
afterEach(() => window.history.replaceState(null, "", "/"));

const at = (day: number, hour: number) => new Date(2026, 2, day, hour);
const event = {
  id: "event",
  title: "합주",
  location: "합주실",
  startDate: at(10, 19),
  endDate: at(10, 21),
} as CalendarEvent;

let subscribed: ReturnType<typeof mockRealtime>;
beforeEach(() => {
  subscribed = mockRealtime();
  client.setQueryData(calendarEventKeys.lists(ORG, 2026, 3), [event]);
});

/** 주소의 date가 있는 상태로 캘린더를 연다. */
const open = (date?: string) => {
  navigation.search = new URLSearchParams(date && { date });
  return renderScreen(<CalendarPageClient today="2026-03-10" />);
};
const day = (n: number) => screen.getByRole("button", { name: new RegExp(`3월 ${n}일`) });

describe("캘린더", () => {
  it("주소의 날짜를 선택해 그날의 일정을 보여준다", async () => {
    await open("2026-03-10");
    expect(text()).toContain("2026년 3월 10일");
    expect(text()).toContain("합주실");
    expect(text()).toContain("19:00 ~ 21:00");
  });

  it("일정, 시즌, 참석, 연주 곡의 변경을 구독한다", async () => {
    await open("2026-03-10");
    expect(subscribed.map((channel) => channel.config.table).sort()).toEqual([
      "calendar_event",
      "calendar_event_rsvp",
      "calendar_event_song",
      "season",
      "song",
    ]);
  });

  it("주소의 날짜가 바뀌면 그달의 일정을 보여준다", async () => {
    client.setQueryData(calendarEventKeys.lists(ORG, 2026, 4), [
      { ...event, title: "공연", startDate: new Date(2026, 3, 2), endDate: new Date(2026, 3, 2) },
    ]);
    const { update } = await open("2026-03-10");
    navigation.search = new URLSearchParams({ date: "2026-04-02" });
    await update(<CalendarPageClient today="2026-03-10" />);
    await perform(() => {}); // 날짜는 transition으로 바뀐다.
    expect(text()).toContain("2026년 4월 2일");
    expect(text()).toContain("공연");
  });

  it("주소에 날짜가 없으면 오늘을 채운다", async () => {
    await open();
    expect(window.location.search).toBe("?date=2026-03-10");
  });

  it.each([undefined, "잘못된 날짜"])("주소의 날짜가 '%s'면 오늘을 보여준다", async (date) => {
    await open(date);
    expect(text()).toContain("2026년 3월 10일");
  });

  it("날짜를 고르면 그날의 일정을 보여주고 주소에 남긴다", async () => {
    await open("2026-03-10");
    await click(day(11));
    expect(text()).toContain("2026년 3월 11일");
    expect(text()).toContain("일정이 없습니다.");
    expect(window.location.search).toBe("?date=2026-03-11");
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("달을 넘기면 그달 1일로 이동한다", async () => {
    await open("2026-03-10");
    const next = document.querySelector(".lucide-chevron-right")!.closest("button")!;
    await click(next);
    expect(navigation.replace.mock.calls).toEqual([
      ["/org/band/calendar?date=2026-04-01", { scroll: false }],
    ]);
  });

  it("일정이 있는 날에 점을 세 개까지 표시한다", async () => {
    client.setQueryData(
      calendarEventKeys.lists(ORG, 2026, 3),
      [10, 11, 11, 12, 12, 12, 12].map((d, i) => ({
        ...event,
        id: String(i),
        startDate: at(d, 19),
        endDate: at(d, 20),
      })),
    );
    await open("2026-03-20");
    const dots = [9, 10, 11, 12].map((d) => day(d).querySelectorAll(".rounded-full").length);
    expect(dots).toEqual([0, 1, 2, 3]);
  });

  it("여러 날에 걸친 일정은 그날에 해당하는 시간만 보여준다", async () => {
    client.setQueryData(calendarEventKeys.lists(ORG, 2026, 3), [{ ...event, endDate: at(12, 1) }]);
    await open("2026-03-10");
    expect(text()).toContain("19:00 ~ 00:00");
    await click(day(11));
    expect(text()).toContain("종일");
    await click(day(12));
    expect(text()).toContain("00:00 ~ 01:00");
  });
});

describe("일정 추가, 수정, 삭제", () => {
  const inputs = () => [...screen.getByRole("dialog").querySelectorAll("input")];
  const isOpen = () => screen.queryByRole("dialog") !== null;

  it("선택한 날 9시부터 1시간을 기본으로 추가한다", async () => {
    await open("2026-03-11");
    await click(button("일정 추가"));
    const [title, location, start, end] = inputs();
    expect([start.value, end.value]).toEqual(["2026-03-11T09:00", "2026-03-11T10:00"]);
    expect(button("추가하기").disabled).toBe(true);
    await type(title, "공연");
    await type(location, "공연장");
    await click(button("추가하기"));
    expect(vi.mocked(createCalendarEventAction).mock.calls).toEqual([
      [{ title: "공연", location: "공연장", startDate: at(11, 9), endDate: at(11, 10) }, ORG],
    ]);
    expect(isOpen()).toBe(false);
  });

  it("저장하는 동안 다시 누를 수 없다", async () => {
    delay(updateCalendarEventAction);
    await open("2026-03-10");
    await click(button("일정 수정"));
    await click(button("수정하기"));
    expect(button("처리 중...").disabled).toBe(true);
  });

  it("기존 값을 채운 창에서 수정한다", async () => {
    await open("2026-03-10");
    await click(button("일정 수정"));
    expect(inputs().map((input) => input.value)).toEqual([
      "합주",
      "합주실",
      "2026-03-10T19:00",
      "2026-03-10T21:00",
    ]);
    await type(inputs()[0], "공연");
    await click(button("수정하기"));
    expect(vi.mocked(updateCalendarEventAction).mock.calls).toEqual([
      [
        "event",
        ORG,
        { title: "공연", location: "합주실", startDate: at(10, 19), endDate: at(10, 21) },
      ],
    ]);
    expect(isOpen()).toBe(false);
  });

  it("종료가 시작보다 빠르면 이유를 보여주고 저장을 막는다", async () => {
    await open("2026-03-10");
    await click(button("일정 수정"));
    await type(inputs()[3], "2026-03-10T18:00");
    expect(text()).toContain("종료 시간이 시작 시간보다 빠를 수 없어요.");
    expect(button("수정하기").disabled).toBe(true);
  });

  it("취소하면 저장하지 않고, 다시 열면 입력이 남지 않는다", async () => {
    await open("2026-03-10");
    await click(button("일정 추가"));
    await type(inputs()[0], "공연");
    await click(button("취소"));
    expect(isOpen()).toBe(false);
    await click(button("일정 추가"));
    expect(inputs()[0].value).toBe("");
    expect(createCalendarEventAction).not.toHaveBeenCalled();
  });

  it("확인을 거쳐 삭제한다", async () => {
    await open("2026-03-10");
    await click(button("일정 삭제"));
    expect(text()).toContain('"합주" 일정이 삭제됩니다.');
    expect(hardDeleteCalendarEventAction).not.toHaveBeenCalled();
    await click(button("삭제"));
    expect(vi.mocked(hardDeleteCalendarEventAction).mock.calls).toEqual([["event", ORG]]);
    expect(isOpen()).toBe(false);
  });
});

describe("참석", () => {
  it("누르면 참석 중으로 바뀐다", async () => {
    vi.mocked(toggleRsvpAction).mockResolvedValue({ status: "ATTENDING" });
    await open("2026-03-10");
    expect(text()).toContain("참석자 : 없음");
    vi.mocked(getUserRsvpStatusAction).mockResolvedValue("ATTENDING");
    await click(button("참석 신청"));
    expect(button("참석 취소").textContent).toBe("참석 중");
    expect(vi.mocked(toggleRsvpAction).mock.calls).toEqual([["event", ORG]]);
  });

  it("참석자 수를 누르면 이름을 보여주고, Escape나 바깥을 누르면 닫는다", async () => {
    client.setQueryData(rsvpKeys.byEvent(ORG, "event"), [
      { userId: "1", profile: { realName: "김하나" } },
      { userId: "2", profile: { realName: "이두리" } },
    ]);
    await open("2026-03-10");
    for (const close of [
      () => press(document.body, "Escape"),
      () => perform(() => fireEvent.mouseDown(document.body)),
    ]) {
      await click(button("2명"));
      const names = screen.getByRole("listbox", { name: "참석자 목록" }).textContent;
      expect(names).toBe("김하나이두리");
      await close();
      expect(screen.queryByRole("listbox")).toBeNull();
    }
  });
});

describe("연주 곡", () => {
  const select = (label: string) => screen.getByLabelText<HTMLSelectElement>(label);

  beforeEach(() => {
    client.setQueryData(eventSongKeys.byEvent(ORG, "event"), [
      { id: "link", songId: "a", song: { name: "첫째", artist: "가수" } },
    ]);
    client.setQueryData(seasonKeys.lists(ORG), [
      { id: "1", name: "봄" },
      { id: "2", name: "여름" },
    ]);
    vi.mocked(getSongsBySeasonAction).mockImplementation(async (seasonId) =>
      seasonId === "1"
        ? ([
            { id: "a", name: "첫째", artist: "가수" },
            { id: "b", name: "둘째", artist: "가수" },
          ] as Song[])
        : [],
    );
  });

  it("시즌과 곡을 차례로 골라 추가한다. 이미 추가한 곡은 고를 수 없다", async () => {
    await open("2026-03-10");
    expect(select("곡 선택").disabled).toBe(true);
    await type(select("시즌 선택"), "1");
    expect([...select("곡 선택").options].map((o) => [o.text, o.disabled])).toEqual([
      ["곡 선택", false],
      ["첫째 — 가수", true],
      ["둘째 — 가수", false],
    ]);
    await type(select("곡 선택"), "b");
    await click(button("곡 추가"));
    expect(vi.mocked(addSongToEventAction).mock.calls).toEqual([
      [ORG, { eventId: "event", songId: "b" }],
    ]);
    expect(select("곡 선택").value).toBe("");
  });

  it("시즌을 바꾸면 고른 곡을 비운다", async () => {
    await open("2026-03-10");
    await type(select("시즌 선택"), "1");
    await type(select("곡 선택"), "b");
    await type(select("시즌 선택"), "2");
    expect(button("곡 추가").disabled).toBe(true);
    await type(select("시즌 선택"), "1");
    expect(select("곡 선택").value).toBe("");
  });

  it("참석, 곡 추가, 곡 제거에 실패하면 알려주고, 다시 시도해 성공하면 지운다", async () => {
    client.setQueryData(rsvpKeys.byUser(ORG, "event"), null);
    await open("2026-03-10");
    await type(select("시즌 선택"), "1");
    await type(select("곡 선택"), "b");
    const errors = await unhandledRejection(async () => {
      for (const [action, name, message] of [
        [toggleRsvpAction, "참석 신청", "변경하지 못했습니다"],
        [removeEventSongAction, "곡 제거: 첫째 — 가수", "곡을 제거하지 못했습니다"],
        [addSongToEventAction, "곡 추가", "곡을 추가하지 못했습니다"],
      ] as const) {
        vi.mocked(action).mockRejectedValueOnce(new Error("fail"));
        await click(button(name));
        expect(text()).toContain(message);
        if (action === addSongToEventAction) expect(select("곡 선택").value).toBe("b");
        await click(button(name));
        expect(text()).not.toContain(message);
        expect(action).toHaveBeenCalledTimes(2);
      }
    });
    expect(errors).toEqual([]);
  });

  it("목록에서 바로 뺀다", async () => {
    await open("2026-03-10");
    expect(text()).toContain("연주 곡(1)첫째— 가수");
    await click(button("곡 제거: 첫째 — 가수"));
    expect(vi.mocked(removeEventSongAction).mock.calls).toEqual([["link", ORG]]);
  });
});
