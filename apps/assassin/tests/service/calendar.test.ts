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

    it.each(["UTC", "Asia/Seoul", "America/New_York"])(
      "서버 시간대가 %s여도 월의 경계는 한국 시간이다",
      async (timeZone) => {
        vi.stubEnv("TZ", timeZone);
        const firstDay = await createEvent(mine.org.id, {
          startDate: new Date("2026-07-01T07:00:00+09:00"),
          endDate: new Date("2026-07-01T08:00:00+09:00"),
        });
        const lastDay = await createEvent(mine.org.id, {
          startDate: new Date("2026-12-31T22:00:00+09:00"),
          endDate: new Date("2026-12-31T23:59:00+09:00"),
        });
        expect(await idsInMonth(2026, 6)).toEqual([]);
        expect(await idsInMonth(2026, 7)).toEqual([firstDay.id]);
        expect(await idsInMonth(2026, 12)).toEqual([lastDay.id]);
        expect(await idsInMonth(2027, 1)).toEqual([]);
      },
    );

    it("이미 저장된 역전된 일정이 있어도 목록을 조회할 수 있다", async () => {
      const reversed = await createEvent(mine.org.id, {
        startDate: new Date("2026-03-20T12:00:00.000Z"),
        endDate: new Date("2026-03-20T10:00:00.000Z"),
      });
      const expected = [mine.event.id, reversed.id];
      const all = await CalendarEventService.getAllCalendarEvents(mine.org.id, member.id);
      expect(all.map((event) => event.id)).toEqual(expected);
      expect(await idsInMonth(2026, 3)).toEqual(expected);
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

    it("빈 제목과 종료가 시작보다 빠른 일정은 저장하지 않는다", async () => {
      for (const invalid of [
        { ...input, title: "" },
        { ...input, startDate: input.endDate, endDate: input.startDate },
      ]) {
        await expectRejectedWithoutChange(() => create(invalid), "Invalid calendar event input");
      }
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

    it("시작이나 종료 중 하나만 바꿔도 저장된 나머지 값과 비교해 역전되면 거부한다", async () => {
      const before = new Date("2026-03-01T00:00:00.000Z");
      const after = new Date("2026-03-20T00:00:00.000Z");
      for (const data of [
        { endDate: before },
        { startDate: after },
        { startDate: after, endDate: before },
      ]) {
        await expectRejectedWithoutChange(() => update(data), "Invalid calendar event input");
      }
      expect(await update({ endDate: after })).toMatchObject({ endDate: after });
      expect(await update({ startDate: before })).toMatchObject({ startDate: before });
    });

    it("이미 역전된 일정도 제목을 바꾸거나 기간을 바로잡을 수 있다", async () => {
      const reversed = await createEvent(mine.org.id, {
        startDate: input.endDate,
        endDate: input.startDate,
      });
      expect(await update({ title: "변경" }, reversed.id)).toMatchObject({ title: "변경" });
      const { startDate, endDate } = input;
      expect(await update({ startDate, endDate }, reversed.id)).toMatchObject({
        startDate,
        endDate,
      });
    });

    it("다른 밴드의 일정은 수정할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => update({ title: "침범" }, other.event.id),
        "not found in this org",
      );
      await expectRejectedWithoutChange(
        () => update(input, other.event.id),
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
