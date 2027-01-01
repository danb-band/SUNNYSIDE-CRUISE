import { vi } from "vitest";
import CalendarEventService from "@features/calendar/service";
import * as actions from "@features/calendar/actions";
import { describeActions, USER } from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@features/calendar/service");

const data = {
  title: "합주",
  location: "합주실",
  startDate: new Date("2026-03-10T10:00:00.000Z"),
  endDate: new Date("2026-03-10T12:00:00.000Z"),
};
const tags = ["calendar-org"];

describeActions(CalendarEventService, [
  {
    name: "getCalendarEventsAction",
    run: () => actions.getCalendarEventsAction("org"),
    calls: ["getAllCalendarEvents", "org", USER.id],
  },
  {
    name: "getCalendarEventsByMonthAction",
    run: () => actions.getCalendarEventsByMonthAction(2026, 3, "org"),
    calls: ["getCalendarEventsByMonth", 2026, 3, "org", USER.id],
  },
  {
    name: "createCalendarEventAction",
    run: () => actions.createCalendarEventAction(data, "org"),
    calls: ["createCalendarEvent", data, "org", USER.id],
    tags,
  },
  {
    name: "updateCalendarEventAction",
    run: () => actions.updateCalendarEventAction("event", "org", data),
    calls: ["updateCalendarEvent", "event", "org", data, USER.id],
    tags,
  },
  {
    name: "hardDeleteCalendarEventAction",
    run: () => actions.hardDeleteCalendarEventAction("event", "org"),
    calls: ["hardDeleteCalendarEvent", "event", "org", USER.id],
    tags,
    returnsVoid: true,
  },
]);
