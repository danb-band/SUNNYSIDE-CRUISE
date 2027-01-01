// @vitest-environment jsdom
import { commentKeys } from "@features/comment/queries/keys";
import { vi } from "vitest";
import * as actions from "@features/comment/actions";
import { useCreateComment } from "@features/comment/mutations/useCreateComment";
import { useSoftDeleteComment } from "@features/comment/mutations/useDeleteComment";
import { useUpdateComment } from "@features/comment/mutations/useUpdateComment";
import { describeMutations, ORG } from "../helpers/cache";

vi.mock("@features/comment/actions");

describeMutations([
  {
    name: "useCreateComment",
    useHook: () => useCreateComment(),
    variables: { songId: "song", content: "댓글" },
    action: actions.createCommentAction,
    args: [ORG, { songId: "song", content: "댓글" }],
    result: { songId: "song" },
    changes: { invalidated: [commentKeys.bySong(ORG, "song")] },
  },
  {
    name: "useUpdateComment",
    useHook: () => useUpdateComment(),
    variables: { id: "comment", data: { content: "수정" } },
    action: actions.updateCommentAction,
    args: ["comment", ORG, { content: "수정" }],
    result: { songId: "song" },
    changes: { invalidated: [commentKeys.bySong(ORG, "song")] },
  },
  {
    name: "useSoftDeleteComment",
    useHook: () => useSoftDeleteComment(),
    variables: { id: "comment", songId: "song" },
    action: actions.softDeleteCommentAction,
    args: ["comment", ORG],

    changes: { invalidated: [commentKeys.bySong(ORG, "song")] },
  },
]);
