// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSongAction, softDeleteSongAction, updateSongAction } from "@features/song/actions";
import { useCreateSong } from "@features/song/mutations/useCreateSong";
import { useSoftDeleteSong } from "@features/song/mutations/useDeleteSong";
import { useUpdateSong } from "@features/song/mutations/useUpdateSong";
import { songKeys } from "@features/song/queries/keys";
import type { Song } from "@features/song/schema";
import {
  client,
  describeMutations,
  mutate,
  ORG,
  resetQueryCacheAfterEach,
} from "../helpers/queryCache";

vi.mock("@features/song/actions", () => ({
  createSongAction: vi.fn(),
  updateSongAction: vi.fn(),
  softDeleteSongAction: vi.fn(),
}));

const song = (id: string, sortOrder: number, seasonId = "season-1") =>
  ({ id, name: id, sortOrder, seasonId }) as Song;
const input = {
  seasonId: "season-1",
  name: "새 곡",
  artist: "아티스트",
  description: "",
  youtubeUrl: "https://youtu.be/test",
  sortOrder: 1,
};

describeMutations([
  {
    name: "useCreateSong",
    run: () => mutate(useCreateSong, input),
    action: createSongAction,
    args: [ORG, input],
    returns: song("song-1", 1),
    effects: { "songs of season-1": "updated", "song song-1": "updated" },
  },
  {
    name: "[현재 동작: 일정의 연주 곡에 이전 이름이 남음] useUpdateSong",
    run: () => mutate(useUpdateSong, { id: "song-1", data: { name: "개명" } }),
    action: updateSongAction,
    args: ["song-1", ORG, { name: "개명" }],
    returns: song("song-1", 1),
    effects: { "songs of season-1": "updated", "song song-1": "updated" },
  },
  {
    name: "useSoftDeleteSong",
    run: () => mutate(useSoftDeleteSong, { id: "song-1", seasonId: "season-1" }),
    action: softDeleteSongAction,
    args: ["song-1", ORG],
    effects: { "songs of season-1": "updated", "song song-1": "removed" },
  },
  {
    name: "[현재 동작: 목록에 곡이 남음] seasonId 없이 useSoftDeleteSong",
    run: () => mutate(useSoftDeleteSong, { id: "song-1" }),
    action: softDeleteSongAction,
    args: ["song-1", ORG],
    effects: { "song song-1": "removed" },
  },
]);

describe("곡 목록의 내용", () => {
  resetQueryCacheAfterEach();

  const list = (seasonId: string) =>
    client.getQueryData<Song[]>(songKeys.bySeason(ORG, seasonId))?.map((s) => s.name);

  beforeEach(() => {
    client.setQueryData(songKeys.bySeason(ORG, "season-1"), [song("a", 1), song("b", 3)]);
    client.setQueryData(songKeys.bySeason(ORG, "season-2"), [song("c", 1, "season-2")]);
  });

  it("추가한 곡을 순서에 맞게 넣는다", async () => {
    vi.mocked(createSongAction).mockResolvedValue(song("new", 2));
    await mutate(useCreateSong, input);
    expect(list("season-1")).toEqual(["a", "new", "b"]);
    expect(client.getQueryData(songKeys.detail(ORG, "new"))).toMatchObject({ name: "new" });
  });

  it("아직 불러오지 않은 목록은 만들지 않는다", async () => {
    vi.mocked(createSongAction).mockResolvedValue(song("new", 1, "season-3"));
    await mutate(useCreateSong, { ...input, seasonId: "season-3" });
    expect(list("season-3")).toBeUndefined();
  });

  it("[현재 동작] 목록을 불러오는 중이면 추가한 곡 하나만 있는 목록이 된다", async () => {
    const queryKey = songKeys.bySeason(ORG, "season-3");
    void client.prefetchQuery({ queryKey, queryFn: () => new Promise(() => {}) });
    vi.mocked(createSongAction).mockResolvedValue(song("new", 1, "season-3"));
    await mutate(useCreateSong, { ...input, seasonId: "season-3" });
    expect(list("season-3")).toEqual(["new"]);
  });

  it("수정한 곡만 바꾼다", async () => {
    vi.mocked(updateSongAction).mockResolvedValue({ ...song("a", 1), name: "개명" });
    await mutate(useUpdateSong, { id: "a", data: { name: "개명" } });
    expect(list("season-1")).toEqual(["개명", "b"]);
    expect(client.getQueryData(songKeys.detail(ORG, "a"))).toMatchObject({ name: "개명" });
  });

  it("[현재 동작] 순서를 바꿔도 목록을 다시 정렬하지 않는다", async () => {
    vi.mocked(updateSongAction).mockResolvedValue(song("a", 5));
    await mutate(useUpdateSong, { id: "a", data: { sortOrder: 5 } });
    expect(list("season-1")).toEqual(["a", "b"]);
  });

  it("[현재 동작] 시즌을 옮기면 이전 시즌에 남고 새 시즌에는 나타나지 않는다", async () => {
    vi.mocked(updateSongAction).mockResolvedValue(song("a", 2, "season-2"));
    await mutate(useUpdateSong, { id: "a", data: { seasonId: "season-2" } });
    expect(list("season-1")).toEqual(["a", "b"]);
    expect(list("season-2")).toEqual(["c"]);
  });

  it("삭제한 곡만 뺀다", async () => {
    await mutate(useSoftDeleteSong, { id: "a", seasonId: "season-1" });
    expect(list("season-1")).toEqual(["b"]);
  });
});
