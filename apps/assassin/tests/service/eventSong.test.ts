import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import EventSongService from "@features/eventSong/service";
import SongService from "@features/song/service";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import { type Band, createBand, joinBand } from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";

describe("EventSongService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string };

  const add = (userId: string, eventId = mine.event.id, songId = mine.song.id) =>
    EventSongService.addSongToEvent({ eventId, songId }, mine.org.id, userId);
  const list = (userId: string, eventId = mine.event.id) =>
    EventSongService.getSongsByEvent(eventId, mine.org.id, userId);

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
  });

  it("비멤버는 일정의 곡을 조회, 추가, 제거할 수 없다", async () => {
    const link = await add(member.id);
    const outsider = other.owner.id;
    await expectRejectedWithoutChange(() => list(outsider), NOT_MEMBER);
    await expectRejectedWithoutChange(() => add(outsider), NOT_MEMBER);
    await expectRejectedWithoutChange(
      () => EventSongService.removeSongFromEvent(link.id, mine.org.id, outsider),
      NOT_MEMBER,
    );
  });

  it("멤버는 곡을 추가하고, 조회하고, 제거할 수 있다", async () => {
    const link = await add(member.id);
    expect(link.song).toEqual({ id: mine.song.id, name: "곡", artist: "아티스트" });
    expect(await list(member.id)).toEqual([link]);

    await EventSongService.removeSongFromEvent(link.id, mine.org.id, member.id);
    expect(await list(member.id)).toEqual([]);
  });

  it("시즌 보드에서 삭제한 곡도 일정에는 계속 보인다", async () => {
    const link = await add(member.id);
    await SongService.softDeleteSong(mine.song.id, mine.org.id, member.id);
    expect(await list(member.id)).toEqual([link]);
  });

  it("같은 곡을 두 번 추가할 수 없다", async () => {
    await add(member.id);
    await expect(add(member.id)).rejects.toMatchObject({ code: "P2002" });
    expect(await prisma.calendarEventSong.count()).toBe(1);
  });

  it("다른 밴드의 일정이나 곡은 연결할 수 없다", async () => {
    await expectRejectedWithoutChange(
      () => add(member.id, other.event.id),
      "Event not found in org",
    );
    await expectRejectedWithoutChange(
      () => add(member.id, mine.event.id, other.song.id),
      "Song not found in org",
    );
  });

  it("다른 밴드의 연결은 보이지 않고, 제거 요청은 오류 없이 무시한다", async () => {
    const foreign = await prisma.calendarEventSong.create({
      data: { eventId: other.event.id, songId: other.song.id },
    });
    expect(await list(member.id, other.event.id)).toEqual([]);
    await EventSongService.removeSongFromEvent(foreign.id, mine.org.id, member.id);
    expect(await prisma.calendarEventSong.count()).toBe(1);
  });
});
