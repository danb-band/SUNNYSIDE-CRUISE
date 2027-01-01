// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { songKeys } from "@features/song/queries/keys";
import { toggleSongLikeAction } from "@features/songLike/actions";
import { useToggleLike } from "@features/songLike/mutations/useToggleLike";
import { songLikeKeys } from "@features/songLike/queries/keys";
import {
  client,
  describeMutations,
  mutate,
  ORG,
  resetQueryCacheAfterEach,
} from "../helpers/queryCache";

vi.mock("@features/songLike/actions", () => ({ toggleSongLikeAction: vi.fn() }));

const toggle = () => mutate(() => useToggleLike("song-1"), undefined);

describeMutations([
  {
    name: "useToggleLike",
    run: toggle,
    action: toggleSongLikeAction,
    args: ["song-1", ORG],
    returns: { likeId: "like" },
    effects: {
      "like of song-1": "updated",
      "song song-1": "updated",
      "songs of season-1": "updated",
      "songs of season-2": "updated",
    },
  },
]);

describe("좋아요 수", () => {
  resetQueryCacheAfterEach();

  const detail = songKeys.detail(ORG, "song-1");

  it.each([
    ["누르면 1 늘린다", "like", 4],
    ["취소하면 1 줄인다", null, 2],
  ])("%s", async (_name, likeId, likeCount) => {
    client.setQueryData(detail, { id: "song-1", likeCount: 3 });
    vi.mocked(toggleSongLikeAction).mockResolvedValue({ likeId });
    await toggle();
    expect(client.getQueryData(detail)).toEqual({ id: "song-1", likeCount });
    expect(client.getQueryData(songLikeKeys.byUser(ORG, "song-1"))).toBe(likeId);
  });

  it("불러오지 않은 곡 상세는 만들지 않는다", async () => {
    vi.mocked(toggleSongLikeAction).mockResolvedValue({ likeId: "like" });
    await toggle();
    expect(client.getQueryData(detail)).toBeUndefined();
  });

  it("시즌 목록에서도 그 곡의 좋아요 수만 바꾼다", async () => {
    client.setQueryData(songKeys.bySeason(ORG, "season-1"), [
      { id: "song-1", likeCount: 3 },
      { id: "song-2", likeCount: 3 },
    ]);
    vi.mocked(toggleSongLikeAction).mockResolvedValue({ likeId: "like" });
    await toggle();
    expect(client.getQueryData(songKeys.bySeason(ORG, "season-1"))).toEqual([
      { id: "song-1", likeCount: 4 },
      { id: "song-2", likeCount: 3 },
    ]);
  });
});
