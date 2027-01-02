// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptInvitationByIdAction,
  cancelInvitationAction,
  cancelInvitationByInviteeAction,
  hardDeleteOrgAction,
  inviteMemberAction,
  leaveOrgAction,
  removeMemberAction,
  updateMemberRoleAction,
  updateOrgAction,
} from "@features/org/actions";
import { orgKeys } from "@features/org/queries/keys";
import type { Org } from "@features/org/schema";
import { InviteAcceptClient } from "@/components/org/InviteAcceptClient";
import { MembersPageClient } from "@/components/org/MembersPageClient";
import { OrgSelectPageClient } from "@/components/org/OrgSelectPageClient";
import { OrgSettingsPageClient } from "@/components/org/OrgSettingsPageClient";
import { client, resetQueryCacheAfterEach } from "../helpers/queryCache";
import { mockRealtime } from "../helpers/realtime";
import {
  button,
  click,
  delay,
  linkTo,
  press,
  renderScreen,
  text,
  type,
  unhandledRejection,
} from "../helpers/screen";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@libs/supabase/client");
vi.mock("@/components/navigation/AppNav", () => ({ AppNav: () => null }));
vi.mock("@features/org/actions", () => ({
  acceptInvitationByIdAction: vi.fn(),
  cancelInvitationAction: vi.fn(),
  cancelInvitationByInviteeAction: vi.fn(),
  hardDeleteOrgAction: vi.fn(),
  inviteMemberAction: vi.fn(),
  leaveOrgAction: vi.fn(),
  removeMemberAction: vi.fn(),
  updateMemberRoleAction: vi.fn(),
  updateOrgAction: vi.fn(),
}));

resetQueryCacheAfterEach();
beforeEach(() => {
  subscribed = mockRealtime();
});

let subscribed: ReturnType<typeof mockRealtime>;
const org = { id: "org", name: "밴드", slug: "band" } as Org;
/** 서버에서 난 오류. React가 콘솔에 남기는 기록은 숨긴다. */
const fail = () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  return new Error("실패");
};

