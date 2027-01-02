import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createServerSupabaseClient } from "@libs/supabase/server";
import ForgotPasswordPage from "@/app/forgot-password/page";
import ResetPasswordPage from "@/app/reset-password/page";

vi.mock("@libs/supabase/server");

const html = async (page: ReactNode) => {
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  return new Response(stream).text();
};
const mockUser = (user: { email: string } | null) =>
  vi.mocked(createServerSupabaseClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user } }) },
  } as never);

describe("ForgotPasswordPage", () => {
  it("로그인한 계정의 이메일을 채운다", async () => {
    mockUser({ email: "me@band.test" });
    expect(await html(<ForgotPasswordPage />)).toContain('value="me@band.test"');
  });

  it("로그인하지 않아도 열린다", async () => {
    mockUser(null);
    expect(await html(<ForgotPasswordPage />)).toContain("로그인으로 돌아가기");
  });
});

describe("ResetPasswordPage", () => {
  const open = (query: { token_hash?: string | string[] }) =>
    html(<ResetPasswordPage searchParams={Promise.resolve(query)} />);

  it("링크에 토큰이 있으면 입력 화면을 보여준다", async () => {
    expect(await open({ token_hash: "token" })).toContain("새 비밀번호 확인");
  });

  it("토큰이 없거나 여러 개면 올바르지 않은 링크라고 안내한다", async () => {
    expect(await open({})).toContain("올바르지 않은 링크예요");
    expect(await open({ token_hash: ["a", "b"] })).toContain("올바르지 않은 링크예요");
  });
});
