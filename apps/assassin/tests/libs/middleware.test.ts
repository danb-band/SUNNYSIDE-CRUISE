import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateSession } from "@libs/supabase/middleware";

vi.mock("@supabase/ssr");

type Options = Parameters<typeof createServerClient>[2];

/** refresh면 사용자를 확인하는 동안 Supabase가 세션 쿠키를 갱신한다. */
function mockSession(user: { id: string } | null, { refresh = false } = {}) {
  vi.mocked(createServerClient).mockImplementation(((_url: string, _key: string, o: Options) => ({
    auth: {
      getUser: async () => {
        if (refresh) {
          await o.cookies.setAll?.(
            [{ name: "session", value: "new", options: { path: "/", maxAge: 60 } }],
            {
              "Cache-Control": "no-store",
            },
          );
        }
        return { data: { user } };
      },
    },
  })) as never);
}
const visit = (path: string) => updateSession(new NextRequest(`https://band.test${path}`));
const redirectPath = async (path: string) => {
  const location = (await visit(path)).headers.get("location");
  return location && new URL(location).pathname;
};

describe("updateSession", () => {
  beforeEach(() => vi.resetAllMocks());

  it("로그인하지 않으면 공개 페이지 외에는 로그인 화면으로 보낸다", async () => {
    mockSession(null);
    expect(await redirectPath("/")).toBe("/login");
    expect(await redirectPath("/org/band/season")).toBe("/login");
    expect(await redirectPath("/invite/other")).toBe("/login");
    expect(await redirectPath("/login")).toBeNull();
    expect(await redirectPath("/signup")).toBeNull();
    expect(await redirectPath("/forgot-password")).toBeNull();
    expect(await redirectPath("/reset-password?token_hash=token")).toBeNull();
    expect(await redirectPath("/profile/password")).toBe("/login");
    expect(await redirectPath("/invite/accept?token=token")).toBeNull();
  });

  it("로그인했으면 로그인과 가입 화면에서 홈으로 보낸다", async () => {
    mockSession({ id: "user" });
    expect(await redirectPath("/login")).toBe("/");
    expect(await redirectPath("/signup")).toBe("/");
    expect(await redirectPath("/org/band/season")).toBeNull();
    expect(await redirectPath("/invite/accept?token=token")).toBeNull();
  });

  it("로그인했어도 비밀번호 찾기와 재설정 화면을 연다", async () => {
    mockSession({ id: "user" });
    expect(await redirectPath("/forgot-password")).toBeNull();
    expect(await redirectPath("/reset-password?token_hash=token")).toBeNull();
  });

  it("요청의 쿠키로 세션을 확인한다", async () => {
    mockSession({ id: "user" });
    await updateSession(
      new NextRequest("https://band.test/", { headers: { cookie: "session=old" } }),
    );
    const { cookies } = vi.mocked(createServerClient).mock.calls[0][2] as Options;
    expect(await cookies.getAll?.()).toEqual([{ name: "session", value: "old" }]);
  });

  it("갱신된 세션 쿠키를 응답에 담는다", async () => {
    mockSession({ id: "user" }, { refresh: true });
    const response = await visit("/org/band/season");
    expect(response.cookies.get("session")).toMatchObject({ value: "new", maxAge: 60 });
    // 같은 요청을 처리하는 서버 컴포넌트에도 새 쿠키를 넘긴다.
    expect(response.headers.get("x-middleware-request-cookie")).toContain("session=new");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it.each([
    ["로그인 화면에서 홈으로", { id: "user" }, "/login", "/"],
    ["만료된 세션을 로그인 화면으로", null, "/org/band/season", "/login"],
  ])("%s 보낼 때도 갱신된 세션 쿠키를 담는다", async (_name, user, from, to) => {
    mockSession(user, { refresh: true });
    const response = await visit(from);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe(to);
    expect(response.cookies.get("session")).toMatchObject({ value: "new", path: "/", maxAge: 60 });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
