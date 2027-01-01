import { expect, it } from "vitest";
import { songLikeSchema } from "@features/songLike/schema";
import { invalidFields, UUID } from "../helpers/schema";

it("songLike schema는 uuid와 날짜를 요구한다", () => {
  const row = { id: UUID, songId: UUID, userId: UUID, createdAt: new Date() };
  expect(invalidFields(songLikeSchema, row)).toEqual([]);
  expect(invalidFields(songLikeSchema, { ...row, songId: "1", createdAt: "2026-01-01" })).toEqual([
    "createdAt",
    "songId",
  ]);
});
