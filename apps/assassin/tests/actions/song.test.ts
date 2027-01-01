import { expect, it, vi } from "vitest";
import SongService from "@features/song/service";
import * as actions from "@features/song/actions";
import { describeActions, resetActionMocks, USER } from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@features/song/service");

const data = {
  seasonId: "season",
  name: "곡",
  artist: "아티스트",
  description: "",
  youtubeUrl: "https://youtu.be/test",
  sortOrder: 1,
};
const tags = ["board-org"];
const detailTags = [...tags, "song-detail-song"];

describeActions(SongService, [
  {
    name: "getSongAction",
    run: () => actions.getSongAction("song", "org"),
    calls: ["getSongByIdForUser", "song", "org", USER.id],
  },
  {
    name: "getSongsBySeasonAction",
    run: () => actions.getSongsBySeasonAction("season", "org"),
    calls: ["getSongsBySeasonId", "season", "org", USER.id],
  },
  {
    name: "createSongAction",
    run: () => actions.createSongAction("org", data),
    calls: ["createSong", { ...data, userId: USER.id }, "org"],
    tags,
  },
  {
    name: "updateSongAction",
    run: () => actions.updateSongAction("song", "org", { name: "개명" }),
    calls: ["updateSong", "song", "org", { name: "개명" }, USER.id],
    tags: detailTags,
  },
  {
    name: "softDeleteSongAction",
    run: () => actions.softDeleteSongAction("song", "org"),
    calls: ["softDeleteSong", "song", "org", USER.id],
    tags: detailTags,
    returnsVoid: true,
  },
]);

it("createSongAction은 클라이언트가 보낸 userId를 무시한다", async () => {
  resetActionMocks();
  await actions.createSongAction("org", { ...data, userId: "forged" } as typeof data);
  expect(SongService.createSong).toHaveBeenCalledWith({ ...data, userId: USER.id }, "org");
});
