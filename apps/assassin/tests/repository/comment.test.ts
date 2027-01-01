import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import CommentRepository from "@features/comment/repository";
import { resetDb } from "../helpers/db";
import {
  at,
  type Band,
  createBand,
  createComment,
  createSeason,
  createSong,
  PAST,
} from "../helpers/factories";

const findComment = (id: string) => prisma.comment.findUnique({ where: { id } });
const remainingIds = async () => (await prisma.comment.findMany()).map((c) => c.id).sort();

describe("CommentRepository", () => {
  let mine: Band;
  let other: Band;
  let myComment: { id: string };
  let otherComment: { id: string };

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    myComment = await createComment(mine.song.id, mine.owner.id, { createdAt: at(1) });
    otherComment = await createComment(other.song.id, other.owner.id);
  });

  describe("getCommentById", () => {
    it("프로필을 포함해 반환한다", async () => {
      expect(await CommentRepository.getCommentById(myComment.id, mine.org.id)).toMatchObject({
        id: myComment.id,
        content: "댓글",
        profile: { id: mine.owner.id, name: "오너" },
      });
    });

    it("다른 밴드의 댓글과 삭제된 댓글은 null이다", async () => {
      const deleted = await createComment(mine.song.id, mine.owner.id, { deletedAt: PAST });
      expect(await CommentRepository.getCommentById(otherComment.id, mine.org.id)).toBeNull();
      expect(await CommentRepository.getCommentById(deleted.id, mine.org.id)).toBeNull();
    });
  });

  describe("getCommentsBySongId", () => {
    it("해당 곡의 삭제되지 않은 댓글만 반환한다", async () => {
      const second = await createComment(mine.song.id, mine.owner.id);
      await createComment(mine.song.id, mine.owner.id, { deletedAt: PAST });

      const comments = await CommentRepository.getCommentsBySongId(mine.song.id, mine.org.id);

      // 정렬을 보장하지 않으므로 순서는 비교하지 않는다.
      expect(comments.map((c) => c.id).sort()).toEqual([myComment.id, second.id].sort());
      expect(comments[0].profile.id).toBe(mine.owner.id);
    });

    it("다른 밴드의 곡이면 빈 배열이다", async () => {
      expect(await CommentRepository.getCommentsBySongId(other.song.id, mine.org.id)).toEqual([]);
    });
  });

  describe("getCommentsBySongIdPaginated", () => {
    it("최신순으로, 다음 페이지가 있는지 알 수 있게 limit보다 하나 더 반환한다", async () => {
      const second = await createComment(mine.song.id, mine.owner.id, { createdAt: at(2) });
      const third = await createComment(mine.song.id, mine.owner.id, { createdAt: at(3) });
      const fourth = await createComment(mine.song.id, mine.owner.id, { createdAt: at(4) });
      const page = (cursor?: string) =>
        CommentRepository.getCommentsBySongIdPaginated(mine.song.id, mine.org.id, 2, cursor);

      expect((await page()).map((c) => c.id)).toEqual([fourth.id, third.id, second.id]);
      // 커서 자신은 제외하고 그다음 댓글부터 반환한다.
      expect((await page(third.id)).map((c) => c.id)).toEqual([second.id, myComment.id]);
      expect(await page(myComment.id)).toEqual([]);
    });

    it("삭제된 댓글과 다른 밴드의 댓글은 제외한다", async () => {
      await createComment(mine.song.id, mine.owner.id, { deletedAt: PAST });
      const own = await CommentRepository.getCommentsBySongIdPaginated(
        mine.song.id,
        mine.org.id,
        10,
      );
      const foreign = await CommentRepository.getCommentsBySongIdPaginated(
        other.song.id,
        mine.org.id,
        10,
      );
      expect(own.map((c) => c.id)).toEqual([myComment.id]);
      expect(own[0].profile.id).toBe(mine.owner.id);
      expect(foreign).toEqual([]);
    });
  });

  describe("createComment", () => {
    it("댓글을 저장하고 프로필과 함께 반환한다", async () => {
      const input = { songId: mine.song.id, userId: mine.owner.id, content: "새 댓글" };
      const created = await CommentRepository.createComment(input, mine.org.id);
      expect(created).toMatchObject({ ...input, profile: { id: mine.owner.id } });
      expect(await findComment(created.id)).toMatchObject(input);
    });

    it("다른 밴드의 곡과 삭제된 곡에는 작성하지 못한다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      for (const songId of [other.song.id, deleted.id]) {
        await expect(
          CommentRepository.createComment(
            { songId, userId: mine.owner.id, content: "침범" },
            mine.org.id,
          ),
        ).rejects.toThrow("Song not found in org");
      }
      expect(await prisma.comment.count()).toBe(2);
    });
  });

  describe("updateComment", () => {
    it("내용을 바꾼다", async () => {
      expect(
        await CommentRepository.updateComment(myComment.id, mine.org.id, { content: "수정" }),
      ).toMatchObject({
        content: "수정",
        songId: mine.song.id,
        profile: { id: mine.owner.id },
      });
    });

    it("다른 밴드의 댓글과 삭제된 댓글은 바꾸지 못한다", async () => {
      const deleted = await createComment(mine.song.id, mine.owner.id, { deletedAt: PAST });
      for (const id of [otherComment.id, deleted.id]) {
        await expect(
          CommentRepository.updateComment(id, mine.org.id, { content: "침범" }),
        ).rejects.toThrow("Comment not found in org");
        expect(await findComment(id)).toMatchObject({ content: "댓글" });
      }
    });

    it("[현재 동작] 옮길 곡이 어느 밴드의 것인지 확인하지 않는다", async () => {
      const updated = await CommentRepository.updateComment(myComment.id, mine.org.id, {
        songId: other.song.id,
      });
      expect(updated.songId).toBe(other.song.id);
    });

    it("수정하면 updatedAt을 갱신한다", async () => {
      const comment = await createComment(mine.song.id, mine.owner.id, { updatedAt: PAST });
      const updated = await CommentRepository.updateComment(comment.id, mine.org.id, {
        content: "수정",
      });
      expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    });
  });

  describe("soft delete", () => {
    it("softDeleteComment는 행을 남기고 deletedAt을 기록하며, 이미 삭제된 것은 그대로 둔다", async () => {
      const deleted = await createComment(mine.song.id, mine.owner.id, { deletedAt: PAST });

      const sibling = await createComment(mine.song.id, mine.owner.id);

      await CommentRepository.softDeleteComment(myComment.id, mine.org.id);
      await CommentRepository.softDeleteComment(deleted.id, mine.org.id);

      expect((await findComment(myComment.id))?.deletedAt).toBeInstanceOf(Date);
      expect((await findComment(deleted.id))?.deletedAt).toEqual(PAST);
      expect((await findComment(sibling.id))?.deletedAt).toBeNull();
    });

    it("softDeleteCommentsBySongId는 해당 곡의 댓글만 삭제 처리한다", async () => {
      const anotherSong = await createSong(mine.season.id, mine.owner.id);
      const kept = await createComment(anotherSong.id, mine.owner.id);

      await CommentRepository.softDeleteCommentsBySongId(mine.song.id, mine.org.id);

      expect((await findComment(myComment.id))?.deletedAt).toBeInstanceOf(Date);
      expect((await findComment(kept.id))?.deletedAt).toBeNull();
    });

    it("[현재 동작] softDeleteCommentsBySongId는 이미 삭제된 댓글의 deletedAt도 덮어쓴다", async () => {
      const deleted = await createComment(mine.song.id, mine.owner.id, { deletedAt: PAST });
      await CommentRepository.softDeleteCommentsBySongId(mine.song.id, mine.org.id);
      expect((await findComment(deleted.id))?.deletedAt).not.toEqual(PAST);
    });

    it("다른 밴드의 댓글은 오류 없이 무시한다", async () => {
      await CommentRepository.softDeleteComment(otherComment.id, mine.org.id);
      await CommentRepository.softDeleteCommentsBySongId(other.song.id, mine.org.id);
      expect((await findComment(otherComment.id))?.deletedAt).toBeNull();
    });
  });

  describe("hard delete", () => {
    it("hardDeleteComment는 대상만 지운다", async () => {
      const kept = await createComment(mine.song.id, mine.owner.id);
      await CommentRepository.hardDeleteComment(myComment.id, mine.org.id);
      expect(await remainingIds()).toEqual([kept.id, otherComment.id].sort());
    });

    it("곡, 시즌, 밴드 범위에 맞는 댓글만 지운다", async () => {
      const { org, season, owner } = mine;
      const sameSeasonSong = await createSong(season.id, owner.id);
      const otherSeasonSong = await createSong((await createSeason(org.id)).id, owner.id);
      const sameSeason = await createComment(sameSeasonSong.id, owner.id);
      const otherSeason = await createComment(otherSeasonSong.id, owner.id);

      await CommentRepository.hardDeleteCommentsBySongId(mine.song.id, org.id);
      expect(await remainingIds()).toEqual([sameSeason.id, otherSeason.id, otherComment.id].sort());

      await CommentRepository.hardDeleteCommentsBySeasonId(season.id, org.id);
      expect(await remainingIds()).toEqual([otherSeason.id, otherComment.id].sort());

      await CommentRepository.hardDeleteCommentsByOrgId(org.id);
      expect(await remainingIds()).toEqual([otherComment.id]);
    });

    it("다른 밴드의 댓글은 오류 없이 무시한다", async () => {
      await CommentRepository.hardDeleteComment(otherComment.id, mine.org.id);
      await CommentRepository.hardDeleteCommentsBySongId(other.song.id, mine.org.id);
      await CommentRepository.hardDeleteCommentsBySeasonId(other.season.id, mine.org.id);
      expect(await findComment(otherComment.id)).not.toBeNull();
    });
  });

  it.each([
    ["softDeleteComment", () => [myComment.id, mine.org.id]],
    ["softDeleteCommentsBySongId", () => [mine.song.id, mine.org.id]],
    ["hardDeleteComment", () => [myComment.id, mine.org.id]],
    ["hardDeleteCommentsBySongId", () => [mine.song.id, mine.org.id]],
    ["hardDeleteCommentsBySeasonId", () => [mine.season.id, mine.org.id]],
  ] as const)("%s는 전달받은 트랜잭션과 함께 롤백된다", async (method, args) => {
    const [id, orgId] = args();
    await expect(
      prisma.$transaction(async (tx) => {
        await CommentRepository[method](id, orgId, tx);
        expect(await tx.comment.count({ where: { deletedAt: null } })).toBe(1);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await prisma.comment.count({ where: { deletedAt: null } })).toBe(2);
  });

  it("hardDeleteCommentsByOrgId는 전달받은 트랜잭션과 함께 롤백된다", async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await CommentRepository.hardDeleteCommentsByOrgId(mine.org.id, tx);
        expect(await tx.comment.count()).toBe(1);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await prisma.comment.count()).toBe(2);
  });
});
