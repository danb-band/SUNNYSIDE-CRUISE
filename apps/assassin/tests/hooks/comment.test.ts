// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import {
  createCommentAction,
  softDeleteCommentAction,
  updateCommentAction,
} from "@features/comment/actions";
import { useCommentHandlers } from "@features/comment/hooks/useCommentHandlers";
import { describeDelete, describeForm, expectSubmitErrors } from "../helpers/formHandlers";
import { ORG } from "../helpers/queryCache";
import { UUID } from "../helpers/schema";

vi.mock("@features/comment/actions", () => ({
  createCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
  softDeleteCommentAction: vi.fn(),
}));

const form = {
  field: "content",
  enterValid: (h: ReturnType<typeof useCommentHandlers>) => h.handleChangeField("content", "댓글"),
  enterInvalid: (h: ReturnType<typeof useCommentHandlers>) => h.handleChangeField("content", ""),
  returns: { id: "comment", songId: UUID },
};

describeForm({
  ...form,
  name: "useCommentHandlers 작성",
  initial: { songId: UUID, content: "" },
  useHook: (callbacks) =>
    useCommentHandlers({ mode: "create", initialData: { songId: UUID }, ...callbacks }),
  action: createCommentAction,
  args: [ORG, { songId: UUID, content: "댓글" }],
  successMessage: "Comment created successfully",
});

describeForm({
  ...form,
  name: "useCommentHandlers 수정",
  initial: { songId: UUID, content: "이전" },
  useHook: (callbacks) =>
    useCommentHandlers({
      mode: "update",
      commentId: "comment",
      initialData: { songId: UUID, content: "이전" },
      ...callbacks,
    }),
  action: updateCommentAction,
  args: ["comment", ORG, { songId: UUID, content: "댓글" }],
  successMessage: "Comment updated successfully",
});

describeDelete({
  name: "useCommentHandlers 삭제",
  useHook: (callbacks) => useCommentHandlers({ mode: "create", initialData: {}, ...callbacks }),
  run: (h) => h.handleDeleteComment("comment", "song"),
  action: softDeleteCommentAction,
  args: ["comment", ORG],
  successMessage: "Comment deleted successfully",
});

it("내용이 없으면 작성할 수 없다", async () => {
  await expectSubmitErrors(
    () => useCommentHandlers({ mode: "create", initialData: { songId: UUID } }),
    ["content"],
  );
  expect(createCommentAction).not.toHaveBeenCalled();
});
