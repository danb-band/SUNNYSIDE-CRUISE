import { useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createBrowserSupabaseClient } from "@/libs/supabase/client";
import { songLikeKeys } from "../queries/keys";
import { addLikeCount, setMyLike } from "../utils/setMyLike";
import { songKeys } from "@features/song/queries/keys";
import { useCurrentUserId } from "@/features/user/hooks/useCurrentUserId";
import { useOrgId } from "@/components/org/OrgProvider";

type SongLikeRow = {
  id?: string;
  songId?: string;
  userId?: string;
};

export const useRealtimeSongLikeSync = (songId: string) => {
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const orgId = useOrgId();
  const userId = useCurrentUserId();

  useEffect(() => {
    if (!userId) return;

    const likesChannel = supabase
      .channel(`realtime:song_like:${orgId}:${songId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "song_like" }, (payload) => {
        const nextLike = payload.new as SongLikeRow | undefined;
        const prevLike = payload.old as SongLikeRow | undefined;

        const affectedSongId = nextLike?.songId ?? prevLike?.songId;
        const affectedUserId = nextLike?.userId ?? prevLike?.userId;

        if (affectedSongId && affectedSongId !== songId) return;

        const isInsert = payload.eventType === "INSERT";
        const likeId = isInsert ? (nextLike?.id ?? null) : null;

        if (affectedUserId === userId) {
          setMyLike(queryClient, orgId, songId, likeId);
        } else if (affectedUserId !== undefined) {
          // 다른 유저의 이벤트 — likeCount만 업데이트
          addLikeCount(queryClient, orgId, songId, isInsert ? 1 : -1);
        } else {
          // userId 미확인 (DELETE + REPLICA IDENTITY FULL 미설정) — 서버에서 재조회
          queryClient.invalidateQueries({ queryKey: songKeys.org(orgId) });
          queryClient.invalidateQueries({ queryKey: songLikeKeys.byUser(orgId, songId) });
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(likesChannel);
    };
  }, [orgId, queryClient, songId, supabase, userId]);
};
