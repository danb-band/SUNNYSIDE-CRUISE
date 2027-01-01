// @vitest-environment jsdom
import { act, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { toggleRsvpAction } from "@features/rsvp/actions";
import { useRsvpHandlers } from "@features/rsvp/hooks/useRsvpHandlers";
import { useRsvpLogic } from "@features/rsvp/hooks/useRsvpLogic";
import { rsvpKeys } from "@features/rsvp/queries/keys";
import { client, ORG, renderInOrg, resetQueryCacheAfterEach } from "../helpers/queryCache";

vi.mock("@features/rsvp/actions", () => ({ toggleRsvpAction: vi.fn() }));
resetQueryCacheAfterEach();

it.each([
  ["ATTENDING", true],
  ["NOT_ATTENDING", false],
  [null, false],
])("useRsvpLogic은 상태가 %s면 isAttending이 %s이고 참석자 수를 센다", (status, isAttending) => {
  const attendees = [{ id: "1" }, { id: "2" }];
  client.setQueryData(rsvpKeys.byEvent(ORG, "event"), attendees);
  client.setQueryData(rsvpKeys.byUser(ORG, "event"), status);
  const { result } = renderInOrg(() => useRsvpLogic("event"));
  expect(result.current).toEqual({ attendees, isAttending, attendeeCount: 2 });
});

it("useRsvpHandlers는 처리하는 동안 다시 누르면 무시한다", async () => {
  const response = Promise.withResolvers<{ status: "ATTENDING" }>();
  vi.mocked(toggleRsvpAction).mockReturnValue(response.promise);
  const { result } = renderInOrg(() => useRsvpHandlers("event"));

  let first!: Promise<void>;
  await act(async () => {
    first = result.current.handleToggle();
  });
  await waitFor(() => expect(result.current.isLoading).toBe(true));
  await act(() => result.current.handleToggle());
  expect(vi.mocked(toggleRsvpAction).mock.calls).toEqual([["event", ORG]]);

  await act(async () => {
    response.resolve({ status: "ATTENDING" });
    await first;
  });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
});
