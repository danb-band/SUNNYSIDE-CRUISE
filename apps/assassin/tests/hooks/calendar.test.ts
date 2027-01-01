// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createCalendarEventAction,
  hardDeleteCalendarEventAction,
  updateCalendarEventAction,
} from "@features/calendar/actions";
import { useCalendarEventHandlers } from "@features/calendar/hooks/useCalendarEventHandlers";
import { useCalendarEventLogic } from "@features/calendar/hooks/useCalendarEventLogic";
import { calendarEventKeys } from "@features/calendar/queries/keys";
import { describeDelete, describeForm } from "../helpers/formHandlers";
import { client, ORG, renderInOrg, resetQueryCacheAfterEach } from "../helpers/queryCache";

vi.mock("@features/calendar/actions", () => ({
  createCalendarEventAction: vi.fn(),
  updateCalendarEventAction: vi.fn(),
  hardDeleteCalendarEventAction: vi.fn(),
}));

// 화면은 사용자의 시간대로 입력하고 보여준다.
const initialData = {
  title: "합주",
  location: "합주실",
  startDate: new Date(2026, 2, 10, 19, 0),
  endDate: new Date(2026, 2, 10, 21, 0),
};
type Handlers = ReturnType<typeof useCalendarEventHandlers>;
const form = {
  initial: initialData,
  field: "title",
  enterValid: (h: Handlers) => h.handleChangeField("title", " 공연 "),
  enterInvalid: (h: Handlers) => h.handleChangeField("title", ""),
};

describeForm({
  ...form,
  name: "useCalendarEventHandlers 추가",
  useHook: (callbacks) => useCalendarEventHandlers({ mode: "create", initialData, ...callbacks }),
  action: createCalendarEventAction,
  args: [{ ...initialData, title: "공연" }, ORG],
  successMessage: "Calendar event created successfully",
});

describeForm({
  ...form,
  name: "useCalendarEventHandlers 수정",
  useHook: (callbacks) =>
    useCalendarEventHandlers({ mode: "update", eventId: "event", initialData, ...callbacks }),
  action: updateCalendarEventAction,
  args: ["event", ORG, { ...initialData, title: "공연" }],
  successMessage: "Calendar event updated successfully",
});

describeDelete({
  name: "useCalendarEventHandlers 삭제",
  useHook: (callbacks) => useCalendarEventHandlers({ mode: "create", initialData, ...callbacks }),
  run: (h) => h.handleDeleteCalendarEvent("event"),
  action: hardDeleteCalendarEventAction,
  args: ["event", ORG],
  successMessage: "Calendar event deleted successfully",
});

describe("일정 폼의 날짜", () => {
  resetQueryCacheAfterEach();
  afterEach(() => vi.useRealTimers());

  const render = (data: Partial<typeof initialData> = initialData) =>
    renderInOrg(() => useCalendarEventHandlers({ mode: "create", initialData: data })).result;

  it("날짜를 정하지 않으면 오늘 9시부터 1시간이다", () => {
    vi.useFakeTimers({ now: new Date(2026, 2, 10, 15, 30), toFake: ["Date"] });
    expect(render({}).current.formState).toMatchObject({
      startValue: "2026-03-10T09:00",
      endValue: "2026-03-10T10:00",
    });
  });

  it("시작만 정하면 종료는 1시간 뒤다", () => {
    const { formState } = render({ startDate: new Date(2026, 2, 10, 19, 0) }).current;
    expect(formState.endValue).toBe("2026-03-10T20:00");
  });

  it("datetime-local 입력을 사용자의 시간대로 읽는다", () => {
    const result = render();
    act(() => result.current.handleChangeStartValue("2026-03-09T08:05"));
    act(() => result.current.handleChangeEndValue("2026-03-09T09:10"));
    expect(result.current.formState).toMatchObject({
      formData: {
        startDate: new Date(2026, 2, 9, 8, 5),
        endDate: new Date(2026, 2, 9, 9, 10),
      },
      startValue: "2026-03-09T08:05",
      endValue: "2026-03-09T09:10",
      canSubmit: true,
    });
  });

  it("종료가 시작보다 빠르면 저장하지 않고, 같은 시각이면 저장할 수 있다", async () => {
    const result = render();
    act(() => result.current.handleChangeEndValue("2026-03-10T18:59"));
    expect(result.current.formState.canSubmit).toBe(false);
    await act(() => result.current.handleSubmit());
    expect(result.current.formState.errors).toHaveProperty(
      "endDate",
      "End date cannot be earlier than start date",
    );
    expect(createCalendarEventAction).not.toHaveBeenCalled();

    act(() => result.current.handleChangeEndValue("2026-03-10T19:00"));
    expect(result.current.formState.canSubmit).toBe(true);
  });

  it("날짜를 지우면 저장할 수 없다", () => {
    const result = render();
    act(() => result.current.handleChangeStartValue(""));
    expect(result.current.formState).toMatchObject({ startValue: "", canSubmit: false });
    act(() => result.current.handleChangeStartValue("2026-03-10T19:00"));
    act(() => result.current.handleChangeEndValue(""));
    expect(result.current.formState).toMatchObject({ endValue: "", canSubmit: false });
  });

  it("공백만 있는 제목과 장소는 저장할 수 없다", () => {
    for (const field of ["title", "location"] as const) {
      const result = render();
      act(() => result.current.handleChangeField(field, "  "));
      expect(result.current.formState.canSubmit).toBe(false);
    }
  });
});

describe("서버에서 일정이 바뀌었을 때의 수정 폼", () => {
  resetQueryCacheAfterEach();

  const render = () => {
    let data = initialData;
    const view = renderInOrg(() =>
      useCalendarEventHandlers({ mode: "update", eventId: "event", initialData: data }),
    );
    const receive = (changed: Partial<typeof initialData>) => {
      data = { ...data, ...changed };
      view.rerender();
    };
    return { result: view.result, receive };
  };

  it.each([
    { title: "서버에서 바뀜" },
    { location: "서버에서 바뀜" },
    { startDate: new Date(2026, 2, 10, 18, 0) },
    { endDate: new Date(2026, 2, 10, 22, 0) },
  ])("편집 중이 아니면 바뀐 값을 반영한다: %o", (changed) => {
    const { result, receive } = render();
    receive(changed);
    expect(result.current.formState.formData).toEqual({ ...initialData, ...changed });
  });

  it("편집 중이면 입력을 유지한다", () => {
    const { result, receive } = render();
    act(() => result.current.handleChangeField("location", "편집 중"));
    receive({ title: "서버에서 바뀜" });
    expect(result.current.formState.formData).toEqual({ ...initialData, location: "편집 중" });
  });
});

describe("useCalendarEventLogic", () => {
  resetQueryCacheAfterEach();

  it("여러 날에 걸친 일정은 시작일부터 종료일까지 매일 보여준다", () => {
    const event = { id: "event", ...initialData, endDate: new Date(2026, 2, 12, 1, 0) };
    client.setQueryData(calendarEventKeys.lists(ORG, 2026, 3), [event]);
    const { getEventsForDay } = renderInOrg(() => useCalendarEventLogic(2026, 3)).result.current;
    const days = [9, 10, 11, 12, 13].filter(
      (day) => getEventsForDay(new Date(2026, 2, day, 12)).length > 0,
    );
    expect(days).toEqual([10, 11, 12]);
  });
});
