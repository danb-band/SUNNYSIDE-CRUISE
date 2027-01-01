import { Suspense } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { CalendarPageClient } from "@/components/calendar/CalendarPageClient";
import { CalendarPageSkeleton } from "@/components/calendar/CalendarPageSkeleton";
import CalendarEventService from "@features/calendar/service";
import { calendarEventKeys } from "@features/calendar/queries/keys";
import type { CalendarEvent } from "@features/calendar/schema";
import { getRsvpAttendeesAction, getUserRsvpStatusAction } from "@features/rsvp/actions";
import { rsvpKeys } from "@features/rsvp/queries/keys";
import { getSongsByEventAction } from "@features/eventSong/actions";
import { eventSongKeys } from "@features/eventSong/queries/keys";
import { getOrgBySlugAction } from "@features/org/actions";
import { getQueryClient } from "@libs/react-query/getQueryClient";
import { CALENDAR_CACHE_TAG } from "@libs/cache/calendar";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@libs/supabase/auth";

interface CalendarPageProps {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

async function getCachedCalendarEvents(year: number, month: number, orgId: string, userId: string) {
  "use cache";
  cacheTag(`${CALENDAR_CACHE_TAG}-${orgId}`);
  cacheLife("max");
  return CalendarEventService.getCalendarEventsByMonth(year, month, orgId, userId);
}

async function CalendarDataFetch({ params, searchParams }: CalendarPageProps) {
  const { orgSlug } = await params;
  const org = await getOrgBySlugAction(orgSlug).catch(() => null);
  if (!org) notFound();
  const user = await getCurrentUser();

  const resolvedSearchParams = await searchParams;
  const dateParam =
    typeof resolvedSearchParams.date === "string" ? resolvedSearchParams.date : undefined;

  // 서버 시간대와 관계없이 한국 날짜를 YYYY-MM-DD로 구한다.
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  let targetDate = new Date(dateParam ?? today);
  if (isNaN(targetDate.getTime())) {
    targetDate = new Date(today);
  }

  const year = targetDate.getFullYear();
  const month = targetDate.getMonth() + 1;

  const queryClient = getQueryClient();
  await queryClient.prefetchQuery({
    queryKey: calendarEventKeys.lists(org.id, year, month),
    queryFn: () => getCachedCalendarEvents(year, month, org.id, user.id),
  });

  const events =
    queryClient.getQueryData<CalendarEvent[]>(calendarEventKeys.lists(org.id, year, month)) ?? [];
  await Promise.all(
    events.flatMap((event) => [
      queryClient.prefetchQuery({
        queryKey: rsvpKeys.byEvent(org.id, event.id),
        queryFn: () => getRsvpAttendeesAction(event.id, org.id),
      }),
      queryClient.prefetchQuery({
        queryKey: rsvpKeys.byUser(org.id, event.id),
        queryFn: () => getUserRsvpStatusAction(event.id, org.id),
      }),
      queryClient.prefetchQuery({
        queryKey: eventSongKeys.byEvent(org.id, event.id),
        queryFn: () => getSongsByEventAction(event.id, org.id),
      }),
    ]),
  );

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <CalendarPageClient today={today} />
    </HydrationBoundary>
  );
}

export default async function OrgCalendarPage(props: CalendarPageProps) {
  return (
    <Suspense fallback={<CalendarPageSkeleton />}>
      <CalendarDataFetch params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
