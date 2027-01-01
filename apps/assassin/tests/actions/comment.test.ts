import { beforeEach, describe, expect, it, vi } from "vitest";
import CommentService from "@features/comment/service";
import * as actions from "@features/comment/actions";
import {
  describeActions,
  expectNoServiceCall,
  invalidatedTags,
  resetActionMocks,
  signIn,
  USER,
} from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@features/comment/service");

const comment = { id: "comment", songId: "song" } as never;

describeActions(CommentService, [
  {
    name: "getCommentAction",
    run: () => actions.getCommentAction("comment", "org"),
    calls: ["getCommentById", "comment", USER.id, "org"],
  },
  {
    name: "getCommentsBySongAction",
    run: () => actions.getCommentsBySongAction("song", "org"),
    calls: ["getCommentsBySongId", "song", USER.id, "org"],
  },
  {
    name: "getCommentsBySongPaginatedAction",
    run: () => actions.getCommentsBySongPaginatedAction("song", "org", 10, "cursor"),
    calls: ["getCommentsBySongIdPaginated", "song", 10, USER.id, "org", "cursor"],
  },
]);

// 무효화할 songId를 service 결과에서 얻으므로 공통 규칙 대신 따로 검증한다.
describe("댓글 변경", () => {
  const create = () => actions.createCommentAction("org", { songId: "song", content: "댓글" });
  const update = () => actions.updateCommentAction("comment", "org", { content: "수정" });
  const remove = () => actions.softDeleteCommentAction("comment", "org");

  beforeEach(() => {
    resetActionMocks();
    vi.mocked(CommentService.createComment).mockResolvedValue(comment);
    vi.mocked(CommentService.updateComment).mockResolvedValue(comment);
    vi.mocked(CommentService.getCommentById).mockResolvedValue(comment);
  });

  it("세션 사용자를 작성자로 댓글을 만든다", async () => {
    expect(await create()).toBe(comment);
    expect(CommentService.createComment).toHaveBeenCalledWith(
      { songId: "song", content: "댓글", userId: USER.id },
      USER.id,
      "org",
    );
    expect(invalidatedTags()).toEqual(["song-detail-song"]);
  });

  it("클라이언트가 보낸 작성자는 무시한다", async () => {
    const forged = { songId: "song", content: "댓글", userId: "forged" };
    await actions.createCommentAction("org", forged);
    expect(CommentService.createComment).toHaveBeenCalledWith(
      { ...forged, userId: USER.id },
      USER.id,
      "org",
    );
  });

  it("댓글을 수정한다", async () => {
    expect(await update()).toBe(comment);
    expect(CommentService.updateComment).toHaveBeenCalledWith(
      "comment",
      { content: "수정" },
      USER.id,
      "org",
    );
    expect(invalidatedTags()).toEqual(["song-detail-song"]);
  });

  it("댓글을 삭제한다", async () => {
    await remove();
    expect(CommentService.getCommentById).toHaveBeenCalledWith("comment", USER.id, "org");
    expect(CommentService.softDeleteComment).toHaveBeenCalledWith("comment", USER.id, "org");
    expect(invalidatedTags()).toEqual(["song-detail-song"]);
  });

  it.each([
    ["createComment", create],
    ["updateComment", update],
    ["softDeleteComment", remove],
  ] as const)("%s이 실패하면 캐시를 무효화하지 않는다", async (method, run) => {
    vi.mocked(CommentService[method]).mockRejectedValue(new Error("fail"));
    await expect(run()).rejects.toThrow("fail");
    expect(invalidatedTags()).toEqual([]);
  });

  it("로그인하지 않으면 service를 호출하지 않는다", async () => {
    signIn(null);
    for (const run of [create, update, remove]) await expect(run()).rejects.toThrow("Unauthorized");
    expectNoServiceCall(CommentService);
  });
});
