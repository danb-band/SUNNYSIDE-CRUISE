// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSongAction, softDeleteSongAction, updateSongAction } from "@features/song/actions";
import { songKeys } from "@features/song/queries/keys";
import type { Song } from "@features/song/schema";
import { toggleSongLikeAction } from "@features/songLike/actions";
import { songLikeKeys } from "@features/songLike/queries/keys";
import { AddSongDialog } from "@/components/song/AddSongDialog";
import { LikeButton } from "@/components/song/LikeButton";
import { extractYoutubeId, SongDetailContent } from "@/components/song/SongDetailContent";
import { SongDetailPage } from "@/components/song/SongDetailPage";
import { SongModalRoute } from "@/components/song/SongModalRoute";
import { client, ORG, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { mockRealtime } from "../helpers/realtime";
import { UUID } from "../helpers/schema";
import {
  button,
  click,
  delay,
  iconButtons,
  renderScreen,
  text,
  type,
  valueOf,
} from "../helpers/screen";

const navigation = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), pathname: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
  useParams: () => ({ orgSlug: "band" }),
  usePathname: () => navigation.pathname,
}));
vi.mock("@libs/supabase/client");
vi.mock("@/components/player/PlayerSection", () => ({ PlayerSection: () => null }));
vi.mock("@/components/comment/CommentSection", () => ({ CommentSection: () => null }));
vi.mock("@features/user/actions", () => ({ getCurrentUserIdAction: async () => "me" }));
vi.mock("@features/songLike/actions", () => ({
  getSongLikedByUserAction: async () => null,
  toggleSongLikeAction: vi.fn(),
}));
vi.mock("@features/song/actions", () => ({
  createSongAction: vi.fn(),
  updateSongAction: vi.fn(),
  softDeleteSongAction: vi.fn(),
}));

resetQueryCacheAfterEach();

const song = {
  id: "song",
  seasonId: UUID,
  name: "곡",
  artist: "가수",
  description: "설명",
  youtubeUrl: "https://youtu.be/abc",
  sortOrder: 1,
  likeCount: 2,
} as Song;
let subscribed: ReturnType<typeof mockRealtime>;
beforeEach(() => {
  subscribed = mockRealtime();
});

it.each([
  ["https://www.youtube.com/watch?v=abc&t=10", "abc"],
  ["https://youtu.be/abc?si=1", "abc"],
  ["https://www.youtube.com/embed/abc?rel=0", "abc"],
  ["https://www.youtube.com/shorts/abc", null],
  ["https://example.com", null],
])("extractYoutubeId(%s)는 %s다", (url, id) => {
  expect(extractYoutubeId(url)).toBe(id);
});

