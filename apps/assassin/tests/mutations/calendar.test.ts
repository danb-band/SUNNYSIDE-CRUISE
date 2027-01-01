// @vitest-environment jsdom
import { vi } from "vitest";
import * as actions from "@features/calendar/actions";
import { useCreateCalendarEvent } from "@features/calendar/mutations/useCreateCalendarEvent";
import { useHardDeleteCalendarEvent } from "@features/calendar/mutations/useDeleteCalendarEvent";
import { useUpdateCalendarEvent } from "@features/calendar/mutations/useUpdateCalendarEvent";
import { describeMutations, ORG } from "../helpers/cache";

vi.mock("@features/calendar/actions");

const data = {
  title: "합주",
  location: "합주실",
  startDate: new Date("2026-03-10T10:00:00.000Z"),
  endDate: new Date("2026-03-10T12:00:00.000Z"),
};
// 일정이 다른 달로 옮겨갈 수 있으므로 밴드의 모든 달을 다시 조회한다.
const months = [
  ["calendarEvents", "list", { orgId: ORG, year: 2026, month: 3 }],
  ["calendarEvents", "list", { orgId: ORG, year: 2026, month: 4 }],
];

describeMutations([
  {
    name: "useCreateCalendarEvent",
    useHook: () => useCreateCalendarEvent(),
    variables: data,
    action: actions.createCalendarEventAction,
    args: [data, ORG],

    changes: { invalidated: months },
  },
  {
    name: "useUpdateCalendarEvent",
    useHook: () => useUpdateCalendarEvent(),
    variables: { id: "event", data },
    action: actions.updateCalendarEventAction,
    args: ["event", ORG, data],

    changes: { invalidated: months },
  },
  {
    name: "useHardDeleteCalendarEvent",
    useHook: () => useHardDeleteCalendarEvent(),
    variables: "event",
    action: actions.hardDeleteCalendarEventAction,
    args: ["event", ORG],

    changes: { invalidated: months },
  },
]);
