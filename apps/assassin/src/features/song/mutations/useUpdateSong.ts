import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateSongAction } from "../actions";
import { songKeys } from "../queries/keys";
import type { Song, SongUpdatePayload } from "../schema";
import { useOrgId } from "@/components/org/OrgProvider";

export const useUpdateSong = () => {
  const queryClient = useQueryClient();
  const orgId = useOrgId();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: SongUpdatePayload }) =>
      updateSongAction(id, orgId, data),

    onSuccess: (song) => {
      queryClient.setQueryData(songKeys.detail(orgId, song.id), song);

      // 시즌이나 순서가 바뀌었을 수 있으므로 모든 목록에서 뺀 뒤 현재 시즌의 순서에 맞게 넣는다.
      queryClient.setQueriesData<Song[]>({ queryKey: songKeys.lists(orgId) }, (old) =>
        old?.filter((s) => s.id !== song.id),
      );
      queryClient.setQueryData<Song[]>(
        songKeys.bySeason(orgId, song.seasonId),
        (old) => old && [...old, song].sort((a, b) => a.sortOrder - b.sortOrder),
      );
    },
  });
};
