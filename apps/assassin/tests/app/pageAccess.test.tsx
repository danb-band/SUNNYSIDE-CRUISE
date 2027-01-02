// @vitest-environment jsdom
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCurrentUserOrgRoleAction,
  getOrgBySlugAction,
  getOrgMembersAction,
  getPendingInvitationsForUserAction,
  getUserOrgsAction,
} from "@features/org/actions";
import OrgService from "@features/org/service";
import { createServerSupabaseClient } from "@libs/supabase/server";
import HomePage from "@/app/page";
import InviteAcceptPage from "@/app/invite/accept/page";
import OrgLayout from "@/app/org/[orgSlug]/layout";
import SettingsMembersPage from "@/app/org/[orgSlug]/settings/members/page";
import SettingsPage from "@/app/org/[orgSlug]/settings/page";
import { resetQueryCacheAfterEach } from "../helpers/queryCache";
import { mockRealtime } from "../helpers/realtime";
import { renderScreen, text } from "../helpers/screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  // 실제로도 오류를 던져 그 뒤의 코드를 실행하지 않는다.
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("@libs/supabase/client");
vi.mock("@libs/supabase/server", () => ({ createServerSupabaseClient: vi.fn() }));
vi.mock("@features/org/service", () => ({ default: { getInvitationInfo: vi.fn() } }));
vi.mock("@features/org/actions", () => ({
  getOrgBySlugAction: vi.fn(),
  getCurrentUserOrgRoleAction: vi.fn(),
  getOrgMembersAction: vi.fn(),
  getUserOrgsAction: vi.fn(),
  getPendingInvitationsForUserAction: vi.fn(),
}));

resetQueryCacheAfterEach();

const signIn = (user: { id: string; email: string } | null) =>
  vi.mocked(createServerSupabaseClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user } }) },
  } as never);
const ME = { id: "me", email: "me@band.test" };
const params = Promise.resolve({ orgSlug: "band" });

beforeEach(() => {
  signIn(ME);
  vi.mocked(getOrgBySlugAction).mockResolvedValue({ id: "org", slug: "band" } as never);
  vi.mocked(getCurrentUserOrgRoleAction).mockResolvedValue("OWNER");
  vi.mocked(getOrgMembersAction).mockResolvedValue([{ userId: "me" }] as never);
});

describe("홈", () => {
  it("로그인하지 않았으면 로그인 화면으로 보낸다", async () => {
    signIn(null);
    await expect(HomePage()).rejects.toThrow(/^redirect \/login$/);
  });

  it("소속된 밴드를 보여준다. 초대를 불러오지 못해도 밴드는 보여준다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getUserOrgsAction).mockResolvedValue([
      { id: "org", name: "우리 밴드", slug: "band" },
    ] as never);
    vi.mocked(getPendingInvitationsForUserAction).mockRejectedValue(new Error("실패"));
    mockRealtime();
    await renderScreen(await HomePage(), null);
    expect(text()).toContain("우리 밴드");
  });
});

describe("밴드 화면", () => {
  /** Suspense 안의 서버 컴포넌트를 실행한다. */
  const open = () => {
    const { children } = OrgLayout({ children: "화면", modal: null, params }).props;
    const content = children as ReactElement<object, (props: object) => Promise<ReactElement>>;
    return content.type(content.props);
  };

  it("멤버에게 보여준다", async () => {
    await renderScreen(await open());
    expect(text()).toBe("화면");
  });

  it("밴드가 없거나 멤버가 아니면 없는 화면으로 처리한다", async () => {
    vi.mocked(getCurrentUserOrgRoleAction).mockResolvedValue(null);
    await expect(open()).rejects.toThrow("notFound");
    vi.mocked(getCurrentUserOrgRoleAction).mockRejectedValue(new Error("Forbidden"));
    await expect(open()).rejects.toThrow("notFound");
    vi.mocked(getCurrentUserOrgRoleAction).mockResolvedValue("OWNER");
    vi.mocked(getOrgBySlugAction).mockRejectedValue(new Error("Forbidden"));
    await expect(open()).rejects.toThrow("notFound");
  });
});

