// @vitest-environment jsdom
import { vi } from "vitest";
import * as actions from "@features/song/actions";
import { useSong } from "@features/song/queries/useSong";
import { useSongsBySeason } from "@features/song/queries/useSongsBySeason";
import { describeQueries, ORG } from "../helpers/cache";

vi.mock("@features/song/actions");

describeQueries([
  {
    name: "useSong",
    useHook: () => useSong("song"),
    action: actions.getSongAction,
    args: ["song", ORG],
    key: ["songs", "detail", { orgId: ORG, id: "song" }],
  },
  {
    name: "useSongsBySeason",
    useHook: () => useSongsBySeason("season"),
    action: actions.getSongsBySeasonAction,
    args: ["season", ORG],
    key: ["songs", "bySeason", { orgId: ORG, seasonId: "season" }],
  },
]);
