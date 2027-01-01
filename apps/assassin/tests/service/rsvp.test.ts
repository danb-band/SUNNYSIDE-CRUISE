import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import OrgService from "@features/org/service";
import RsvpService from "@features/rsvp/service";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import { type Band, createBand, joinBand } from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";

describe("RsvpService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string };

  const toggle = (userId: string, eventId = mine.event.id) =>
    RsvpService.toggleAttending(eventId, mine.org.id, userId);
  const status = (userId: string) =>
    RsvpService.getUserRsvpStatus(mine.event.id, mine.org.id, userId);
  const attendees = (userId: string, eventId = mine.event.id) =>
    RsvpService.getAttendeesByEvent(eventId, mine.org.id, userId);

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
  });

  it("비멤버는 참석 여부를 조회하거나 바꿀 수 없다", async () => {
    for (const run of [attendees, status, toggle]) {
      await expectRejectedWithoutChange(() => run(other.owner.id), NOT_MEMBER);
    }
  });

  it("누르면 참석이 되고 다시 누르면 응답이 지워진다", async () => {
    await toggle(mine.owner.id);
    expect(await status(member.id)).toBeNull();

    expect(await toggle(member.id)).toEqual({ status: "ATTENDING" });
    expect(await status(member.id)).toBe("ATTENDING");
    expect((await attendees(member.id)).map((r) => r.userId).sort()).toEqual(
      [mine.owner.id, member.id].sort(),
    );

    expect(await toggle(member.id)).toEqual({ status: null });
    expect(await status(member.id)).toBeNull();
    expect((await attendees(member.id)).map((r) => r.userId)).toEqual([mine.owner.id]);
  });

  it("불참 상태에서 누르면 참석으로 바뀐다", async () => {
    await prisma.calendarEventRsvp.create({
      data: { eventId: mine.event.id, userId: member.id, status: "NOT_ATTENDING" },
    });
    expect(await status(member.id)).toBe("NOT_ATTENDING");
    expect(await toggle(member.id)).toEqual({ status: "ATTENDING" });
    expect(await prisma.calendarEventRsvp.count()).toBe(1);
  });

  it("탈퇴한 멤버의 참석 기록도 목록에 남는다", async () => {
    await toggle(member.id);
    await OrgService.leaveOrg(mine.org.id, member.id);
    expect(await attendees(mine.owner.id)).toMatchObject([
      { userId: member.id, profile: { realName: "멤버" } },
    ]);
  });

  it("다른 밴드의 일정은 참석할 수 없고 참석자도 보이지 않는다", async () => {
    await prisma.calendarEventRsvp.create({
      data: { eventId: other.event.id, userId: other.owner.id, status: "ATTENDING" },
    });
    await expectRejectedWithoutChange(
      () => toggle(member.id, other.event.id),
      "Event not found in org",
    );
    expect(await attendees(member.id, other.event.id)).toEqual([]);

    await prisma.calendarEventRsvp.create({
      data: { eventId: other.event.id, userId: member.id, status: "ATTENDING" },
    });
    expect(await RsvpService.getUserRsvpStatus(other.event.id, mine.org.id, member.id)).toBeNull();
  });
});
