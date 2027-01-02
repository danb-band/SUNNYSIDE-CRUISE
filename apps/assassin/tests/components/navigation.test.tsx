// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserSupabaseClient } from "@libs/supabase/client";
import { LogoutButton } from "@/components/navigation/LogoutButton";
import { NavOverflowMenu } from "@/components/navigation/NavOverflowMenu";
import { TabNav } from "@/components/navigation/TabNav";
import { resetQueryCacheAfterEach } from "../helpers/queryCache";
import { button, click, linkTo, renderScreen } from "../helpers/screen";

const navigation = vi.hoisted(() => ({ push: vi.fn(), pathname: "/org/band/calendar" }));
vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
  usePathname: () => navigation.pathname,
}));
vi.mock("@libs/supabase/client");

resetQueryCacheAfterEach();

describe("탭", () => {
  it("현재 밴드의 화면으로 연결하고, 현재 탭을 강조한다", async () => {
    await renderScreen(<TabNav />);
    expect([linkTo("시즌"), linkTo("일정"), linkTo("설정")]).toEqual([
      "/org/band/season",
      "/org/band/calendar",
      "/org/band/settings",
    ]);
    const active = screen.getAllByRole("link").filter((a) => a.className.includes("border-blue"));
    expect(active.map((link) => link.textContent)).toEqual(["일정"]);
  });

  it("밴드의 멤버가 아니면 설정을 보여주지 않는다", async () => {
    await renderScreen(<TabNav />, null);
    expect(screen.queryByText("설정")).toBeNull();
  });
});

describe("로그아웃", () => {
  const signOut = vi.fn();
  const broadcast = vi.fn();
  beforeEach(() => {
    vi.mocked(createBrowserSupabaseClient).mockReturnValue({ auth: { signOut } } as never);
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        constructor(private name: string) {}
        postMessage = (message: unknown) => broadcast(this.name, message);
        close() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const confirm = async () => {
    expect(signOut).not.toHaveBeenCalled();
    await click(within(screen.getByRole("dialog")).getByRole("button", { name: "로그아웃" }));
    expect(signOut).toHaveBeenCalledOnce();
    expect(navigation.push.mock.calls).toEqual([["/login"]]);
  };

  it("확인을 거쳐 로그아웃하고 다른 탭에도 알린다", async () => {
    await renderScreen(<LogoutButton />);
    await click(button("로그아웃"));
    await confirm();
    expect(broadcast.mock.calls).toEqual([["auth", { event: "SIGNED_OUT" }]]);
  });

  it("좁은 화면의 메뉴에서 로그아웃해도 다른 탭에 알린다", async () => {
    await renderScreen(<NavOverflowMenu />);
    await click(button("메뉴 열기"));
    expect(linkTo("프로필 편집")).toBe("/profile");
    await click(button("로그아웃"));
    await confirm();
    expect(broadcast.mock.calls).toEqual([["auth", { event: "SIGNED_OUT" }]]);
  });
});
