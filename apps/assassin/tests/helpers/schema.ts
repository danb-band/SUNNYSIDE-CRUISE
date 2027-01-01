import type { ZodType } from "zod";

export const UUID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

export const dbFields = {
  id: UUID,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

/** 검증에 실패한 필드 이름. 통과하면 빈 배열이다. */
export const invalidFields = (schema: ZodType, input: unknown) => {
  const result = schema.safeParse(input);
  if (result.success) return [];
  return [...new Set(result.error.issues.map((issue) => String(issue.path[0])))].sort();
};
