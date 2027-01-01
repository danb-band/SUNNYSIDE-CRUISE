import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@libs/prisma/client";
import CalendarEventService from "@features/calendar/service";
import type { CalendarEventUpdatePayload } from "@features/calendar/schema";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import { type Band, createBand, createEvent, joinBand } from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";
const input = {
  title: "공연",
  location: "홍대",
  startDate: new Date("2026-08-10T10:00:00.000Z"),
  endDate: new Date("2026-08-10T12:00:00.000Z"),
};
const findEvent = (id: string) => prisma.calendarEvent.findUniqueOrThrow({ where: { id } });

describe("CalendarEventService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string };

  const update = (data: CalendarEventUpdatePayload, id = mine.event.id) =>
    CalendarEventService.updateCalendarEvent(id, mine.org.id, data, member.id);
  const idsInMonth = async (year: number, month: number) => {
    const events = await CalendarEventService.getCalendarEventsByMonth(
      year,
      month,
      mine.org.id,
      member.id,
    );
    return events.map((event) => event.id);
  };

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each<[string, () => Promise<unknown>]>([
    [
      "getAllCalendarEvents",
      () => CalendarEventService.getAllCalendarEvents(mine.org.id, other.owner.id),
    ],
    [
      "getCalendarEventsByMonth",
      () => CalendarEventService.getCalendarEventsByMonth(2026, 3, mine.org.id, other.owner.id),
    ],
    [
      "getCalendarEventById",
      () => CalendarEventService.getCalendarEventById(mine.event.id, mine.org.id, other.owner.id),
    ],
    [
      "createCalendarEvent",
      () => CalendarEventService.createCalendarEvent(input, mine.org.id, other.owner.id),
    ],
    [
      "updateCalendarEvent",
      () =>
        CalendarEventService.updateCalendarEvent(mine.event.id, mine.org.id, input, other.owner.id),
    ],
    [
      "hardDeleteCalendarEvent",
      () =>
        CalendarEventService.hardDeleteCalendarEvent(mine.event.id, mine.org.id, other.owner.id),
    ],
  ])("%s는 비멤버를 거부한다", async (_name, run) => {
    await expectRejectedWithoutChange(run, NOT_MEMBER);
  });

  describe("조회", () => {
    it("멤버는 밴드의 일정만 조회할 수 있다", async () => {
      const { getAllCalendarEvents, getCalendarEventById } = CalendarEventService;
      const event = await getCalendarEventById(mine.event.id, mine.org.id, member.id);
      expect(event).toMatchObject({ id: mine.event.id, title: "합주" });
      expect(await getAllCalendarEvents(mine.org.id, member.id)).toEqual([event]);
      await expect(getCalendarEventById(other.event.id, mine.org.id, member.id)).rejects.toThrow(
        "Invalid calendar event response from DB",
      );
    });

    it("월별 조회는 그 달에 걸친 일정을 모두 포함한다", async () => {
      const spanning = await createEvent(mine.org.id, {
        startDate: new Date("2026-03-25T00:00:00.000Z"),
        endDate: new Date("2026-04-05T00:00:00.000Z"),
      });
      expect(await idsInMonth(2026, 2)).toEqual([]);
      expect(await idsInMonth(2026, 3)).toEqual([mine.event.id, spanning.id]);
      expect(await idsInMonth(2026, 4)).toEqual([spanning.id]);
    });

    // 월의 경계를 서버 시간대로 계산한다. 배포 이미지에는 시간대 설정이 없어 UTC다.
    it("[현재 동작] UTC 서버에서는 한국 시간 1일 오전 9시 전에 끝나는 일정이 전달에 포함된다", async () => {
      vi.stubEnv("TZ", "UTC");
      const event = await createEvent(mine.org.id, {
        startDate: new Date("2026-07-01T07:00:00+09:00"),
        endDate: new Date("2026-07-01T08:00:00+09:00"),
      });
      expect(await idsInMonth(2026, 7)).toEqual([]);
      expect(await idsInMonth(2026, 6)).toEqual([event.id]);
    });
  });

  describe("createCalendarEvent", () => {
    const create = (data: typeof input) =>
      CalendarEventService.createCalendarEvent(data, mine.org.id, member.id);

    it("멤버가 일정을 만든다", async () => {
      const event = await create(input);
      expect(event).toMatchObject(input);
      expect(await findEvent(event.id)).toMatchObject({ ...input, orgId: mine.org.id });
    });

    // #201
    it("[현재 동작] 종료가 시작보다 빠른 일정도 만들 수 있다", async () => {
      await expect(
        create({ ...input, startDate: input.endDate, endDate: input.startDate }),
      ).resolves.toMatchObject({ startDate: input.endDate, endDate: input.startDate });
    });

    it("[현재 동작] 빈 제목은 저장된 뒤에야 실패하고, 이후 일정 목록 전체가 실패한다", async () => {
      await expect(create({ ...input, title: "" })).rejects.toThrow(
        "Invalid calendar event response from DB",
      );
      expect(await prisma.calendarEvent.count({ where: { title: "" } })).toBe(1);
      await expect(
        CalendarEventService.getAllCalendarEvents(mine.org.id, member.id),
      ).rejects.toThrow("Invalid calendar event responses from DB");
      await expect(idsInMonth(2026, 8)).rejects.toThrow("Invalid calendar event responses from DB");
    });
  });

  describe("updateCalendarEvent", () => {
    it("멤버가 일부 필드만 바꾼다", async () => {
      expect(await update({ title: "변경" })).toMatchObject({ title: "변경", location: "합주실" });
      expect(await findEvent(mine.event.id)).toMatchObject({ title: "변경", location: "합주실" });
    });

    it("잘못된 입력은 저장하지 않는다", async () => {
      await expectRejectedWithoutChange(
        () => update({ title: "" }),
        "Invalid calendar event input",
      );
    });

    // #201
    it("[현재 동작] 종료를 시작보다 빠르게 수정할 수 있다", async () => {
      const endDate = new Date("2026-03-01T00:00:00.000Z");
      await expect(update({ endDate })).resolves.toMatchObject({ endDate });
    });

    it("다른 밴드의 일정은 수정할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => update({ title: "침범" }, other.event.id),
        "not found in this org",
      );
    });
  });

  it("hardDeleteCalendarEvent는 밴드의 일정만 삭제한다", async () => {
    const { hardDeleteCalendarEvent } = CalendarEventService;
    await expectRejectedWithoutChange(
      () => hardDeleteCalendarEvent(other.event.id, mine.org.id, member.id),
      "not found in this org",
    );
    await hardDeleteCalendarEvent(mine.event.id, mine.org.id, member.id);
    expect((await prisma.calendarEvent.findMany()).map((e) => e.id)).toEqual([other.event.id]);
  });
});
