import { useMutation, useQueryClient } from "@tanstack/react-query";
import { softDeleteSongAction } from "../actions";
import { songKeys } from "../queries/keys";
import type { Song } from "../schema";
import { useOrgId } from "@/components/org/OrgProvider";

export const useSoftDeleteSong = () => {
  const queryClient = useQueryClient();
  const orgId = useOrgId();

  return useMutation({
    mutationFn: ({ id }: { id: string }) => softDeleteSongAction(id, orgId),

    onSuccess: (_, { id }) => {
      queryClient.setQueriesData<Song[]>({ queryKey: songKeys.lists(orgId) }, (old) =>
        old?.filter((s) => s.id !== id),
      );

      queryClient.removeQueries({ queryKey: songKeys.detail(orgId, id) });
    },
  });
};
