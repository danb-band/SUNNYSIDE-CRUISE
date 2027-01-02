// @vitest-environment jsdom
import { DndContext, type DndContextProps } from "@dnd-kit/core";
import { screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSeasonAction,
  hardDeleteSeasonAction,
  updateSeasonAction,
} from "@features/season/actions";
import { seasonKeys } from "@features/season/queries/keys";
import type { Season } from "@features/season/schema";
import { updateSongAction } from "@features/song/actions";
import { songKeys } from "@features/song/queries/keys";
import { AddSeasonCard } from "@/components/season/AddSeasonCard";
import { SeasonColumn } from "@/components/season/SeasonColumn";
import { SeasonPageClient } from "@/components/season/SeasonPageClient";
import { client, ORG, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { mockRealtime } from "../helpers/realtime";
import {
  button,
  click,
  delay,
  iconButtons,
  perform,
  press,
  renderScreen,
  text,
  type,
} from "../helpers/screen";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ orgSlug: "band" }),
}));
// jsdom에는 위치 정보가 없어 마우스로 끌 수 없으므로, 화면이 넘긴 콜백을 직접 부른다.
const dnd = vi.hoisted(() => ({ props: {} as DndContextProps }));
vi.mock("@dnd-kit/core", async (importOriginal) => {
  const original = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...original,
    DndContext: (props: DndContextProps) => {
      dnd.props = props;
      return <original.DndContext {...props} />;
    },
    DragOverlay: ({ children }: { children: ReactNode }) => children,
  };
});
vi.mock("@libs/supabase/client");
vi.mock("@/components/navigation/AppNav", () => ({ AppNav: () => null }));
vi.mock("@features/song/actions", () => ({
  updateSongAction: vi.fn(),
  getSongsBySeasonAction: async () => [],
}));
vi.mock("@features/season/actions", () => ({
  createSeasonAction: vi.fn(),
  updateSeasonAction: vi.fn(),
  hardDeleteSeasonAction: vi.fn(),
}));

resetQueryCacheAfterEach();

const season = { id: "1", name: "봄 공연", sortOrder: 0, isArchived: false } as Season;
const songs = [
  { id: "b", seasonId: "1", name: "둘째", artist: "가수", sortOrder: 2 },
  { id: "a", seasonId: "1", name: "첫째", artist: "가수", sortOrder: 1 },
];
const archived = { ...season, id: "2", name: "지난 공연", isArchived: true };
let subscribed: ReturnType<typeof mockRealtime>;
beforeEach(() => {
  subscribed = mockRealtime();
  client.setQueryData(seasonKeys.lists(ORG), [season, archived]);
  client.setQueryData(songKeys.bySeason(ORG, "1"), songs);
  client.setQueryData(songKeys.bySeason(ORG, "2"), []);
});

describe("시즌 화면", () => {
  it("보관하지 않은 시즌을 보여주고, 버튼으로 보관한 시즌을 본다", async () => {
    await renderScreen(<SeasonPageClient />, "OWNER");
    expect(text()).toContain("봄 공연");
    expect(text()).not.toContain("지난 공연");
    // 좁은 화면과 넓은 화면에 하나씩 있다.
    expect(screen.getAllByText("New Season")).toHaveLength(2);

    await click(button("Show Archived"));
    expect(text()).not.toContain("봄 공연");
    expect(text()).toContain("지난 공연");
    expect(text()).not.toContain("New Season");

    await click(button("Show Active"));
    expect(text()).toContain("봄 공연");
  });

  it("멤버에게는 시즌을 추가, 수정, 보관, 삭제하는 버튼을 보여주지 않는다", async () => {
    await renderScreen(<SeasonPageClient />, "MEMBER");
    expect(text()).toContain("봄 공연");
    expect(text()).not.toContain("New Season");
    for (const icon of ["pencil", "archive", "trash-2"]) {
      // 상단의 Show Archived 버튼은 모두에게 보인다.
      const buttons = iconButtons(icon).filter((b) => b.textContent !== "Show Archived");
      expect(buttons).toEqual([]);
    }
  });

  it("시즌과 곡의 변경을 구독한다", async () => {
    await renderScreen(<SeasonPageClient />);
    expect(subscribed.map((channel) => channel.config.table).sort()).toEqual(["season", "song"]);
  });

  it("곡을 끄는 동안 따라다니는 카드를 보여주고, 취소하면 없앤다", async () => {
    await renderScreen(<SeasonPageClient />);
    const count = () => screen.getAllByText("첫째").length;
    const before = count();
    await perform(() => dnd.props.onDragStart!({ active: { id: "a" } } as never));
    expect(count()).toBe(before + 1);
    await perform(() => dnd.props.onDragCancel!({} as never));
    expect(count()).toBe(before);
  });

  it("곡을 놓으면 순서를 저장하고, 실패했을 때만 알린다", async () => {
    vi.mocked(updateSongAction).mockResolvedValueOnce({ ...songs[0], sortOrder: 0 } as never);
    await renderScreen(<SeasonPageClient />);
    const drop = () =>
      perform(() => dnd.props.onDragEnd!({ active: { id: "b" }, over: { id: "a" } } as never));
    await drop();
    expect(vi.mocked(updateSongAction).mock.calls).toEqual([["b", ORG, { sortOrder: 0 }]]);
    expect(screen.queryByRole("alert")).toBeNull();

    client.setQueryData(songKeys.bySeason(ORG, "1"), songs);
    vi.mocked(updateSongAction).mockRejectedValue(new Error("fail"));
    await drop();
    expect(screen.getByRole("alert").textContent).toContain("순서를 저장하지 못했습니다.");
  });

  it("시즌을 순서대로 보여준다", async () => {
    client.setQueryData(seasonKeys.lists(ORG), [
      { ...season, name: "나중", sortOrder: 2 },
      { ...season, id: "2", name: "먼저", sortOrder: 1 },
    ]);
    await renderScreen(<SeasonPageClient />);
    // 좁은 화면과 넓은 화면에 한 벌씩 있다.
    const names = screen.getAllByText(/먼저|나중/).map((name) => name.textContent);
    expect(names).toEqual(["먼저", "나중", "먼저", "나중"]);
  });

  it("시즌이 없으면 안내한다", async () => {
    client.setQueryData(seasonKeys.lists(ORG), []);
    await renderScreen(<SeasonPageClient />, "MEMBER");
    expect(text()).toContain("No seasons yet");
  });
});

