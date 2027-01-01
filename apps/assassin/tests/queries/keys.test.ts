import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { calendarEventKeys } from "@features/calendar/queries/keys";
import { commentKeys } from "@features/comment/queries/keys";
import { eventSongKeys } from "@features/eventSong/queries/keys";
import { playerKeys } from "@features/player/queries/keys";
import { rsvpKeys } from "@features/rsvp/queries/keys";
import { seasonKeys } from "@features/season/queries/keys";
import { songKeys } from "@features/song/queries/keys";
import { songLikeKeys } from "@features/songLike/queries/keys";
import { userKeys } from "@features/user/queries/keys";

type Key = readonly unknown[];

/** parent로 무효화하면 child도 갱신되는지 확인한다. */
function covers(parent: Key, child: Key) {
  const client = new QueryClient();
  client.setQueryData(child, "data");
  return client.getQueryCache().findAll({ queryKey: parent }).length === 1;
}

describe("query keys", () => {
  it.each<[string, (orgId: string, id: string) => Key]>([
    ["seasonKeys.detail", seasonKeys.detail],
    ["songKeys.bySeason", songKeys.bySeason],
    ["songKeys.detail", songKeys.detail],
    ["songLikeKeys.byUser", songLikeKeys.byUser],
    ["playerKeys.bySong", playerKeys.bySong],
    ["playerKeys.detail", playerKeys.detail],
    ["commentKeys.bySong", commentKeys.bySong],
    ["userKeys.profilesBySong", userKeys.profilesBySong],
    ["rsvpKeys.byEvent", rsvpKeys.byEvent],
    ["rsvpKeys.byUser", rsvpKeys.byUser],
    ["eventSongKeys.byEvent", eventSongKeys.byEvent],
  ])("%s는 밴드와 대상마다 다르다", (_name, key) => {
    expect(covers(key("org", "id"), key("org", "id"))).toBe(true);
    expect(covers(key("org", "id"), key("other", "id"))).toBe(false);
    expect(covers(key("org", "id"), key("org", "other"))).toBe(false);
  });

  it.each<[string, Key, Key, Key]>([
    [
      "seasonKeys.org → lists",
      seasonKeys.org("org"),
      seasonKeys.lists("org"),
      seasonKeys.lists("other"),
    ],
    [
      "seasonKeys.org → detail",
      seasonKeys.org("org"),
      seasonKeys.detail("org", "id"),
      seasonKeys.detail("other", "id"),
    ],
    [
      "songKeys.org → bySeason",
      songKeys.org("org"),
      songKeys.bySeason("org", "id"),
      songKeys.bySeason("other", "id"),
    ],
    [
      "songKeys.org → detail",
      songKeys.org("org"),
      songKeys.detail("org", "id"),
      songKeys.detail("other", "id"),
    ],
    [
      "songKeys.lists → bySeason",
      songKeys.lists("org"),
      songKeys.bySeason("org", "id"),
      songKeys.bySeason("other", "id"),
    ],
    [
      "eventSongKeys.org → byEvent",
      eventSongKeys.org("org"),
      eventSongKeys.byEvent("org", "id"),
      eventSongKeys.byEvent("other", "id"),
    ],
    [
      "calendarEventKeys.lists → 월별 목록",
      calendarEventKeys.lists("org"),
      calendarEventKeys.lists("org", 2026, 3),
      calendarEventKeys.lists("other", 2026, 3),
    ],
  ])("%s: 상위 키가 같은 밴드의 하위 키만 포함한다", (_name, parent, child, otherOrgChild) => {
    expect(covers(parent, child)).toBe(true);
    expect(covers(parent, otherOrgChild)).toBe(false);
  });

  it("songKeys.lists는 곡 상세를 포함하지 않는다", () => {
    expect(covers(songKeys.lists("org"), songKeys.detail("org", "id"))).toBe(false);
  });
});
