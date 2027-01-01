// @vitest-environment jsdom
import { songKeys } from "@features/song/queries/keys";
import { songLikeKeys } from "@features/songLike/queries/keys";
import { vi } from "vitest";
import * as actions from "@features/songLike/actions";
import { useToggleLike } from "@features/songLike/mutations/useToggleLike";
import { describeMutations, ORG, song } from "../helpers/cache";

vi.mock("@features/songLike/actions");

const songLiked = (likeCount: number) => ({ ...song("song", 1), likeCount });
const like = {
  useHook: () => useToggleLike("song"),
  action: actions.toggleSongLikeAction,
  args: ["song", ORG],
};

// 곡 목록의 좋아요 수도 바꾸려 하지만, songKeys.byOrg가 bySeason의 prefix가 아니라서 바뀌지 않는다.
describeMutations([
  {
    ...like,
    name: "[현재 동작: 곡 목록의 좋아요 수는 그대로] useToggleLike로 좋아요",
    result: { likeId: "like" },
    changes: {
      updated: [
        [songLikeKeys.byUser(ORG, "song"), "like"],
        [songKeys.detail(ORG, "song"), songLiked(4)],
      ],
    },
  },
  {
    ...like,
    name: "[현재 동작: 곡 목록의 좋아요 수는 그대로] useToggleLike로 좋아요 취소",
    result: { likeId: null },
    changes: { updated: [[songKeys.detail(ORG, "song"), songLiked(2)]] },
  },
]);
