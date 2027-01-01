import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateProfileAction } from "../actions";
import { userKeys } from "../queries/keys";
import { commentKeys } from "@features/comment/queries/keys";
import type { UpdateProfilePayload } from "../schema";

export const useUpdateProfile = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpdateProfilePayload) => updateProfileAction(payload),
    onSuccess: (updatedProfile) => {
      if (!updatedProfile) return;
      queryClient.setQueryData(userKeys.profile(), updatedProfile);
      // 닉네임(name)을 표시하는 목록은 댓글뿐이다. 파트와 참석자는 실명을 표시한다.
      queryClient.invalidateQueries({ queryKey: commentKeys.all });
    },
  });
};