describe("멤버 관리 화면", () => {
  const open = () => SettingsMembersPage({ params });

  it("OWNER만 볼 수 있다", async () => {
    await expect(open()).resolves.toBeTruthy();
    for (const role of ["MEMBER", null] as const) {
      vi.mocked(getCurrentUserOrgRoleAction).mockResolvedValue(role);
      await expect(open()).rejects.toThrow(/^redirect \/org\/band$/);
    }
  });

  it("로그인하지 않았으면 홈으로 보낸다", async () => {
    signIn(null);
    await expect(open()).rejects.toThrow(/^redirect \/$/);
    expect(getOrgBySlugAction).not.toHaveBeenCalled();
  });

  it("밴드나 권한을 확인하지 못하면 밴드 화면으로 보낸다", async () => {
    vi.mocked(getCurrentUserOrgRoleAction).mockRejectedValue(new Error("Forbidden"));
    await expect(open()).rejects.toThrow(/^redirect \/org\/band$/);
    vi.mocked(getCurrentUserOrgRoleAction).mockResolvedValue("OWNER");
    vi.mocked(getOrgBySlugAction).mockRejectedValue(new Error("Forbidden"));
    await expect(open()).rejects.toThrow(/^redirect \/org\/band$/);
  });
});

describe("설정 화면", () => {
  const open = () => SettingsPage({ params });

  it("로그인하지 않았으면 홈으로 보낸다", async () => {
    signIn(null);
    await expect(open()).rejects.toThrow(/^redirect \/$/);
  });

  it("멤버만 볼 수 있다", async () => {
    await expect(open()).resolves.toBeTruthy();
    vi.mocked(getOrgMembersAction).mockResolvedValue([{ userId: "someone" }] as never);
    await expect(open()).rejects.toThrow(/^redirect \/org\/band$/);
    vi.mocked(getOrgMembersAction).mockRejectedValue(new Error("Forbidden"));
    await expect(open()).rejects.toThrow(/^redirect \/org\/band$/);
  });
});

describe("초대 화면", () => {
  const open = async (searchParams: { token?: string; id?: string }) =>
    renderScreen(await InviteAcceptPage({ searchParams: Promise.resolve(searchParams) }), null);

  it("초대한 밴드를 보여준다", async () => {
    vi.mocked(OrgService.getInvitationInfo).mockResolvedValue({
      invitationId: "inv",
      orgName: "밴드",
    } as never);
    await open({ id: "inv" });
    expect(vi.mocked(OrgService.getInvitationInfo).mock.calls).toEqual([
      [{ token: undefined, id: "inv" }, ME.email],
    ]);
    expect(text()).toContain("밴드에 참가하시겠습니까?");
  });

  it("로그인하지 않았으면 가입 화면으로 보내고, id로 들어왔으면 돌아올 주소를 넘긴다", async () => {
    signIn(null);
    await expect(open({ token: "token" })).rejects.toThrow(/^redirect \/signup$/);
    await expect(open({ id: "inv" })).rejects.toThrow(
      "redirect /signup?next=%2Finvite%2Faccept%3Fid%3Dinv",
    );
  });

  it.each([
    ["INVALID_TOKEN", "유효하지 않은 초대"],
    ["EXPIRED", "만료된 초대"],
    ["REVOKED", "취소된 초대"],
    ["ALREADY_ACCEPTED", "이미 수락된 초대"],
    ["EMAIL_MISMATCH", "이메일 불일치"],
    ["그 밖의 오류", "오류 발생"],
  ])("%s면 '%s'라고 안내한다", async (code, title) => {
    vi.mocked(OrgService.getInvitationInfo).mockRejectedValue(new Error(code));
    await open({ token: "token" });
    expect(text()).toContain(title);
  });

  it("token과 id가 모두 없으면 유효하지 않다고 안내한다", async () => {
    await open({});
    expect(text()).toContain("유효하지 않은 초대");
    expect(OrgService.getInvitationInfo).not.toHaveBeenCalled();
  });
});
