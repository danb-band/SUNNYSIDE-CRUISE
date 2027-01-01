import { describe, expect, it } from "vitest";
import { createEventSongSchema, eventSongSchema } from "@features/eventSong/schema";
import { invalidFields, UUID } from "../helpers/schema";

describe("eventSong schema", () => {
  it("생성에는 uuid 형식의 일정과 곡 id가 필요하다", () => {
    expect(invalidFields(createEventSongSchema, { eventId: UUID, songId: UUID })).toEqual([]);
    expect(invalidFields(createEventSongSchema, { eventId: "1" })).toEqual(["eventId", "songId"]);
  });

  it("DB 응답에는 곡 정보가 있어야 한다", () => {
    const row = { id: UUID, eventId: UUID, songId: UUID, createdAt: new Date() };
    const song = { id: UUID, name: "곡", artist: "아티스트" };
    expect(invalidFields(eventSongSchema, { ...row, song })).toEqual([]);
    expect(invalidFields(eventSongSchema, row)).toEqual(["song"]);
  });
});
