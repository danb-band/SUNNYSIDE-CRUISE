import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createServerSupabaseClient } from "@libs/supabase/server";

vi.mock("@supabase/ssr");
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

type Options = Parameters<typeof createServerClient>[2];

describe("createServerSupabaseClient", () => {
  const store = { getAll: vi.fn(), set: vi.fn() };
  const cookieMethods = async () => {
    await createServerSupabaseClient();
    return (vi.mocked(createServerClient).mock.calls[0][2] as Options).cookies;
  };
  const refreshed = [{ name: "session", value: "new", options: { maxAge: 60 } }];

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(cookies).mockResolvedValue(store as never);
  });

  it("요청 쿠키를 읽고 갱신된 쿠키를 옵션과 함께 저장한다", async () => {
    const existing = [{ name: "session", value: "old" }];
    store.getAll.mockReturnValue(existing);
    const { getAll, setAll } = await cookieMethods();
    expect(await getAll?.()).toBe(existing);
    await setAll?.(refreshed, {});
    expect(store.set).toHaveBeenCalledWith("session", "new", { maxAge: 60 });
  });

  it("쿠키를 쓸 수 없는 서버 컴포넌트에서도 실패하지 않는다", async () => {
    store.set.mockImplementation(() => {
      throw new Error("read-only");
    });
    const { setAll } = await cookieMethods();
    expect(() => setAll?.(refreshed, {})).not.toThrow();
    expect(store.set).toHaveBeenCalled();
  });
});
