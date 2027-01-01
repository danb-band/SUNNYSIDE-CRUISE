import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import CommentService from "@features/comment/service";
import type { CommentUpdatePayload } from "@features/comment/schema";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import {
  at,
  type Band,
  createBand,
  createComment,
  createSong,
  joinBand,
  PAST,
} from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";
const findComment = (id: string) => prisma.comment.findUniqueOrThrow({ where: { id } });

describe("CommentService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string };
  let memberComment: { id: string };
  let otherComment: { id: string };

  const create = (userId: string, songId = mine.song.id, content = "새 댓글") =>
    CommentService.createComment({ songId, userId, content }, userId, mine.org.id);
  const update = (data: CommentUpdatePayload, userId = member.id, id = memberComment.id) =>
    CommentService.updateComment(id, data, userId, mine.org.id);

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
    memberComment = await createComment(mine.song.id, member.id, { createdAt: at(1) });
    otherComment = await createComment(other.song.id, other.owner.id);
  });

  it.each<[string, () => Promise<unknown>]>([
    [
      "getCommentById",
      () => CommentService.getCommentById(memberComment.id, other.owner.id, mine.org.id),
    ],
    [
      "getCommentsBySongId",
      () => CommentService.getCommentsBySongId(mine.song.id, other.owner.id, mine.org.id),
    ],
    [
      "getCommentsBySongIdPaginated",
      () =>
        CommentService.getCommentsBySongIdPaginated(mine.song.id, 10, other.owner.id, mine.org.id),
    ],
    ["createComment", () => create(other.owner.id)],
    ["updateComment", () => update({ content: "침범" }, other.owner.id)],
    [
      "softDeleteComment",
      () => CommentService.softDeleteComment(memberComment.id, other.owner.id, mine.org.id),
    ],
  ])("%s는 비멤버를 거부한다", async (_name, run) => {
    await expectRejectedWithoutChange(run, NOT_MEMBER);
  });

  it("탈퇴한 작성자는 자기 댓글도 수정하거나 삭제할 수 없다", async () => {
    await prisma.orgMember.deleteMany({ where: { userId: member.id } });
    await expectRejectedWithoutChange(() => update({ content: "수정" }), NOT_MEMBER);
    await expectRejectedWithoutChange(
      () => CommentService.softDeleteComment(memberComment.id, member.id, mine.org.id),
      NOT_MEMBER,
    );
  });

  describe("조회", () => {
    it("멤버는 댓글을 작성자 이름과 함께 조회하고 실명은 받지 않는다", async () => {
      const { getCommentById, getCommentsBySongId } = CommentService;
      const comment = await getCommentById(memberComment.id, mine.owner.id, mine.org.id);
      expect(comment.profile).toEqual({ id: member.id, name: "멤버" });
      expect(await getCommentsBySongId(mine.song.id, mine.owner.id, mine.org.id)).toEqual([
        comment,
      ]);
    });

    it("assertCommentExists와 getCommentById는 다른 밴드의 댓글이면 실패한다", async () => {
      const { assertCommentExists, getCommentById } = CommentService;
      await expect(assertCommentExists(memberComment.id, mine.org.id)).resolves.toBeUndefined();
      await expect(assertCommentExists(otherComment.id, mine.org.id)).rejects.toThrow(
        "does not exist",
      );
      await expect(getCommentById(otherComment.id, member.id, mine.org.id)).rejects.toThrow(
        "Invalid comment response from DB",
      );
    });

    it("커서를 따라가면 모든 댓글을 최신순으로 한 번씩 받는다", async () => {
      const ids = [memberComment.id];
      for (const minute of [2, 3, 4]) {
        const comment = await createComment(mine.song.id, member.id, { createdAt: at(minute) });
        ids.unshift(comment.id);
      }
      const page = (cursor?: string) =>
        CommentService.getCommentsBySongIdPaginated(
          mine.song.id,
          2,
          member.id,
          mine.org.id,
          cursor,
        );

      const first = await page();
      expect(first.comments.map((c) => c.id)).toEqual(ids.slice(0, 2));
      expect(first.nextCursor).toBe(ids[1]);

      const second = await page(first.nextCursor!);
      expect(second.comments.map((c) => c.id)).toEqual(ids.slice(2));
      // 남은 댓글이 정확히 limit개면 다음 페이지는 없다.
      expect(second.nextCursor).toBeNull();
    });
  });

  describe("createComment", () => {
    it("멤버가 댓글을 작성한다", async () => {
      const comment = await create(member.id);
      expect(comment).toMatchObject({ content: "새 댓글", userId: member.id });
      expect(await findComment(comment.id)).toMatchObject({ songId: mine.song.id });
    });

    it("다른 사람 이름으로 작성할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () =>
          CommentService.createComment(
            { songId: mine.song.id, userId: mine.owner.id, content: "사칭" },
            member.id,
            mine.org.id,
          ),
        "Unauthorized: invalid comment author",
      );
    });

    it("다른 밴드의 곡에는 작성할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => create(member.id, other.song.id),
        "Song not found in org",
      );
    });

    it("[현재 동작] 빈 내용은 저장된 뒤에야 실패하고, 이후 곡의 댓글 목록 전체가 실패한다", async () => {
      await expect(create(member.id, mine.song.id, "")).rejects.toThrow(
        "Invalid comment response from DB",
      );
      expect(await prisma.comment.count({ where: { content: "" } })).toBe(1);

      const { getCommentsBySongId, getCommentsBySongIdPaginated } = CommentService;
      await expect(getCommentsBySongId(mine.song.id, member.id, mine.org.id)).rejects.toThrow(
        "Invalid comment responses from DB",
      );
      await expect(
        getCommentsBySongIdPaginated(mine.song.id, 10, member.id, mine.org.id),
      ).rejects.toThrow("Invalid paginated comments response from DB");
    });
  });

  describe("updateComment", () => {
    it("작성자가 내용을 바꾼다", async () => {
      expect(await update({ content: "수정" })).toMatchObject({ content: "수정" });
      expect(await findComment(memberComment.id)).toMatchObject({
        content: "수정",
        songId: mine.song.id,
      });
    });

    it("OWNER라도 다른 사람의 댓글은 수정할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => update({ content: "침범" }, mine.owner.id),
        "you can only edit your own comments",
      );
    });

    it("잘못된 입력은 저장하지 않는다", async () => {
      await expectRejectedWithoutChange(() => update({ content: "" }), "Invalid comment input");
    });

    it("같은 밴드의 곡으로만 옮길 수 있다", async () => {
      const song = await createSong(mine.season.id, mine.owner.id);
      expect(await update({ songId: song.id })).toMatchObject({ songId: song.id });
      await expectRejectedWithoutChange(
        () => update({ songId: other.song.id }),
        "Cross-org comment move is not allowed",
      );
    });
  });

  it("작성자만 댓글을 삭제할 수 있다", async () => {
    await expectRejectedWithoutChange(
      () => CommentService.softDeleteComment(memberComment.id, mine.owner.id, mine.org.id),
      "you can only delete your own comments",
    );
    await CommentService.softDeleteComment(memberComment.id, member.id, mine.org.id);
    expect((await findComment(memberComment.id)).deletedAt).toBeInstanceOf(Date);
  });

  it("다른 밴드의 댓글과 삭제된 댓글은 수정하거나 삭제할 수 없다", async () => {
    const deleted = await createComment(mine.song.id, member.id, { deletedAt: PAST });
    for (const id of [otherComment.id, deleted.id]) {
      await expectRejectedWithoutChange(
        () => update({ content: "수정" }, member.id, id),
        "Comment not found",
      );
      await expectRejectedWithoutChange(
        () => CommentService.softDeleteComment(id, member.id, mine.org.id),
        "Comment not found",
      );
    }
  });
});
