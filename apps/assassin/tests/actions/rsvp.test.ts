import { vi } from "vitest";
import RsvpService from "@features/rsvp/service";
import * as actions from "@features/rsvp/actions";
import { describeActions, USER } from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@features/rsvp/service");

describeActions(RsvpService, [
  {
    name: "getRsvpAttendeesAction",
    run: () => actions.getRsvpAttendeesAction("event", "org"),
    calls: ["getAttendeesByEvent", "event", "org", USER.id],
  },
  {
    name: "getUserRsvpStatusAction",
    run: () => actions.getUserRsvpStatusAction("event", "org"),
    calls: ["getUserRsvpStatus", "event", "org", USER.id],
  },
  {
    name: "toggleRsvpAction",
    run: () => actions.toggleRsvpAction("event", "org"),
    calls: ["toggleAttending", "event", "org", USER.id],
    tags: ["calendar-org"],
  },
]);
