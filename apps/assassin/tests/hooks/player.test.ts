// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  createPlayerAction,
  softDeletePlayerAction,
  updatePlayerAction,
} from "@features/player/actions";
import { usePlayerHandlers } from "@features/player/hooks/usePlayerHandlers";
import { usePlayerLogic } from "@features/player/hooks/usePlayerLogic";
import { playerKeys } from "@features/player/queries/keys";
import { describeDelete, describeForm, expectSubmitErrors } from "../helpers/formHandlers";
import { client, ORG, renderInOrg, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { UUID } from "../helpers/schema";

vi.mock("@features/player/actions", () => ({
  createPlayerAction: vi.fn(),
  updatePlayerAction: vi.fn(),
  softDeletePlayerAction: vi.fn(),
}));

const initialData = { songId: UUID, userId: UUID, instrument: "BASS" as const };
const form = {
  initial: initialData,
  field: "instrument",
  enterValid: (h: ReturnType<typeof usePlayerHandlers>) =>
    h.handleChangeField("instrument", "DRUM"),
  enterInvalid: (h: ReturnType<typeof usePlayerHandlers>) =>
    h.handleChangeField("instrument", "PIANO"),
  returns: { id: "player", songId: UUID },
};

describeForm({
  ...form,
  name: "usePlayerHandlers 추가",
  useHook: (callbacks) => usePlayerHandlers({ mode: "create", initialData, ...callbacks }),
  action: createPlayerAction,
  args: [ORG, { ...initialData, instrument: "DRUM" }],
  successMessage: "Player added successfully",
});

describeForm({
  ...form,
  name: "usePlayerHandlers 수정",
  useHook: (callbacks) =>
    usePlayerHandlers({ mode: "update", playerId: "player", initialData, ...callbacks }),
  action: updatePlayerAction,
  args: ["player", ORG, { ...initialData, instrument: "DRUM" }],
  successMessage: "Player updated successfully",
});

describeDelete({
  name: "usePlayerHandlers 삭제",
  useHook: (callbacks) => usePlayerHandlers({ mode: "create", ...callbacks }),
  run: (h) => h.handleDeletePlayer("player", "song"),
  action: softDeletePlayerAction,
  args: ["player", ORG],
  successMessage: "Player removed successfully",
});

describe("파트 폼과 목록", () => {
  resetQueryCacheAfterEach();

  it.each([
    ["멤버", { songId: UUID, instrument: "BASS" as const }, "userId"],
    ["악기", { songId: UUID, userId: UUID }, "instrument"],
  ])("%s를 고르지 않으면 추가할 수 없다", async (_name, data, field) => {
    await expectSubmitErrors(
      () => usePlayerHandlers({ mode: "create", initialData: data }),
      [field],
    );
    expect(createPlayerAction).not.toHaveBeenCalled();
  });

  it("usePlayerLogic은 곡의 파트를 악기 순서로 반환한다", () => {
    client.setQueryData(playerKeys.bySong(ORG, "song"), [
      { id: "1", instrument: "VOCAL" },
      { id: "2", instrument: "DRUM" },
    ]);
    const { players } = renderInOrg(() => usePlayerLogic("song")).result.current;
    expect(players.map((player) => player.id)).toEqual(["2", "1"]);
  });
});
