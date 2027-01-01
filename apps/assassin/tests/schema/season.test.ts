import { describe, expect, it } from "vitest";
import { createSeasonSchema, seasonSchema, updateSeasonSchema } from "@features/season/schema";
import { dbFields, invalidFields } from "../helpers/schema";

describe("season schema", () => {
  it("생성할 때 isArchived를 생략하면 false다", () => {
    expect(createSeasonSchema.parse({ name: "봄", sortOrder: 1 })).toEqual({
      name: "봄",
      sortOrder: 1,
      isArchived: false,
    });
  });

  it("빈 이름과 빠진 sortOrder를 거부한다", () => {
    expect(invalidFields(createSeasonSchema, { name: "" })).toEqual(["name", "sortOrder"]);
  });

  it("수정은 일부 필드만 받는다", () => {
    expect(updateSeasonSchema.parse({ isArchived: true })).toEqual({ isArchived: true });
    expect(invalidFields(updateSeasonSchema, { name: "" })).toEqual(["name"]);
  });

  it("수정할 때 isArchived를 생략하면 채우지 않는다", () => {
    expect(updateSeasonSchema.parse({ name: "여름" })).toEqual({ name: "여름" });
  });

  it("DB 응답의 bigint sortOrder를 number로 바꾼다", () => {
    const row = { ...dbFields, name: "봄", sortOrder: 2n, isArchived: true };
    expect(seasonSchema.parse(row)).toEqual({ ...row, sortOrder: 2 });
  });
});