describe("곡 상세", () => {
  const fields = {
    곡명: "name",
    아티스트: "artist",
    "유튜브 URL": "youtubeUrl",
    설명: "description",
  };

  it("현재 값으로 수정을 시작하고, 저장하면 바뀐 값을 보여준다", async () => {
    vi.mocked(updateSongAction).mockImplementation(
      async (_id, _orgId, data) => ({ ...song, ...data }) as Song,
    );
    client.setQueryData(songKeys.detail(ORG, "song"), song);
    await renderScreen(<SongDetailPage songId="song" />);
    expect(text()).toContain("곡가수설명");
    await click(iconButtons("pencil")[0]);
    for (const [label, field] of Object.entries(fields)) {
      expect(valueOf(screen.getByLabelText(label))).toBe(song[field as keyof Song]);
    }
    const changed = {
      name: "새 곡",
      artist: "새 가수",
      youtubeUrl: "https://youtu.be/new",
      description: "새 설명",
    };
    for (const [label, field] of Object.entries(fields)) {
      await type(screen.getByLabelText(label), changed[field as keyof typeof changed]);
    }
    await click(button("저장"));
    expect(vi.mocked(updateSongAction).mock.calls).toEqual([
      ["song", ORG, { seasonId: UUID, sortOrder: 1, ...changed }],
    ]);
    expect(text()).toContain("새 곡새 가수새 설명");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("취소하면 모든 입력을 되돌린다", async () => {
    await renderScreen(<SongDetailContent song={song} onClose={vi.fn()} />);
    await click(iconButtons("pencil")[0]);
    for (const label of Object.keys(fields)) await type(screen.getByLabelText(label), "바꿈");
    await click(button("취소"));
    expect(text()).toContain("곡가수설명");
    await click(iconButtons("pencil")[0]);
    for (const [label, field] of Object.entries(fields)) {
      expect(valueOf(screen.getByLabelText(label))).toBe(song[field as keyof Song]);
    }
    expect(updateSongAction).not.toHaveBeenCalled();
  });

  it.each([
    ["곡명", "", "곡명을 입력해주세요."],
    ["아티스트", "", "아티스트를 입력해주세요."],
    ["유튜브 URL", "주소", "올바른 주소를 입력해주세요."],
  ])("%s이(가) 잘못되면 저장하지 않고 이유를 알려준다", async (label, value, message) => {
    await renderScreen(<SongDetailContent song={song} onClose={vi.fn()} />);
    await click(iconButtons("pencil")[0]);
    await type(screen.getByLabelText(label), value);
    await click(button("저장"));
    expect(updateSongAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText(label).parentElement!.textContent).toContain(message);
  });

  it("저장하지 못하면 알려주고 입력을 유지한다", async () => {
    vi.mocked(updateSongAction).mockRejectedValue(new Error("실패한 이유"));
    await renderScreen(<SongDetailContent song={song} onClose={vi.fn()} />);
    await click(iconButtons("pencil")[0]);
    await type(screen.getByLabelText("곡명"), "새 곡");
    await click(button("저장"));
    expect(text()).toContain("곡을 저장하지 못했습니다");
    expect(text()).not.toContain("실패한 이유");
    expect(valueOf(screen.getByLabelText("곡명"))).toBe("새 곡");
  });

  it("확인을 거쳐 삭제하고 닫는다", async () => {
    const onClose = vi.fn();
    await renderScreen(<SongDetailContent song={song} onClose={onClose} />);
    await click(iconButtons("trash-2")[0]);
    expect(screen.getByRole("dialog").textContent).toContain(
      "이 곡을 삭제하면 되돌릴 수 없습니다.",
    );
    expect(softDeleteSongAction).not.toHaveBeenCalled();
    await click(button("삭제"));
    expect(vi.mocked(softDeleteSongAction).mock.calls).toEqual([["song", ORG]]);
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("곡 상세 창", () => {
  beforeEach(() => {
    navigation.pathname = "/org/band/song/song";
    client.setQueryData(songKeys.detail(ORG, "song"), song);
  });

  it("곡과 좋아요의 변경을 구독한다", async () => {
    await renderScreen(<SongDetailPage songId="song" />);
    await waitFor(() =>
      expect(subscribed.map((channel) => channel.config.table).sort()).toEqual([
        "song",
        "song_like",
      ]),
    );
  });

  it("영상을 보여주고, 다른 화면으로 이동하면 재생이 계속되지 않도록 영상을 없앤다", async () => {
    const view = await renderScreen(<SongDetailPage songId="song" />);
    expect(screen.getByTitle("YouTube video").getAttribute("src")).toBe(
      "https://www.youtube.com/embed/abc",
    );
    navigation.pathname = "/org/band/season";
    await view.update(<SongDetailPage songId="song" />);
    expect(screen.queryByTitle("YouTube video")).toBeNull();
  });

  it("곡이 없으면 아무것도 보여주지 않는다", async () => {
    client.setQueryData(songKeys.detail(ORG, "song"), null);
    await renderScreen(<SongDetailPage songId="song" />);
    expect(text()).toBe("");
  });

  it("주소로 바로 들어왔으면 닫을 때 시즌 화면으로 간다", async () => {
    await renderScreen(<SongDetailPage songId="song" />);
    await click(button("Close"));
    expect(navigation.push.mock.calls).toEqual([["/org/band/season"]]);
  });

  it("시즌 화면 위에 열었으면 닫을 때 뒤로 간다", async () => {
    await renderScreen(<SongModalRoute songId="song" />);
    await click(button("Close"));
    expect(navigation.back).toHaveBeenCalledOnce();
    expect(navigation.push).not.toHaveBeenCalled();
  });
});

describe("좋아요 버튼", () => {
  it("누르면 취소 버튼으로, 다시 누르면 좋아요 버튼으로 바뀐다", async () => {
    vi.mocked(toggleSongLikeAction)
      .mockResolvedValueOnce({ likeId: "like" })
      .mockResolvedValueOnce({ likeId: null });
    await renderScreen(<LikeButton song={song} />);
    expect(text()).toBe("2");
    await click(button("좋아요"));
    await click(button("좋아요 취소"));
    expect(button("좋아요")).toBeTruthy();
    expect(vi.mocked(toggleSongLikeAction).mock.calls).toEqual([
      ["song", ORG],
      ["song", ORG],
    ]);
  });

  it("좋아요 수는 0보다 작게 보이지 않는다", async () => {
    client.setQueryData(songLikeKeys.byUser(ORG, "song"), null);
    await renderScreen(<LikeButton song={{ ...song, likeCount: -1 }} />);
    expect(text()).toBe("0");
  });
});

describe("곡 추가 창", () => {
  const open = async () => {
    client.setQueryData(songKeys.bySeason(ORG, UUID), [song]);
    const props = { onOpenChange: vi.fn(), onSubmit: vi.fn() };
    await renderScreen(<AddSongDialog seasonId={UUID} open {...props} />);
    return props;
  };
  const fill = async (name: string) => {
    await type(screen.getByLabelText(/곡명/), name);
    await type(screen.getByLabelText(/아티스트/), "가수");
    await type(screen.getByLabelText(/유튜브/), "https://youtu.be/new");
  };

  it("필수 값을 채워야 추가할 수 있고, 영상을 미리 보여준다", async () => {
    vi.mocked(createSongAction).mockResolvedValue({ ...song, id: "new" });
    await open();
    expect(button("추가하기").disabled).toBe(true);
    await fill("새 곡");
    expect(screen.getByTitle("YouTube video preview").getAttribute("src")).toBe(
      "https://www.youtube.com/embed/new",
    );
    await click(button("추가하기"));
    expect(vi.mocked(createSongAction).mock.calls).toEqual([
      [
        ORG,
        expect.objectContaining({
          seasonId: UUID,
          name: "새 곡",
          artist: "가수",
          youtubeUrl: "https://youtu.be/new",
        }),
      ],
    ]);
  });

  it("추가하는 동안 다시 누를 수 없다", async () => {
    delay(createSongAction, { ...song, id: "new" });
    await open();
    await fill("새 곡");
    await click(button("추가하기"));
    expect(button("추가 중...").disabled).toBe(true);
  });

  it("입력하기 전에는 오류를 보여주지 않는다", async () => {
    await open();
    expect(text()).not.toContain("입력해주세요");
  });

  it.each([
    [/곡명/, "곡", "같은 시즌에 이름이 같은 곡이 있습니다."],
    [/곡명/, "새 곡 ", "곡명의 앞뒤 공백을 지워주세요."],
    [/곡명/, "", "곡명을 입력해주세요."],
    [/아티스트/, "", "아티스트를 입력해주세요."],
    [/유튜브/, "https://example.com", "유튜브 주소를 입력해주세요."],
  ])("추가할 수 없으면 이유를 입력칸 아래에 보여준다: %s '%s'", async (label, value, message) => {
    await open();
    await fill("새 곡");
    expect(button("추가하기").disabled).toBe(false);
    await type(screen.getByLabelText(label), value);
    expect(button("추가하기").disabled).toBe(true);
    expect(screen.getByLabelText(label).parentElement!.textContent).toContain(message);
  });

  it("취소하면 창을 닫는다", async () => {
    const { onOpenChange } = await open();
    await click(button("취소"));
    expect(onOpenChange.mock.calls).toEqual([[false]]);
  });
});
