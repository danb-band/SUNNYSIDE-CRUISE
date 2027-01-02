// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createSongAction, softDeleteSongAction, updateSongAction } from "@features/song/actions";
import { useSongHandlers } from "@features/song/hooks/useSongHandlers";
import { useSongLogic } from "@features/song/hooks/useSongLogic";
import { songKeys } from "@features/song/queries/keys";
import { describeDelete, describeForm, expectSubmitErrors } from "../helpers/formHandlers";
import { client, ORG, renderInOrg, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { UUID } from "../helpers/schema";

vi.mock("@features/song/actions", () => ({
  createSongAction: vi.fn(),
  updateSongAction: vi.fn(),
  softDeleteSongAction: vi.fn(),
}));

const initialData = {
  seasonId: UUID,
  name: "곡",
  artist: "아티스트",
  description: "설명",
  youtubeUrl: "https://youtu.be/test",
  sortOrder: 1,
};
type Handlers = ReturnType<typeof useSongHandlers>;
const form = {
  initial: initialData,
  field: "youtubeUrl",
  enterValid: (h: Handlers) => h.handleChangeField("youtubeUrl", "https://youtu.be/new"),
  enterInvalid: (h: Handlers) => h.handleChangeField("youtubeUrl", "잘못된 주소"),
  returns: { id: "song", seasonId: UUID },
};

describeForm({
  ...form,
  name: "useSongHandlers 추가",
  useHook: (callbacks) => useSongHandlers({ mode: "create", initialData, ...callbacks }),
  action: createSongAction,
  args: [ORG, { ...initialData, youtubeUrl: "https://youtu.be/new" }],
  successMessage: "Song created successfully",
});

describeForm({
  ...form,
  name: "useSongHandlers 수정",
  useHook: (callbacks) =>
    useSongHandlers({ mode: "update", songId: "song", initialData, ...callbacks }),
  action: updateSongAction,
  args: ["song", ORG, { ...initialData, youtubeUrl: "https://youtu.be/new" }],
  successMessage: "Song updated successfully",
});

describeDelete({
  name: "useSongHandlers 삭제",
  useHook: (callbacks) =>
    useSongHandlers({ mode: "update", songId: "song", initialData, ...callbacks }),
  run: (h) => h.handleDeleteSong("song"),
  action: softDeleteSongAction,
  args: ["song", ORG],
  successMessage: "Song deleted successfully",
});

describe("곡 폼", () => {
  resetQueryCacheAfterEach();

  it("필수 값이 없으면 추가할 수 없다", async () => {
    await expectSubmitErrors(
      () => useSongHandlers({ mode: "create", initialData: { seasonId: UUID } }),
      ["name", "artist", "youtubeUrl"],
    );
    expect(createSongAction).not.toHaveBeenCalled();
  });

  it("추가한 뒤에는 처음 값으로 비운다", async () => {
    vi.mocked(createSongAction).mockResolvedValue(form.returns as never);
    const { result } = renderInOrg(() => useSongHandlers({ mode: "create", initialData }));
    act(() => result.current.handleChangeField("name", "새 곡"));
    await act(() => result.current.handleSubmit());
    expect(result.current.formState.formData).toEqual(initialData);
  });

  it("삭제하면 곡이 있던 시즌의 목록에서 뺀다", async () => {
    client.setQueryData(songKeys.bySeason(ORG, UUID), [{ id: "song" }, { id: "other" }]);
    const { result } = renderInOrg(() =>
      useSongHandlers({ mode: "update", songId: "song", initialData }),
    );
    await act(() => result.current.handleDeleteSong("song"));
    expect(client.getQueryData(songKeys.bySeason(ORG, UUID))).toEqual([{ id: "other" }]);
  });

  describe("서버에서 곡이 바뀌었을 때의 수정 폼", () => {
    const render = () => {
      let data = initialData;
      const view = renderInOrg(() =>
        useSongHandlers({ mode: "update", songId: "song", initialData: data }),
      );
      const receive = (changed: Partial<typeof initialData>) => {
        data = { ...data, ...changed };
        view.rerender();
      };
      return { result: view.result, receive };
    };

    it.each([
      { seasonId: "other-season" },
      { name: "서버에서 바뀜" },
      { artist: "서버에서 바뀜" },
      { description: "서버에서 바뀜" },
      { youtubeUrl: "https://youtu.be/changed" },
      { sortOrder: 9 },
    ])("편집 중이 아니면 바뀐 값을 반영한다: %o", (changed) => {
      const { result, receive } = render();
      receive(changed);
      expect(result.current.formState.formData).toEqual({ ...initialData, ...changed });
    });

    it("편집 중이면 입력을 유지한다", () => {
      const { result, receive } = render();
      act(() => result.current.handleChangeField("artist", "편집 중"));
      receive({ name: "서버에서 바뀜" });
      expect(result.current.formState.formData).toEqual({ ...initialData, artist: "편집 중" });
    });
  });
});

describe("useSongLogic", () => {
  resetQueryCacheAfterEach();

  const render = () => {
    client.setQueryData(songKeys.bySeason(ORG, UUID), [
      { id: "b", name: "Second", sortOrder: 2 },
      { id: "a", name: "First", sortOrder: 1 },
    ]);
    return renderInOrg(() => useSongLogic(UUID)).result.current;
  };

  it("곡을 순서대로 반환한다", () => {
    expect(render().songs.map((song) => song.id)).toEqual(["a", "b"]);
  });

  it("올바른 곡은 통과한다", () => {
    expect(render().validateSongData(initialData)).toEqual({ isValid: true, errors: {} });
  });

  it.each([
    [
      "대소문자만 다른 같은 이름",
      { name: "first" },
      { name: "같은 시즌에 이름이 같은 곡이 있습니다." },
    ],
    ["빈 이름", { name: " " }, { name: "곡명을 입력해주세요." }],
    ["이름의 앞뒤 공백", { name: " 곡" }, { name: "곡명의 앞뒤 공백을 지워주세요." }],
    ["빈 아티스트", { artist: "" }, { artist: "아티스트를 입력해주세요." }],
    [
      "아티스트의 앞뒤 공백",
      { artist: "아티스트 " },
      { artist: "아티스트의 앞뒤 공백을 지워주세요." },
    ],
    ["음수 순서", { sortOrder: -1 }, { sortOrder: "순서는 0 이상이어야 합니다." }],
    [
      "유튜브가 아닌 주소",
      { youtubeUrl: "https://example.com" },
      { youtubeUrl: "유튜브 주소를 입력해주세요." },
    ],
    ["주소가 아닌 값", { youtubeUrl: "주소" }, { youtubeUrl: "유튜브 주소를 입력해주세요." }],
  ])("%s은(는) 거부한다", (_name, data, errors) => {
    expect(render().validateSongData({ ...initialData, ...data })).toEqual({
      isValid: false,
      errors,
    });
  });
});
