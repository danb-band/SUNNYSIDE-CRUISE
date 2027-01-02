// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPlayerAction,
  getPlayersBySongAction,
  softDeletePlayerAction,
  updatePlayerAction,
} from "@features/player/actions";
import { playerKeys } from "@features/player/queries/keys";
import type { Player } from "@features/player/schema";
import { userKeys } from "@features/user/queries/keys";
import { PlayerSection } from "@/components/player/PlayerSection";
import { client, ORG, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { mockRealtime } from "../helpers/realtime";
import { UUID } from "../helpers/schema";
import {
  button,
  click,
  iconButtons,
  perform,
  renderScreen,
  text,
  type,
  valueOf,
} from "../helpers/screen";

vi.mock("@libs/supabase/client");
vi.mock("@features/user/actions", () => ({}));
vi.mock("@features/player/actions", () => ({
  getPlayersBySongAction: vi.fn(async () => []),
  createPlayerAction: vi.fn(),
  updatePlayerAction: vi.fn(),
  softDeletePlayerAction: vi.fn(),
}));

resetQueryCacheAfterEach();

const OTHER = "7c9e6679-7425-40de-944b-e07fc1f90ae8";
const player = {
  id: "player",
  songId: UUID,
  userId: UUID,
  instrument: "BASS",
  profile: { realName: "김하나" },
} as Player;

let subscribed: ReturnType<typeof mockRealtime>;
beforeEach(() => {
  subscribed = mockRealtime();
  vi.mocked(getPlayersBySongAction).mockResolvedValue([player]);
  client.setQueryData(playerKeys.bySong(ORG, UUID), [player]);
  client.setQueryData(userKeys.profilesBySong(ORG, UUID), [
    { id: UUID, realName: "김하나" },
    { id: OTHER, realName: "이두리" },
  ]);
});

const search = () => screen.getByPlaceholderText("이름 검색");
const options = () => screen.queryAllByRole("listitem").map((item) => item.textContent);
const focus = () => perform(() => fireEvent.focus(search()));
const select = async (name: string) => {
  await focus();
  await type(search(), name);
  await perform(() => fireEvent.mouseDown(screen.getByRole("listitem")));
};

describe("파트 목록", () => {
  it("파트와 수를 보여주고, 변경을 구독한다", async () => {
    await renderScreen(<PlayerSection songId={UUID} />);
    expect(subscribed.map((c) => c.name)).toEqual([`realtime:player:${ORG}:${UUID}`]);
    expect(text()).toBe("연주자1추가베이스김하나");
  });

  it("파트가 없으면 안내하고, 프로필이 없으면 알 수 없다고 표시한다", async () => {
    client.setQueryData(playerKeys.bySong(ORG, UUID), []);
    const view = await renderScreen(<PlayerSection songId={UUID} />);
    expect(text()).toContain("아직 연주자가 없습니다.");
    view.unmount();

    client.setQueryData(playerKeys.bySong(ORG, UUID), [{ ...player, profile: null }]);
    await renderScreen(<PlayerSection songId={UUID} />);
    expect(text()).toContain("알 수 없는 플레이어");
  });
});

describe("이름 검색", () => {
  it("입력한 글자가 들어간 멤버만 보여주고, 벗어나면 고른 사람으로 돌아간다", async () => {
    await renderScreen(<PlayerSection songId={UUID} />);
    await click(iconButtons("pencil")[0]);
    expect(valueOf(search())).toBe("김하나");
    await focus();
    expect(options()).toEqual(["김하나", "이두리"]);
    await type(search(), "두");
    expect(options()).toEqual(["이두리"]);
    await type(search(), "없는 사람");
    expect(options()).toEqual([]);
    await perform(() => fireEvent.blur(search()));
    expect(valueOf(search())).toBe("김하나");
  });
});

describe("파트 추가", () => {
  const open = async () => {
    await renderScreen(<PlayerSection songId={UUID} />);
    await click(button("추가"));
  };
  const add = () => click(iconButtons("plus")[0]);
  const isOpen = () => screen.queryByPlaceholderText("이름 검색") !== null;

  it("악기와 멤버를 골라 추가하면 입력란을 닫는다", async () => {
    vi.mocked(createPlayerAction).mockResolvedValue(player);
    await open();
    await click(screen.getByText("드럼"));
    await select("이두리");
    await add();
    expect(vi.mocked(createPlayerAction).mock.calls).toEqual([
      [ORG, { songId: UUID, userId: OTHER, instrument: "DRUM" }],
    ]);
    expect(isOpen()).toBe(false);
  });

  it("고르지 않고 추가하면 고르지 않은 항목을 알려준다", async () => {
    await open();
    await add();
    expect(text()).toContain("악기를 선택해주세요.멤버를 선택해주세요.");
    await click(screen.getByText("드럼"));
    expect(text()).not.toContain("악기를 선택해주세요.");
    expect(text()).toContain("멤버를 선택해주세요.");
    expect(isOpen()).toBe(true);
    expect(createPlayerAction).not.toHaveBeenCalled();
  });

  it("서버에서 실패하면 알려주고 입력을 유지한다", async () => {
    vi.mocked(createPlayerAction).mockRejectedValue(new Error("실패한 이유"));
    await open();
    await click(screen.getByText("드럼"));
    await select("이두리");
    await add();
    expect(text()).toContain("연주자를 추가하지 못했습니다");
    expect(valueOf(search())).toBe("이두리");
  });

  it("취소하면 입력란을 닫는다", async () => {
    await open();
    await click(iconButtons("x")[0]);
    expect(isOpen()).toBe(false);
  });
});

describe("파트 수정과 삭제", () => {
  const edit = async () => {
    await click(iconButtons("pencil")[0]);
    await click(screen.getByText("드럼"));
    await select("이두리");
  };

  it("악기와 멤버를 바꿔 저장한다", async () => {
    vi.mocked(updatePlayerAction).mockResolvedValue(player);
    await renderScreen(<PlayerSection songId={UUID} />);
    await edit();
    await click(iconButtons("save")[0]);
    expect(vi.mocked(updatePlayerAction).mock.calls).toEqual([
      ["player", ORG, { songId: UUID, userId: OTHER, instrument: "DRUM" }],
    ]);
    expect(screen.queryByPlaceholderText("이름 검색")).toBeNull();
    expect(text()).toContain("김하나");
  });

  it("저장하지 못하면 알려주고 입력을 유지한다", async () => {
    vi.mocked(updatePlayerAction).mockRejectedValue(new Error("실패한 이유"));
    await renderScreen(<PlayerSection songId={UUID} />);
    await edit();
    await click(iconButtons("save")[0]);
    expect(text()).toContain("연주자를 수정하지 못했습니다");
    expect(valueOf(search())).toBe("이두리");
  });

  it("취소하고 다시 열면 원래 값이다", async () => {
    vi.mocked(updatePlayerAction).mockResolvedValue(player);
    await renderScreen(<PlayerSection songId={UUID} />);
    await edit();
    await click(iconButtons("x")[0]);
    await click(iconButtons("pencil")[0]);
    await click(iconButtons("save")[0]);
    expect(vi.mocked(updatePlayerAction).mock.calls).toEqual([
      ["player", ORG, { songId: UUID, userId: UUID, instrument: "BASS" }],
    ]);
  });

  it("확인을 거쳐 삭제한다", async () => {
    await renderScreen(<PlayerSection songId={UUID} />);
    await click(iconButtons("trash-2")[0]);
    expect(softDeletePlayerAction).not.toHaveBeenCalled();
    await click(button("삭제"));
    expect(vi.mocked(softDeletePlayerAction).mock.calls).toEqual([["player", ORG]]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
