import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import CalendarEventRepository from "@features/calendar/repository";
import { resetDb } from "../helpers/db";
import { type Band, createBand, createEvent, PAST } from "../helpers/factories";

const day = (date: string) => new Date(`${date}T00:00:00.000Z`);
const findEvent = (id: string) => prisma.calendarEvent.findUnique({ where: { id } });

describe("CalendarEventRepository", () => {
  let mine: Band;
  let other: Band;

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
  });

  it("getAllCalendarEvents는 해당 밴드의 일정만 시작순으로 반환한다", async () => {
    const later = await createEvent(mine.org.id, { startDate: day("2026-05-01") });
    const earlier = await createEvent(mine.org.id, { startDate: day("2026-01-01") });

    const events = await CalendarEventRepository.getAllCalendarEvents(mine.org.id);

    expect(events.map((e) => e.id)).toEqual([earlier.id, mine.event.id, later.id]);
  });

  describe("getCalendarEventsByDateRange", () => {
    const START = day("2026-07-01");
    const END = day("2026-07-31");
    const inRange = async () =>
      (await CalendarEventRepository.getCalendarEventsByDateRange(START, END, mine.org.id)).map(
        (e) => e.id,
      );

    it.each([
      ["기간 안에 있는 일정", "2026-07-10", "2026-07-11", true],
      ["기간 전에 시작해 안에서 끝나는 일정", "2026-06-20", "2026-07-02", true],
      ["기간 안에서 시작해 뒤에 끝나는 일정", "2026-07-30", "2026-08-02", true],
      ["기간 전체를 덮는 일정", "2026-06-01", "2026-08-31", true],
      ["시작 경계에서 끝나는 일정", "2026-06-20", "2026-07-01", true],
      ["끝 경계에서 시작하는 일정", "2026-07-31", "2026-08-02", true],
      ["기간 전에 끝난 일정", "2026-06-01", "2026-06-30", false],
      ["기간 뒤에 시작하는 일정", "2026-08-01", "2026-08-02", false],
    ])("%s", async (_name, start, end, included) => {
      const event = await createEvent(mine.org.id, { startDate: day(start), endDate: day(end) });
      expect(await inRange()).toEqual(included ? [event.id] : []);
    });

    it("시작순으로 반환하고 다른 밴드의 일정은 제외한다", async () => {
      const create = (orgId: string, date: string) =>
        createEvent(orgId, { startDate: day(date), endDate: day(date) });
      const later = await create(mine.org.id, "2026-07-20");
      const earlier = await create(mine.org.id, "2026-07-05");
      await create(other.org.id, "2026-07-10");
      expect(await inRange()).toEqual([earlier.id, later.id]);
    });
  });

  it("getCalendarEventById는 다른 밴드의 일정을 반환하지 않는다", async () => {
    const { getCalendarEventById } = CalendarEventRepository;
    expect(await getCalendarEventById(mine.event.id, mine.org.id)).toMatchObject({
      id: mine.event.id,
    });
    expect(await getCalendarEventById(other.event.id, mine.org.id)).toBeNull();
  });

  describe("createCalendarEvent", () => {
    const input = {
      title: "공연",
      location: "홍대",
      startDate: day("2026-08-01"),
      endDate: day("2026-08-02"),
    };

    it("지정한 밴드에 일정을 만든다", async () => {
      const data = { ...input, orgId: mine.org.id };
      const event = await CalendarEventRepository.createCalendarEvent(data);
      expect(await findEvent(event.id)).toMatchObject(data);
    });

    it("기간은 service가 검사하므로 종료가 시작보다 빨라도 저장한다", async () => {
      const event = await CalendarEventRepository.createCalendarEvent({
        ...input,
        endDate: day("2026-07-01"),
        orgId: mine.org.id,
      });
      expect(event.endDate.getTime()).toBeLessThan(event.startDate.getTime());
    });
  });

  describe("updateCalendarEvent", () => {
    it("전달한 필드만 바꾼다", async () => {
      const updated = await CalendarEventRepository.updateCalendarEvent(
        mine.event.id,
        mine.org.id,
        { title: "변경" },
      );
      expect(updated).toMatchObject({ title: "변경", location: "합주실" });
    });

    it("다른 밴드의 일정은 바꾸지 못한다", async () => {
      await expect(
        CalendarEventRepository.updateCalendarEvent(other.event.id, mine.org.id, {
          title: "침범",
        }),
      ).rejects.toThrow("not found in this org");
      expect(await findEvent(other.event.id)).toMatchObject({ title: "합주" });
    });

    it("수정하면 updatedAt을 갱신한다", async () => {
      const event = await createEvent(mine.org.id, { updatedAt: PAST });
      const updated = await CalendarEventRepository.updateCalendarEvent(event.id, mine.org.id, {
        title: "변경",
      });
      expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    });
  });

  describe("hard delete", () => {
    it("일정을 지우면 참석 기록과 곡 연결도 지워지고 곡은 남는다", async () => {
      const eventId = mine.event.id;
      await prisma.calendarEventRsvp.create({
        data: { eventId, userId: mine.owner.id, status: "ATTENDING" },
      });
      await prisma.calendarEventSong.create({ data: { eventId, songId: mine.song.id } });

      await CalendarEventRepository.hardDeleteCalendarEvent(eventId, mine.org.id);

      expect(await findEvent(eventId)).toBeNull();
      expect(await prisma.calendarEventRsvp.count()).toBe(0);
      expect(await prisma.calendarEventSong.count()).toBe(0);
      expect(await prisma.song.findUnique({ where: { id: mine.song.id } })).not.toBeNull();
    });

    it("다른 밴드의 일정은 오류를 내고 지우지 않는다", async () => {
      await expect(
        CalendarEventRepository.hardDeleteCalendarEvent(other.event.id, mine.org.id),
      ).rejects.toThrow("not found in this org");
      expect(await findEvent(other.event.id)).not.toBeNull();
    });

    it("hardDeleteCalendarEventsByOrgId는 해당 밴드의 일정만 지운다", async () => {
      await createEvent(mine.org.id);
      await CalendarEventRepository.hardDeleteCalendarEventsByOrgId(mine.org.id);
      expect((await prisma.calendarEvent.findMany()).map((e) => e.id)).toEqual([other.event.id]);
    });

    it("전달받은 트랜잭션과 함께 롤백된다", async () => {
      await expect(
        prisma.$transaction(async (tx) => {
          await CalendarEventRepository.hardDeleteCalendarEvent(mine.event.id, mine.org.id, tx);
          await CalendarEventRepository.hardDeleteCalendarEventsByOrgId(other.org.id, tx);
          expect(await tx.calendarEvent.count()).toBe(0);
          throw new Error("rollback");
        }),
      ).rejects.toThrow("rollback");
      expect(await prisma.calendarEvent.count()).toBe(2);
    });
  });
});
