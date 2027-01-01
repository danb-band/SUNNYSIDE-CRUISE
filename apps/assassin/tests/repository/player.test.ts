import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import PlayerRepository from "@features/player/repository";
import { resetDb } from "../helpers/db";
import {
  at,
  type Band,
  createBand,
  createPlayer,
  createSeason,
  createSong,
  createUser,
  PAST,
} from "../helpers/factories";

const findPlayer = (id: string) => prisma.player.findUnique({ where: { id } });
const remainingIds = async () => (await prisma.player.findMany()).map((p) => p.id).sort();

describe("PlayerRepository", () => {
  let mine: Band;
  let other: Band;
  let myPlayer: { id: string };
  let otherPlayer: { id: string };

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    myPlayer = await createPlayer(mine.song.id, mine.owner.id, { createdAt: at(2) });
    otherPlayer = await createPlayer(other.song.id, other.owner.id);
  });

  describe("getPlayerById", () => {
    it("프로필을 포함해 반환한다", async () => {
      expect(await PlayerRepository.getPlayerById(myPlayer.id, mine.org.id)).toMatchObject({
        id: myPlayer.id,
        instrument: "GUITAR",
        profile: { id: mine.owner.id, name: "오너" },
      });
    });

    it("다른 밴드의 파트와 삭제된 파트는 null이다", async () => {
      const deleted = await createPlayer(mine.song.id, mine.owner.id, { deletedAt: PAST });
      expect(await PlayerRepository.getPlayerById(otherPlayer.id, mine.org.id)).toBeNull();
      expect(await PlayerRepository.getPlayerById(deleted.id, mine.org.id)).toBeNull();
    });
  });

  describe("getPlayersBySongId", () => {
    it("삭제되지 않은 파트를 생성순으로 반환한다", async () => {
      const later = await createPlayer(mine.song.id, mine.owner.id, { createdAt: at(3) });
      const earlier = await createPlayer(mine.song.id, mine.owner.id, { createdAt: at(1) });
      await createPlayer(mine.song.id, mine.owner.id, { deletedAt: PAST });

      const players = await PlayerRepository.getPlayersBySongId(mine.song.id, mine.org.id);

      expect(players.map((p) => p.id)).toEqual([earlier.id, myPlayer.id, later.id]);
      expect(players[0].profile.id).toBe(mine.owner.id);
    });

    it("다른 밴드의 곡이면 빈 배열이다", async () => {
      expect(await PlayerRepository.getPlayersBySongId(other.song.id, mine.org.id)).toEqual([]);
    });
  });

  describe("createPlayer", () => {
    it("같은 곡에 같은 사람을 같은 악기로 여러 번 등록할 수 있다", async () => {
      const input = {
        songId: mine.song.id,
        userId: mine.owner.id,
        instrument: "GUITAR" as const,
      };
      const created = await PlayerRepository.createPlayer(input, mine.org.id);

      expect(created).toMatchObject({ ...input, profile: { id: mine.owner.id } });
      expect(await prisma.player.count({ where: input })).toBe(2);
    });

    it("다른 밴드의 곡과 삭제된 곡에는 등록하지 못한다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      for (const songId of [other.song.id, deleted.id]) {
        await expect(
          PlayerRepository.createPlayer(
            { songId, userId: mine.owner.id, instrument: "BASS" },
            mine.org.id,
          ),
        ).rejects.toThrow("Song not found in org");
      }
      expect(await prisma.player.count()).toBe(2);
    });
  });

  describe("updatePlayer", () => {
    it("전달한 필드만 바꾼다", async () => {
      const updated = await PlayerRepository.updatePlayer(myPlayer.id, mine.org.id, {
        instrument: "DRUM",
      });
      expect(updated).toMatchObject({
        instrument: "DRUM",
        userId: mine.owner.id,
        songId: mine.song.id,
      });
    });

    it("모든 필드를 바꾸고 새 담당자의 프로필을 반환한다", async () => {
      const member = await createUser();
      const song = await createSong(mine.season.id, mine.owner.id);
      const input = { userId: member.id, songId: song.id, instrument: "BASS" as const };
      expect(await PlayerRepository.updatePlayer(myPlayer.id, mine.org.id, input)).toMatchObject({
        ...input,
        profile: { id: member.id },
      });
    });

    it("다른 밴드의 파트와 삭제된 파트는 바꾸지 못한다", async () => {
      const deleted = await createPlayer(mine.song.id, mine.owner.id, { deletedAt: PAST });
      for (const id of [otherPlayer.id, deleted.id]) {
        await expect(
          PlayerRepository.updatePlayer(id, mine.org.id, { instrument: "DRUM" }),
        ).rejects.toThrow("Player not found in org");
        expect(await findPlayer(id)).toMatchObject({ instrument: "GUITAR" });
      }
    });

    it("[현재 동작] 옮길 곡이 어느 밴드의 것인지 확인하지 않는다", async () => {
      const updated = await PlayerRepository.updatePlayer(myPlayer.id, mine.org.id, {
        songId: other.song.id,
      });
      expect(updated.songId).toBe(other.song.id);
    });

    it("수정하면 updatedAt을 갱신한다", async () => {
      const player = await createPlayer(mine.song.id, mine.owner.id, { updatedAt: PAST });
      const updated = await PlayerRepository.updatePlayer(player.id, mine.org.id, {
        instrument: "DRUM",
      });
      expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    });
  });

  describe("soft delete", () => {
    it("softDeletePlayer는 행을 남기고 deletedAt을 기록하며, 이미 삭제된 것은 그대로 둔다", async () => {
      const deleted = await createPlayer(mine.song.id, mine.owner.id, { deletedAt: PAST });

      const sibling = await createPlayer(mine.song.id, mine.owner.id);

      await PlayerRepository.softDeletePlayer(myPlayer.id, mine.org.id);
      await PlayerRepository.softDeletePlayer(deleted.id, mine.org.id);

      expect((await findPlayer(myPlayer.id))?.deletedAt).toBeInstanceOf(Date);
      expect((await findPlayer(deleted.id))?.deletedAt).toEqual(PAST);
      expect((await findPlayer(sibling.id))?.deletedAt).toBeNull();
    });

    it("softDeletePlayersBySongId는 해당 곡의 파트만 삭제 처리한다", async () => {
      const anotherSong = await createSong(mine.season.id, mine.owner.id);
      const kept = await createPlayer(anotherSong.id, mine.owner.id);

      await PlayerRepository.softDeletePlayersBySongId(mine.song.id, mine.org.id);

      expect((await findPlayer(myPlayer.id))?.deletedAt).toBeInstanceOf(Date);
      expect((await findPlayer(kept.id))?.deletedAt).toBeNull();
    });

    it("[현재 동작] softDeletePlayersBySongId는 이미 삭제된 파트의 deletedAt도 덮어쓴다", async () => {
      const deleted = await createPlayer(mine.song.id, mine.owner.id, { deletedAt: PAST });
      await PlayerRepository.softDeletePlayersBySongId(mine.song.id, mine.org.id);
      expect((await findPlayer(deleted.id))?.deletedAt).not.toEqual(PAST);
    });

    it("다른 밴드의 파트는 오류 없이 무시한다", async () => {
      await PlayerRepository.softDeletePlayer(otherPlayer.id, mine.org.id);
      await PlayerRepository.softDeletePlayersBySongId(other.song.id, mine.org.id);
      expect((await findPlayer(otherPlayer.id))?.deletedAt).toBeNull();
    });
  });

  describe("hard delete", () => {
    it("hardDeletePlayer는 대상만 지운다", async () => {
      const kept = await createPlayer(mine.song.id, mine.owner.id);
      await PlayerRepository.hardDeletePlayer(myPlayer.id, mine.org.id);
      expect(await remainingIds()).toEqual([kept.id, otherPlayer.id].sort());
    });

    it("곡, 시즌, 밴드 범위에 맞는 파트만 지운다", async () => {
      const { org, season, owner } = mine;
      const sameSeasonSong = await createSong(season.id, owner.id);
      const otherSeasonSong = await createSong((await createSeason(org.id)).id, owner.id);
      const sameSeason = await createPlayer(sameSeasonSong.id, owner.id);
      const otherSeason = await createPlayer(otherSeasonSong.id, owner.id);

      await PlayerRepository.hardDeletePlayersBySongId(mine.song.id, org.id);
      expect(await remainingIds()).toEqual([sameSeason.id, otherSeason.id, otherPlayer.id].sort());

      await PlayerRepository.hardDeletePlayersBySeasonId(season.id, org.id);
      expect(await remainingIds()).toEqual([otherSeason.id, otherPlayer.id].sort());

      await PlayerRepository.hardDeletePlayersByOrgId(org.id);
      expect(await remainingIds()).toEqual([otherPlayer.id]);
    });

    it("다른 밴드의 파트는 오류 없이 무시한다", async () => {
      await PlayerRepository.hardDeletePlayer(otherPlayer.id, mine.org.id);
      await PlayerRepository.hardDeletePlayersBySongId(other.song.id, mine.org.id);
      await PlayerRepository.hardDeletePlayersBySeasonId(other.season.id, mine.org.id);
      expect(await findPlayer(otherPlayer.id)).not.toBeNull();
    });
  });

  it.each([
    ["softDeletePlayer", () => [myPlayer.id, mine.org.id]],
    ["softDeletePlayersBySongId", () => [mine.song.id, mine.org.id]],
    ["hardDeletePlayer", () => [myPlayer.id, mine.org.id]],
    ["hardDeletePlayersBySongId", () => [mine.song.id, mine.org.id]],
    ["hardDeletePlayersBySeasonId", () => [mine.season.id, mine.org.id]],
  ] as const)("%s는 전달받은 트랜잭션과 함께 롤백된다", async (method, args) => {
    const [id, orgId] = args();
    await expect(
      prisma.$transaction(async (tx) => {
        await PlayerRepository[method](id, orgId, tx);
        expect(await tx.player.count({ where: { deletedAt: null } })).toBe(1);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await prisma.player.count({ where: { deletedAt: null } })).toBe(2);
  });

  it("hardDeletePlayersByOrgId는 전달받은 트랜잭션과 함께 롤백된다", async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await PlayerRepository.hardDeletePlayersByOrgId(mine.org.id, tx);
        expect(await tx.player.count()).toBe(1);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await prisma.player.count()).toBe(2);
  });
});
