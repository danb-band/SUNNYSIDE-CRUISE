import CalendarEventRepository from "./repository";
import { assertOrgMember } from "@features/org/service";
import {
  CalendarEvent,
  CalendarEventPayload,
  CalendarEventUpdatePayload,
  calendarEventSchema,
  createCalendarEventSchema,
  isValidPeriod,
  updateCalendarEventSchema,
} from "./schema";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 한국 시간으로 해당 월 1일 0시. 서버 시간대와 무관하다. */
const startOfMonthInKst = (year: number, month: number) =>
  new Date(Date.UTC(year, month - 1, 1) - KST_OFFSET_MS);

const getAllCalendarEvents = async (orgId: string, userId: string): Promise<CalendarEvent[]> => {
  await assertOrgMember(userId, orgId);
  const events = await CalendarEventRepository.getAllCalendarEvents(orgId);
  const parsed = calendarEventSchema.array().safeParse(events);
  if (!parsed.success) throw new Error("Invalid calendar event responses from DB");
  return parsed.data;
};

const getCalendarEventsByMonth = async (
  year: number,
  month: number,
  orgId: string,
  userId: string,
): Promise<CalendarEvent[]> => {
  await assertOrgMember(userId, orgId);
  const start = startOfMonthInKst(year, month);
  const end = new Date(startOfMonthInKst(year, month + 1).getTime() - 1);

  const events = await CalendarEventRepository.getCalendarEventsByDateRange(start, end, orgId);
  const parsed = calendarEventSchema.array().safeParse(events);
  if (!parsed.success) throw new Error("Invalid calendar event responses from DB");
  return parsed.data;
};

const getCalendarEventById = async (
  id: string,
  orgId: string,
  userId: string,
): Promise<CalendarEvent> => {
  await assertOrgMember(userId, orgId);
  const event = await CalendarEventRepository.getCalendarEventById(id, orgId);
  const parsed = calendarEventSchema.safeParse(event);
  if (!parsed.success) throw new Error("Invalid calendar event response from DB");
  return parsed.data;
};

const createCalendarEvent = async (
  input: CalendarEventPayload,
  orgId: string,
  userId: string,
): Promise<CalendarEvent> => {
  await assertOrgMember(userId, orgId);

  const parsedInput = createCalendarEventSchema.safeParse(input);
  if (!parsedInput.success) throw new Error("Invalid calendar event input");

  const result = await CalendarEventRepository.createCalendarEvent({ ...parsedInput.data, orgId });
  const parsed = calendarEventSchema.safeParse(result);
  if (!parsed.success) throw new Error("Invalid calendar event response from DB");
  return parsed.data;
};

const updateCalendarEvent = async (
  id: string,
  orgId: string,
  input: CalendarEventUpdatePayload,
  userId: string,
): Promise<CalendarEvent> => {
  await assertOrgMember(userId, orgId);

  const parsedInput = updateCalendarEventSchema.safeParse(input);
  if (!parsedInput.success) throw new Error("Invalid calendar event input");

  const { startDate, endDate } = parsedInput.data;
  if (startDate || endDate) {
    const existing = await CalendarEventRepository.getCalendarEventById(id, orgId);
    if (!existing) throw new Error(`CalendarEvent with ID ${id} not found in this org.`);

    const period = {
      startDate: startDate ?? existing.startDate,
      endDate: endDate ?? existing.endDate,
    };
    if (!isValidPeriod(period)) throw new Error("Invalid calendar event input");
  }

  const result = await CalendarEventRepository.updateCalendarEvent(id, orgId, parsedInput.data);
  const parsed = calendarEventSchema.safeParse(result);
  if (!parsed.success) throw new Error("Invalid calendar event response from DB");

  return parsed.data;
};

const hardDeleteCalendarEvent = async (
  id: string,
  orgId: string,
  userId: string,
): Promise<void> => {
  await assertOrgMember(userId, orgId);
  await CalendarEventRepository.hardDeleteCalendarEvent(id, orgId);
};

const CalendarEventService = {
  getAllCalendarEvents,
  getCalendarEventsByMonth,
  getCalendarEventById,
  createCalendarEvent,
  updateCalendarEvent,
  hardDeleteCalendarEvent,
};

export default CalendarEventService;
