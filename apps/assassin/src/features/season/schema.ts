import { dbSchemaWithoutDeletedAt } from "@libs/prisma/types";
import { bigIntToNumber } from "@libs/utils/zod";
import * as z from "zod";

// 입력값 스키마
export const createSeasonSchema = z.object({
  name: z.string().min(1, "Name required"),
  sortOrder: bigIntToNumber,
  isArchived: z.boolean().default(false),
});

// partial()은 default를 없애지 않으므로, 생략한 isArchived가 false로 채워지지 않게 default 없이 다시 정의한다.
export const updateSeasonSchema = createSeasonSchema.extend({ isArchived: z.boolean() }).partial();

// 출력값 스키마 (DB 응답)
export const seasonSchema = createSeasonSchema.extend(dbSchemaWithoutDeletedAt.shape);

// 타입
export type SeasonPayload = z.infer<typeof createSeasonSchema>;
export type SeasonUpdatePayload = z.infer<typeof updateSeasonSchema>;
export type Season = z.infer<typeof seasonSchema>;
