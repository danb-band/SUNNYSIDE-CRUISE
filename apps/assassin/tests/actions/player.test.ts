import { vi } from "vitest";
import PlayerService from "@features/player/service";
import * as actions from "@features/player/actions";
import { describeActions, USER } from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@features/player/service");

// 대상 멤버의 userId는 행위자와 달리 클라이언트에서 받는다.
const data = { songId: "song", userId: "target", instrument: "BASS" as const };
// 무효화할 songId는 service 결과에서 얻는다.
const result = { id: "player", songId: "song" };
const tags = ["board-org", "song-detail-song"];

describeActions(PlayerService, [
  {
    name: "getPlayerAction",
    run: () => actions.getPlayerAction("player", "org"),
    calls: ["getPlayerById", "player", "org", USER.id],
  },
  {
    name: "getPlayersBySongAction",
    run: () => actions.getPlayersBySongAction("song", "org"),
    calls: ["getPlayersBySongId", "song", "org", USER.id],
  },
  {
    name: "createPlayerAction",
    run: () => actions.createPlayerAction("org", data),
    calls: ["createPlayer", data, "org", USER.id],
    result,
    tags,
  },
  {
    name: "updatePlayerAction",
    run: () => actions.updatePlayerAction("player", "org", data),
    calls: ["updatePlayer", "player", "org", data, USER.id],
    result,
    tags,
  },
  {
    name: "softDeletePlayerAction",
    run: () => actions.softDeletePlayerAction("player", "org"),
    calls: ["softDeletePlayer", "player", "org", USER.id],
    result,
    tags,
    returnsVoid: true,
  },
]);
