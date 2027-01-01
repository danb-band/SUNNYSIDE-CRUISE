import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import SongRepository from "@features/song/repository";
import { resetDb } from "../helpers/db";
import {
  type Band,
  createBand,
  createComment,
  createPlayer,
  createSeason,
  createSong,
  PAST,
} from "../helpers/factories";

const findSong = (id: string) => prisma.song.findUnique({ where: { id } });

describe("SongRepository", () => {
  let mine: Band;
  let other: Band;

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
  });

  describe("getSongByIdInOrg", () => {
    it("밴드의 곡을 반환한다", async () => {
      expect(await SongRepository.getSongByIdInOrg(mine.song.id, mine.org.id)).toMatchObject({
        id: mine.song.id,
        likeCount: 0,
      });
    });

    it("다른 밴드의 곡과 삭제된 곡은 null이다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      expect(await SongRepository.getSongByIdInOrg(other.song.id, mine.org.id)).toBeNull();
      expect(await SongRepository.getSongByIdInOrg(deleted.id, mine.org.id)).toBeNull();
    });
  });

  describe("getSongsBySeasonId", () => {
    it("해당 시즌의 삭제되지 않은 곡만 반환한다", async () => {
      const second = await createSong(mine.season.id, mine.owner.id);
      await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      const otherSeason = await createSeason(mine.org.id);
      await createSong(otherSeason.id, mine.owner.id);

      const songs = await SongRepository.getSongsBySeasonId(mine.season.id, mine.org.id);

      // 정렬을 보장하지 않으므로 순서는 비교하지 않는다.
      expect(songs.map((s) => s.id).sort()).toEqual([mine.song.id, second.id].sort());
    });

    it("다른 밴드의 시즌이면 빈 배열이다", async () => {
      expect(await SongRepository.getSongsBySeasonId(other.season.id, mine.org.id)).toEqual([]);
    });
  });

  describe("getMaxSortOrderBySeasonId", () => {
    it("삭제되지 않은 곡 중 가장 큰 sortOrder를 반환한다", async () => {
      await createSong(mine.season.id, mine.owner.id, { sortOrder: 5 });
      await createSong(mine.season.id, mine.owner.id, { sortOrder: 9, deletedAt: PAST });
      expect(await SongRepository.getMaxSortOrderBySeasonId(mine.season.id, mine.org.id)).toBe(5n);
    });

    it("곡이 없거나 다른 밴드의 시즌이면 null이다", async () => {
      const empty = await createSeason(mine.org.id);
      expect(await SongRepository.getMaxSortOrderBySeasonId(empty.id, mine.org.id)).toBeNull();
      expect(
        await SongRepository.getMaxSortOrderBySeasonId(other.season.id, mine.org.id),
      ).toBeNull();
    });

    it("전달받은 트랜잭션에서 만든 곡도 반영한다", async () => {
      await prisma.$transaction(async (tx) => {
        await SongRepository.createSong(
          {
            name: "새 곡",
            artist: "아티스트",
            description: "",
            youtubeUrl: "https://youtu.be/new",
            sortOrder: 7,
            userId: mine.owner.id,
            seasonId: mine.season.id,
          },
          tx,
        );
        expect(
          await SongRepository.getMaxSortOrderBySeasonId(mine.season.id, mine.org.id, tx),
        ).toBe(7n);
      });
    });
  });

  describe("lockSeasonForUpdate", () => {
    // 다른 연결에서 잠금을 기다리지 않고 바로 시도한다. 이미 잠겨 있으면 실패한다.
    const tryLock = (seasonId: string) =>
      prisma.$queryRaw`SELECT id FROM season WHERE id = ${seasonId}::uuid FOR UPDATE NOWAIT`;

    it("트랜잭션이 끝날 때까지 시즌 행을 잠근다", async () => {
      await prisma.$transaction(async (tx) => {
        await SongRepository.lockSeasonForUpdate(mine.season.id, mine.org.id, tx);
        await expect(tryLock(mine.season.id)).rejects.toThrow("could not obtain lock");
      });
      await expect(tryLock(mine.season.id)).resolves.toHaveLength(1);
    });

    it("다른 밴드의 시즌은 잠그지 않는다", async () => {
      await prisma.$transaction(async (tx) => {
        await SongRepository.lockSeasonForUpdate(other.season.id, mine.org.id, tx);
        await expect(tryLock(other.season.id)).resolves.toHaveLength(1);
      });
    });
  });

  describe("createSong", () => {
    const input = (seasonId: string, userId: string) => ({
      name: "새 곡",
      artist: "아티스트",
      description: "설명",
      youtubeUrl: "https://youtu.be/new",
      sortOrder: 2,
      userId,
      seasonId,
    });

    it("곡을 저장하고 likeCount는 0에서 시작한다", async () => {
      const song = await SongRepository.createSong(input(mine.season.id, mine.owner.id));
      expect(await findSong(song.id)).toMatchObject({
        ...input(mine.season.id, mine.owner.id),
        sortOrder: 2n,
        likeCount: 0,
        deletedAt: null,
      });
    });

    it("전달받은 트랜잭션과 함께 롤백된다", async () => {
      await expect(
        prisma.$transaction(async (tx) => {
          await SongRepository.createSong(input(mine.season.id, mine.owner.id), tx);
          throw new Error("rollback");
        }),
      ).rejects.toThrow("rollback");
      expect(await prisma.song.count({ where: { seasonId: mine.season.id } })).toBe(1);
    });

    it("[현재 동작] orgId를 받지 않아 시즌이 어느 밴드의 것인지 확인하지 않는다", async () => {
      const song = await SongRepository.createSong(input(other.season.id, mine.owner.id));
      expect(song.seasonId).toBe(other.season.id);
    });
  });

  describe("updateSong", () => {
    it("전달한 필드만 바꾼다", async () => {
      const updated = await SongRepository.updateSong(mine.song.id, mine.org.id, {
        name: "개명",
        sortOrder: 8,
      });
      expect(updated).toMatchObject({ name: "개명", sortOrder: 8n, artist: "아티스트" });
    });

    it("모든 필드를 바꿀 수 있다", async () => {
      const season = await createSeason(mine.org.id);
      const input = {
        name: "개명",
        artist: "새 아티스트",
        description: "새 설명",
        youtubeUrl: "https://youtu.be/new",
        seasonId: season.id,
      };
      const updated = await SongRepository.updateSong(mine.song.id, mine.org.id, {
        ...input,
        sortOrder: 9,
      });
      expect(updated).toMatchObject({ ...input, sortOrder: 9n });
    });

    it("다른 밴드의 곡과 삭제된 곡은 바꾸지 못한다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      for (const id of [other.song.id, deleted.id]) {
        await expect(SongRepository.updateSong(id, mine.org.id, { name: "침범" })).rejects.toThrow(
          "Song not found in org",
        );
        expect(await findSong(id)).toMatchObject({ name: "곡" });
      }
    });

    it("[현재 동작] 옮길 시즌이 어느 밴드의 것인지 확인하지 않는다", async () => {
      const updated = await SongRepository.updateSong(mine.song.id, mine.org.id, {
        seasonId: other.season.id,
      });
      expect(updated.seasonId).toBe(other.season.id);
    });

    it("수정하면 updatedAt을 갱신한다", async () => {
      const song = await createSong(mine.season.id, mine.owner.id, { updatedAt: PAST });
      const updated = await SongRepository.updateSong(song.id, mine.org.id, { name: "개명" });
      expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    });
  });

  describe("softDeleteSong", () => {
    it("행을 남기고 대상 곡에만 deletedAt을 기록한다", async () => {
      const sibling = await createSong(mine.season.id, mine.owner.id);
      await SongRepository.softDeleteSong(mine.song.id, mine.org.id);
      expect((await findSong(mine.song.id))?.deletedAt).toBeInstanceOf(Date);
      expect((await findSong(sibling.id))?.deletedAt).toBeNull();
    });

    it("이미 삭제된 곡의 deletedAt은 덮어쓰지 않는다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      await SongRepository.softDeleteSong(deleted.id, mine.org.id);
      expect((await findSong(deleted.id))?.deletedAt).toEqual(PAST);
    });

    it("다른 밴드의 곡은 오류 없이 무시한다", async () => {
      await SongRepository.softDeleteSong(other.song.id, mine.org.id);
      expect((await findSong(other.song.id))?.deletedAt).toBeNull();
    });
  });

  describe("hard delete", () => {
    it("hardDeleteSong은 대상 곡만 좋아요와 일정 연결까지 함께 삭제한다", async () => {
      const sibling = await createSong(mine.season.id, mine.owner.id);
      await prisma.songLike.create({ data: { songId: mine.song.id, userId: mine.owner.id } });
      await prisma.calendarEventSong.create({
        data: { songId: mine.song.id, eventId: mine.event.id },
      });

      await SongRepository.hardDeleteSong(mine.song.id, mine.org.id);

      expect(await findSong(mine.song.id)).toBeNull();
      expect(await findSong(sibling.id)).not.toBeNull();
      expect(await prisma.songLike.count()).toBe(0);
      expect(await prisma.calendarEventSong.count()).toBe(0);
    });

    it("파트나 댓글이 남아 있으면 FK 오류로 실패한다", async () => {
      await createPlayer(mine.song.id, mine.owner.id);
      await expect(SongRepository.hardDeleteSong(mine.song.id, mine.org.id)).rejects.toMatchObject({
        code: "P2003",
      });

      await createComment(other.song.id, other.owner.id);
      await expect(
        SongRepository.hardDeleteSong(other.song.id, other.org.id),
      ).rejects.toMatchObject({ code: "P2003" });
    });

    it("hardDeleteSong과 hardDeleteSongsBySeasonId는 다른 밴드의 곡을 지우지 않는다", async () => {
      await SongRepository.hardDeleteSong(other.song.id, mine.org.id);
      await SongRepository.hardDeleteSongsBySeasonId(other.season.id, mine.org.id);
      expect(await findSong(other.song.id)).not.toBeNull();
    });

    it("hardDeleteSongsBySeasonId는 해당 시즌의 곡만, 이미 soft delete된 것까지 지운다", async () => {
      await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      const otherSeason = await createSeason(mine.org.id);
      const kept = await createSong(otherSeason.id, mine.owner.id);

      await SongRepository.hardDeleteSongsBySeasonId(mine.season.id, mine.org.id);

      const left = await prisma.song.findMany({ where: { season: { orgId: mine.org.id } } });
      expect(left.map((s) => s.id)).toEqual([kept.id]);
    });

    it("hardDeleteSongsByOrgId는 해당 밴드의 모든 곡만 지운다", async () => {
      const otherSeason = await createSeason(mine.org.id);
      await createSong(otherSeason.id, mine.owner.id);

      await SongRepository.hardDeleteSongsByOrgId(mine.org.id);

      expect((await prisma.song.findMany()).map((s) => s.id)).toEqual([other.song.id]);
    });
  });

  it("삭제 함수는 전달받은 트랜잭션과 함께 롤백된다", async () => {
    const { season, org } = mine;
    const a = await createSong(season.id, mine.owner.id);
    await expect(
      prisma.$transaction(async (tx) => {
        await SongRepository.softDeleteSong(a.id, org.id, tx);
        expect((await tx.song.findUnique({ where: { id: a.id } }))?.deletedAt).not.toBeNull();
        await SongRepository.hardDeleteSong(a.id, org.id, tx);
        await SongRepository.hardDeleteSongsBySeasonId(season.id, org.id, tx);
        await SongRepository.hardDeleteSongsByOrgId(other.org.id, tx);
        expect(await tx.song.count()).toBe(0);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await prisma.song.count({ where: { deletedAt: null } })).toBe(3);
  });
});
