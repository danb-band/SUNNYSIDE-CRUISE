import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import RsvpRepository from "@features/rsvp/repository";
import { resetDb } from "../helpers/db";
import { at, type Band, createBand, createEvent, createUser, PAST } from "../helpers/factories";

describe("RsvpRepository", () => {
  let mine: Band;
  let other: Band;

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
  });

  const createRsvp = (
    eventId: string,
    userId: string,
    status: "ATTENDING" | "NOT_ATTENDING" = "ATTENDING",
    dates: { createdAt?: Date; updatedAt?: Date } = {},
  ) => prisma.calendarEventRsvp.create({ data: { eventId, userId, status, ...dates } });

  describe("getRsvpsByEvent", () => {
    it("참석자만 응답순으로, 필요한 프로필 필드와 함께 반환한다", async () => {
      const [late, early, absent] = [await createUser(), await createUser(), await createUser()];
      await createRsvp(mine.event.id, late.id, "ATTENDING", { createdAt: at(2) });
      await createRsvp(mine.event.id, early.id, "ATTENDING", { createdAt: at(1) });
      await createRsvp(mine.event.id, absent.id, "NOT_ATTENDING");
      await createRsvp((await createEvent(mine.org.id)).id, absent.id);

      const rsvps = await RsvpRepository.getRsvpsByEvent(mine.event.id, mine.org.id);

      expect(rsvps.map((r) => r.userId)).toEqual([early.id, late.id]);
      expect(rsvps[0].profile).toEqual({ id: early.id, name: "멤버", realName: "멤버" });
    });

    it("다른 밴드의 일정이면 빈 배열이다", async () => {
      await createRsvp(other.event.id, other.owner.id);
      expect(await RsvpRepository.getRsvpsByEvent(other.event.id, mine.org.id)).toEqual([]);
    });
  });

  it("getRsvpByEventAndUser는 본인의 응답만, 다른 밴드의 일정은 제외하고 반환한다", async () => {
    await createRsvp(mine.event.id, mine.owner.id, "NOT_ATTENDING");
    await createRsvp(other.event.id, mine.owner.id);
    const find = (eventId: string, userId: string) =>
      RsvpRepository.getRsvpByEventAndUser(eventId, userId, mine.org.id);

    expect(await find(mine.event.id, mine.owner.id)).toMatchObject({ status: "NOT_ATTENDING" });
    expect(await find(mine.event.id, other.owner.id)).toBeNull();
    expect(await find(other.event.id, mine.owner.id)).toBeNull();
  });

  describe("upsertRsvp", () => {
    it("응답이 없으면 만든다", async () => {
      await RsvpRepository.upsertRsvp(mine.event.id, mine.owner.id, "ATTENDING", mine.org.id);
      expect(await prisma.calendarEventRsvp.findMany()).toMatchObject([
        { eventId: mine.event.id, userId: mine.owner.id, status: "ATTENDING" },
      ]);
    });

    it("응답이 있으면 상태와 updatedAt을 바꾼다", async () => {
      await createRsvp(mine.event.id, mine.owner.id, "NOT_ATTENDING", { updatedAt: PAST });

      const updated = await RsvpRepository.upsertRsvp(
        mine.event.id,
        mine.owner.id,
        "ATTENDING",
        mine.org.id,
      );

      expect(updated.status).toBe("ATTENDING");
      expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
      expect(await prisma.calendarEventRsvp.count()).toBe(1);
    });

    it("다른 밴드의 일정에는 응답하지 못한다", async () => {
      await expect(
        RsvpRepository.upsertRsvp(other.event.id, mine.owner.id, "ATTENDING", mine.org.id),
      ).rejects.toThrow("Event not found in org");
      expect(await prisma.calendarEventRsvp.count()).toBe(0);
    });
  });

  describe("deleteRsvp", () => {
    it("해당 일정에 대한 본인의 응답만 지운다", async () => {
      const member = await createUser();
      const otherEvent = await createEvent(mine.org.id);
      await createRsvp(mine.event.id, mine.owner.id);
      const memberRsvp = await createRsvp(mine.event.id, member.id);
      const otherEventRsvp = await createRsvp(otherEvent.id, mine.owner.id);

      expect(await RsvpRepository.deleteRsvp(mine.event.id, mine.owner.id, mine.org.id)).toEqual({
        count: 1,
      });
      const left = await prisma.calendarEventRsvp.findMany();
      expect(left.map((r) => r.id).sort()).toEqual([memberRsvp.id, otherEventRsvp.id].sort());
    });

    it("다른 밴드의 일정에 대한 응답은 지우지 않는다", async () => {
      await createRsvp(other.event.id, mine.owner.id);
      expect(await RsvpRepository.deleteRsvp(other.event.id, mine.owner.id, mine.org.id)).toEqual({
        count: 0,
      });
      expect(await prisma.calendarEventRsvp.count()).toBe(1);
    });
  });
});
