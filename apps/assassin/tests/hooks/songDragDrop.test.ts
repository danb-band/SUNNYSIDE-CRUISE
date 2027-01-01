// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateSongAction } from "@features/song/actions";
import { getSeasonDroppableId, useSongDragDrop } from "@features/song/hooks/useSongDragDrop";
import { songKeys } from "@features/song/queries/keys";
import type { Song } from "@features/song/schema";
import { client, ORG, renderInOrg, resetQueryCacheAfterEach } from "../helpers/queryCache";

vi.mock("@features/song/actions", () => ({ updateSongAction: vi.fn() }));

const seasonIds = ["season-1", "season-2"];
const SEASON_2 = getSeasonDroppableId("season-2");

describe("useSongDragDrop", () => {
  resetQueryCacheAfterEach();

  /** 서버에 저장된 곡. 클라이언트 캐시와 따로 관리해 잘못 보낸 요청이 드러나게 한다. */
  const server = new Map<string, Song>();
  const seed = (seasonId: string, orders: Record<string, number>) => {
    const list = Object.entries(orders).map(
      ([id, sortOrder]) => ({ id, seasonId, sortOrder }) as Song,
    );
    list.forEach((song) => server.set(song.id, song));
    client.setQueryData(songKeys.bySeason(ORG, seasonId), list);
  };
  const songs = (seasonId: string) =>
    [...(client.getQueryData<Song[]>(songKeys.bySeason(ORG, seasonId)) ?? [])]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((song) => `${song.id}:${song.sortOrder}`);
  const drag = async (activeId: string, overId: string | null) => {
    const { result } = renderInOrg(() => useSongDragDrop({ seasonIds }));
    const event = { active: { id: activeId }, over: overId && { id: overId } } as never;
    await act(() => result.current.handleDragEnd(event));
  };
  /** 서버에 저장을 요청한 내용 */
  const saved = () => vi.mocked(updateSongAction).mock.calls.map(([id, , data]) => [id, data]);

  beforeEach(() => {
    server.clear();
    vi.mocked(updateSongAction).mockImplementation(async (id, _orgId, data) => {
      const song = { ...server.get(id)!, ...data };
      server.set(id, song);
      return song;
    });
  });

  it("끄는 동안의 곡을 알려주고, 취소하면 비운다", () => {
    seed("season-1", { a: 100 });
    const { result } = renderInOrg(() => useSongDragDrop({ seasonIds }));
    expect(result.current.activeSong).toBeNull();
    act(() => result.current.handleDragStart({ active: { id: "a" } } as never));
    expect(result.current.activeSong).toMatchObject({ id: "a" });
    act(() => result.current.handleDragCancel());
    expect(result.current.activeSong).toBeNull();
  });

  it.each([
    ["놓을 곳이 없으면", "a", null],
    ["제자리에 놓으면", "a", "a"],
    ["마지막 곡을 시즌의 빈 곳에 놓으면", "b", getSeasonDroppableId("season-1")],
    ["모르는 곡이면", "unknown", "a"],
    ["모르는 곳에 놓으면", "a", "unknown"],
  ])("%s 아무것도 바꾸지 않는다", async (_name, activeId, overId) => {
    seed("season-1", { a: 100, b: 200 });
    await drag(activeId, overId);
    expect(songs("season-1")).toEqual(["a:100", "b:200"]);
    expect(saved()).toEqual([]);
  });

  describe("같은 시즌", () => {
    beforeEach(() => seed("season-1", { a: 100, b: 200, c: 300 }));

    it.each([
      ["아래 곡 위에 놓으면 그 뒤로 간다", "a", "b", ["b:200", "a:250", "c:300"], 250],
      ["위 곡 위에 놓으면 그 앞으로 간다", "c", "b", ["a:100", "c:150", "b:200"], 150],
      ["맨 앞에 놓으면 첫 곡보다 1 작다", "c", "a", ["c:99", "a:100", "b:200"], 99],
      ["맨 뒤에 놓으면 마지막 곡보다 1 크다", "a", "c", ["b:200", "c:300", "a:301"], 301],
      [
        "시즌의 빈 곳에 놓으면 맨 뒤로 간다",
        "a",
        getSeasonDroppableId("season-1"),
        ["b:200", "c:300", "a:301"],
        301,
      ],
    ])("%s", async (_name, activeId, overId, expected, sortOrder) => {
      await drag(activeId, overId);
      expect(songs("season-1")).toEqual(expected);
      expect(saved()).toEqual([[activeId, { sortOrder }]]);
    });

    it("곡 상세의 순서도 바꾼다", async () => {
      client.setQueryData(songKeys.detail(ORG, "a"), {
        id: "a",
        seasonId: "season-1",
        sortOrder: 100,
      });
      await drag("a", "b");
      expect(client.getQueryData(songKeys.detail(ORG, "a"))).toMatchObject({ sortOrder: 250 });
    });

    it("사이에 넣을 순서가 없으면 시즌 전체를 100 간격으로 다시 매긴다", async () => {
      seed("season-1", { a: 1, b: 2, c: 3 });
      await drag("a", "b");
      expect(songs("season-1")).toEqual(["b:100", "a:200", "c:300"]);
      expect(saved()).toEqual([
        ["b", { sortOrder: 100 }],
        ["a", { sortOrder: 200 }],
        ["c", { sortOrder: 300 }],
        ["a", { sortOrder: 200 }],
      ]);
    });
  });

  describe("다른 시즌", () => {
    beforeEach(() => {
      seed("season-1", { a: 100, b: 200 });
      seed("season-2", { x: 100, y: 200 });
    });

    it.each([
      ["곡 위에 놓으면 그 앞으로 간다", "y", ["x:100", "a:150", "y:200"], 150],
      ["첫 곡 위에 놓으면 맨 앞으로 간다", "x", ["a:99", "x:100", "y:200"], 99],
      ["시즌의 빈 곳에 놓으면 맨 뒤로 간다", SEASON_2, ["x:100", "y:200", "a:201"], 201],
    ])("%s", async (_name, overId, expected, sortOrder) => {
      await drag("a", overId);
      expect(songs("season-1")).toEqual(["b:200"]);
      expect(songs("season-2")).toEqual(expected);
      expect(saved()).toEqual([["a", { seasonId: "season-2", sortOrder }]]);
    });

    it("빈 시즌으로 옮기면 순서가 1이다", async () => {
      seed("season-2", {});
      await drag("a", SEASON_2);
      expect(songs("season-2")).toEqual(["a:1"]);
    });

    it("[현재 동작] 순서를 다시 매기면서 옮기면 마지막 저장이 끝날 때까지 곡이 두 번 나타난다", async () => {
      seed("season-2", { x: 1, y: 2 });
      const save = vi.mocked(updateSongAction).getMockImplementation()!;
      let duringLastSave: string[] = [];
      vi.mocked(updateSongAction).mockImplementation((...args) => {
        duringLastSave = songs("season-2");
        return save(...args);
      });
      await drag("a", "y");
      expect(duringLastSave).toEqual(["x:100", "a:200", "a:200", "y:300"]);
      expect(songs("season-1")).toEqual(["b:200"]);
      expect(songs("season-2")).toEqual(["x:100", "a:200", "y:300"]);
      expect(saved()).toEqual([
        ["x", { sortOrder: 100 }],
        ["a", { seasonId: "season-2", sortOrder: 200 }],
        ["y", { sortOrder: 300 }],
        ["a", { seasonId: "season-2", sortOrder: 200 }],
      ]);
    });
  });

  it.each([
    ["같은 시즌", "b", { seasonId: "season-1", sortOrder: 201 }],
    ["다른 시즌", SEASON_2, { seasonId: "season-2", sortOrder: 101 }],
  ])("%s에 놓으면 저장을 기다리지 않고 화면에 반영한다", async (_name, overId, moved) => {
    seed("season-1", { a: 100, b: 200 });
    seed("season-2", { x: 100 });
    client.setQueryData(songKeys.detail(ORG, "a"), server.get("a"));
    vi.mocked(updateSongAction).mockReturnValue(new Promise(() => {}));
    const { result } = renderInOrg(() => useSongDragDrop({ seasonIds }));
    act(() => result.current.handleDragStart({ active: { id: "a" } } as never));

    act(() => {
      void result.current.handleDragEnd({ active: { id: "a" }, over: { id: overId } } as never);
    });

    expect(result.current.activeSong).toBeNull();
    const lists = seasonIds.flatMap(
      (seasonId) => client.getQueryData<Song[]>(songKeys.bySeason(ORG, seasonId)) ?? [],
    );
    expect(lists.filter((song) => song.id === "a")).toEqual([{ id: "a", ...moved }]);
    expect(songs(moved.seasonId)).toContain(`a:${moved.sortOrder}`);
    expect(client.getQueryData(songKeys.detail(ORG, "a"))).toEqual({ id: "a", ...moved });
  });

  it("[현재 동작] 저장에 실패해도 목록을 되돌리지 않고 오류를 그대로 던진다", async () => {
    seed("season-1", { a: 100, b: 200 });
    seed("season-2", { x: 100 });
    vi.mocked(updateSongAction).mockRejectedValue(new Error("fail"));
    await expect(drag("a", SEASON_2)).rejects.toThrow("fail");
    expect(songs("season-1")).toEqual(["b:200"]);
    expect(songs("season-2")).toEqual(["x:100", "a:101"]);
  });
});
