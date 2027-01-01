// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Season } from "@features/season/schema";
import { OrgProvider } from "@/components/org/OrgProvider";
import { SeasonBoard } from "@/components/season/SeasonBoard";
import { client, ORG, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { mockRealtime } from "../helpers/realtime";

vi.mock("@libs/supabase/client");
vi.mock("@features/song/actions", () => ({}));
vi.mock("@/components/season/SeasonColumn", () => ({ SeasonColumn: () => null }));
vi.mock("@/components/season/AddSeasonCard", () => ({ AddSeasonCard: () => null }));

resetQueryCacheAfterEach();

it("다시 그려도 시즌이 그대로면 구독을 유지하고, 시즌이 바뀌면 다시 구독한다", () => {
  const subscribed = mockRealtime();
  const season = (id: string) => ({ id, sortOrder: 1 }) as Season;
  const board = (seasons: Season[], canCreate: boolean) => (
    <QueryClientProvider client={client}>
      <OrgProvider orgId={ORG} role="MEMBER">
        <SeasonBoard seasons={seasons} canCreate={canCreate} />
      </OrgProvider>
    </QueryClientProvider>
  );
  const seasons = [season("season-1")];
  const { rerender } = render(board(seasons, false));
  const [first] = subscribed;
  expect(first).toBeDefined();

  // 상위 컴포넌트는 렌더할 때마다 새 배열을 넘긴다.
  rerender(board([...seasons], true));
  expect(subscribed[0]).toBe(first);

  rerender(board([...seasons, season("season-2")], true));
  expect(subscribed).toHaveLength(1);
  expect(subscribed[0]).not.toBe(first);
});
