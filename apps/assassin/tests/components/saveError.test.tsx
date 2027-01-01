// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ReactElement, Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { createCalendarEventAction } from "@features/calendar/actions";
import { createCommentAction, updateCommentAction } from "@features/comment/actions";
import type { Comment } from "@features/comment/schema";
import { createSongAction } from "@features/song/actions";
import { CalendarEventUpsertDialog } from "@/components/calendar/CalendarEventUpsertDialog";
import { CommentInput } from "@/components/comment/CommentInput";
import { CommentItem } from "@/components/comment/CommentItem";
import { OrgProvider } from "@/components/org/OrgProvider";
import { AddSongDialog } from "@/components/song/AddSongDialog";
import { client, ORG, resetQueryCacheAfterEach } from "../helpers/queryCache";

vi.mock("@features/calendar/actions", () => ({ createCalendarEventAction: vi.fn() }));
vi.mock("@features/comment/actions", () => ({
  createCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
}));
vi.mock("@features/song/actions", () => ({
  createSongAction: vi.fn(),
  getSongsBySeasonAction: vi.fn(async () => []),
}));

const ID = "5f0c1f2e-1111-4111-8111-000000000001";
const ERROR = /못했습니다. 다시 시도해주세요/;

const renderInApp = (ui: ReactElement) =>
  act(async () => {
    render(
      <QueryClientProvider client={client}>
        <OrgProvider orgId={ORG} role="MEMBER">
          <Suspense fallback={null}>{ui}</Suspense>
        </OrgProvider>
      </QueryClientProvider>,
    );
  });
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const click = (button: HTMLElement) => act(async () => void fireEvent.click(button));
const value = (input: HTMLElement) => (input as HTMLInputElement).value;

describe("저장에 실패하면 오류를 보여주고 입력을 유지한다", () => {
  resetQueryCacheAfterEach();

  it("댓글 작성", async () => {
    vi.mocked(createCommentAction).mockRejectedValue(new Error("fail"));
    await renderInApp(<CommentInput songId={ID} />);
    const input = screen.getByPlaceholderText("댓글을 입력하세요...");
    type(input, "안녕");
    expect(screen.queryByText(ERROR)).toBeNull();
    await click(screen.getByRole("button"));
    expect(screen.getByText(ERROR)).toBeTruthy();
    expect(value(input)).toBe("안녕");
  });

  it("댓글 수정. 취소하고 다시 열면 오류가 없다", async () => {
    vi.mocked(updateCommentAction).mockRejectedValue(new Error("fail"));
    const comment = {
      id: ID,
      songId: ID,
      content: "전",
      createdAt: new Date(),
      profile: { name: "나" },
    } as Comment;
    await renderInApp(<CommentItem comment={comment} isOwner />);
    const startEditing = () => click(screen.getAllByRole("button")[0]);
    await startEditing();
    type(screen.getByRole("textbox"), "후");
    await click(screen.getByText("저장"));
    expect(screen.getByText(ERROR)).toBeTruthy();
    expect(value(screen.getByRole("textbox"))).toBe("후");

    await click(screen.getByText("취소"));
    await startEditing();
    expect(screen.queryByText(ERROR)).toBeNull();
  });

  it("일정 추가", async () => {
    vi.mocked(createCalendarEventAction).mockRejectedValue(new Error("fail"));
    const onOpenChange = vi.fn();
    await renderInApp(<CalendarEventUpsertDialog mode="create" open onOpenChange={onOpenChange} />);
    const title = screen.getByPlaceholderText("예: 리허설");
    type(title, "합주");
    type(screen.getByPlaceholderText("예: 합주실 A"), "합주실");
    await click(screen.getByText("추가하기"));
    expect(screen.getByText(ERROR)).toBeTruthy();
    expect(value(title)).toBe("합주");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("곡 추가. 성공했을 때만 창을 닫는다", async () => {
    vi.mocked(createSongAction).mockRejectedValueOnce(new Error("fail"));
    const onSubmit = vi.fn();
    await renderInApp(
      <AddSongDialog seasonId={ID} open onOpenChange={vi.fn()} onSubmit={onSubmit} />,
    );
    const name = screen.getByPlaceholderText("노래 제목");
    type(name, "곡");
    type(screen.getByPlaceholderText("아티스트명"), "가수");
    type(
      screen.getByPlaceholderText("https://youtube.com/watch?v=..."),
      "https://youtu.be/dQw4w9WgXcQ",
    );
    await click(screen.getByText("추가하기"));
    expect(screen.getByText(ERROR)).toBeTruthy();
    expect(value(name)).toBe("곡");
    expect(onSubmit).not.toHaveBeenCalled();

    vi.mocked(createSongAction).mockResolvedValue({
      id: ID,
      seasonId: ID,
      name: "곡",
      sortOrder: 1,
    } as never);
    await click(screen.getByText("추가하기"));
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});
