import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import PlayerService from "@features/player/service";
import OrgService from "@features/org/service";
import type { PlayerPayload, PlayerUpdatePayload } from "@features/player/schema";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import {
  type Band,
  createBand,
  createPlayer,
  createSong,
  joinBand,
  PAST,
} from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";
const findPlayer = (id: string) => prisma.player.findUniqueOrThrow({ where: { id } });

describe("PlayerService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string };
  let myPlayer: { id: string };
  let otherPlayer: { id: string };

  const input = (data: Partial<PlayerPayload> = {}): PlayerPayload => ({
    songId: mine.song.id,
    userId: mine.owner.id,
    instrument: "BASS",
    ...data,
  });
  const update = (data: PlayerUpdatePayload, id = myPlayer.id) =>
    PlayerService.updatePlayer(id, mine.org.id, data, member.id);

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
    myPlayer = await createPlayer(mine.song.id, mine.owner.id);
    otherPlayer = await createPlayer(other.song.id, other.owner.id);
  });

  it.each<[string, () => Promise<unknown>]>([
    ["getPlayerById", () => PlayerService.getPlayerById(myPlayer.id, mine.org.id, other.owner.id)],
    [
      "getPlayersBySongId",
      () => PlayerService.getPlayersBySongId(mine.song.id, mine.org.id, other.owner.id),
    ],
    ["createPlayer", () => PlayerService.createPlayer(input(), mine.org.id, other.owner.id)],
    [
      "updatePlayer",
      () =>
        PlayerService.updatePlayer(
          myPlayer.id,
          mine.org.id,
          { instrument: "DRUM" },
          other.owner.id,
        ),
    ],
    [
      "softDeletePlayer",
      () => PlayerService.softDeletePlayer(myPlayer.id, mine.org.id, other.owner.id),
    ],
  ])("%s는 비멤버를 거부한다", async (_name, run) => {
    await expectRejectedWithoutChange(run, NOT_MEMBER);
  });

  it("멤버는 파트를 프로필과 함께 조회할 수 있다", async () => {
    const expected = { id: myPlayer.id, profile: { id: mine.owner.id, realName: "오너" } };
    const { getPlayerById, getPlayersBySongId } = PlayerService;
    expect(await getPlayerById(myPlayer.id, mine.org.id, member.id)).toMatchObject(expected);
    expect(await getPlayersBySongId(mine.song.id, mine.org.id, member.id)).toMatchObject([
      expected,
    ]);
  });

  it("다른 밴드의 파트와 삭제된 파트는 조회, 수정, 삭제할 수 없다", async () => {
    const deleted = await createPlayer(mine.song.id, mine.owner.id, { deletedAt: PAST });
    for (const id of [otherPlayer.id, deleted.id]) {
      for (const run of [
        () => PlayerService.getPlayerById(id, mine.org.id, member.id),
        () => update({ instrument: "DRUM" }, id),
        () => PlayerService.softDeletePlayer(id, mine.org.id, member.id),
      ]) {
        await expectRejectedWithoutChange(run, `Player with ID ${id} does not exist.`);
      }
    }
  });

  describe("createPlayer", () => {
    it("다른 멤버를 파트에 등록할 수 있다", async () => {
      const player = await PlayerService.createPlayer(input(), mine.org.id, member.id);
      expect(player).toMatchObject({ ...input(), profile: { id: mine.owner.id } });
      expect(await findPlayer(player.id)).toMatchObject(input());
    });

    it("밴드 멤버가 아닌 사람은 등록할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => PlayerService.createPlayer(input({ userId: other.owner.id }), mine.org.id, member.id),
        NOT_MEMBER,
      );
    });

    it("다른 밴드의 곡에는 등록할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => PlayerService.createPlayer(input({ songId: other.song.id }), mine.org.id, member.id),
        "Song not found in org",
      );
    });

    it("[현재 동작] 잘못된 악기는 저장된 뒤에야 실패하고, 이후 곡의 파트 목록 전체가 실패한다", async () => {
      await expect(
        PlayerService.createPlayer(input({ instrument: "PIANO" as never }), mine.org.id, member.id),
      ).rejects.toThrow("Invalid player response from DB");

      expect(await prisma.player.count({ where: { instrument: "PIANO" } })).toBe(1);
      await expect(
        PlayerService.getPlayersBySongId(mine.song.id, mine.org.id, member.id),
      ).rejects.toThrow("Invalid player responses from DB");
    });
  });

  describe("updatePlayer", () => {
    it("일부 필드만 바꾼다", async () => {
      expect(await update({ instrument: "DRUM" })).toMatchObject({
        instrument: "DRUM",
        userId: mine.owner.id,
      });
      expect(await findPlayer(myPlayer.id)).toMatchObject({
        instrument: "DRUM",
        userId: mine.owner.id,
        songId: mine.song.id,
      });
    });

    it("담당자를 다른 멤버로 바꿀 수 있지만 비멤버로는 바꿀 수 없다", async () => {
      expect(await update({ userId: member.id })).toMatchObject({ profile: { id: member.id } });
      await expectRejectedWithoutChange(() => update({ userId: other.owner.id }), NOT_MEMBER);
    });

    it("탈퇴한 멤버의 파트도 담당자를 그대로 둔 채 수정할 수 있다", async () => {
      const leaver = await joinBand(mine);
      const player = await createPlayer(mine.song.id, leaver.id);
      await OrgService.leaveOrg(mine.org.id, leaver.id);
      expect(await update({ instrument: "DRUM" }, player.id)).toMatchObject({
        instrument: "DRUM",
        userId: leaver.id,
      });
    });

    it("같은 밴드의 곡으로만 옮길 수 있다", async () => {
      const song = await createSong(mine.season.id, mine.owner.id);
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      expect(await update({ songId: song.id })).toMatchObject({ songId: song.id });
      for (const songId of [other.song.id, deleted.id]) {
        await expectRejectedWithoutChange(
          () => update({ songId }),
          "Cross-org player move is not allowed",
        );
      }
    });

    it("잘못된 입력은 저장하지 않는다", async () => {
      await expectRejectedWithoutChange(
        () => update({ instrument: "PIANO" as never }),
        "Invalid player input",
      );
    });
  });

  it("softDeletePlayer는 다른 사람의 파트도 삭제 처리할 수 있다", async () => {
    const deleted = await PlayerService.softDeletePlayer(myPlayer.id, mine.org.id, member.id);
    expect(deleted).toEqual({ songId: mine.song.id });
    expect((await findPlayer(myPlayer.id)).deletedAt).toBeInstanceOf(Date);
  });
});
