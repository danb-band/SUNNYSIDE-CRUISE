// @vitest-environment jsdom
import { vi } from "vitest";
import {
  createCalendarEventAction,
  hardDeleteCalendarEventAction,
  updateCalendarEventAction,
} from "@features/calendar/actions";
import { useCreateCalendarEvent } from "@features/calendar/mutations/useCreateCalendarEvent";
import { useHardDeleteCalendarEvent } from "@features/calendar/mutations/useDeleteCalendarEvent";
import { useUpdateCalendarEvent } from "@features/calendar/mutations/useUpdateCalendarEvent";
import { describeMutations, mutate, ORG } from "../helpers/queryCache";

vi.mock("@features/calendar/actions", () => ({
  createCalendarEventAction: vi.fn(),
  updateCalendarEventAction: vi.fn(),
  hardDeleteCalendarEventAction: vi.fn(),
}));

const data = {
  title: "합주",
  location: "합주실",
  startDate: new Date("2026-03-10T10:00:00.000Z"),
  endDate: new Date("2026-03-10T12:00:00.000Z"),
};
// 일정이 다른 달로 옮겨질 수 있으므로 모든 달을 갱신한다.
const effects = {
  "events of 2026-3": "invalidated",
  "events of 2026-4": "invalidated",
  "events of 2027-3": "invalidated",
} as const;

describeMutations([
  {
    name: "useCreateCalendarEvent",
    run: () => mutate(useCreateCalendarEvent, data),
    action: createCalendarEventAction,
    args: [data, ORG],
    effects,
  },
  {
    name: "useUpdateCalendarEvent",
    run: () => mutate(useUpdateCalendarEvent, { id: "event-1", data }),
    action: updateCalendarEventAction,
    args: ["event-1", ORG, data],
    effects,
  },
  {
    name: "useHardDeleteCalendarEvent",
    run: () => mutate(useHardDeleteCalendarEvent, "event-1"),
    action: hardDeleteCalendarEventAction,
    args: ["event-1", ORG],
    effects,
  },
]);
