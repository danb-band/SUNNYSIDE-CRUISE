import { updateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendInviteEmail } from "@libs/email/sendInviteEmail";
import OrgService from "@features/org/service";
import * as actions from "@features/org/actions";
import {
  describeActions,
  expectNoServiceCall,
  invalidatedTags,
  resetActionMocks,
  signIn,
  USER,
} from "../helpers/actions";

vi.mock("next/cache");
vi.mock("@libs/supabase/server");
vi.mock("@libs/email/sendInviteEmail", () => ({ sendInviteEmail: vi.fn() }));
vi.mock("@features/org/service");

const AUTH_REQUIRED = "인증이 필요합니다.";

describeActions(
  OrgService,
  [
    {
      name: "getUserOrgsAction",
      run: () => actions.getUserOrgsAction(),
      calls: ["getUserOrgs", USER.id],
    },
    {
      name: "updateOrgAction",
      run: () => actions.updateOrgAction("org", { name: "개명" }),
      calls: ["updateOrg", "org", USER.id, { name: "개명" }],
    },
    {
      name: "hardDeleteOrgAction",
      run: () => actions.hardDeleteOrgAction("org"),
      calls: ["hardDeleteOrg", "org", USER.id],
      returnsVoid: true,
    },
    {
      name: "getOrgMembersAction",
      run: () => actions.getOrgMembersAction("org"),
      calls: ["getOrgMembers", "org", USER.id],
    },
    {
      name: "getCurrentUserOrgRoleAction",
      run: () => actions.getCurrentUserOrgRoleAction("org"),
      calls: ["getOrgRole", "org", USER.id],
    },
    {
      name: "getPendingInvitationsAction",
      run: () => actions.getPendingInvitationsAction("org"),
      calls: ["getPendingInvitations", "org", USER.id],
    },
    {
      name: "removeMemberAction",
      run: () => actions.removeMemberAction("org", "target"),
      calls: ["removeMember", "org", "target", USER.id],
      tags: ["org-members-org"],
      returnsVoid: true,
    },
    {
      name: "leaveOrgAction",
      run: () => actions.leaveOrgAction("org"),
      calls: ["leaveOrg", "org", USER.id],
      tags: ["org-members-org"],
      returnsVoid: true,
    },
    {
      name: "cancelInvitationAction",
      run: () => actions.cancelInvitationAction("invitation", "org"),
      calls: ["cancelInvitation", "invitation", "org", USER.id],
      tags: ["org-members-org"],
      returnsVoid: true,
    },
    {
      name: "acceptInvitationAction",
      run: () => actions.acceptInvitationAction("token"),
      calls: ["acceptInvitation", "token", USER.id, USER.email],
      result: { id: "org" },
      tags: ["org-members-org"],
    },
    {
      name: "acceptInvitationByIdAction",
      run: () => actions.acceptInvitationByIdAction("invitation"),
      calls: ["acceptInvitationById", "invitation", USER.id, USER.email],
      result: { id: "org" },
      tags: ["org-members-org"],
    },
    {
      name: "cancelInvitationByInviteeAction",
      run: () => actions.cancelInvitationByInviteeAction("invitation"),
      calls: ["cancelInvitationByInvitee", "invitation", USER.email],
      result: { orgId: "org" },
      tags: ["org-members-org"],
      returnsVoid: true,
    },
  ],
  AUTH_REQUIRED,
);

