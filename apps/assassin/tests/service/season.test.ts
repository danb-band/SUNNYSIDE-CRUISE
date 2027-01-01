import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@libs/prisma/client";
import SeasonRepository from "@features/season/repository";
import SeasonService from "@features/season/service";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import {
  type Band,
  createBand,
  createComment,
  createPlayer,
  createSeason,
  createSong,
  joinBand,
  PAST,
} from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";
const input = { name: "봄", sortOrder: 2, isArchived: false };
const findSeason = (id: string) => prisma.season.findUniqueOrThrow({ where: { id } });

describe("SeasonService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string };

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each<[string, () => Promise<unknown>]>([
    ["getAllSeasons", () => SeasonService.getAllSeasons(mine.org.id, other.owner.id)],
    [
      "getSeasonById",
      () => SeasonService.getSeasonById(mine.season.id, mine.org.id, other.owner.id),
    ],
    ["createSeason", () => SeasonService.createSeason(input, mine.org.id, other.owner.id)],
    [
      "updateSeason",
      () => SeasonService.updateSeason(mine.season.id, mine.org.id, input, other.owner.id),
    ],
    [
      "hardDeleteSeason",
      () => SeasonService.hardDeleteSeason(mine.season.id, mine.org.id, other.owner.id),
    ],
  ])("%s는 비멤버를 거부한다", async (_name, run) => {
    await expectRejectedWithoutChange(run, NOT_MEMBER);
  });

  it("멤버는 시즌을 조회할 수 있고 sortOrder는 number로 바뀐다", async () => {
    const expected = { id: mine.season.id, name: "시즌", sortOrder: 1 };
    const { getAllSeasons, getSeasonById } = SeasonService;
    expect(await getAllSeasons(mine.org.id, member.id)).toMatchObject([expected]);
    expect(await getSeasonById(mine.season.id, mine.org.id, member.id)).toMatchObject(expected);
  });

  it("다른 밴드의 시즌은 조회, 수정, 삭제할 수 없다", async () => {
    const { owner, org } = mine;
    const id = other.season.id;
    await expectRejectedWithoutChange(
      () => SeasonService.getSeasonById(id, org.id, owner.id),
      "Invalid season response from DB",
    );
    await expectRejectedWithoutChange(
      () => SeasonService.updateSeason(id, org.id, input, owner.id),
      "Invalid season response from DB",
    );
    await expectRejectedWithoutChange(
      () => SeasonService.hardDeleteSeason(id, org.id, owner.id),
      `Season with ID ${id} does not exist.`,
    );
  });

  it("assertSeasonExists는 해당 밴드의 시즌일 때만 통과한다", async () => {
    await expect(
      SeasonService.assertSeasonExists(mine.season.id, mine.org.id),
    ).resolves.toBeUndefined();
    for (const id of [other.season.id, randomUUID()]) {
      await expect(SeasonService.assertSeasonExists(id, mine.org.id)).rejects.toThrow(
        "does not exist",
      );
    }
  });

  describe("createSeason", () => {
    it("OWNER가 시즌을 만든다", async () => {
      const season = await SeasonService.createSeason(input, mine.org.id, mine.owner.id);
      expect(season).toMatchObject(input);
      expect(await findSeason(season.id)).toMatchObject({ name: "봄", orgId: mine.org.id });
    });

    // 사양은 OWNER 전용이다. #200
    it("[현재 동작] 일반 멤버도 시즌을 만들 수 있다", async () => {
      await expect(
        SeasonService.createSeason(input, mine.org.id, member.id),
      ).resolves.toMatchObject(input);
    });

    it("[현재 동작] 빈 이름은 저장된 뒤에야 실패하고, 이후 시즌 목록 전체가 실패한다", async () => {
      const { org, owner } = mine;
      await expect(
        SeasonService.createSeason({ ...input, name: "" }, org.id, owner.id),
      ).rejects.toThrow("Invalid season response from DB");

      expect(await prisma.season.count({ where: { orgId: org.id, name: "" } })).toBe(1);
      await expect(SeasonService.getAllSeasons(org.id, owner.id)).rejects.toThrow(
        "Invalid season responses from DB",
      );
    });
  });

  describe("updateSeason", () => {
    it("OWNER가 일부 필드만 바꾼다", async () => {
      const updated = await SeasonService.updateSeason(
        mine.season.id,
        mine.org.id,
        { isArchived: true },
        mine.owner.id,
      );
      expect(updated).toMatchObject({ name: "시즌", sortOrder: 1, isArchived: true });
      expect(await findSeason(mine.season.id)).toMatchObject({ name: "시즌", isArchived: true });
    });

    it("잘못된 입력은 저장하지 않는다", async () => {
      await expectRejectedWithoutChange(
        () => SeasonService.updateSeason(mine.season.id, mine.org.id, { name: "" }, mine.owner.id),
        "Invalid season input",
      );
    });

    // 사양은 OWNER 전용이다. #200
    it("[현재 동작] 일반 멤버도 시즌을 수정할 수 있다", async () => {
      await SeasonService.updateSeason(mine.season.id, mine.org.id, { name: "수정" }, member.id);
      expect(await findSeason(mine.season.id)).toMatchObject({ name: "수정" });
    });

    // #199
    it("[현재 동작] 보관된 시즌의 이름만 바꿔도 보관이 풀린다", async () => {
      const season = await createSeason(mine.org.id, { isArchived: true });
      await SeasonService.updateSeason(season.id, mine.org.id, { name: "수정" }, mine.owner.id);
      expect(await findSeason(season.id)).toMatchObject({ name: "수정", isArchived: false });
    });
  });

  describe("hardDeleteSeason", () => {
    it("일반 멤버는 삭제할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => SeasonService.hardDeleteSeason(mine.season.id, mine.org.id, member.id),
        "OWNER 이상의 권한이 필요합니다.",
      );
    });

    it("시즌의 곡, 파트, 댓글을 삭제된 것까지 모두 지우고 다른 시즌과 일정은 남긴다", async () => {
      const { season, org, owner, song, event } = mine;
      const softDeleted = await createSong(season.id, owner.id, { deletedAt: PAST });
      for (const songId of [song.id, softDeleted.id]) {
        await createPlayer(songId, owner.id);
        await createComment(songId, owner.id);
      }
      await prisma.calendarEventSong.create({ data: { eventId: event.id, songId: song.id } });
      const keptSeason = await createSeason(org.id);
      const keptSong = await createSong(keptSeason.id, owner.id);
      const keptPlayer = await createPlayer(keptSong.id, owner.id);
      const keptComment = await createComment(keptSong.id, owner.id);

      await SeasonService.hardDeleteSeason(season.id, org.id, owner.id);

      const ids = (rows: { id: string }[]) => rows.map((row) => row.id).sort();
      expect(ids(await prisma.season.findMany())).toEqual([keptSeason.id, other.season.id].sort());
      expect(ids(await prisma.song.findMany())).toEqual([keptSong.id, other.song.id].sort());
      expect(ids(await prisma.player.findMany())).toEqual([keptPlayer.id]);
      expect(ids(await prisma.comment.findMany())).toEqual([keptComment.id]);
      expect(await prisma.calendarEventSong.count()).toBe(0);
      expect(await prisma.calendarEvent.findUnique({ where: { id: event.id } })).not.toBeNull();
    });

    it("마지막 단계에서 실패하면 앞서 지운 것까지 되돌린다", async () => {
      await createPlayer(mine.song.id, mine.owner.id);
      await createComment(mine.song.id, mine.owner.id);
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(SeasonRepository, "hardDeleteSeason").mockRejectedValueOnce(new Error("fail"));

      await expectRejectedWithoutChange(
        () => SeasonService.hardDeleteSeason(mine.season.id, mine.org.id, mine.owner.id),
        "Season deletion failed",
      );
    });
  });
});
