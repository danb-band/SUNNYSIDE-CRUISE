// @vitest-environment jsdom
import { vi } from "vitest";
import { addSongToEventAction, removeEventSongAction } from "@features/eventSong/actions";
import { useAddEventSong } from "@features/eventSong/mutations/useAddEventSong";
import { useRemoveEventSong } from "@features/eventSong/mutations/useRemoveEventSong";
import { describeMutations, mutate, ORG } from "../helpers/queryCache";

vi.mock("@features/eventSong/actions", () => ({
  addSongToEventAction: vi.fn(),
  removeEventSongAction: vi.fn(),
}));

const data = { eventId: "event-1", songId: "song-1" };
const effects = { "songs of event-1": "invalidated" } as const;

describeMutations([
  {
    name: "useAddEventSong",
    run: () => mutate(useAddEventSong, data),
    action: addSongToEventAction,
    args: [ORG, data],
    effects,
  },
  {
    name: "useRemoveEventSong",
    run: () => mutate(() => useRemoveEventSong("event-1"), "link"),
    action: removeEventSongAction,
    args: ["link", ORG],
    effects,
  },
]);
