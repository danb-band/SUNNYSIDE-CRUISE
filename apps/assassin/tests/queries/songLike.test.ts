// @vitest-environment jsdom
import { vi } from "vitest";
import * as actions from "@features/songLike/actions";
import { useSongLiked } from "@features/songLike/queries/useSongLiked";
import { describeQueries, ORG } from "../helpers/cache";

vi.mock("@features/songLike/actions");

describeQueries([
  {
    name: "useSongLiked",
    useHook: () => useSongLiked("song"),
    action: actions.getSongLikedByUserAction,
    args: ["song", ORG],
    key: ["songLikes", "byUser", { orgId: ORG, songId: "song" }],
  },
]);
