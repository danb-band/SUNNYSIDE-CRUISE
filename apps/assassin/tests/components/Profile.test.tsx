// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { Suspense } from "react";
import { expect, it, vi } from "vitest";
import { Profile } from "@/components/user/Profile";
import { linkTo } from "../helpers/authServer";
import { client, resetQueryCacheAfterEach } from "../helpers/queryCache";

vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn() }) }));
vi.mock("@features/user/actions", () => ({
  getCurrentUserProfileAction: async () => ({ id: "user", name: "나", realName: "나" }),
  updateProfileAction: vi.fn(),
}));

resetQueryCacheAfterEach();

it("프로필에서 비밀번호 변경 화면으로 이동할 수 있다", async () => {
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <Suspense fallback={null}>
          <Profile />
        </Suspense>
      </QueryClientProvider>,
    );
  });
  expect(linkTo("비밀번호 변경")).toBe("/profile/password");
});
