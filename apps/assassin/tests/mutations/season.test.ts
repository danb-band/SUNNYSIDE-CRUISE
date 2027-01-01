// @vitest-environment jsdom
import { vi } from "vitest";
import {
  createSeasonAction,
  hardDeleteSeasonAction,
  updateSeasonAction,
} from "@features/season/actions";
import { useCreateSeason } from "@features/season/mutations/useCreateSeason";
import { useHardDeleteSeason } from "@features/season/mutations/useDeleteSeason";
import { useUpdateSeason } from "@features/season/mutations/useUpdateSeason";
import { describeMutations, mutate, ORG } from "../helpers/queryCache";

vi.mock("@features/season/actions", () => ({
  createSeasonAction: vi.fn(),
  updateSeasonAction: vi.fn(),
  hardDeleteSeasonAction: vi.fn(),
}));

const data = { name: "봄", sortOrder: 1, isArchived: false };
const seasons = { seasons: "invalidated", "season season-1": "invalidated" } as const;

describeMutations([
  {
    name: "useCreateSeason",
    run: () => mutate(useCreateSeason, data),
    action: createSeasonAction,
    args: [data, ORG],
    effects: seasons,
  },
  {
    name: "useUpdateSeason",
    run: () => mutate(useUpdateSeason, { id: "season-1", data }),
    action: updateSeasonAction,
    args: ["season-1", ORG, data],
    effects: seasons,
  },
  {
    name: "useHardDeleteSeason",
    run: () => mutate(useHardDeleteSeason, { id: "season-1" }),
    action: hardDeleteSeasonAction,
    args: ["season-1", ORG],
    effects: {
      ...seasons,
      "songs of season-1": "invalidated",
      "songs of season-2": "invalidated",
      "song song-1": "invalidated",
      "song song-2": "invalidated",
      "songs of event-1": "invalidated",
      "songs of event-2": "invalidated",
    },
  },
]);
