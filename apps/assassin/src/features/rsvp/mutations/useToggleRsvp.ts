import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toggleRsvpAction } from "../actions";
import { rsvpKeys } from "../queries/keys";
import { useOrgId } from "@/components/org/OrgProvider";

export const useToggleRsvp = (eventId: string) => {
  const queryClient = useQueryClient();
  const orgId = useOrgId();

  return useMutation({
    mutationFn: () => toggleRsvpAction(eventId, orgId),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: rsvpKeys.byUser(orgId, eventId) });

      const previousStatus = queryClient.getQueryData<"ATTENDING" | "NOT_ATTENDING" | null>(
        rsvpKeys.byUser(orgId, eventId),
      );

      const nextStatus = previousStatus === "ATTENDING" ? null : "ATTENDING";
      queryClient.setQueryData(rsvpKeys.byUser(orgId, eventId), nextStatus);

      return { previousStatus };
    },
    onError: (_err, _variables, context) => {
      if (context?.previousStatus !== undefined) {
        queryClient.setQueryData(rsvpKeys.byUser(orgId, eventId), context.previousStatus);
      } else {
        // 되돌릴 값이 없으면 비우고 다시 조회한다. onMutate에서 첫 조회를 취소했을 수 있다.
        queryClient.resetQueries({ queryKey: rsvpKeys.byUser(orgId, eventId) });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rsvpKeys.byEvent(orgId, eventId) });
      queryClient.invalidateQueries({ queryKey: rsvpKeys.byUser(orgId, eventId) });
    },
  });
};
