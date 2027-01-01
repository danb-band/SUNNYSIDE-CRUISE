// @vitest-environment jsdom
import { eventSongKeys } from "@features/eventSong/queries/keys";
import { seasonKeys } from "@features/season/queries/keys";
import { songKeys } from "@features/song/queries/keys";
import { vi } from "vitest";
import * as actions from "@features/season/actions";
import { useCreateSeason } from "@features/season/mutations/useCreateSeason";
import { useHardDeleteSeason } from "@features/season/mutations/useDeleteSeason";
import { useUpdateSeason } from "@features/season/mutations/useUpdateSeason";
import { describeMutations, ORG } from "../helpers/cache";

vi.mock("@features/season/actions");

const data = { name: "봄", sortOrder: 1, isArchived: false };
const seasons = [seasonKeys.lists(ORG), seasonKeys.detail(ORG, "season")];

describeMutations([
  {
    name: "useCreateSeason",
    useHook: () => useCreateSeason(),
    variables: data,
    action: actions.createSeasonAction,
    args: [data, ORG],

    changes: { invalidated: seasons },
  },
  {
    name: "useUpdateSeason",
    useHook: () => useUpdateSeason(),
    variables: { id: "season", data: { name: "봄" } },
    action: actions.updateSeasonAction,
    args: ["season", ORG, { name: "봄" }],

    changes: { invalidated: seasons },
  },
  // 시즌의 곡도 지워지므로 일정에 연결된 곡까지 다시 조회한다.
  {
    name: "useHardDeleteSeason",
    useHook: () => useHardDeleteSeason(),
    variables: { id: "season" },
    action: actions.hardDeleteSeasonAction,
    args: ["season", ORG],

    changes: {
      invalidated: [
        ...seasons,
        songKeys.bySeason(ORG, "season"),
        eventSongKeys.byEvent(ORG, "event"),
        eventSongKeys.byEvent(ORG, "event-2"),
      ],
    },
  },
]);