describe.each(["grid", "carousel"] as const)("시즌 칸 (%s)", (variant) => {
  const renderColumn = (value = season) =>
    renderScreen(
      <DndContext>
        <SeasonColumn season={value} variant={variant} />
      </DndContext>,
      "OWNER",
    );

  it("곡을 순서대로 보여주고, 누르면 곡 상세로 이동한다", async () => {
    await renderColumn();
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "봄 공연",
      "첫째",
      "둘째",
    ]);
    expect(text()).toContain("봄 공연2");
    await click(screen.getByText("둘째"));
    expect(router.push.mock.calls).toEqual([["/org/band/song/b"]]);
  });

  it("곡이 없으면 안내하고, 곡 추가 창을 열 수 있다", async () => {
    await renderColumn(archived);
    expect(text()).toContain("No songs yet");
    for (const name of ["Add song", "Add a song"]) {
      await click(button(name));
      expect(screen.getByRole("dialog").textContent).toContain("새 노래 추가");
      await click(button("취소"));
    }
  });
});

describe("시즌 수정", () => {
  const renderColumn = (value = season) =>
    renderScreen(
      <DndContext>
        <SeasonColumn season={value} />
      </DndContext>,
      "OWNER",
    );
  const edit = async (name: string) => {
    await click(iconButtons("pencil")[0]);
    await type(screen.getByRole("textbox"), name);
  };
  const isEditing = () => screen.queryByRole("textbox") !== null;

  it("이름을 바꾸고 Enter나 확인 버튼으로 저장한다", async () => {
    vi.mocked(updateSeasonAction).mockResolvedValue({ ...season, name: "여름" });
    await renderColumn();
    await edit("여름");
    await press(screen.getByRole("textbox"), "Enter");
    expect(isEditing()).toBe(false);
    await edit("가을");
    await click(iconButtons("check")[0]);
    expect(vi.mocked(updateSeasonAction).mock.calls).toEqual([
      ["1", ORG, { name: "여름" }],
      ["1", ORG, { name: "가을" }],
    ]);
  });

  it("한글을 조합하는 중의 Enter로는 저장하지 않고, 조합이 끝난 뒤 한 번 저장한다", async () => {
    vi.mocked(updateSeasonAction).mockResolvedValue(season);
    await renderColumn();
    await edit("여름");
    await press(screen.getByRole("textbox"), "Enter", { isComposing: true });
    await press(screen.getByRole("textbox"), "Enter", { keyCode: 229 }); // Safari
    expect(updateSeasonAction).not.toHaveBeenCalled();
    await press(screen.getByRole("textbox"), "Enter");
    expect(updateSeasonAction).toHaveBeenCalledOnce();
  });

  it.each([" ", "봄 공연"])("이름이 비었거나 그대로면 저장하지 않고 닫는다: '%s'", async (name) => {
    await renderColumn();
    await edit(name);
    await press(screen.getByRole("textbox"), "Enter");
    expect(isEditing()).toBe(false);
    expect(updateSeasonAction).not.toHaveBeenCalled();
  });

  it("Escape나 취소 버튼을 누르면 입력을 버린다", async () => {
    await renderColumn();
    for (const cancel of [
      () => press(screen.getByRole("textbox"), "Escape"),
      () => click(iconButtons("x")[0]),
    ]) {
      await edit("여름");
      await cancel();
      expect(isEditing()).toBe(false);
      await click(iconButtons("pencil")[0]);
      expect(screen.getByDisplayValue("봄 공연")).toBeTruthy();
      await cancel();
    }
    expect(updateSeasonAction).not.toHaveBeenCalled();
  });

  it("[현재 동작] 저장에 실패하면 알려주지 않고 입력을 원래 이름으로 되돌린다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(updateSeasonAction).mockRejectedValue(new Error("fail"));
    await renderColumn();
    const before = text();
    await edit("여름");
    await press(screen.getByRole("textbox"), "Enter");
    expect(screen.getByDisplayValue("봄 공연")).toBeTruthy();
    await press(screen.getByRole("textbox"), "Escape");
    expect(text()).toBe(before);
  });

  it.each([
    ["보관", season, "Archive season", true],
    ["보관 해제", archived, "Unarchive season", false],
  ])("%s한다", async (_name, value, title, isArchived) => {
    vi.mocked(updateSeasonAction).mockResolvedValue({ ...value, isArchived });
    await renderColumn(value);
    await click(screen.getByTitle(title));
    expect(vi.mocked(updateSeasonAction).mock.calls).toEqual([[value.id, ORG, { isArchived }]]);
  });
});

