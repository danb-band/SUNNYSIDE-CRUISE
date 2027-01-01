// @vitest-environment jsdom
import { vi } from "vitest";
import * as actions from "@features/eventSong/actions";
import { useSongsByEvent } from "@features/eventSong/queries/useSongsByEvent";
import { describeQueries, ORG } from "../helpers/cache";

vi.mock("@features/eventSong/actions");

describeQueries([
  {
    name: "useSongsByEvent",
    useHook: () => useSongsByEvent("event"),
    action: actions.getSongsByEventAction,
    args: ["event", ORG],
    key: ["eventSong", { orgId: ORG }, "byEvent", { eventId: "event" }],
  },
]);
