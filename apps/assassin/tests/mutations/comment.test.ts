// @vitest-environment jsdom
import { vi } from "vitest";
import {
  createCommentAction,
  softDeleteCommentAction,
  updateCommentAction,
} from "@features/comment/actions";
import { useCreateComment } from "@features/comment/mutations/useCreateComment";
import { useSoftDeleteComment } from "@features/comment/mutations/useDeleteComment";
import { useUpdateComment } from "@features/comment/mutations/useUpdateComment";
import { describeMutations, mutate, ORG } from "../helpers/queryCache";

vi.mock("@features/comment/actions", () => ({
  createCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
  softDeleteCommentAction: vi.fn(),
}));

const data = { songId: "song-1", content: "댓글" };
const effects = { "comments of song-1": "invalidated" } as const;

describeMutations([
  {
    name: "useCreateComment",
    run: () => mutate(useCreateComment, data),
    action: createCommentAction,
    args: [ORG, data],
    returns: { id: "comment", songId: "song-1" },
    effects,
  },
  {
    name: "useUpdateComment",
    run: () => mutate(useUpdateComment, { id: "comment", data: { content: "수정" } }),
    action: updateCommentAction,
    args: ["comment", ORG, { content: "수정" }],
    returns: { id: "comment", songId: "song-1" },
    effects,
  },
  {
    name: "useSoftDeleteComment",
    run: () => mutate(useSoftDeleteComment, { id: "comment", songId: "song-1" }),
    action: softDeleteCommentAction,
    args: ["comment", ORG],
    effects,
  },
]);
