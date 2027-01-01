import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import SeasonRepository from "@features/season/repository";
import { resetDb } from "../helpers/db";
import { at, type Band, createBand, createSeason, PAST } from "../helpers/factories";

describe("SeasonRepository", () => {
  let mine: Band;
  let other: Band;

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
  });

  describe("getAllSeasons", () => {
    it("해당 밴드의 시즌만 최근 생성순으로 반환한다", async () => {
      const older = await createSeason(mine.org.id, { createdAt: at(1) });
      const newer = await createSeason(mine.org.id, { createdAt: at(2) });

      const seasons = await SeasonRepository.getAllSeasons(mine.org.id);

      expect(seasons.map((s) => s.id)).toEqual([mine.season.id, newer.id, older.id]);
    });

    it("보관된 시즌도 포함한다", async () => {
      const archived = await createSeason(mine.org.id, { isArchived: true });
      const seasons = await SeasonRepository.getAllSeasons(mine.org.id);
      expect(seasons.map((s) => s.id)).toContain(archived.id);
    });
  });

  describe("getSeasonById", () => {
    it("밴드의 시즌을 반환하고 sortOrder는 bigint다", async () => {
      const season = await SeasonRepository.getSeasonById(mine.season.id, mine.org.id);
      expect(season).toMatchObject({ id: mine.season.id, sortOrder: 1n });
    });

    it("다른 밴드의 시즌은 null이다", async () => {
      expect(await SeasonRepository.getSeasonById(other.season.id, mine.org.id)).toBeNull();
    });
  });

  it("createSeason은 지정한 밴드에 시즌을 만든다", async () => {
    const season = await SeasonRepository.createSeason(
      { name: "봄", sortOrder: 3, isArchived: true },
      mine.org.id,
    );
    expect(await prisma.season.findUnique({ where: { id: season.id } })).toMatchObject({
      name: "봄",
      sortOrder: 3n,
      isArchived: true,
      orgId: mine.org.id,
    });
  });

  describe("updateSeason", () => {
    it("전달한 필드만 바꾼다", async () => {
      const updated = await SeasonRepository.updateSeason(mine.season.id, mine.org.id, {
        name: "새 이름",
      });
      expect(updated).toMatchObject({ name: "새 이름", sortOrder: 1n, isArchived: false });
    });

    it("모든 필드를 바꿀 수 있다", async () => {
      const updated = await SeasonRepository.updateSeason(mine.season.id, mine.org.id, {
        name: "새 이름",
        sortOrder: 7,
        isArchived: true,
      });
      expect(updated).toMatchObject({ name: "새 이름", sortOrder: 7n, isArchived: true });
    });

    it("다른 밴드의 시즌은 바꾸지 못한다", async () => {
      await expect(
        SeasonRepository.updateSeason(other.season.id, mine.org.id, { name: "침범" }),
      ).rejects.toThrow("Season not found in org");
      expect(await prisma.season.findUnique({ where: { id: other.season.id } })).toMatchObject({
        name: "시즌",
      });
    });

    it("수정하면 updatedAt을 갱신한다", async () => {
      const season = await createSeason(mine.org.id, { updatedAt: PAST });
      const updated = await SeasonRepository.updateSeason(season.id, mine.org.id, { name: "수정" });
      expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    });
  });

  describe("hardDeleteSeason", () => {
    it("곡이 없는 시즌을 삭제한다", async () => {
      const season = await createSeason(mine.org.id);
      await SeasonRepository.hardDeleteSeason(season.id, mine.org.id);
      expect(await prisma.season.findUnique({ where: { id: season.id } })).toBeNull();
    });

    it("곡이 남아 있으면 FK 오류로 실패한다", async () => {
      await expect(
        SeasonRepository.hardDeleteSeason(mine.season.id, mine.org.id),
      ).rejects.toMatchObject({ code: "P2003" });
    });

    it("다른 밴드의 시즌은 오류 없이 무시한다", async () => {
      const season = await createSeason(other.org.id);
      await SeasonRepository.hardDeleteSeason(season.id, mine.org.id);
      expect(await prisma.season.findUnique({ where: { id: season.id } })).not.toBeNull();
    });
  });

  it("hardDeleteSeasonsByOrgId는 해당 밴드의 시즌만 삭제한다", async () => {
    await prisma.song.deleteMany();
    await SeasonRepository.hardDeleteSeasonsByOrgId(mine.org.id);
    expect((await prisma.season.findMany()).map((s) => s.id)).toEqual([other.season.id]);
  });

  it("삭제 함수는 전달받은 트랜잭션과 함께 롤백된다", async () => {
    await prisma.song.deleteMany();
    await expect(
      prisma.$transaction(async (tx) => {
        await SeasonRepository.hardDeleteSeason(mine.season.id, mine.org.id, tx);
        await SeasonRepository.hardDeleteSeasonsByOrgId(other.org.id, tx);
        expect(await tx.season.count()).toBe(0);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await prisma.season.count()).toBe(2);
  });
});
