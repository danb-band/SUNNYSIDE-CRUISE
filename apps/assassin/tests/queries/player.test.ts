// @vitest-environment jsdom
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as actions from "@features/player/actions";
import { usePlayer } from "@features/player/queries/usePlayer";
import { usePlayersBySong } from "@features/player/queries/usePlayersBySong";
import { describeQueries, ORG, queryResult } from "../helpers/cache";

vi.mock("@features/player/actions");

describeQueries([
  {
    name: "usePlayer",
    useHook: () => usePlayer("player"),
    action: actions.getPlayerAction,
    args: ["player", ORG],
    key: ["players", "detail", { orgId: ORG, id: "player" }],
  },
  {
    name: "usePlayersBySong",
    useHook: () => usePlayersBySong("song"),
    action: actions.getPlayersBySongAction,
    args: ["song", ORG],
    key: ["players", "bySong", { orgId: ORG, songId: "song" }],
  },
]);

beforeEach(() => void vi.resetAllMocks());
afterEach(cleanup);

it("파트를 드럼, 기타, 베이스, 키보드, 보컬 순으로 정렬하고 같은 악기는 받은 순서를 유지한다", async () => {
  const instruments = ["VOCAL", "GUITAR", "KEYBOARD", "DRUM", "BASS", "GUITAR"];
  const players = instruments.map((instrument, index) => ({ id: index, instrument }));
  const sorted = await queryResult(
    () => usePlayersBySong("song"),
    actions.getPlayersBySongAction,
    players,
  );
  expect(sorted.map(({ id }) => id)).toEqual([3, 1, 5, 4, 2, 0]);
});
