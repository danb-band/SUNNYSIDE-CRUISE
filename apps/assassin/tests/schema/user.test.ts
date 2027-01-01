import { describe, expect, it } from "vitest";
import { profileSchema, updateProfileSchema } from "@features/user/schema";
import { invalidFields, UUID } from "../helpers/schema";

describe("user schema", () => {
  it("프로필은 realName까지 있어야 하고 빈 이름도 허용한다", () => {
    expect(invalidFields(profileSchema, { id: UUID, name: "", realName: "" })).toEqual([]);
    expect(invalidFields(profileSchema, { id: UUID, name: "이름" })).toEqual(["realName"]);
  });

  it("프로필 수정은 userId와 1자 이상의 이름이 필요하다", () => {
    expect(invalidFields(updateProfileSchema, { userId: UUID, name: "이름" })).toEqual([]);
    expect(invalidFields(updateProfileSchema, { userId: "1", name: "" })).toEqual([
      "name",
      "userId",
    ]);
  });

  it("프로필 수정에서 realName은 버린다", () => {
    expect(updateProfileSchema.parse({ userId: UUID, name: "이름", realName: "본명" })).toEqual({
      userId: UUID,
      name: "이름",
    });
  });
});
