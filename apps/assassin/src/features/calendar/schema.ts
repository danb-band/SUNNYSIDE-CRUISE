import { dbSchemaWithoutDeletedAt } from "@libs/prisma/types";
import * as z from "zod";

const calendarEventFields = z.object({
  title: z.string().min(1, "Title required"),
  location: z.string().min(1, "Location required"),
  startDate: z.date(),
  endDate: z.date(),
});

export const isValidPeriod = ({ startDate, endDate }: { startDate: Date; endDate: Date }) =>
  startDate <= endDate;

// refine한 스키마는 partial()과 extend()를 쓸 수 없어 기간 검사는 생성 스키마에만 붙인다.
// 수정은 저장된 값과 비교해야 하므로 service에서, 조회는 기존의 역전된 일정도 읽어야 하므로 검사하지 않는다.
export const createCalendarEventSchema = calendarEventFields.refine(isValidPeriod, {
  path: ["endDate"],
  message: "End date cannot be earlier than start date",
});

export const updateCalendarEventSchema = calendarEventFields.partial();

export const calendarEventSchema = calendarEventFields.extend(dbSchemaWithoutDeletedAt.shape);

export type CalendarEventPayload = z.infer<typeof createCalendarEventSchema>;
export type CalendarEventUpdatePayload = z.infer<typeof updateCalendarEventSchema>;
export type CalendarEvent = z.infer<typeof calendarEventSchema>;
