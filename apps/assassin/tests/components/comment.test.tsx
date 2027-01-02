// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCommentAction,
  getCommentsBySongPaginatedAction,
  softDeleteCommentAction,
  updateCommentAction,
} from "@features/comment/actions";
import type { Comment } from "@features/comment/schema";
import { CommentSection } from "@/components/comment/CommentSection";
import { ORG, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { mockRealtime } from "../helpers/realtime";
import { UUID } from "../helpers/schema";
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
  valueOf,
} from "../helpers/screen";

vi.mock("@libs/supabase/client");
vi.mock("@features/user/actions", () => ({ getCurrentUserIdAction: async () => "me" }));
vi.mock("@features/comment/actions", () => ({
  getCommentsBySongPaginatedAction: vi.fn(),
  createCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
  softDeleteCommentAction: vi.fn(),
}));

resetQueryCacheAfterEach();

const NOW = new Date("2026-03-10T12:00:00+09:00");
const comment = (id: string, userId: string, createdAt = NOW) =>
  ({
    id,
    userId,
    songId: UUID,
    content: `댓글 ${id}`,
    createdAt,
    profile: { name: userId },
  }) as Comment;
const respond = (comments: Comment[], nextCursor: string | null = null) =>
  vi.mocked(getCommentsBySongPaginatedAction).mockResolvedValueOnce({ comments, nextCursor });

/** 목록의 끝이 화면에 보이게 한다. */
let reachEnd: (isIntersecting?: boolean) => Promise<void>;
let subscribed: ReturnType<typeof mockRealtime>;
beforeEach(() => {
  subscribed = mockRealtime();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
      observe() {
        reachEnd = (isIntersecting = true) => perform(() => this.callback([{ isIntersecting }]));
      }
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const render = () => renderScreen(<CommentSection songId={UUID} />);
const input = () => screen.getByPlaceholderText("댓글을 입력하세요...");

describe("댓글 목록", () => {
  it("없으면 안내하고, 새 댓글을 구독한다", async () => {
    respond([]);
    await render();
    expect(text()).toContain("아직 댓글이 없습니다.");
    expect(subscribed.map((c) => c.name)).toEqual([`realtime:comment:${ORG}:${UUID}`]);
  });

  it("끝까지 내리면 다음 댓글을 이어 붙이고, 더 없으면 불러오지 않는다", async () => {
    respond([comment("1", "me")], "cursor");
    respond([comment("2", "me")]);
    await render();
    expect(text()).not.toContain("댓글 2");
    await reachEnd(false);
    expect(getCommentsBySongPaginatedAction).toHaveBeenCalledOnce();
    await reachEnd();
    expect(text()).toMatch(/댓글 1.*댓글 2/);
    await reachEnd();
    expect(vi.mocked(getCommentsBySongPaginatedAction).mock.calls).toEqual([
      [UUID, ORG, 20, undefined],
      [UUID, ORG, 20, "cursor"],
    ]);
  });

  it("내 댓글에만 수정과 삭제 버튼이 있다", async () => {
    respond([comment("1", "someone"), comment("2", "me")]);
    await render();
    expect(iconButtons("pencil")).toHaveLength(1);
    expect(iconButtons("trash-2")).toHaveLength(1);
    expect(iconButtons("pencil")[0].parentElement!.parentElement!.textContent).toContain("댓글 2");
  });

  it.each([
    [0, "방금 전"],
    [1, "1분 전"],
    [59, "59분 전"],
    [60, "1시간 전"],
    [23 * 60 + 59, "23시간 전"],
    [24 * 60, "1일 전"],
    [7 * 24 * 60 - 1, "6일 전"],
    [7 * 24 * 60, "2026년 3월 3일"],
  ])("%i분 전에 쓴 댓글은 '%s'로 표시한다", async (minutes, label) => {
    respond([comment("1", "me", new Date(NOW.getTime() - minutes * 60_000))]);
    await render();
    expect(text()).toContain(label);
  });
});

describe("댓글 작성", () => {
  it("Enter로 저장하고 입력을 비운다", async () => {
    respond([]);
    vi.mocked(createCommentAction).mockResolvedValue(comment("1", "me"));
    await render();
    await type(input(), "안녕");
    await press(input(), "Enter");
    expect(vi.mocked(createCommentAction).mock.calls).toEqual([
      [ORG, { songId: UUID, content: "안녕" }],
    ]);
    expect(valueOf(input())).toBe("");
  });

  it("저장하는 동안 다시 보낼 수 없다", async () => {
    respond([]);
    delay(createCommentAction, comment("1", "me"));
    await render();
    await type(input(), "안녕");
    await click(iconButtons("send")[0]);
    expect(document.querySelector<HTMLButtonElement>("button")!.disabled).toBe(true);
    await press(input(), "Enter");
    expect(createCommentAction).toHaveBeenCalledOnce();
  });

  it("공백만 있거나 Shift+Enter면 저장하지 않는다", async () => {
    respond([]);
    await render();
    await type(input(), " ");
    await press(input(), "Enter");
    expect(iconButtons("send")[0].disabled).toBe(true);
    await type(input(), "안녕");
    await press(input(), "Enter", { shiftKey: true });
    expect(createCommentAction).not.toHaveBeenCalled();
  });

  it("한글을 조합하는 중의 Enter로는 저장하지 않고, 조합이 끝난 뒤 한 번 저장한다", async () => {
    respond([]);
    vi.mocked(createCommentAction).mockResolvedValue(comment("1", "me"));
    await render();
    await type(input(), "안녕");
    await press(input(), "Enter", { isComposing: true });
    await press(input(), "Enter", { keyCode: 229 }); // Safari
    expect(createCommentAction).not.toHaveBeenCalled();
    await press(input(), "Enter");
    expect(createCommentAction).toHaveBeenCalledOnce();
    expect(valueOf(input())).toBe("");
  });
});

describe("댓글 수정과 삭제", () => {
  const edit = async (content: string) => {
    await click(iconButtons("pencil")[0]);
    await type(screen.getByDisplayValue("댓글 1"), content);
  };
  const render1 = async () => {
    respond([comment("1", "me")]);
    await render();
  };

  it("내용을 바꿔 저장한다", async () => {
    vi.mocked(updateCommentAction).mockResolvedValue(comment("1", "me"));
    await render1();
    await edit("수정");
    await click(button("저장"));
    expect(vi.mocked(updateCommentAction).mock.calls).toEqual([
      ["1", ORG, { songId: UUID, content: "수정" }],
    ]);
    expect(screen.queryByText("저장")).toBeNull();
  });

  it("공백만 있으면 저장할 수 없고, 취소하면 입력을 버린다", async () => {
    await render1();
    await edit(" ");
    expect(button("저장").disabled).toBe(true);
    await click(button("취소"));
    expect(text()).toContain("댓글 1");
    await click(iconButtons("pencil")[0]);
    expect(screen.getByDisplayValue("댓글 1")).toBeTruthy();
  });

  it("확인을 거쳐 삭제한다", async () => {
    await render1();
    await click(iconButtons("trash-2")[0]);
    expect(softDeleteCommentAction).not.toHaveBeenCalled();
    await click(button("삭제"));
    expect(vi.mocked(softDeleteCommentAction).mock.calls).toEqual([["1", ORG]]);
  });
});
