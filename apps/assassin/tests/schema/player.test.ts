import { describe, expect, it } from "vitest";
import { createPlayerSchema, playerSchema, updatePlayerSchema } from "@features/player/schema";
import { dbFields, invalidFields, UUID } from "../helpers/schema";

const input = { songId: UUID, userId: UUID, instrument: "GUITAR" };

describe("player schema", () => {
  it.each(["VOCAL", "GUITAR", "DRUM", "BASS", "KEYBOARD"])("악기 %s를 허용한다", (instrument) => {
    expect(invalidFields(createPlayerSchema, { ...input, instrument })).toEqual([]);
  });

  it("정해지지 않은 악기와 uuid가 아닌 id를 거부한다", () => {
    expect(
      invalidFields(createPlayerSchema, { songId: "1", userId: "", instrument: "guitar" }),
    ).toEqual(["instrument", "songId", "userId"]);
  });

  it("수정은 일부 필드만 받는다", () => {
    expect(updatePlayerSchema.parse({ instrument: "DRUM" })).toEqual({ instrument: "DRUM" });
    expect(invalidFields(updatePlayerSchema, { instrument: "PIANO" })).toEqual(["instrument"]);
  });

  it("DB 응답에는 프로필이 있어야 한다", () => {
    const row = { ...input, ...dbFields, deletedAt: null };
    const profile = { id: UUID, name: "이름", realName: "본명" };
    expect(invalidFields(playerSchema, { ...row, profile })).toEqual([]);
    expect(invalidFields(playerSchema, row)).toEqual(["profile"]);
  });
});
