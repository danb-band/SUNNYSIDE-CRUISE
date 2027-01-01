import { expect } from "vitest";
import { prisma } from "@libs/prisma/client";
import { TEST_DATABASE_NAME } from "../setup/constants";

/** 모든 데이터를 비운다. 테스트 DB가 아니면 아무것도 지우지 않고 중단한다. */
export async function resetDb() {
  const [{ name }] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (name !== TEST_DATABASE_NAME) throw new Error(`Refusing to reset non-test database: ${name}`);

  await prisma.$executeRaw`TRUNCATE auth.users, profiles, org, season, calendar_event CASCADE`;
}

const dumpDb = () =>
  Promise.all([
    prisma.org.findMany({ orderBy: { id: "asc" } }),
    prisma.orgMember.findMany({ orderBy: { id: "asc" } }),
    prisma.orgInvitation.findMany({ orderBy: { id: "asc" } }),
    prisma.profile.findMany({ orderBy: { id: "asc" } }),
    prisma.season.findMany({ orderBy: { id: "asc" } }),
    prisma.song.findMany({ orderBy: { id: "asc" } }),
    prisma.player.findMany({ orderBy: { id: "asc" } }),
    prisma.comment.findMany({ orderBy: { id: "asc" } }),
    prisma.songLike.findMany({ orderBy: { id: "asc" } }),
    prisma.calendarEvent.findMany({ orderBy: { id: "asc" } }),
    prisma.calendarEventRsvp.findMany({ orderBy: { id: "asc" } }),
    prisma.calendarEventSong.findMany({ orderBy: { id: "asc" } }),
  ]);

/** 호출이 해당 메시지로 실패하고, 모든 테이블이 호출 전과 같은지 확인한다. */
export async function expectRejectedWithoutChange(run: () => Promise<unknown>, message: string) {
  const before = await dumpDb();
  await expect(run()).rejects.toThrow(message);
  expect(await dumpDb()).toEqual(before);
}
