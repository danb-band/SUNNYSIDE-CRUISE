import type { QueryClient } from "@tanstack/react-query";
import { songKeys } from "@features/song/queries/keys";
import type { Song } from "@features/song/schema";
import { songLikeKeys } from "../queries/keys";

/** 곡 상세와 시즌 목록의 좋아요 수를 바꾼다. */
export const addLikeCount = (
  queryClient: QueryClient,
  orgId: string,
  songId: string,
  delta: number,
) => {
  queryClient.setQueryData(songKeys.detail(orgId, songId), (old: Song | null | undefined) =>
    old ? { ...old, likeCount: old.likeCount + delta } : old,
  );
  queryClient.setQueriesData<Song[]>({ queryKey: songKeys.lists(orgId) }, (old) =>
    old?.map((s) => (s.id === songId ? { ...s, likeCount: s.likeCount + delta } : s)),
  );
};

/**
 * 내 좋아요 상태를 바꾼다.
 * 누른 탭에는 mutation의 응답과 Realtime 이벤트가 순서 없이 모두 오므로, 상태가 실제로 바뀔 때만 수를 바꾼다.
 */
export const setMyLike = (
  queryClient: QueryClient,
  orgId: string,
  songId: string,
  likeId: string | null,
) => {
  const key = songLikeKeys.byUser(orgId, songId);
  const previous = queryClient.getQueryData<string | null>(key);

  queryClient.setQueryData(key, likeId);
  if (previous === undefined || Boolean(previous) !== Boolean(likeId)) {
    addLikeCount(queryClient, orgId, songId, likeId ? 1 : -1);
  }
};
