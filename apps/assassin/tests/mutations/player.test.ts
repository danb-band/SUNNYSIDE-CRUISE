// @vitest-environment jsdom
import { playerKeys } from "@features/player/queries/keys";
import { vi } from "vitest";
import * as actions from "@features/player/actions";
import { useCreatePlayer } from "@features/player/mutations/useCreatePlayer";
import { useSoftDeletePlayer } from "@features/player/mutations/useDeletePlayer";
import { useUpdatePlayer } from "@features/player/mutations/useUpdatePlayer";
import { describeMutations, ORG } from "../helpers/cache";

vi.mock("@features/player/actions");

const data = { songId: "song", userId: "user", instrument: "BASS" as const };
const changes = { invalidated: [playerKeys.bySong(ORG, "song")] };

describeMutations([
  {
    name: "useCreatePlayer",
    useHook: () => useCreatePlayer(),
    variables: data,
    action: actions.createPlayerAction,
    args: [ORG, data],
    result: { songId: "song" },
    changes: changes,
  },
  // 파트가 다른 곡으로 옮겨갈 수 있으므로 밴드의 모든 파트를 다시 조회한다.
  {
    name: "useUpdatePlayer",
    useHook: () => useUpdatePlayer(),
    variables: { id: "player", data: { instrument: "DRUM" } },
    action: actions.updatePlayerAction,
    args: ["player", ORG, { instrument: "DRUM" }],
    result: { songId: "song" },
    changes: {
      invalidated: [
        playerKeys.bySong(ORG, "song"),
        playerKeys.bySong(ORG, "song-2"),
        playerKeys.detail(ORG, "player"),
      ],
    },
  },
  {
    name: "useSoftDeletePlayer",
    useHook: () => useSoftDeletePlayer(),
    variables: { id: "player", songId: "song" },
    action: actions.softDeletePlayerAction,
    args: ["player", ORG],

    changes: changes,
  },
]);
