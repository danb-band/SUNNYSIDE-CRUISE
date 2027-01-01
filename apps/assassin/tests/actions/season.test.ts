import { vi } from "vitest";
import SeasonService from "@features/season/service";
import * as actions from "@features/season/actions";
import { describeActions, USER } from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@features/season/service");

const data = { name: "봄", sortOrder: 1, isArchived: false };
const tags = ["board-org"];

describeActions(SeasonService, [
  {
    name: "getSeasonsAction",
    run: () => actions.getSeasonsAction("org"),
    calls: ["getAllSeasons", "org", USER.id],
  },
  {
    name: "getSeasonAction",
    run: () => actions.getSeasonAction("season", "org"),
    calls: ["getSeasonById", "season", "org", USER.id],
  },
  {
    name: "createSeasonAction",
    run: () => actions.createSeasonAction(data, "org"),
    calls: ["createSeason", data, "org", USER.id],
    tags,
  },
  {
    name: "updateSeasonAction",
    run: () => actions.updateSeasonAction("season", "org", data),
    calls: ["updateSeason", "season", "org", data, USER.id],
    tags,
  },
  {
    name: "hardDeleteSeasonAction",
    run: () => actions.hardDeleteSeasonAction("season", "org"),
    calls: ["hardDeleteSeason", "season", "org", USER.id],
    tags,
    returnsVoid: true,
  },
]);
