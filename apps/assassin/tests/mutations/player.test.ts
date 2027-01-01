// @vitest-environment jsdom
import { vi } from "vitest";
import {
  createPlayerAction,
  softDeletePlayerAction,
  updatePlayerAction,
} from "@features/player/actions";
import { useCreatePlayer } from "@features/player/mutations/useCreatePlayer";
import { useSoftDeletePlayer } from "@features/player/mutations/useDeletePlayer";
import { useUpdatePlayer } from "@features/player/mutations/useUpdatePlayer";
import { describeMutations, mutate, ORG } from "../helpers/queryCache";

vi.mock("@features/player/actions", () => ({
  createPlayerAction: vi.fn(),
  updatePlayerAction: vi.fn(),
  softDeletePlayerAction: vi.fn(),
}));

const data = { songId: "song-1", userId: "user", instrument: "BASS" as const };

describeMutations([
  {
    name: "useCreatePlayer",
    run: () => mutate(useCreatePlayer, data),
    action: createPlayerAction,
    args: [ORG, data],
    returns: { id: "player-1", songId: "song-1" },
    effects: { "players of song-1": "invalidated" },
  },
  {
    // 파트를 다른 곡으로 옮길 수 있으므로 밴드의 파트 전체를 갱신한다.
    name: "useUpdatePlayer",
    run: () => mutate(useUpdatePlayer, { id: "player-1", data }),
    action: updatePlayerAction,
    args: ["player-1", ORG, data],
    returns: { id: "player-1", songId: "song-1" },
    effects: {
      "players of song-1": "invalidated",
      "players of song-2": "invalidated",
      "player player-1": "invalidated",
    },
  },
  {
    name: "useSoftDeletePlayer",
    run: () => mutate(useSoftDeletePlayer, { id: "player-1", songId: "song-1" }),
    action: softDeletePlayerAction,
    args: ["player-1", ORG],
    effects: { "players of song-1": "invalidated" },
  },
]);
