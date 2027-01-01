import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import SongLikeRepository from "@features/songLike/repository";
import { resetDb } from "../helpers/db";
import {
  type Band,
  createBand,
  createMember,
  createSong,
  createUser,
  PAST,
} from "../helpers/factories";

const likeCount = async (id: string) =>
  (await prisma.song.findUniqueOrThrow({ where: { id } })).likeCount;

describe("SongLikeRepository", () => {
  let mine: Band;
  let other: Band;

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
  });

  const like = (songId: string, userId: string) =>
    prisma.songLike.create({ data: { songId, userId } });

  describe("getLikeBySongAndUser", () => {
    it("해당 곡에 대한 본인의 좋아요만 반환한다", async () => {
      const member = await createUser();
      await createMember(mine.org.id, member.id);
      const { id } = await like(mine.song.id, mine.owner.id);
      const { getLikeBySongAndUser } = SongLikeRepository;

      expect(await getLikeBySongAndUser(mine.song.id, mine.owner.id, mine.org.id)).toMatchObject({
        id,
      });
      expect(await getLikeBySongAndUser(mine.song.id, member.id, mine.org.id)).toBeNull();
      const sibling = await createSong(mine.season.id, mine.owner.id);
      expect(await getLikeBySongAndUser(sibling.id, mine.owner.id, mine.org.id)).toBeNull();
    });

    it("다른 밴드의 곡과 삭제된 곡의 좋아요는 null이다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      for (const songId of [other.song.id, deleted.id]) {
        await like(songId, mine.owner.id);
        expect(
          await SongLikeRepository.getLikeBySongAndUser(songId, mine.owner.id, mine.org.id),
        ).toBeNull();
      }
    });
  });

  describe("createLike", () => {
    it("좋아요를 만들면 DB 트리거가 likeCount를 1 올린다", async () => {
      await SongLikeRepository.createLike(mine.song.id, mine.owner.id, mine.org.id);
      expect(await likeCount(mine.song.id)).toBe(1);
      expect(await likeCount(other.song.id)).toBe(0);
    });

    it("같은 곡에 두 번 누르면 거부되고 likeCount도 그대로다", async () => {
      await SongLikeRepository.createLike(mine.song.id, mine.owner.id, mine.org.id);
      await expect(
        SongLikeRepository.createLike(mine.song.id, mine.owner.id, mine.org.id),
      ).rejects.toMatchObject({ code: "P2002" });
      expect(await likeCount(mine.song.id)).toBe(1);
    });

    it("다른 밴드의 곡과 삭제된 곡에는 누르지 못한다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      for (const songId of [other.song.id, deleted.id]) {
        await expect(
          SongLikeRepository.createLike(songId, mine.owner.id, mine.org.id),
        ).rejects.toThrow("Song not found in org");
      }
      expect(await prisma.songLike.count()).toBe(0);
    });
  });

  describe("deleteLike", () => {
    it("해당 곡에 대한 본인의 좋아요만 지우고 likeCount를 1 내린다", async () => {
      const member = await createUser();
      const sibling = await createSong(mine.season.id, mine.owner.id);
      await like(mine.song.id, mine.owner.id);
      const memberLike = await like(mine.song.id, member.id);
      const siblingLike = await like(sibling.id, mine.owner.id);

      const result = await SongLikeRepository.deleteLike(mine.song.id, mine.owner.id, mine.org.id);

      expect(result.count).toBe(1);
      expect(await likeCount(mine.song.id)).toBe(1);
      expect(await likeCount(sibling.id)).toBe(1);
      const left = await prisma.songLike.findMany();
      expect(left.map((l) => l.id).sort()).toEqual([memberLike.id, siblingLike.id].sort());
    });

    it("다른 밴드의 곡과 삭제된 곡의 좋아요는 지우지 않는다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      for (const songId of [other.song.id, deleted.id]) {
        await like(songId, mine.owner.id);
        expect(await SongLikeRepository.deleteLike(songId, mine.owner.id, mine.org.id)).toEqual({
          count: 0,
        });
      }
      expect(await prisma.songLike.count()).toBe(2);
    });
  });

  it("생성과 삭제는 likeCount까지 전달받은 트랜잭션과 함께 롤백된다", async () => {
    await like(other.song.id, other.owner.id);
    await expect(
      prisma.$transaction(async (tx) => {
        await SongLikeRepository.createLike(mine.song.id, mine.owner.id, mine.org.id, tx);
        await SongLikeRepository.deleteLike(other.song.id, other.owner.id, other.org.id, tx);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await likeCount(mine.song.id)).toBe(0);
    expect(await likeCount(other.song.id)).toBe(1);
  });
});
