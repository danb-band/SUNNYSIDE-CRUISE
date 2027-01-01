"use server";

import { getCurrentUser } from "@libs/supabase/auth";
import { createServerSupabaseClient } from "@libs/supabase/server";
import { revalidateOrgMembers } from "@libs/cache/orgMembers";
import { sendInviteEmail } from "@libs/email/sendInviteEmail";
import OrgService from "./service";
import {
  CreateOrgPayload,
  InviteMemberPayload,
  UpdateOrgPayload,
  inviteMemberSchema,
} from "./schema";

// 초대 수락과 거절은 로그인한 이메일로 권한을 확인한다.
async function getCurrentUserWithEmail() {
  const user = await getCurrentUser();
  if (!user.email) throw new Error("인증이 필요합니다.");
  return { id: user.id, email: user.email };
}

export const createOrgAction = async (
  input: CreateOrgPayload,
): Promise<{ success: true; slug: string } | { success: false; error: string }> => {
  try {
    const user = await getCurrentUser();
    const org = await OrgService.createOrg(user.id, input);
    return { success: true, slug: org.slug };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "오류가 발생했습니다." };
  }
};

export const getOrgBySlugAction = async (slug: string) => {
  await getCurrentUser();
  return await OrgService.getOrgBySlug(slug);
};

export const getUserOrgsAction = async () => {
  const user = await getCurrentUser();
  return await OrgService.getUserOrgs(user.id);
};

export const updateOrgAction = async (orgId: string, input: UpdateOrgPayload) => {
  const user = await getCurrentUser();
  return await OrgService.updateOrg(orgId, user.id, input);
};

export const hardDeleteOrgAction = async (orgId: string) => {
  const user = await getCurrentUser();
  await OrgService.hardDeleteOrg(orgId, user.id);
};

export const getOrgMembersAction = async (orgId: string) => {
  const user = await getCurrentUser();
  return await OrgService.getOrgMembers(orgId, user.id);
};

export const getCurrentUserOrgRoleAction = async (orgId: string) => {
  const user = await getCurrentUser();
  return await OrgService.getOrgRole(orgId, user.id);
};

export const inviteMemberAction = async (
  orgId: string,
  input: InviteMemberPayload,
): Promise<
  | {
      success: true;
      data: { id: string; email: string; expiresAt: Date };
      emailSent: boolean;
      emailError?: string;
    }
  | { success: false; error: string }
> => {
  const parsed = inviteMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  try {
    const user = await getCurrentUser();
    const invitation = await OrgService.inviteMember(orgId, user.id, parsed.data);

    let emailSent = false;
    let emailError: string | undefined;

    try {
      // 이메일 발송에 필요한 밴드명, 초대자 이름 조회
      const [org, inviterProfile] = await Promise.all([
        OrgService.getOrgById(orgId),
        OrgService.getProfileById(user.id),
      ]);

      const emailResult = await sendInviteEmail({
        to: invitation.email,
        orgName: org?.name ?? orgId,
        inviterName: inviterProfile?.name,
        role: invitation.role,
        expiresAt: invitation.expiresAt,
        token: invitation.token,
      });

      emailSent = emailResult.sent;
      emailError = emailResult.error;
      if (emailResult.sent) {
        await OrgService.markInvitationEmailSent(invitation.id);
      }
    } catch (error) {
      emailSent = false;
      emailError = error instanceof Error ? error.message : "이메일 발송 실패";
    }

    // 목록에 이메일 발송 여부도 나오므로 발송 시각을 기록한 뒤 무효화한다.
    revalidateOrgMembers(orgId);

    return {
      success: true,
      data: { id: invitation.id, email: invitation.email, expiresAt: invitation.expiresAt },
      emailSent,
      ...(emailError && { emailError }),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "초대 생성에 실패했습니다.";
    return {
      success: false,
      error: message === "ALREADY_INVITED" ? "이미 유효한 초대가 진행 중입니다." : message,
    };
  }
};

export const acceptInvitationAction = async (token: string) => {
  const user = await getCurrentUserWithEmail();
  const org = await OrgService.acceptInvitation(token, user.id, user.email);
  revalidateOrgMembers(org.id);
  return org;
};

export const cancelInvitationAction = async (invitationId: string, orgId: string) => {
  const user = await getCurrentUser();
  await OrgService.cancelInvitation(invitationId, orgId, user.id);
  revalidateOrgMembers(orgId);
};

export const updateMemberRoleAction = async (
  orgId: string,
  targetUserId: string,
  role: "OWNER" | "MEMBER",
): Promise<{ success: true } | { success: false; error: string }> => {
  try {
    const user = await getCurrentUser();
    await OrgService.updateMemberRole(orgId, targetUserId, user.id, role);
    revalidateOrgMembers(orgId);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "오류가 발생했습니다." };
  }
};

export const removeMemberAction = async (orgId: string, targetUserId: string) => {
  const user = await getCurrentUser();
  await OrgService.removeMember(orgId, targetUserId, user.id);
  revalidateOrgMembers(orgId);
};

export const leaveOrgAction = async (orgId: string) => {
  const user = await getCurrentUser();
  await OrgService.leaveOrg(orgId, user.id);
  revalidateOrgMembers(orgId);
};

export const getPendingInvitationsAction = async (orgId: string) => {
  const user = await getCurrentUser();
  return await OrgService.getPendingInvitations(orgId, user.id);
};

// 로그인 전에도 호출할 수 있다. (컨벤션의 예외)
export const getInvitationInfoAction = async (params: { token?: string; id?: string }) => {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return await OrgService.getInvitationInfo(params, user?.email ?? undefined);
};

export const acceptInvitationByIdAction = async (invitationId: string) => {
  const user = await getCurrentUserWithEmail();
  const org = await OrgService.acceptInvitationById(invitationId, user.id, user.email);
  revalidateOrgMembers(org.id);
  return org;
};

export const cancelInvitationByInviteeAction = async (invitationId: string) => {
  const user = await getCurrentUserWithEmail();
  const { orgId } = await OrgService.cancelInvitationByInvitee(invitationId, user.email);
  revalidateOrgMembers(orgId);
};

// 로그인 전에도 호출할 수 있다. (컨벤션의 예외)
export const getPendingInvitationsForUserAction = async () => {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return [];
  return await OrgService.getPendingInvitationsForUser(user.email);
};
