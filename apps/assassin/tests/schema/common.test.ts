import { describe, expect, it } from "vitest";
import { bigIntToNumber } from "@libs/utils/zod";
import { dbSchema, dbSchemaWithoutDeletedAt } from "@libs/prisma/types";
import { dbFields, UUID } from "../helpers/schema";

describe("bigIntToNumber", () => {
  it("number와 bigint를 number로 바꾼다", () => {
    expect(bigIntToNumber.parse(3)).toBe(3);
    expect(bigIntToNumber.parse(3n)).toBe(3);
  });

  it("문자열과 null은 거부한다", () => {
    expect(bigIntToNumber.safeParse("3").success).toBe(false);
    expect(bigIntToNumber.safeParse(null).success).toBe(false);
  });
});

describe("DB 공통 필드", () => {
  it("dbSchema는 deletedAt이 null이거나 날짜여야 한다", () => {
    expect(dbSchema.safeParse({ ...dbFields, deletedAt: null }).success).toBe(true);
    expect(dbSchema.safeParse({ ...dbFields, deletedAt: new Date() }).success).toBe(true);
    expect(dbSchema.safeParse(dbFields).success).toBe(false);
  });

  it("dbSchemaWithoutDeletedAt은 deletedAt 없이 통과한다", () => {
    expect(dbSchemaWithoutDeletedAt.safeParse(dbFields).success).toBe(true);
  });

  it("id는 uuid, 날짜는 문자열이 아닌 Date여야 한다", () => {
    expect(dbSchemaWithoutDeletedAt.safeParse({ ...dbFields, id: "1" }).success).toBe(false);
    expect(
      dbSchemaWithoutDeletedAt.safeParse({ id: UUID, createdAt: "2026-01-01", updatedAt: "" })
        .success,
    ).toBe(false);
  });
});
