import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@libs/prisma/client";
import OrgService from "@features/org/service";
import SongRepository from "@features/song/repository";
import SongService from "@features/song/service";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import {
  type Band,
  createBand,
  createComment,
  createPlayer,
  createSeason,
  createSong,
  joinBand,
  PAST,
} from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";
const findSong = (id: string) => prisma.song.findUniqueOrThrow({ where: { id } });

describe("SongService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string };

  const input = (userId: string, seasonId = mine.season.id) => ({
    name: "새 곡",
    artist: "새 아티스트",
    description: "설명",
    youtubeUrl: "https://youtu.be/new",
    sortOrder: 99,
    userId,
    seasonId,
  });

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each<[string, () => Promise<unknown>]>([
    ["assertSongAccess", () => SongService.assertSongAccess(mine.song.id, other.owner.id)],
    [
      "getSongByIdForUser",
      () => SongService.getSongByIdForUser(mine.song.id, mine.org.id, other.owner.id),
    ],
    [
      "getSongByIdInOrg",
      () => SongService.getSongByIdInOrg(mine.song.id, mine.org.id, other.owner.id),
    ],
    [
      "getSongsBySeasonId",
      () => SongService.getSongsBySeasonId(mine.season.id, mine.org.id, other.owner.id),
    ],
    ["createSong", () => SongService.createSong(input(other.owner.id), mine.org.id)],
    [
      "updateSong",
      () => SongService.updateSong(mine.song.id, mine.org.id, { name: "침범" }, other.owner.id),
    ],
    ["softDeleteSong", () => SongService.softDeleteSong(mine.song.id, mine.org.id, other.owner.id)],
  ])("%s는 비멤버를 거부한다", async (_name, run) => {
    await expectRejectedWithoutChange(run, NOT_MEMBER);
  });

  describe("조회", () => {
    it("assertSongAccess는 곡이 속한 밴드의 id를 반환하고, 없거나 삭제된 곡이면 실패한다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      expect(await SongService.assertSongAccess(mine.song.id, member.id)).toBe(mine.org.id);
      for (const id of [deleted.id, randomUUID()]) {
        await expect(SongService.assertSongAccess(id, member.id)).rejects.toThrow(
          `Song with ID ${id} does not exist.`,
        );
      }
    });

    it.each(["getSongByIdForUser", "getSongByIdInOrg"] as const)(
      "%s는 밴드의 곡을 반환하고, 다른 밴드의 곡과 삭제된 곡은 null이다",
      async (method) => {
        const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
        const get = (id: string) => SongService[method](id, mine.org.id, member.id);
        expect(await get(mine.song.id)).toMatchObject({ id: mine.song.id, sortOrder: 1 });
        expect(await get(other.song.id)).toBeNull();
        expect(await get(deleted.id)).toBeNull();
      },
    );

    it("getSongsBySeasonId는 시즌의 곡을 반환하고, 다른 밴드의 시즌이면 실패한다", async () => {
      const songs = await SongService.getSongsBySeasonId(mine.season.id, mine.org.id, member.id);
      expect(songs.map((song) => song.id)).toEqual([mine.song.id]);
      await expect(
        SongService.getSongsBySeasonId(other.season.id, mine.org.id, member.id),
      ).rejects.toThrow("does not exist");
    });
  });

  describe("createSong", () => {
    it("입력한 sortOrder를 무시하고 시즌의 마지막 순서로 추가한다", async () => {
      await createSong(mine.season.id, mine.owner.id, { sortOrder: 5 });
      const song = await SongService.createSong(input(member.id), mine.org.id);
      expect(song).toMatchObject({ ...input(member.id), sortOrder: 6, likeCount: 0 });
      expect(await findSong(song.id)).toMatchObject({ name: "새 곡", sortOrder: 6n });
    });

    it("빈 시즌의 첫 곡은 순서가 1이다", async () => {
      const season = await createSeason(mine.org.id);
      const song = await SongService.createSong(input(member.id, season.id), mine.org.id);
      expect(song.sortOrder).toBe(1);
    });

    it("동시에 추가해도 순서가 겹치지 않는다", async () => {
      const songs = await Promise.all(
        Array.from({ length: 5 }, () => SongService.createSong(input(member.id), mine.org.id)),
      );
      expect(songs.map((song) => song.sortOrder).sort()).toEqual([2, 3, 4, 5, 6]);
    });

    it("다른 밴드의 시즌에는 추가할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => SongService.createSong(input(member.id, other.season.id), mine.org.id),
        "does not exist",
      );
    });

    it("[현재 동작] 잘못된 URL은 저장된 뒤에야 실패하고, 이후 시즌의 곡 목록 전체가 실패한다", async () => {
      await expect(
        SongService.createSong({ ...input(member.id), youtubeUrl: "잘못된 주소" }, mine.org.id),
      ).rejects.toThrow("Invalid song response from DB");

      expect(await prisma.song.count({ where: { youtubeUrl: "잘못된 주소" } })).toBe(1);
      await expect(
        SongService.getSongsBySeasonId(mine.season.id, mine.org.id, member.id),
      ).rejects.toThrow("Invalid song responses from DB");
    });
  });

  describe("updateSong", () => {
    const update = (data: Parameters<typeof SongService.updateSong>[2], id = mine.song.id) =>
      SongService.updateSong(id, mine.org.id, data, member.id);

    it("등록자가 아닌 멤버도 일부 필드만 바꿀 수 있고 등록자는 그대로다", async () => {
      const updated = await update({ name: "개명", sortOrder: 7 });
      const expected = { name: "개명", artist: "아티스트", userId: mine.owner.id };
      expect(updated).toMatchObject({ ...expected, sortOrder: 7 });
      expect(await findSong(mine.song.id)).toMatchObject({ ...expected, sortOrder: 7n });
    });

    it("같은 밴드의 다른 시즌으로 옮길 수 있다", async () => {
      const season = await createSeason(mine.org.id);
      expect(await update({ seasonId: season.id })).toMatchObject({ seasonId: season.id });
    });

    it("다른 밴드의 시즌이나 없는 시즌으로 옮길 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => update({ seasonId: other.season.id }),
        "Cross-org season move is not allowed",
      );
      await expectRejectedWithoutChange(
        () => update({ seasonId: randomUUID() }),
        "Season not found",
      );
    });

    it("잘못된 입력은 저장하지 않는다", async () => {
      await expectRejectedWithoutChange(
        () => update({ youtubeUrl: "잘못된 주소" }),
        "Invalid song input",
      );
    });

    it("[현재 동작] 잘못된 URL로 저장된 곡은 올바른 URL로도 고칠 수 없다", async () => {
      const song = await createSong(mine.season.id, mine.owner.id, { youtubeUrl: "잘못된 주소" });
      await expectRejectedWithoutChange(
        () => update({ youtubeUrl: "https://youtu.be/fixed" }, song.id),
        "Invalid song data",
      );
    });

    it("다른 밴드의 곡과 삭제된 곡은 수정할 수 없다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      for (const id of [other.song.id, deleted.id]) {
        await expectRejectedWithoutChange(() => update({ name: "침범" }, id), "Song not found");
      }
    });
  });

  describe("softDeleteSong", () => {
    it("등록자가 아닌 멤버도 삭제할 수 있고 파트와 댓글도 함께 삭제 처리한다", async () => {
      const player = await createPlayer(mine.song.id, mine.owner.id);
      const comment = await createComment(mine.song.id, mine.owner.id);

      await SongService.softDeleteSong(mine.song.id, mine.org.id, member.id);

      expect((await findSong(mine.song.id)).deletedAt).toBeInstanceOf(Date);
      const where = { deletedAt: { not: null } };
      expect((await prisma.player.findMany({ where })).map((p) => p.id)).toEqual([player.id]);
      expect((await prisma.comment.findMany({ where })).map((c) => c.id)).toEqual([comment.id]);
    });

    it("일정에 연결된 기록은 남긴다", async () => {
      await prisma.calendarEventSong.create({
        data: { eventId: mine.event.id, songId: mine.song.id },
      });
      await SongService.softDeleteSong(mine.song.id, mine.org.id, member.id);
      expect(await prisma.calendarEventSong.count()).toBe(1);
    });

    it("탈퇴한 멤버의 파트가 있어도 삭제할 수 있다", async () => {
      await createPlayer(mine.song.id, member.id);
      await OrgService.leaveOrg(mine.org.id, member.id);
      await SongService.softDeleteSong(mine.song.id, mine.org.id, mine.owner.id);
      expect((await findSong(mine.song.id)).deletedAt).not.toBeNull();
    });

    it("다른 밴드의 곡은 오류 없이 무시한다", async () => {
      await createPlayer(other.song.id, other.owner.id);
      await createComment(other.song.id, other.owner.id);
      await SongService.softDeleteSong(other.song.id, mine.org.id, member.id);
      expect((await findSong(other.song.id)).deletedAt).toBeNull();
      expect(await prisma.player.count({ where: { deletedAt: null } })).toBe(1);
      expect(await prisma.comment.count({ where: { deletedAt: null } })).toBe(1);
    });

    it("마지막 단계에서 실패하면 파트와 댓글 삭제도 되돌린다", async () => {
      await createPlayer(mine.song.id, mine.owner.id);
      await createComment(mine.song.id, mine.owner.id);
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(SongRepository, "softDeleteSong").mockRejectedValueOnce(new Error("fail"));

      await expectRejectedWithoutChange(
        () => SongService.softDeleteSong(mine.song.id, mine.org.id, member.id),
        "Song deletion failed",
      );
    });
  });
});
