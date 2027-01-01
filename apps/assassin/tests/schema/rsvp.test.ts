import { describe, expect, it } from "vitest";
import { calendarEventRsvpSchema, rsvpWithProfileSchema } from "@features/rsvp/schema";
import { dbFields, invalidFields, UUID } from "../helpers/schema";

const row = { ...dbFields, eventId: UUID, userId: UUID, status: "ATTENDING" };

describe("rsvp schema", () => {
  it("상태는 ATTENDING과 NOT_ATTENDING뿐이다", () => {
    expect(invalidFields(calendarEventRsvpSchema, row)).toEqual([]);
    expect(invalidFields(calendarEventRsvpSchema, { ...row, status: "NOT_ATTENDING" })).toEqual([]);
    expect(invalidFields(calendarEventRsvpSchema, { ...row, status: "MAYBE" })).toEqual(["status"]);
  });

  it("참석자 목록에는 realName을 포함한 프로필이 있어야 한다", () => {
    const profile = { id: UUID, name: "이름", realName: "본명" };
    expect(invalidFields(rsvpWithProfileSchema, { ...row, profile })).toEqual([]);
    expect(
      invalidFields(rsvpWithProfileSchema, { ...row, profile: { id: UUID, name: "이름" } }),
    ).toEqual(["profile"]);
  });
});
