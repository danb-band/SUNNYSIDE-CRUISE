import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toggleSongLikeAction } from "../actions";
import { setMyLike } from "../utils/setMyLike";
import { useOrgId } from "@/components/org/OrgProvider";

export const useToggleLike = (songId: string) => {
  const queryClient = useQueryClient();
  const orgId = useOrgId();

  return useMutation({
    mutationFn: () => toggleSongLikeAction(songId, orgId),
    onSuccess: (data) => setMyLike(queryClient, orgId, songId, data.likeId),
  });
};
