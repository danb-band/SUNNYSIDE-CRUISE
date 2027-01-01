import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import EventSongRepository from "@features/eventSong/repository";
import { resetDb } from "../helpers/db";
import { at, type Band, createBand, createEvent, createSong, PAST } from "../helpers/factories";

describe("EventSongRepository", () => {
  let mine: Band;
  let other: Band;

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
  });

  const link = (eventId: string, songId: string, createdAt?: Date) =>
    prisma.calendarEventSong.create({ data: { eventId, songId, createdAt } });

  describe("getSongsByEventId", () => {
    it("추가한 순서대로, 필요한 곡 필드와 함께 반환한다", async () => {
      const second = await createSong(mine.season.id, mine.owner.id, { name: "두 번째" });
      await link(mine.event.id, second.id, at(2));
      await link(mine.event.id, mine.song.id, at(1));
      await link((await createEvent(mine.org.id)).id, mine.song.id);

      const songs = await EventSongRepository.getSongsByEventId(mine.event.id, mine.org.id);

      expect(songs.map((s) => s.song)).toEqual([
        { id: mine.song.id, name: "곡", artist: "아티스트" },
        { id: second.id, name: "두 번째", artist: "아티스트" },
      ]);
    });

    it("시즌 보드에서 삭제한 곡도 일정에는 계속 표시한다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      await link(mine.event.id, deleted.id);
      const songs = await EventSongRepository.getSongsByEventId(mine.event.id, mine.org.id);
      expect(songs.map((s) => s.songId)).toEqual([deleted.id]);
    });

    it("다른 밴드의 일정이면 빈 배열이다", async () => {
      await link(other.event.id, other.song.id);
      expect(await EventSongRepository.getSongsByEventId(other.event.id, mine.org.id)).toEqual([]);
    });
  });

  describe("addSongToEvent", () => {
    it("일정에 곡을 연결하고, 같은 곡은 한 번만 허용한다", async () => {
      const data = { eventId: mine.event.id, songId: mine.song.id };
      expect(await EventSongRepository.addSongToEvent(data, mine.org.id)).toMatchObject({
        ...data,
        song: { id: mine.song.id, name: "곡", artist: "아티스트" },
      });
      await expect(EventSongRepository.addSongToEvent(data, mine.org.id)).rejects.toMatchObject({
        code: "P2002",
      });
    });

    it("다른 밴드의 일정에는 추가하지 못한다", async () => {
      await expect(
        EventSongRepository.addSongToEvent(
          { eventId: other.event.id, songId: mine.song.id },
          mine.org.id,
        ),
      ).rejects.toThrow("Event not found in org");
    });

    it("다른 밴드의 곡과 삭제된 곡은 추가하지 못한다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      for (const songId of [other.song.id, deleted.id]) {
        await expect(
          EventSongRepository.addSongToEvent({ eventId: mine.event.id, songId }, mine.org.id),
        ).rejects.toThrow("Song not found in org");
      }
      expect(await prisma.calendarEventSong.count()).toBe(0);
    });
  });

  it("removeSongFromEvent는 대상 연결만 지우고, 다른 밴드의 연결은 지우지 않는다", async () => {
    const own = await link(mine.event.id, mine.song.id);
    const sibling = await link((await createEvent(mine.org.id)).id, mine.song.id);
    const foreign = await link(other.event.id, other.song.id);

    expect(await EventSongRepository.removeSongFromEvent(own.id, mine.org.id)).toEqual({
      count: 1,
    });
    expect(await EventSongRepository.removeSongFromEvent(foreign.id, mine.org.id)).toEqual({
      count: 0,
    });
    const left = await prisma.calendarEventSong.findMany();
    expect(left.map((l) => l.id).sort()).toEqual([sibling.id, foreign.id].sort());
    expect(await prisma.song.findUnique({ where: { id: mine.song.id } })).not.toBeNull();
  });
});