it("확인을 거쳐 시즌을 삭제한다", async () => {
  await renderScreen(
    <DndContext>
      <SeasonColumn season={season} />
    </DndContext>,
    "OWNER",
  );
  await click(screen.getByTitle("Delete season"));
  expect(text()).toContain('"봄 공연" 시즌을 삭제하면 되돌릴 수 없습니다.');
  expect(hardDeleteSeasonAction).not.toHaveBeenCalled();
  await click(button("삭제"));
  expect(vi.mocked(hardDeleteSeasonAction).mock.calls).toEqual([["1", ORG]]);
});

describe("시즌 추가", () => {
  const open = async () => {
    await renderScreen(<AddSeasonCard nextSortOrder={3} />, "OWNER");
    await click(button("New Season"));
    return screen.getByPlaceholderText("시즌 이름...");
  };

  it("확인 버튼으로 추가하고, 추가하는 동안 다시 누를 수 없다", async () => {
    delay(createSeasonAction, { ...season, id: "3" });
    await type(await open(), "여름");
    await click(iconButtons("check")[0]);
    expect(createSeasonAction).toHaveBeenCalledOnce();
    expect(iconButtons("check")[0].disabled).toBe(true);
  });

  it("이름의 앞뒤 공백을 빼고 마지막 순서로 추가한다", async () => {
    vi.mocked(createSeasonAction).mockResolvedValue({ ...season, id: "3" });
    await type(await open(), " 여름 ");
    await press(screen.getByRole("textbox"), "Enter");
    expect(vi.mocked(createSeasonAction).mock.calls).toEqual([
      [{ name: "여름", sortOrder: 3, isArchived: false }, ORG],
    ]);
    await click(button("New Season"));
    expect(screen.getByRole("textbox")).toHaveProperty("value", "");
  });

  it("한글을 조합하는 중의 Enter로는 저장하지 않고, 조합이 끝난 뒤 한 번 저장한다", async () => {
    vi.mocked(createSeasonAction).mockResolvedValue(season);
    await type(await open(), "여름");
    await press(screen.getByRole("textbox"), "Enter", { isComposing: true });
    await press(screen.getByRole("textbox"), "Enter", { keyCode: 229 }); // Safari
    expect(createSeasonAction).not.toHaveBeenCalled();
    await press(screen.getByRole("textbox"), "Enter");
    expect(createSeasonAction).toHaveBeenCalledOnce();
  });

  it("이름이 공백이면 추가하지 않는다", async () => {
    await type(await open(), " ");
    expect(iconButtons("check")[0].disabled).toBe(true);
    await press(screen.getByRole("textbox"), "Enter");
    expect(createSeasonAction).not.toHaveBeenCalled();
  });

  it("Escape나 취소 버튼을 누르면 입력을 버린다", async () => {
    await open();
    for (const cancel of [
      () => press(screen.getByRole("textbox"), "Escape"),
      () => click(iconButtons("x")[0]),
    ]) {
      await type(screen.getByRole("textbox"), "여름");
      await cancel();
      await click(button("New Season"));
      expect(screen.getByRole("textbox")).toHaveProperty("value", "");
    }
  });

  it("[현재 동작] 실패하면 입력은 유지하지만 알려주지 않는다", async () => {
    vi.mocked(createSeasonAction).mockRejectedValue(new Error("fail"));
    await type(await open(), "여름");
    const before = text();
    await press(screen.getByRole("textbox"), "Enter");
    expect(createSeasonAction).toHaveBeenCalledOnce();
    expect(screen.getByDisplayValue("여름")).toBeTruthy();
    expect(text()).toBe(before);
  });
});