describe("OrgActions", () => {
  beforeEach(resetActionMocks);

  it("이메일이 없는 계정은 초대를 조회, 수락, 거절할 수 없다", async () => {
    signIn({ id: USER.id });
    for (const run of [
      () => actions.acceptInvitationAction("token"),
      () => actions.acceptInvitationByIdAction("invitation"),
      () => actions.cancelInvitationByInviteeAction("invitation"),
    ]) {
      await expect(run()).rejects.toThrow(AUTH_REQUIRED);
    }
    expect(await actions.getPendingInvitationsForUserAction()).toEqual([]);
    expectNoServiceCall(OrgService);
  });

  describe("로그인 없이 호출할 수 있는 action", () => {
    beforeEach(() => signIn(null));

    it("[현재 동작] getOrgBySlugAction은 밴드 정보를 반환한다", async () => {
      const org = { id: "org" } as never;
      vi.mocked(OrgService.getOrgBySlug).mockResolvedValue(org);
      expect(await actions.getOrgBySlugAction("band")).toBe(org);
      expect(OrgService.getOrgBySlug).toHaveBeenCalledWith("band");
    });

    it("getInvitationInfoAction은 이메일 확인 없이 초대 정보를 조회한다", async () => {
      await actions.getInvitationInfoAction({ token: "token" });
      expect(OrgService.getInvitationInfo).toHaveBeenCalledWith({ token: "token" }, undefined);
    });

    it("getPendingInvitationsForUserAction은 빈 목록을 반환한다", async () => {
      expect(await actions.getPendingInvitationsForUserAction()).toEqual([]);
      expectNoServiceCall(OrgService);
    });
  });

  it("로그인했으면 세션의 이메일로 초대를 조회한다", async () => {
    const invitations = [{ id: "invitation" }] as never;
    vi.mocked(OrgService.getPendingInvitationsForUser).mockResolvedValue(invitations);

    const info = { invitationId: "invitation", orgName: "밴드" };
    vi.mocked(OrgService.getInvitationInfo).mockResolvedValue(info);

    expect(await actions.getInvitationInfoAction({ id: "invitation" })).toBe(info);
    expect(OrgService.getInvitationInfo).toHaveBeenCalledWith({ id: "invitation" }, USER.email);
    expect(await actions.getPendingInvitationsForUserAction()).toBe(invitations);
    expect(OrgService.getPendingInvitationsForUser).toHaveBeenCalledWith(USER.email);
  });

  describe("createOrgAction", () => {
    const input = { name: "밴드", slug: "band" };

    it("세션 사용자로 밴드를 만들고 slug를 반환한다", async () => {
      vi.mocked(OrgService.createOrg).mockResolvedValue({ id: "org", slug: "band" } as never);
      expect(await actions.createOrgAction(input)).toEqual({ success: true, slug: "band" });
      expect(OrgService.createOrg).toHaveBeenCalledWith(USER.id, input);
    });

    it("실패하면 이유를 반환한다", async () => {
      vi.mocked(OrgService.createOrg).mockRejectedValueOnce(new Error("중복"));
      expect(await actions.createOrgAction(input)).toEqual({ success: false, error: "중복" });
    });

    it("로그인하지 않으면 실패를 반환한다", async () => {
      signIn(null);
      expect(await actions.createOrgAction(input)).toEqual({
        success: false,
        error: AUTH_REQUIRED,
      });
      expectNoServiceCall(OrgService);
    });
  });

  describe("updateMemberRoleAction", () => {
    const run = () => actions.updateMemberRoleAction("org", "target", "OWNER");

    it("역할을 바꾸고 멤버 목록 캐시를 무효화한다", async () => {
      expect(await run()).toEqual({ success: true });
      expect(OrgService.updateMemberRole).toHaveBeenCalledWith("org", "target", USER.id, "OWNER");
      expect(invalidatedTags()).toEqual(["org-members-org"]);
    });

    it("실패하면 이유를 반환하고 캐시를 무효화하지 않는다", async () => {
      vi.mocked(OrgService.updateMemberRole).mockRejectedValueOnce(new Error("권한 없음"));
      expect(await run()).toEqual({ success: false, error: "권한 없음" });
      expect(invalidatedTags()).toEqual([]);
    });

    it("로그인하지 않으면 실패를 반환한다", async () => {
      signIn(null);
      expect(await run()).toEqual({ success: false, error: AUTH_REQUIRED });
      expectNoServiceCall(OrgService);
    });
  });

  describe("inviteMemberAction", () => {
    const expiresAt = new Date("2026-07-10T00:00:00.000Z");
    const input = { email: "guest@test.local", role: "MEMBER" as const };
    const data = { id: "invitation", email: input.email, expiresAt };
    const run = () => actions.inviteMemberAction("org", input);

    beforeEach(() => {
      vi.mocked(OrgService.inviteMember).mockResolvedValue({
        ...data,
        role: "MEMBER",
        token: "secret-token",
      } as never);
      vi.mocked(OrgService.getOrgById).mockResolvedValue({ name: "밴드" } as never);
      vi.mocked(OrgService.getProfileById).mockResolvedValue({ name: "초대자" } as never);
      vi.mocked(sendInviteEmail).mockResolvedValue({ sent: true });
    });

    it("초대를 만들어 이메일을 보내고 발송 시각을 기록한다. 토큰은 반환하지 않는다", async () => {
      expect(await run()).toEqual({ success: true, data, emailSent: true });
      expect(OrgService.inviteMember).toHaveBeenCalledWith("org", USER.id, input);
      expect(OrgService.getOrgById).toHaveBeenCalledWith("org");
      expect(OrgService.getProfileById).toHaveBeenCalledWith(USER.id);
      expect(sendInviteEmail).toHaveBeenCalledWith({
        to: input.email,
        orgName: "밴드",
        inviterName: "초대자",
        role: "MEMBER",
        expiresAt,
        token: "secret-token",
      });
      expect(OrgService.markInvitationEmailSent).toHaveBeenCalledWith("invitation");
    });

    it("이메일 발송에 실패해도 초대는 성공이고 발송 시각은 기록하지 않는다", async () => {
      const failed = { success: true, data, emailSent: false, emailError: "발송 실패" };
      vi.mocked(sendInviteEmail).mockResolvedValueOnce({ sent: false, error: "발송 실패" });
      expect(await run()).toEqual(failed);
      vi.mocked(sendInviteEmail).mockRejectedValueOnce(new Error("발송 실패"));
      expect(await run()).toEqual(failed);
      expect(OrgService.markInvitationEmailSent).not.toHaveBeenCalled();
    });

    it("[현재 동작] 발송 시각을 기록하지 못하면 보낸 이메일도 실패로 알린다", async () => {
      vi.mocked(OrgService.markInvitationEmailSent).mockRejectedValueOnce(new Error("기록 실패"));
      expect(await run()).toMatchObject({ emailSent: false, emailError: "기록 실패" });
    });

    it("잘못된 이메일과 OWNER 초대는 service를 호출하지 않고 거부한다", async () => {
      for (const invalid of [
        { ...input, email: "not-email" },
        { ...input, role: "OWNER" as never },
      ]) {
        expect(await actions.inviteMemberAction("org", invalid)).toEqual({
          success: false,
          error: expect.stringMatching(/^Invalid /),
        });
      }
      expectNoServiceCall(OrgService);
    });

    it.each([
      ["ALREADY_INVITED", "이미 유효한 초대가 진행 중입니다."],
      ["이미 밴드의 멤버입니다.", "이미 밴드의 멤버입니다."],
    ])("service가 %s로 실패하면 안내 문구를 반환한다", async (message, error) => {
      vi.mocked(OrgService.inviteMember).mockRejectedValueOnce(new Error(message));
      expect(await run()).toEqual({ success: false, error });
      expect(sendInviteEmail).not.toHaveBeenCalled();
    });

    it("로그인하지 않으면 실패를 반환한다", async () => {
      signIn(null);
      expect(await run()).toEqual({ success: false, error: AUTH_REQUIRED });
      expectNoServiceCall(OrgService);
    });

    it("발송 시각까지 기록한 뒤 멤버 목록 캐시를 무효화한다", async () => {
      await run();
      expect(invalidatedTags()).toEqual(["org-members-org"]);
      const [recorded] = vi.mocked(OrgService.markInvitationEmailSent).mock.invocationCallOrder;
      const [invalidated] = vi.mocked(updateTag).mock.invocationCallOrder;
      expect(invalidated).toBeGreaterThan(recorded);
    });

    it("이메일 발송에 실패해도 초대는 생겼으므로 캐시를 무효화한다", async () => {
      vi.mocked(sendInviteEmail).mockRejectedValueOnce(new Error("발송 실패"));
      await run();
      expect(invalidatedTags()).toEqual(["org-members-org"]);
    });

    it("초대를 만들지 못하면 캐시를 무효화하지 않는다", async () => {
      vi.mocked(OrgService.inviteMember).mockRejectedValueOnce(new Error("ALREADY_INVITED"));
      await run();
      expect(invalidatedTags()).toEqual([]);
    });
  });
});