describe("멤버 관리", () => {
  const FUTURE = new Date("2999-01-01T12:00:00+09:00");
  const members = [
    { id: "1", userId: "me", role: "OWNER", profile: { name: "나", realName: "나" } },
    { id: "2", userId: "member", role: "MEMBER", profile: { name: "하나", realName: "하나" } },
    { id: "3", userId: "owner", role: "OWNER", profile: null },
  ];
  const invitation = { id: "inv", email: "new@band.test", expiresAt: FUTURE, emailSentAt: FUTURE };
  const invited = {
    success: true as const,
    data: { id: "new", email: "new@band.test", expiresAt: FUTURE },
    emailSent: true,
  } as Awaited<ReturnType<typeof inviteMemberAction>>;
  const open = (pendingInvitations: (typeof invitation)[] = []) =>
    renderScreen(
      <MembersPageClient
        org={org}
        members={members}
        pendingInvitations={pendingInvitations}
        currentUserId="me"
      />,
      "OWNER",
    );
  const rows = () => screen.getAllByRole("listitem").map((item) => item.textContent);
  /** n번째 멤버의 메뉴에서 항목을 고르고 확인한다. */
  const choose = async (n: number, item: string, confirm: string) => {
    const menus = document.querySelectorAll("button[aria-haspopup=menu]");
    await press(menus[n], "Enter");
    await click(screen.getByRole("menuitem", { name: item }));
    await click(button(confirm));
  };

  it("멤버의 이름과 권한을 보여주고, 나에게는 메뉴가 없다", async () => {
    await open();
    expect(rows()).toEqual(["나(나)오너", "하나멤버", "알 수 없음오너"]);
    expect(document.querySelectorAll("button[aria-haspopup=menu]")).toHaveLength(2);
  });

  it("초대하면 입력을 비우고 목록을 새로 불러온다", async () => {
    vi.mocked(inviteMemberAction).mockResolvedValue(invited);
    await open();
    expect(button("초대").disabled).toBe(true);
    await type(screen.getByLabelText("이메일"), "new@band.test");
    await click(button("초대"));
    expect(vi.mocked(inviteMemberAction).mock.calls).toEqual([
      ["org", { email: "new@band.test", role: "MEMBER" }],
    ]);
    expect(screen.getByLabelText("이메일")).toHaveProperty("value", "");
    expect(text()).not.toContain("발송에 실패했습니다");
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("초대하지 못하면 이유를 보여주고 입력을 유지한다", async () => {
    vi.mocked(inviteMemberAction).mockResolvedValue({ success: false, error: "이미 멤버입니다." });
    await open();
    await type(screen.getByLabelText("이메일"), "new@band.test");
    await click(button("초대"));
    expect(text()).toContain("이미 멤버입니다.");
    expect(screen.getByLabelText("이메일")).toHaveProperty("value", "new@band.test");
  });

  it("초대는 됐지만 이메일을 보내지 못하면 알린다", async () => {
    vi.mocked(inviteMemberAction).mockResolvedValue({
      ...invited,
      emailSent: false,
      emailError: "발송 오류",
    } as typeof invited);
    await open();
    await type(screen.getByLabelText("이메일"), "new@band.test");
    await click(button("초대"));
    expect(text()).toContain("초대가 생성되었지만 이메일 발송에 실패했습니다. (발송 오류)");
  });

  it("초대를 보내는 동안 다시 누를 수 없고, 다시 시도하면 이전 오류를 지운다", async () => {
    vi.mocked(inviteMemberAction).mockResolvedValue({ success: false, error: "실패한 이유" });
    await open([invitation]);
    await type(screen.getByLabelText("이메일"), "new@band.test");
    await click(button("초대"));
    expect(text()).toContain("실패한 이유");
    const respond = delay(inviteMemberAction, invited);
    await click(button("초대"));
    expect(text()).not.toContain("실패한 이유");
    expect(button("전송 중...").disabled).toBe(true);
    expect(button("취소").disabled).toBe(true);
    await respond();
    expect(button("취소").disabled).toBe(false);
  });

  it("대기 중인 초대를 취소하면 응답 전에 목록에서 뺀다", async () => {
    const respond = delay(cancelInvitationAction);
    await open([invitation]);
    expect(text()).toContain("초대 대기 중 (1)new@band.test만료: 2999. 1. 1.");
    await click(button("취소"));
    expect(vi.mocked(cancelInvitationAction).mock.calls).toEqual([["inv", "org"]]);
    expect(text()).not.toContain("new@band.test");
    expect(router.refresh).not.toHaveBeenCalled();
    await respond();
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("만료된 초대는 다시 초대할 수 있고, 보내지 못한 초대는 표시한다", async () => {
    vi.mocked(inviteMemberAction).mockResolvedValue(invited);
    const expired = { ...invitation, expiresAt: new Date("2026-01-01"), emailSentAt: null };
    await open([expired as never]);
    expect(text()).toContain("만료됨 (2026. 1. 1.)이메일 미발송재초대");
    await click(button("재초대"));
    expect(vi.mocked(inviteMemberAction).mock.calls).toEqual([
      ["org", { email: "new@band.test", role: "MEMBER" }],
    ]);
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("다시 초대하지 못하면 만료된 초대를 되돌리고 이유를 보여준다", async () => {
    const expired = { ...invitation, expiresAt: new Date("2026-01-01") };
    await open([expired]);
    const respond = delay(inviteMemberAction, { success: false, error: "실패한 이유" });
    await click(button("재초대"));
    expect(text()).not.toContain("new@band.test");
    await respond();
    expect(text()).toContain("new@band.test");
    expect(text()).toContain("실패한 이유");
  });

  it("다시 초대했지만 이메일을 보내지 못하면 알린다", async () => {
    vi.mocked(inviteMemberAction).mockResolvedValue({
      ...invited,
      emailSent: false,
      emailError: "발송 오류",
    } as typeof invited);
    await open([{ ...invitation, expiresAt: new Date("2026-01-01") }]);
    await click(button("재초대"));
    expect(text()).toContain("초대가 재발급되었지만 이메일 발송에 실패했습니다. (발송 오류)");
  });

  it("확인 창에서 대상을 알려주고, 취소하면 아무것도 바꾸지 않는다", async () => {
    await open();
    await choose(0, "멤버 제거", "취소");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(removeMemberAction).not.toHaveBeenCalled();
    await press(document.querySelectorAll("button[aria-haspopup=menu]")[0], "Enter");
    await click(screen.getByRole("menuitem", { name: "멤버 제거" }));
    expect(screen.getByRole("dialog").textContent).toContain("하나님을 밴드에서 제거합니다.");
  });

  it.each([
    [0, "오너로 변경", "member", "OWNER", "하나오너"],
    [1, "멤버로 변경", "owner", "MEMBER", "알 수 없음멤버"],
  ])("확인을 거쳐 권한을 바꾸고 바로 보여준다 (%i: %s)", async (n, item, userId, role, row) => {
    const respond = delay(updateMemberRoleAction, { success: true });
    await open();
    await choose(n, item, item);
    expect(vi.mocked(updateMemberRoleAction).mock.calls).toEqual([["org", userId, role]]);
    expect(rows()).toContain(row);
    expect(router.refresh).not.toHaveBeenCalled();
    await respond();
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it.each([
    [0, "오너로 변경", "하나멤버"],
    [1, "멤버로 변경", "알 수 없음오너"],
  ])("권한을 바꾸지 못하면 되돌리고 이유를 보여준다 (%i: %s)", async (n, item, row) => {
    vi.mocked(updateMemberRoleAction).mockResolvedValue({ success: false, error: "실패한 이유" });
    await open();
    await choose(n, item, item);
    expect(text()).toContain("실패한 이유");
    expect(rows()).toContain(row);
  });

  it("확인을 거쳐 멤버를 제거하고 바로 목록에서 뺀다", async () => {
    const respond = delay(removeMemberAction);
    await open();
    await choose(0, "멤버 제거", "제거");
    expect(vi.mocked(removeMemberAction).mock.calls).toEqual([["org", "member"]]);
    expect(rows()).toEqual(["나(나)오너", "알 수 없음오너"]);
    expect(router.refresh).not.toHaveBeenCalled();
    await respond();
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("초대를 취소하지 못하면 목록을 되돌리고 알려주며, 다시 시도하면 안내를 지운다", async () => {
    vi.mocked(cancelInvitationAction).mockRejectedValueOnce(fail());
    await open([invitation]);
    await click(button("취소"));
    expect(text()).toContain("초대를 취소하지 못했습니다");
    expect(text()).toContain("new@band.test");
    await click(button("취소"));
    expect(text()).not.toContain("초대를 취소하지 못했습니다");
  });

  it.each([
    ["멤버 제거", "제거", removeMemberAction, "멤버를 제거하지 못했습니다"],
    ["오너로 변경", "오너로 변경", updateMemberRoleAction, "권한을 바꾸지 못했습니다"],
  ])("%s 요청이 실패하면 목록을 되돌리고 알려준다", async (item, confirm, action, message) => {
    vi.mocked(action).mockRejectedValue(fail());
    await open();
    await choose(0, item, confirm);
    expect(text()).toContain(message);
    expect(rows()).toEqual(["나(나)오너", "하나멤버", "알 수 없음오너"]);
  });

  it("초대와 재초대 요청이 실패하면 입력과 목록을 유지하고 알려준다", async () => {
    vi.mocked(inviteMemberAction).mockRejectedValue(fail());
    const view = await open();
    await type(screen.getByLabelText("이메일"), "new@band.test");
    await click(button("초대"));
    expect(text()).toContain("초대하지 못했습니다");
    expect(screen.getByLabelText("이메일")).toHaveProperty("value", "new@band.test");
    view.unmount();

    await open([{ ...invitation, expiresAt: new Date("2026-01-01") }]);
    await click(button("재초대"));
    expect(text()).toContain("초대하지 못했습니다");
    expect(text()).toContain("new@band.test");
  });
});

describe("밴드 설정", () => {
  const open = (role: "OWNER" | "MEMBER") => {
    client.setQueryData(orgKeys.bySlug("band"), org);
    return renderScreen(<OrgSettingsPageClient orgSlug="band" />, role);
  };

  it("멤버에게는 나가기만, OWNER에게는 이름 수정, 멤버 관리, 삭제만 보여준다", async () => {
    const view = await open("MEMBER");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["밴드 나가기"]);
    expect(screen.queryByRole("link")).toBeNull();
    view.unmount();

    await open("OWNER");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["저장", "밴드 삭제"]);
    expect(linkTo("멤버 설정으로 이동")).toBe("/org/band/settings/members");
  });

  it("밴드의 변경을 구독한다", async () => {
    await open("MEMBER");
    expect(subscribed.map((channel) => channel.name)).toEqual(["realtime:org:org"]);
  });

  it("저장하거나 삭제하는 동안 다시 누를 수 없다", async () => {
    await open("OWNER");
    await type(screen.getByLabelText("밴드 이름"), "새 밴드");
    const respond = delay(updateOrgAction, org);
    await click(button("저장"));
    expect(button("저장 중...").disabled).toBe(true);
    await respond();

    delay(hardDeleteOrgAction);
    await click(button("밴드 삭제"));
    await type(screen.getByPlaceholderText("밴드"), "밴드");
    await click(button("삭제"));
    expect(button("삭제 중...").disabled).toBe(true);
  });

  it("이름의 앞뒤 공백을 빼고 저장한 뒤 알린다", async () => {
    vi.mocked(updateOrgAction).mockResolvedValue({ ...org, name: "새 밴드" } as never);
    await open("OWNER");
    expect(button("저장").disabled).toBe(true);
    await type(screen.getByLabelText("밴드 이름"), " 밴드 ");
    expect(button("저장").disabled).toBe(true);
    await type(screen.getByLabelText("밴드 이름"), " 새 밴드 ");
    await click(button("저장"));
    expect(vi.mocked(updateOrgAction).mock.calls).toEqual([["org", { name: "새 밴드" }]]);
    expect(screen.getByLabelText("밴드 이름")).toHaveProperty("value", "새 밴드");
    expect(button("저장됨 ✓").disabled).toBe(true);
  });

  it("밴드 이름을 똑같이 입력해야 삭제할 수 있고, 닫으면 입력을 비운다", async () => {
    await open("OWNER");
    await click(button("밴드 삭제"));
    await type(screen.getByPlaceholderText("밴드"), "밴");
    expect(button("삭제").disabled).toBe(true);
    await type(screen.getByPlaceholderText("밴드"), "밴드");
    expect(button("삭제").disabled).toBe(false);
    await click(button("취소"));
    await click(button("밴드 삭제"));
    expect(button("삭제").disabled).toBe(true);

    await type(screen.getByPlaceholderText("밴드"), "밴드");
    await click(button("삭제"));
    expect(vi.mocked(hardDeleteOrgAction).mock.calls).toEqual([["org"]]);
    expect(router.push.mock.calls).toEqual([["/"]]);
  });

  it("확인을 거쳐 나가면 홈으로 간다", async () => {
    await open("MEMBER");
    await click(button("밴드 나가기"));
    expect(leaveOrgAction).not.toHaveBeenCalled();
    await click(button("나가기"));
    expect(vi.mocked(leaveOrgAction).mock.calls).toEqual([["org"]]);
    expect(router.push.mock.calls).toEqual([["/"]]);
  });

  it("이름을 저장하지 못하면 알려주고 입력을 유지한다", async () => {
    vi.mocked(updateOrgAction).mockRejectedValue(new Error("실패"));
    await open("OWNER");
    await type(screen.getByLabelText("밴드 이름"), "새 밴드");
    expect(await unhandledRejection(() => click(button("저장")))).toEqual([]);
    expect(text()).toContain("밴드 이름을 저장하지 못했습니다");
    expect(screen.getByLabelText("밴드 이름")).toHaveProperty("value", "새 밴드");
  });

  it("밴드를 삭제하지 못하면 알려주고 입력을 유지하며, 다시 열면 안내를 지운다", async () => {
    vi.mocked(hardDeleteOrgAction).mockRejectedValue(new Error("실패"));
    await open("OWNER");
    await click(button("밴드 삭제"));
    await type(screen.getByPlaceholderText("밴드"), "밴드");
    expect(await unhandledRejection(() => click(button("삭제")))).toEqual([]);
    expect(text()).toContain("밴드를 삭제하지 못했습니다");
    expect(screen.getByPlaceholderText("밴드")).toHaveProperty("value", "밴드");
    expect(router.push).not.toHaveBeenCalled();
    await click(button("취소"));
    await click(button("밴드 삭제"));
    expect(text()).not.toContain("밴드를 삭제하지 못했습니다");
  });

  it("나가지 못하면 창을 유지하고 알려주며, 다시 열면 안내를 지운다", async () => {
    vi.mocked(leaveOrgAction).mockRejectedValue(fail());
    await open("MEMBER");
    await click(button("밴드 나가기"));
    await click(button("나가기"));
    expect(text()).toContain("밴드에서 나가지 못했습니다");
    expect(router.push).not.toHaveBeenCalled();
    await click(button("취소"));
    await click(button("밴드 나가기"));
    expect(text()).not.toContain("밴드에서 나가지 못했습니다");
  });
});

describe("초대 수락", () => {
  const open = () => renderScreen(<InviteAcceptClient invitationId="inv" orgName="밴드" />, null);

  it("수락하면 밴드로 이동한다", async () => {
    vi.mocked(acceptInvitationByIdAction).mockResolvedValue(org as never);
    await open();
    await click(button("수락"));
    expect(vi.mocked(acceptInvitationByIdAction).mock.calls).toEqual([["inv"]]);
    expect(router.push.mock.calls).toEqual([["/org/band/season"]]);
  });

  it("거절하면 결과를 보여준다", async () => {
    await open();
    await click(button("거절"));
    expect(vi.mocked(cancelInvitationByInviteeAction).mock.calls).toEqual([["inv"]]);
    expect(text()).toContain("밴드 밴드의 초대를 거절했습니다.");
    expect(linkTo("홈으로 돌아가기")).toBe("/");
  });

  // 프로덕션에서는 throw한 메시지가 전달되지 않아 Next.js의 영어 안내문이 그대로 보인다.
  it.each([
    ["수락", acceptInvitationByIdAction],
    ["거절", cancelInvitationByInviteeAction],
  ])("[현재 동작] %s에 실패하면 서버 오류의 메시지를 그대로 보여준다", async (name, action) => {
    vi.mocked(action).mockRejectedValue(new Error("EXPIRED"));
    await open();
    await click(button(name));
    expect(text()).toContain("EXPIRED");
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("밴드 선택", () => {
  it("소속된 밴드와 받은 초대로 이동할 수 있다", async () => {
    await renderScreen(
      <OrgSelectPageClient
        orgs={[org]}
        pendingInvitations={[{ id: "inv", org: { name: "초대한 밴드" } }]}
      />,
      null,
    );
    expect(linkTo(/^밴드/)).toBe("/org/band/season");
    expect(linkTo(/초대한 밴드/)).toBe("/invite/accept?id=inv");
    expect(linkTo("새 밴드 만들기")).toBe("/org/create");
    expect(subscribed.map((channel) => channel.name)).toEqual(["realtime:org"]);
  });

  it("밴드와 초대가 없으면 안내한다", async () => {
    await renderScreen(<OrgSelectPageClient orgs={[]} pendingInvitations={[]} />, null);
    expect(text()).toContain("소속된 밴드가 없습니다.");
  });
});
