// @vitest-environment jsdom
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as actions from "@features/calendar/actions";
import { useCalendarEvents } from "@features/calendar/queries/useCalendarEvents";
import { describeQueries, ORG, queryResult } from "../helpers/cache";

vi.mock("@features/calendar/actions");

describeQueries([
  {
    name: "useCalendarEvents",
    useHook: () => useCalendarEvents(2026, 3),
    action: actions.getCalendarEventsByMonthAction,
    args: [2026, 3, ORG],
    key: ["calendarEvents", "list", { orgId: ORG, year: 2026, month: 3 }],
  },
]);

beforeEach(() => void vi.resetAllMocks());
afterEach(cleanup);

it("일정을 시작 시각순으로, 같으면 만든 순서로 정렬한다", async () => {
  const event = (id: string, startDate: string, createdAt: string) => ({
    id,
    startDate: new Date(startDate),
    createdAt: new Date(createdAt),
  });
  const events = [
    event("late", "2026-03-20", "2026-01-01"),
    event("same-2", "2026-03-10", "2026-01-03"),
    event("same-1", "2026-03-10", "2026-01-02"),
    event("early", "2026-03-01", "2026-01-04"),
  ];
  const sorted = await queryResult(
    () => useCalendarEvents(2026, 3),
    actions.getCalendarEventsByMonthAction,
    events,
  );
  expect(sorted.map(({ id }) => id)).toEqual(["early", "same-1", "same-2", "late"]);
});
