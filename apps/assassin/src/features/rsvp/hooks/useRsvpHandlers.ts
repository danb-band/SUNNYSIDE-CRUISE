import { useCallback } from "react";
import { useToggleRsvp } from "../mutations/useToggleRsvp";

export const useRsvpHandlers = (eventId: string) => {
  const toggleRsvpMutation = useToggleRsvp(eventId);

  const handleToggle = useCallback(() => {
    if (toggleRsvpMutation.isPending) return;
    toggleRsvpMutation.mutate();
  }, [toggleRsvpMutation]);

  return {
    handleToggle,
    isLoading: toggleRsvpMutation.isPending,
    isError: toggleRsvpMutation.isError,
  };
};
