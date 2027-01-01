import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import UserService from "@features/user/service";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import { type Band, createBand, createSong, joinBand, PAST } from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";

describe("UserService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string };

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
  });

  it("getProfile은 프로필을 반환하고, 없으면 null이다", async () => {
    expect(await UserService.getProfile(member.id)).toEqual({
      id: member.id,
      name: "멤버",
      realName: "멤버",
    });
    expect(await UserService.getProfile(randomUUID())).toBeNull();
  });

  describe("밴드 멤버 프로필 조회", () => {
    it("비멤버를 거부한다", async () => {
      const { getProfilesByOrg, getProfilesBySong } = UserService;
      await expectRejectedWithoutChange(
        () => getProfilesByOrg(mine.org.id, other.owner.id),
        NOT_MEMBER,
      );
      await expectRejectedWithoutChange(
        () => getProfilesBySong(mine.song.id, mine.org.id, other.owner.id),
        NOT_MEMBER,
      );
    });

    it("두 함수 모두 밴드의 전체 멤버를 반환한다", async () => {
      const ids = [member.id, mine.owner.id];
      const byOrg = await UserService.getProfilesByOrg(mine.org.id, member.id);
      const bySong = await UserService.getProfilesBySong(mine.song.id, mine.org.id, member.id);
      expect(byOrg.map((p) => p.id)).toEqual(ids);
      expect(bySong).toEqual(byOrg);
    });

    it("getProfilesBySong은 다른 밴드의 곡과 삭제된 곡이면 실패한다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      for (const songId of [other.song.id, deleted.id]) {
        await expect(UserService.getProfilesBySong(songId, mine.org.id, member.id)).rejects.toThrow(
          "Song not found",
        );
      }
    });
  });

  describe("updateProfile", () => {
    it("자신의 이름을 바꾸고 실명은 그대로 둔다", async () => {
      const expected = { id: member.id, name: "별명", realName: "멤버" };
      expect(
        await UserService.updateProfile({ userId: member.id, name: "별명" }, member.id),
      ).toEqual(expected);
      expect(await prisma.profile.findUnique({ where: { id: member.id } })).toEqual(expected);
    });

    it("다른 사람의 프로필은 바꿀 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => UserService.updateProfile({ userId: mine.owner.id, name: "사칭" }, member.id),
        "you can only update your own profile",
      );
    });

    it("잘못된 입력은 저장하지 않는다", async () => {
      await expectRejectedWithoutChange(
        () => UserService.updateProfile({ userId: member.id, name: "" }, member.id),
        "Invalid profile input",
      );
    });

    it("프로필이 없으면 실패한다", async () => {
      const id = randomUUID();
      await expect(UserService.updateProfile({ userId: id, name: "이름" }, id)).rejects.toThrow(
        `Profile with ID ${id} does not exist.`,
      );
    });
  });
});
