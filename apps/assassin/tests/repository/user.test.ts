import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import UserRepository from "@features/user/repository";
import { resetDb } from "../helpers/db";
import { type Band, createBand, createMember, createUser } from "../helpers/factories";

describe("UserRepository", () => {
  let mine: Band;
  let other: Band;

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
  });

  it("가입하면 DB 트리거가 name과 realName이 같은 프로필을 만든다", async () => {
    const user = await createUser("김민지");
    expect(await UserRepository.getProfileById(user.id)).toEqual({
      id: user.id,
      name: "김민지",
      realName: "김민지",
    });
  });

  it("getProfileById는 없는 사용자면 null이다", async () => {
    expect(await UserRepository.getProfileById(randomUUID())).toBeNull();
  });

  it("getProfilesByOrg는 해당 밴드 멤버의 프로필만 realName순으로 반환한다", async () => {
    const last = await createUser("하늘");
    const first = await createUser("가을");
    await createMember(mine.org.id, last.id);
    await createMember(mine.org.id, first.id);

    const profiles = await UserRepository.getProfilesByOrg(mine.org.id);

    expect(profiles.map((p) => p.id)).toEqual([first.id, mine.owner.id, last.id]);
    expect(profiles.map((p) => p.id)).not.toContain(other.owner.id);
  });

  it("updateProfile은 대상의 name만 바꾸고 realName은 유지한다", async () => {
    const updated = await UserRepository.updateProfile({ userId: mine.owner.id, name: "별명" });
    expect(updated).toEqual({ id: mine.owner.id, name: "별명", realName: "오너" });
    expect(await prisma.profile.findUnique({ where: { id: other.owner.id } })).toMatchObject({
      name: "오너",
    });
  });
});
