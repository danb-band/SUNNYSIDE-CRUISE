import { describe, expect, it } from "vitest";
import { createSongSchema, songSchema, updateSongSchema } from "@features/song/schema";
import { dbFields, invalidFields, UUID } from "../helpers/schema";

const input = {
  seasonId: UUID,
  name: "곡",
  artist: "아티스트",
  description: "",
  youtubeUrl: "https://youtu.be/test",
  sortOrder: 1,
  userId: UUID,
};

describe("song schema", () => {
  it("설명은 비어 있어도 된다", () => {
    expect(invalidFields(createSongSchema, input)).toEqual([]);
  });

  it("빈 이름, 빈 아티스트, 잘못된 URL과 시즌 id를 거부한다", () => {
    expect(
      invalidFields(createSongSchema, {
        ...input,
        name: "",
        artist: "",
        youtubeUrl: "youtu.be/test",
        seasonId: "1",
      }),
    ).toEqual(["artist", "name", "seasonId", "youtubeUrl"]);
  });

  it("YouTube가 아닌 URL도 허용한다", () => {
    expect(
      invalidFields(createSongSchema, { ...input, youtubeUrl: "https://example.com" }),
    ).toEqual([]);
  });

  it("수정은 일부 필드만 받고 userId는 버린다", () => {
    expect(updateSongSchema.parse({ name: "개명", userId: UUID })).toEqual({ name: "개명" });
    expect(invalidFields(updateSongSchema, { name: "" })).toEqual(["name"]);
  });

  it("DB 응답의 sortOrder를 number로 바꾸고 likeCount 기본값은 0이다", () => {
    const row = { ...input, ...dbFields, deletedAt: null, sortOrder: 5n };
    expect(songSchema.parse(row)).toMatchObject({ sortOrder: 5, likeCount: 0 });
    expect(invalidFields(songSchema, { ...row, likeCount: -1 })).toEqual(["likeCount"]);
  });
});
