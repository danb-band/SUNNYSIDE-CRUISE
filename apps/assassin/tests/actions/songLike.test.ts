import { vi } from "vitest";
import SongLikeService from "@features/songLike/service";
import * as actions from "@features/songLike/actions";
import { describeActions, USER } from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@features/songLike/service");

describeActions(SongLikeService, [
  {
    name: "getSongLikedByUserAction",
    run: () => actions.getSongLikedByUserAction("song", "org"),
    calls: ["getUserLikeIdForSong", "song", "org", USER.id],
  },
  {
    name: "[현재 동작: 곡 상세 캐시 무효화 없음] toggleSongLikeAction",
    run: () => actions.toggleSongLikeAction("song", "org"),
    calls: ["toggleLike", "song", "org", USER.id],
    tags: ["board-org"],
  },
]);
