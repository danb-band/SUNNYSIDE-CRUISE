// @vitest-environment jsdom
import { vi } from "vitest";
import * as actions from "@features/season/actions";
import { useSeason } from "@features/season/queries/useSeason";
import { useSeasons } from "@features/season/queries/useSeasons";
import { describeQueries, ORG } from "../helpers/cache";

vi.mock("@features/season/actions");

describeQueries([
  {
    name: "useSeason",
    useHook: () => useSeason("season"),
    action: actions.getSeasonAction,
    args: ["season", ORG],
    key: ["seasons", { orgId: ORG }, "detail", { id: "season" }],
  },
  {
    name: "useSeasons",
    useHook: () => useSeasons(),
    action: actions.getSeasonsAction,
    args: [ORG],
    key: ["seasons", { orgId: ORG }, "list"],
  },
]);
