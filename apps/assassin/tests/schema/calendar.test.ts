import { describe, expect, it } from "vitest";
import {
  calendarEventSchema,
  createCalendarEventSchema,
  updateCalendarEventSchema,
} from "@features/calendar/schema";
import { dbFields, invalidFields } from "../helpers/schema";

const input = {
  title: "합주",
  location: "합주실",
  startDate: new Date("2026-03-10T10:00:00.000Z"),
  endDate: new Date("2026-03-10T12:00:00.000Z"),
};

describe("calendar schema", () => {
  it("빈 제목, 빈 장소, 문자열 날짜를 거부한다", () => {
    expect(invalidFields(createCalendarEventSchema, input)).toEqual([]);
    expect(
      invalidFields(createCalendarEventSchema, {
        title: "",
        location: "",
        startDate: "2026-03-10",
        endDate: null,
      }),
    ).toEqual(["endDate", "location", "startDate", "title"]);
  });

  it("[현재 동작] 종료가 시작보다 빨라도 통과한다", () => {
    const reversed = { ...input, startDate: input.endDate, endDate: input.startDate };
    expect(invalidFields(createCalendarEventSchema, reversed)).toEqual([]);
    expect(invalidFields(updateCalendarEventSchema, reversed)).toEqual([]);
  });

  it("수정은 일부 필드만 받는다", () => {
    expect(updateCalendarEventSchema.parse({ title: "변경" })).toEqual({ title: "변경" });
    expect(invalidFields(updateCalendarEventSchema, { title: "" })).toEqual(["title"]);
  });

  it("DB 응답은 공통 필드까지 있어야 한다", () => {
    expect(invalidFields(calendarEventSchema, { ...input, ...dbFields })).toEqual([]);
    expect(invalidFields(calendarEventSchema, input)).toEqual(["createdAt", "id", "updatedAt"]);
  });
});
