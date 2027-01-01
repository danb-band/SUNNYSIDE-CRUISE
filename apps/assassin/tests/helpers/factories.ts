import { randomUUID } from "node:crypto";
import { prisma } from "@libs/prisma/client";
import type { Prisma } from "@generated/prisma/client";

/** updatedAt이 바뀌는지 확인할 때 쓰는 과거 시각 */
export const PAST = new Date("2026-01-01T00:00:00.000Z");

/** n분째 시각. 생성 순서와 정렬 순서를 구분할 때 쓴다. */
export const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));

/** 가입 흐름처럼 auth.users에 넣고, 프로필은 DB 트리거가 만들게 한다. */
export async function createUser(name = "멤버") {
  const id = randomUUID();
  const email = `${id}@test.local`;
  await prisma.$executeRaw`
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (${id}::uuid, ${email}, jsonb_build_object('name', ${name}::text))
  `;
  return { id, email, name };
}

export const createOrg = (data: Partial<Prisma.OrgUncheckedCreateInput> = {}) =>
  prisma.org.create({ data: { name: "밴드", slug: `band-${randomUUID()}`, ...data } });

export const createMember = (orgId: string, userId: string, role: "OWNER" | "MEMBER" = "MEMBER") =>
  prisma.orgMember.create({ data: { orgId, userId, role } });

export const createSeason = (
  orgId: string,
  data: Partial<Prisma.SeasonUncheckedCreateInput> = {},
) =>
  prisma.season.create({
    data: { name: "시즌", sortOrder: 1, isArchived: false, orgId, ...data },
  });

export const createSong = (
  seasonId: string,
  userId: string,
  data: Partial<Prisma.SongUncheckedCreateInput> = {},
) =>
  prisma.song.create({
    data: {
      name: "곡",
      artist: "아티스트",
      description: "",
      youtubeUrl: "https://youtu.be/test",
      sortOrder: 1,
      seasonId,
      userId,
      ...data,
    },
  });

export const createPlayer = (
  songId: string,
  userId: string,
  data: Partial<Prisma.PlayerUncheckedCreateInput> = {},
) => prisma.player.create({ data: { instrument: "GUITAR", songId, userId, ...data } });

export const createComment = (
  songId: string,
  userId: string,
  data: Partial<Prisma.CommentUncheckedCreateInput> = {},
) => prisma.comment.create({ data: { content: "댓글", songId, userId, ...data } });

export const createEvent = (
  orgId: string,
  data: Partial<Prisma.CalendarEventUncheckedCreateInput> = {},
) =>
  prisma.calendarEvent.create({
    data: {
      title: "합주",
      location: "합주실",
      startDate: new Date("2026-03-10T10:00:00.000Z"),
      endDate: new Date("2026-03-10T12:00:00.000Z"),
      orgId,
      ...data,
    },
  });

/** OWNER, 시즌, 곡, 일정이 하나씩 있는 밴드. 두 번 호출해 밴드 간 격리를 확인한다. */
export async function createBand() {
  const owner = await createUser("오너");
  const org = await createOrg();
  await createMember(org.id, owner.id, "OWNER");
  const season = await createSeason(org.id);
  const song = await createSong(season.id, owner.id);
  const event = await createEvent(org.id);
  return { owner, org, season, song, event };
}

export type Band = Awaited<ReturnType<typeof createBand>>;

/** 밴드에 일반 멤버를 추가한다. */
export async function joinBand(band: Band, role: "OWNER" | "MEMBER" = "MEMBER") {
  const user = await createUser();
  await createMember(band.org.id, user.id, role);
  return user;
}
