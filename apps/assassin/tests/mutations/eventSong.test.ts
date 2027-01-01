// @vitest-environment jsdom
import { eventSongKeys } from "@features/eventSong/queries/keys";
import { vi } from "vitest";
import * as actions from "@features/eventSong/actions";
import { useAddEventSong } from "@features/eventSong/mutations/useAddEventSong";
import { useRemoveEventSong } from "@features/eventSong/mutations/useRemoveEventSong";
import { describeMutations, ORG } from "../helpers/cache";

vi.mock("@features/eventSong/actions");

describeMutations([
  {
    name: "useAddEventSong",
    useHook: () => useAddEventSong(),
    variables: { eventId: "event", songId: "song" },
    action: actions.addSongToEventAction,
    args: [ORG, { eventId: "event", songId: "song" }],

    changes: { invalidated: [eventSongKeys.byEvent(ORG, "event")] },
  },
  {
    name: "useRemoveEventSong",
    useHook: () => useRemoveEventSong("event"),
    variables: "event-song",
    action: actions.removeEventSongAction,
    args: ["event-song", ORG],

    changes: { invalidated: [eventSongKeys.byEvent(ORG, "event")] },
  },
]);
