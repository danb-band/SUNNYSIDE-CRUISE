import { vi } from "vitest";
import EventSongService from "@features/eventSong/service";
import * as actions from "@features/eventSong/actions";
import { describeActions, USER } from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@features/eventSong/service");

const data = { eventId: "event", songId: "song" };

// 일정의 연주 곡은 서버 캐시에 담지 않으므로 무효화할 태그가 없다.
describeActions(EventSongService, [
  {
    name: "getSongsByEventAction",
    run: () => actions.getSongsByEventAction("event", "org"),
    calls: ["getSongsByEvent", "event", "org", USER.id],
  },
  {
    name: "addSongToEventAction",
    run: () => actions.addSongToEventAction("org", data),
    calls: ["addSongToEvent", data, "org", USER.id],
  },
  {
    name: "removeEventSongAction",
    run: () => actions.removeEventSongAction("link", "org"),
    calls: ["removeSongFromEvent", "link", "org", USER.id],
    returnsVoid: true,
  },
]);
