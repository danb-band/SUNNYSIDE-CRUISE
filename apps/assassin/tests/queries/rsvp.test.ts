// @vitest-environment jsdom
import { vi } from "vitest";
import * as actions from "@features/rsvp/actions";
import { useRsvpByEvent } from "@features/rsvp/queries/useRsvpByEvent";
import { useUserRsvpStatus } from "@features/rsvp/queries/useUserRsvpStatus";
import { describeQueries, ORG } from "../helpers/cache";

vi.mock("@features/rsvp/actions");

describeQueries([
  {
    name: "useRsvpByEvent",
    useHook: () => useRsvpByEvent("event"),
    action: actions.getRsvpAttendeesAction,
    args: ["event", ORG],
    key: ["rsvp", "byEvent", { orgId: ORG, eventId: "event" }],
  },
  {
    name: "useUserRsvpStatus",
    useHook: () => useUserRsvpStatus("event"),
    action: actions.getUserRsvpStatusAction,
    args: ["event", ORG],
    key: ["rsvp", "byUser", { orgId: ORG, eventId: "event" }],
  },
]);
