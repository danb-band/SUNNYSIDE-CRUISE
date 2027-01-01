// @vitest-environment jsdom
import { songKeys } from "@features/song/queries/keys";
import { vi } from "vitest";
import * as actions from "@features/song/actions";
import { useCreateSong } from "@features/song/mutations/useCreateSong";
import { useSoftDeleteSong } from "@features/song/mutations/useDeleteSong";
import { useUpdateSong } from "@features/song/mutations/useUpdateSong";
import { describeMutations, ORG, song } from "../helpers/cache";

vi.mock("@features/song/actions");

const data = {
  seasonId: "season",
  name: "곡",
  artist: "아티스트",
  description: "",
  youtubeUrl: "https://youtu.be/test",
  sortOrder: 0,
};
const created = song("song-new", 3);
const reordered = song("song", 9);
const moved = song("song", 1, "season-2");

// 모든 훅이 songKeys.byOrg를 무효화하지만, 이 키는 bySeason의 prefix가 아니라서 아무 쿼리도 갱신하지 않는다.
describeMutations([
  {
    name: "useCreateSong",
    useHook: () => useCreateSong(),
    variables: data,
    action: actions.createSongAction,
    args: [ORG, data],
    result: created,
    changes: {
      updated: [
        [songKeys.detail(ORG, "song-new"), created],
        [songKeys.bySeason(ORG, "season"), [song("song", 1), created, song("song-2", 5)]],
      ],
    },
  },
  {
    name: "useUpdateSong",
    useHook: () => useUpdateSong(),
    variables: { id: "song", data: { sortOrder: 9 } },
    action: actions.updateSongAction,
    args: ["song", ORG, { sortOrder: 9 }],
    result: reordered,
    changes: {
      updated: [
        [songKeys.detail(ORG, "song"), reordered],
        [songKeys.bySeason(ORG, "season"), [reordered, song("song-2", 5)]],
      ],
    },
  },
  // 드래그로 옮길 때는 useSongDragDrop이 두 시즌의 목록을 직접 고친다.
  {
    name: "[현재 동작: 두 시즌의 곡 목록이 그대로] useUpdateSong으로 시즌 이동",
    useHook: () => useUpdateSong(),
    variables: { id: "song", data: { seasonId: "season-2" } },
    action: actions.updateSongAction,
    args: ["song", ORG, { seasonId: "season-2" }],
    result: moved,
    changes: { updated: [[songKeys.detail(ORG, "song"), moved]] },
  },
  {
    name: "useSoftDeleteSong",
    useHook: () => useSoftDeleteSong(),
    variables: { id: "song", seasonId: "season" },
    action: actions.softDeleteSongAction,
    args: ["song", ORG],

    changes: {
      updated: [[songKeys.bySeason(ORG, "season"), [song("song-2", 5)]]],
      removed: [songKeys.detail(ORG, "song")],
    },
  },
  {
    name: "[현재 동작: 곡 목록에 남음] seasonId 없이 useSoftDeleteSong",
    useHook: () => useSoftDeleteSong(),
    variables: { id: "song" },
    action: actions.softDeleteSongAction,
    args: ["song", ORG],

    changes: { removed: [songKeys.detail(ORG, "song")] },
  },
]);
