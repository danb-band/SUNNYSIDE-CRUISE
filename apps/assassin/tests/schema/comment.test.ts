import { describe, expect, it } from "vitest";
import { commentSchema, createCommentSchema, updateCommentSchema } from "@features/comment/schema";
import { dbFields, invalidFields, UUID } from "../helpers/schema";

const input = { songId: UUID, userId: UUID, content: "댓글" };

describe("comment schema", () => {
  it("빈 내용, 빈 작성자, 잘못된 곡 id를 거부한다", () => {
    expect(invalidFields(createCommentSchema, input)).toEqual([]);
    expect(invalidFields(createCommentSchema, { songId: "1", userId: "", content: "" })).toEqual([
      "content",
      "songId",
      "userId",
    ]);
  });

  it("[현재 동작] 공백만 있는 내용은 허용한다", () => {
    expect(invalidFields(createCommentSchema, { ...input, content: "   " })).toEqual([]);
  });

  it("수정은 일부 필드만 받고 userId는 버린다", () => {
    expect(updateCommentSchema.parse({ content: "수정", userId: UUID })).toEqual({
      content: "수정",
    });
    expect(invalidFields(updateCommentSchema, { content: "" })).toEqual(["content"]);
  });

  it("DB 응답의 프로필은 id와 name만 남긴다", () => {
    const row = {
      ...input,
      ...dbFields,
      deletedAt: null,
      profile: { id: UUID, name: "이름", realName: "본명" },
    };
    expect(commentSchema.parse(row).profile).toEqual({ id: UUID, name: "이름" });
    expect(invalidFields(commentSchema, { ...row, profile: undefined })).toEqual(["profile"]);
  });
});
