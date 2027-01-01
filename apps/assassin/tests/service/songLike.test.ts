import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import SongLikeService from "@features/songLike/service";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import { type Band, createBand, createSong, joinBand, PAST } from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";

describe("SongLikeService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string };

  const toggle = (userId: string, songId = mine.song.id) =>
    SongLikeService.toggleLike(songId, mine.org.id, userId);
  const likeId = (userId: string) =>
    SongLikeService.getUserLikeIdForSong(mine.song.id, mine.org.id, userId);
  const likeCount = async () =>
    (await prisma.song.findUniqueOrThrow({ where: { id: mine.song.id } })).likeCount;

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
  });

  it("비멤버는 좋아요를 조회하거나 누를 수 없다", async () => {
    await expectRejectedWithoutChange(() => likeId(other.owner.id), NOT_MEMBER);
    await expectRejectedWithoutChange(() => toggle(other.owner.id), NOT_MEMBER);
  });

  it("누르면 좋아요가 생기고 다시 누르면 취소되며 likeCount가 맞춰진다", async () => {
    await toggle(mine.owner.id);

    const liked = await toggle(member.id);
    expect(liked.likeId).not.toBeNull();
    expect(await likeId(member.id)).toBe(liked.likeId);
    expect(await likeCount()).toBe(2);

    expect(await toggle(member.id)).toEqual({ likeId: null });
    expect(await likeId(member.id)).toBeNull();
    expect(await likeId(mine.owner.id)).not.toBeNull();
    expect(await likeCount()).toBe(1);
  });

  it("다른 밴드의 곡과 삭제된 곡에는 누를 수 없다", async () => {
    const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
    for (const songId of [other.song.id, deleted.id]) {
      await expectRejectedWithoutChange(() => toggle(member.id, songId), "Song not found in org");
    }
  });
});
